import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { InstagramPost, instagramPostsKey, publishInstagramPost } from './api';

interface PublishError extends Error {
  status?: number;
  data?: { message?: string; needs_confirmation?: boolean };
}

/**
 * The paper-plane dialog of a Ready row. Posting to Instagram cannot be undone from here, so the owner sees the
 * caption and the number of images first. If an earlier attempt may already have reached Instagram, the server
 * asks the owner to check the profile; only then is a second attempt offered.
 */
export function PublishInstagramModal({ post, onClose }: { post: InstagramPost | null; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<{ message: string; needsConfirmation: boolean } | null>(null);

  useEffect(() => {
    setFailure(null);
  }, [post]);

  const mutation = useMutation({
    mutationFn: ({ target, confirmNotPosted }: { target: InstagramPost; confirmNotPosted: boolean }) => publishInstagramPost(target.id, confirmNotPosted),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: instagramPostsKey });
      toast.success(t('instagram_posts.publish_success'));
      onClose();
    },
    onError: (error: PublishError) => {
      // A problem Instagram or the server explained stays in the dialog, where it can be read and acted on.
      setFailure({
        message: error.data?.message || error.message || t('common.error_occurred'),
        needsConfirmation: error.status === 422 && error.data?.needs_confirmation === true,
      });
      queryClient.invalidateQueries({ queryKey: instagramPostsKey });
    },
  });

  if (!post) return null;

  const retrying = failure?.needsConfirmation === true;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-[10px] sm:p-4" onClick={() => !mutation.isPending && onClose()}>
      <div
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-instagram-title"
        className="w-full overflow-hidden rounded-xl bg-white shadow-2xl"
        style={{ maxWidth: 'min(32rem, calc(100vw - 20px))' }}
      >
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 id="publish-instagram-title" className="text-lg font-semibold text-slate-900">{t('instagram_posts.publish_title')}</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500">{post.title}</p>
        </div>

        <div className="space-y-4 px-6 py-5">
          <p className="text-sm text-slate-700">{t('instagram_posts.publish_warning', { images: post.image_count })}</p>
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">{t('instagram_posts.field_caption')}</p>
            <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">{post.caption}</pre>
          </div>

          {failure && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <p>{failure.message}</p>
              {retrying && <p className="mt-2 font-medium">{t('instagram_posts.publish_retry_hint')}</p>}
            </div>
          )}
        </div>

        <div className="flex justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>{t('instagram_posts.cancel')}</Button>
          <Button type="button" variant="primary" disabled={mutation.isPending} onClick={() => mutation.mutate({ target: post, confirmNotPosted: retrying })}>
            {mutation.isPending ? t('instagram_posts.publish_busy') : retrying ? t('instagram_posts.publish_retry') : t('instagram_posts.publish_confirm')}
          </Button>
        </div>
      </div>
    </div>
  );
}
