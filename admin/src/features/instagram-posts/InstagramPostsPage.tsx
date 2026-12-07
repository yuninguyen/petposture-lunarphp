import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DeleteConfirmModal } from '@/components/ui/delete-confirm-modal';
import { PlusIcon } from '@/components/ui/icons';
import { InstagramFilters, InstagramPost, InstagramStatus, deleteInstagramPost, fetchInstagramOptions, fetchInstagramPosts, instagramPostOptionsKey, instagramPostsKey } from './api';
import { InstagramConnectionPanel } from './InstagramConnectionPanel';
import { InstagramPostModal } from './InstagramPostModal';
import { InstagramPostRowActions } from './InstagramPostRowActions';
import { MarkPostedModal } from './MarkPostedModal';
import { PublishInstagramModal } from './PublishInstagramModal';
import { captionPreview } from './instagramRules';

const selectClass =
  'appearance-none h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 pr-8 text-sm text-slate-700 shadow-sm outline-none transition-colors hover:bg-slate-50 focus:border-primary focus:ring-2 focus:ring-primary/20';

const MAX_THUMBNAILS = 4;

/** Posted and Ready reuse the shared badge colours; Draft and Failed follow the same light-background / dark-text pattern. */
function StatusBadge({ status, label }: { status: InstagramStatus; label: string }) {
  if (status === 'posted') return <Badge color="emerald">{label}</Badge>;
  if (status === 'ready') return <Badge color="blue">{label}</Badge>;

  const classes = status === 'failed'
    ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]'
    : status === 'publishing'
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : 'bg-[#E5E7EB] text-[#4B5563] border-[#E5E7EB]';

  return <span className={`inline-flex items-center justify-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${classes}`}>{label}</span>;
}

