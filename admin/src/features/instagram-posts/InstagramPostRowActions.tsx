import { ReactNode, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { CopyIcon, PencilIcon, TrashIcon } from '@/components/ui/icons';
import { copyToClipboard } from '@/features/pinterest-pins/clipboard';
import { InstagramPost, downloadInstagramZip, instagramPostsKey, markInstagramPostReady } from './api';

const buttonClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40';

function ActionButton({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={`${buttonClass} ${danger ? 'hover:bg-red-50 hover:text-red-600' : ''}`}>
      {children}
    </button>
  );
}

function Svg({ className, d }: { className?: string; d: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={d} />
    </svg>
  );
}

const DOWNLOAD = 'M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4';
const EXTERNAL = 'M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14';
const CHECK = 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z';
const ARROW = 'M13 7l5 5m0 0l-5 5m5-5H6';
const SEND = 'M12 19V5m0 0l-6 6m6-6l6 6';

/**
 * What a person does with a post: take the images, copy the caption, then either publish through the Instagram API
 * (owner roles; the server refuses anyone else) or post by hand and record it. Posts in a system state (failed or
 * publishing) only offer Edit and Delete.
 */
export function InstagramPostRowActions({
  post,
  onEdit,
  onDelete,
  onMarkPosted,
  onPublish,
}: {
  post: InstagramPost;
  onEdit: (post: InstagramPost) => void;
  onDelete: (post: InstagramPost) => void;
  onMarkPosted: (post: InstagramPost) => void;
  onPublish: (post: InstagramPost) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState(false);
  const isPhase1State = post.status === 'draft' || post.status === 'ready' || post.status === 'posted';

  const markReadyMutation = useMutation({
    mutationFn: () => markInstagramPostReady(post.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: instagramPostsKey });
      toast.success(t('instagram_posts.mark_ready_success'));
    },
    onError: (error: Error & { status?: number; data?: { errors?: Record<string, string[]> } }) => {
      const reasons = error.data?.errors ? Object.values(error.data.errors).flat().join(' ') : '';
      toast.error(reasons ? t('instagram_posts.mark_ready_failed', { reasons }) : error.message || t('common.error_occurred'));
    },
  });

  async function download() {
    setDownloading(true);
    try {
      await downloadInstagramZip(post);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('instagram_posts.download_failed'));
    } finally {
      setDownloading(false);
    }
  }

  async function copyCaption() {
    // Line breaks are kept: the caption goes to the clipboard exactly as stored.
    const copied = await copyToClipboard(post.caption ?? '');
    if (copied) toast.success(t('instagram_posts.copied'));
    else toast.error(t('instagram_posts.copy_failed'));
  }

  return (
    <div className="flex items-center justify-end gap-0.5">
      {isPhase1State && (
        <>
          <ActionButton label={t('instagram_posts.action_download')} onClick={download} disabled={downloading || post.image_count === 0}>
            <Svg className="h-4 w-4" d={DOWNLOAD} />
          </ActionButton>
          <ActionButton label={t('instagram_posts.action_copy')} onClick={copyCaption} disabled={!post.caption}>
            <CopyIcon className="h-4 w-4" />
          </ActionButton>

          {post.status === 'posted' && post.permalink && (
            <a
              href={post.permalink}
              target="_blank"
              rel="noopener noreferrer"
              title={t('instagram_posts.action_open')}
              aria-label={t('instagram_posts.action_open')}
              className={buttonClass}
            >
              <Svg className="h-4 w-4" d={EXTERNAL} />
            </a>
          )}
          {post.status === 'ready' && (
            <ActionButton label={t('instagram_posts.action_publish')} onClick={() => onPublish(post)}>
              <Svg className="h-4 w-4" d={SEND} />
            </ActionButton>
          )}
          {post.status === 'ready' && (
            <ActionButton label={t('instagram_posts.action_mark_posted')} onClick={() => onMarkPosted(post)}>
              <Svg className="h-4 w-4" d={CHECK} />
            </ActionButton>
          )}
          {post.status === 'draft' && (
            <ActionButton label={t('instagram_posts.action_mark_ready')} onClick={() => markReadyMutation.mutate()} disabled={markReadyMutation.isPending}>
              <Svg className="h-4 w-4" d={ARROW} />
            </ActionButton>
          )}
        </>
      )}

      <ActionButton label={t('instagram_posts.action_edit')} onClick={() => onEdit(post)}>
        <PencilIcon className="h-4 w-4" />
      </ActionButton>
      <ActionButton label={t('instagram_posts.action_delete')} onClick={() => onDelete(post)} danger>
        <TrashIcon className="h-4 w-4" />
      </ActionButton>
    </div>
  );
}
