import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InstagramPost, instagramPostsKey, markInstagramPostPosted } from './api';
import { nowInAdminTimezone } from './instagramRules';

interface ApiError extends Error {
  status?: number;
  data?: { errors?: Record<string, string[]> };
}

/** The ✓ dialog of a Ready row: a manually posted carousel is never recorded without its link and real posted time. */
export function MarkPostedModal({ post, onClose }: { post: InstagramPost | null; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [permalink, setPermalink] = useState('');
  const [publishedAt, setPublishedAt] = useState('');
  const [errors, setErrors] = useState<{ permalink?: string; publishedAt?: string }>({});

  useEffect(() => {
    if (!post) return;
    setPermalink('');
    // Prefilled with the current time in America/New_York; the person can change it.
    setPublishedAt(nowInAdminTimezone());
    setErrors({});
  }, [post]);

  const mutation = useMutation({
    mutationFn: (target: InstagramPost) => markInstagramPostPosted(target.id, { permalink: permalink.trim(), published_at: publishedAt }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: instagramPostsKey });
      toast.success(t('instagram_posts.mark_posted_success'));
      onClose();
    },
    onError: (error: ApiError) => {
      if (error.status === 422 && error.data?.errors) {
        const fields = error.data.errors;
        setErrors({
          permalink: fields.permalink?.[0],
          publishedAt: fields.published_at?.[0],
        });

        // A problem with the post itself (not one of the two fields) goes to a toast.
        const other = Object.entries(fields).filter(([field]) => field !== 'permalink' && field !== 'published_at').flatMap(([, messages]) => messages);
        if (other.length > 0) toast.error(other.join(' '));
        return;
      }

      toast.error(error.message || t('common.error_occurred'));
    },
  });

  if (!post) return null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const next: { permalink?: string; publishedAt?: string } = {};
    if (permalink.trim() === '') next.permalink = t('instagram_posts.error_permalink_required');
    if (publishedAt === '') next.publishedAt = t('instagram_posts.error_posted_at_required');

    setErrors(next);
    if (Object.keys(next).length === 0 && post) mutation.mutate(post);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-[10px] sm:p-4" onClick={() => !mutation.isPending && onClose()}>
      <form
        noValidate
        onSubmit={handleSubmit}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mark-posted-title"
        className="w-full overflow-hidden rounded-xl bg-white shadow-2xl"
        style={{ maxWidth: 'min(28rem, calc(100vw - 20px))' }}
      >
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 id="mark-posted-title" className="text-lg font-semibold text-slate-900">{t('instagram_posts.mark_posted_title')}</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500">{post.title}</p>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <label htmlFor="mp-permalink" className="mb-1 block text-sm font-medium text-slate-700">{t('instagram_posts.field_permalink')} *</label>
            <Input id="mp-permalink" inputMode="url" placeholder="https://www.instagram.com/p/…" value={permalink} onChange={(event) => { setPermalink(event.target.value); setErrors((c) => ({ ...c, permalink: undefined })); }} />
            {errors.permalink ? <p className="mt-1 text-xs text-red-600">{errors.permalink}</p> : <p className="mt-1 text-xs text-slate-500">{t('instagram_posts.mark_posted_permalink_hint')}</p>}
          </div>
          <div>
            <label htmlFor="mp-posted-at" className="mb-1 block text-sm font-medium text-slate-700">{t('instagram_posts.field_posted_at')} *</label>
            <Input id="mp-posted-at" type="datetime-local" value={publishedAt} onChange={(event) => { setPublishedAt(event.target.value); setErrors((c) => ({ ...c, publishedAt: undefined })); }} />
            {errors.publishedAt && <p className="mt-1 text-xs text-red-600">{errors.publishedAt}</p>}
          </div>
        </div>

        <div className="flex justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>{t('instagram_posts.cancel')}</Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>{t('instagram_posts.mark_posted_confirm')}</Button>
        </div>
      </form>
    </div>
  );
}