export function InstagramPostsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<InstagramFilters>({ status: '', postId: '' });
  const [editing, setEditing] = useState<{ post: InstagramPost | null } | null>(null);
  const [deleting, setDeleting] = useState<InstagramPost | null>(null);
  const [markingPosted, setMarkingPosted] = useState<InstagramPost | null>(null);
  const [publishing, setPublishing] = useState<InstagramPost | null>(null);

  const postsQuery = useQuery({
    queryKey: [...instagramPostsKey, 'list', filters],
    queryFn: () => fetchInstagramPosts(filters),
    placeholderData: keepPreviousData,
  });
  const optionsQuery = useQuery({ queryKey: instagramPostOptionsKey, queryFn: fetchInstagramOptions });

  const deleteMutation = useMutation({
    mutationFn: (post: InstagramPost) => deleteInstagramPost(post.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: instagramPostsKey });
      toast.success(t('instagram_posts.delete_success'));
      setDeleting(null);
    },
    onError: (error: Error) => toast.error(error.message || t('common.error_occurred')),
  });

  const posts = postsQuery.data?.data ?? [];
  const blogPosts = optionsQuery.data?.posts ?? [];
  const filtered = filters.status !== '' || filters.postId !== '';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('instagram_posts.title')}</h1>
          <p className="mt-1 text-sm text-slate-500">{t('instagram_posts.subtitle')}</p>
        </div>
        <Button variant="primary" className="flex items-center gap-2" onClick={() => setEditing({ post: null })}>
          <PlusIcon className="h-4 w-4" />
          {t('instagram_posts.create')}
        </Button>
      </div>

      <InstagramConnectionPanel />

      <div className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <p className="text-sm font-semibold text-slate-800">{t('instagram_posts.info_title')}</p>
        <p className="mt-0.5 text-sm text-slate-500">{t('instagram_posts.info_text')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-t-xl border border-b-0 border-slate-200 bg-white p-4">
        <div className="w-full sm:w-52">
          <select
            aria-label={t('instagram_posts.col_status')}
            className={selectClass}
            value={filters.status}
            onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value as '' | InstagramStatus }))}
          >
            <option value="">{t('instagram_posts.filter_status_all')}</option>
            <option value="draft">{t('instagram_posts.filter_status', { status: t('instagram_posts.status_draft') })}</option>
            <option value="ready">{t('instagram_posts.filter_status', { status: t('instagram_posts.status_ready') })}</option>
            <option value="posted">{t('instagram_posts.filter_status', { status: t('instagram_posts.status_posted') })}</option>
            <option value="failed">{t('instagram_posts.filter_status', { status: t('instagram_posts.status_failed') })}</option>
          </select>
        </div>
        <div className="w-full sm:w-80">
          <select
            aria-label={t('instagram_posts.col_post')}
            className={selectClass}
            value={filters.postId === '' ? '' : String(filters.postId)}
            onChange={(event) => setFilters((current) => ({ ...current, postId: event.target.value === '' ? '' : Number(event.target.value) }))}
          >
            <option value="">{t('instagram_posts.filter_post_all')}</option>
            {blogPosts.map((post) => (
              <option key={post.id} value={String(post.id)}>{t('instagram_posts.filter_post', { title: post.title })}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-b-xl border border-slate-200 bg-white">
        {postsQuery.isError ? (
          <p className="p-8 text-center text-sm text-red-600">{t('instagram_posts.load_error')}</p>
        ) : postsQuery.isPending ? (
          <p className="p-8 text-center text-sm text-slate-500">{t('instagram_posts.loading')}</p>
        ) : posts.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">{t(filtered ? 'instagram_posts.empty_filtered' : 'instagram_posts.empty_title')}</p>
            {!filtered && <p className="mt-1 text-sm text-slate-500">{t('instagram_posts.empty_hint')}</p>}
          </div>
        ) : (
          <table className="min-w-[1020px] w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">{t('instagram_posts.col_images')}</th>
                <th scope="col" className="px-4 py-3">{t('instagram_posts.col_caption')}</th>
                <th scope="col" className="px-4 py-3">{t('instagram_posts.col_post')}</th>
                <th scope="col" className="px-4 py-3">{t('instagram_posts.col_status')}</th>
                <th scope="col" className="px-4 py-3">{t('instagram_posts.col_scheduled')}</th>
                <th scope="col" className="px-4 py-3 text-right">{t('instagram_posts.col_actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {posts.map((post) => {
                const shown = post.images.slice(0, MAX_THUMBNAILS);
                const more = post.images.length - shown.length;

                return (
                  <tr key={post.id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {shown.map((image) => (
                          <img
                            key={image.id}
                            src={image.thumb_url}
                            alt=""
                            loading="lazy"
                            className="h-[59px] w-[44px] shrink-0 rounded border border-slate-200 bg-slate-50 object-cover"
                          />
                        ))}
                        {more > 0 && (
                          <span className="flex h-[59px] w-[44px] shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-600">+{more}</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {post.image_count === 0 ? t('instagram_posts.images_none') : t('instagram_posts.images_count', { count: post.image_count })}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{post.title}</p>
                      <p className="mt-0.5 line-clamp-2 max-w-[340px] text-xs text-slate-500">{captionPreview(post.caption)}</p>
                    </td>
                    <td className="max-w-[14rem] px-4 py-3 text-slate-600">
                      {post.post ? (
                        <Link to={`/posts/${post.post.id}`} className="text-primary hover:underline">{post.post.title}</Link>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={post.status} label={t(`instagram_posts.status_${post.status}`)} />
                      {post.status === 'posted' && post.posted_label && (
                        <p className="mt-1 text-xs text-slate-500">{t('instagram_posts.posted_on', { date: post.posted_label })}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{post.scheduled_date ?? '—'}</td>
                    <td className="px-4 py-3">
                      <InstagramPostRowActions post={post} onEdit={(target) => setEditing({ post: target })} onDelete={setDeleting} onMarkPosted={setMarkingPosted} onPublish={setPublishing} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <InstagramPostModal open={editing !== null} post={editing?.post ?? null} onClose={() => setEditing(null)} />
      <MarkPostedModal post={markingPosted} onClose={() => setMarkingPosted(null)} />
      <PublishInstagramModal post={publishing} onClose={() => setPublishing(null)} />

      <DeleteConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting)}
        title={t('instagram_posts.delete_title')}
        message={t(deleting?.status === 'posted' ? 'instagram_posts.delete_message_posted' : 'instagram_posts.delete_message')}
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
