import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { ConfirmModal } from '@/components/ui/confirm-modal';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  InstagramPost,
  InstagramPostPayload,
  InstagramSettableStatus,
  fetchInstagramOptions,
  instagramPostOptionsKey,
  instagramPostsKey,
  saveInstagramPost,
} from './api';
import { InstagramImagesField, Slide, releaseSlide, slidesFromImages } from './InstagramImagesField';
import { CAPTION_MAX, MAX_HASHTAGS, TITLE_MAX, charCount, hashtagCount, normalizeLineBreaks } from './instagramRules';

interface FormValues {
  title: string;
  caption: string;
  blogPostId: string;
  permalink: string;
  scheduledDate: string;
  publishedAt: string;
  status: InstagramSettableStatus;
}

type FormErrors = Partial<Record<keyof FormValues | 'confirm', string>> & { slides?: string };

interface ApiError extends Error {
  status?: number;
  data?: { errors?: Record<string, string[]> };
}

const emptyValues: FormValues = {
  title: '',
  caption: '',
  blogPostId: '',
  permalink: '',
  scheduledDate: '',
  publishedAt: '',
  status: 'draft',
};

const SERVER_FIELD: Record<string, keyof FormValues | 'confirm'> = {
  title: 'title',
  caption: 'caption',
  blog_post_id: 'blogPostId',
  permalink: 'permalink',
  scheduled_date: 'scheduledDate',
  published_at: 'publishedAt',
  status: 'status',
  confirm_posted_change: 'confirm',
};

function valuesFor(post: InstagramPost | null): FormValues {
  if (!post) return emptyValues;

  return {
    title: post.title,
    caption: post.caption ?? '',
    blogPostId: post.blog_post_id ? String(post.blog_post_id) : '',
    permalink: post.permalink ?? '',
    scheduledDate: post.scheduled_date ?? '',
    // The server converts UTC back to America/New_York, so saving without touching it never shifts the time.
    publishedAt: post.published_at_local ?? '',
    // The dropdown never offers the system states; a post the system holds shows as Ready.
    status: post.status === 'posted' || post.status === 'draft' ? post.status : 'ready',
  };
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

const selectClass =
  'w-full h-10 px-3 rounded-lg border border-gray-300 bg-white text-sm text-ink focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary-light';

/** The New post / Edit post modal. The server is authoritative for every rule; the counters only help while typing. */
export function InstagramPostModal({ open, post, onClose }: { open: boolean; post: InstagramPost | null; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const isEditing = post !== null;
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [slideErrors, setSlideErrors] = useState<Record<number, string>>({});
  const [confirming, setConfirming] = useState(false);

  const optionsQuery = useQuery({ queryKey: instagramPostOptionsKey, queryFn: fetchInstagramOptions, enabled: open });
  const posts = optionsQuery.data?.posts ?? [];

  useEffect(() => {
    if (!open) return undefined;

    setValues(valuesFor(post));
    setSlides(post ? slidesFromImages(post.images) : []);
    setErrors({});
    setSlideErrors({});
    setConfirming(false);

    return undefined;
  }, [open, post]);

  // Previews of files that were chosen but never saved are released when the modal is closed without saving.
  function handleClose() {
    slides.forEach(releaseSlide);
    onClose();
  }

  const saveMutation = useMutation({
    mutationFn: (confirmPostedChange: boolean) => {
      const payload: InstagramPostPayload = {
        title: values.title.trim(),
        caption: normalizeLineBreaks(values.caption),
        blogPostId: values.blogPostId,
        status: values.status,
        permalink: values.permalink.trim(),
        scheduledDate: values.scheduledDate,
        publishedAt: values.publishedAt,
        slides: slides.map((slide) => (slide.file ? { file: slide.file } : { id: slide.existing!.id })),
        confirmPostedChange,
      };

      return saveInstagramPost(post?.id ?? null, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: instagramPostsKey });
      toast.success(t(isEditing ? 'instagram_posts.update_success' : 'instagram_posts.create_success'));
      slides.forEach(releaseSlide);
      onClose();
    },
    onError: (error: ApiError) => {
      setConfirming(false);

      if (error.status === 413) {
        setErrors({ slides: t('instagram_posts.upload_too_large') });
        return;
      }

      if (error.status === 422 && error.data?.errors) {
        const next: FormErrors = {};
        const nextSlides: Record<number, string> = {};

        for (const [serverField, messages] of Object.entries(error.data.errors)) {
          const message = messages[0];
          if (!message) continue;

          const slideMatch = /^slides\.(\d+)\./.exec(serverField);
          if (slideMatch) {
            nextSlides[Number(slideMatch[1])] = message;
          } else if (serverField === 'slides') {
            next.slides = message;
          } else if (SERVER_FIELD[serverField]) {
            next[SERVER_FIELD[serverField]] = message;
          }
        }

        // Moving out of Posted, or changing its caption or images, needs the person to confirm first.
        if (next.confirm) {
          setErrors({});
          setConfirming(true);
          return;
        }

        setErrors(next);
        setSlideErrors(nextSlides);
        return;
      }

      toast.error(error.message || t('common.error_occurred'));
    },
  });

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function needsPostedConfirmation(): boolean {
    if (!post || post.status !== 'posted') return false;

    const leaving = values.status !== 'posted';
    const captionChanged = normalizeLineBreaks(values.caption) !== (post.caption ?? '');
    const submitted = slides.map((slide) => (slide.file ? 0 : slide.existing!.id));
    const imagesChanged = submitted.length !== post.images.length || submitted.some((id, index) => id !== post.images[index].id);

    return leaving || captionChanged || imagesChanged;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const next: FormErrors = {};
    const caption = normalizeLineBreaks(values.caption);

    if (values.title.trim() === '') next.title = t('instagram_posts.error_title_required');
    else if (charCount(values.title.trim()) > TITLE_MAX) next.title = t('instagram_posts.error_title_long', { max: TITLE_MAX });

    if (charCount(caption) > CAPTION_MAX) next.caption = t('instagram_posts.error_caption_long', { max: CAPTION_MAX.toLocaleString('en-US') });
    else if (hashtagCount(caption) > MAX_HASHTAGS) next.caption = t('instagram_posts.error_hashtags', { max: MAX_HASHTAGS });

    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }

    setErrors({});
    setSlideErrors({});

    if (needsPostedConfirmation()) {
      setConfirming(true);
      return;
    }

    saveMutation.mutate(false);
  }

  if (!open) return null;

  const captionNormalized = normalizeLineBreaks(values.caption);
  const captionUsed = charCount(captionNormalized);
  const tags = hashtagCount(captionNormalized);
  const titleUsed = charCount(values.title.trim());
  const linked = post?.post ?? null;
  const hasCurrentPostOption = values.blogPostId !== '' && !posts.some((candidate) => String(candidate.id) === values.blogPostId);
  const blogPostOptions = (
    <>
      {hasCurrentPostOption && linked && <option value={String(linked.id)}>{linked.title}</option>}
      {posts.map((candidate) => (
        <option key={candidate.id} value={String(candidate.id)}>{candidate.title}</option>
      ))}
    </>
  );
  const noPostOption = <option value="">{t('instagram_posts.no_post_option')}</option>;
  const leavingPosted = post?.status === 'posted' && values.status !== 'posted';

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-[10px] sm:p-4" onClick={() => !saveMutation.isPending && handleClose()}>
        <form
          noValidate
          onSubmit={handleSubmit}
          onClick={(event) => event.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="instagram-modal-title"
          className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
          style={{ maxWidth: 'min(48rem, calc(100vw - 20px))' }}
        >
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 id="instagram-modal-title" className="text-lg font-semibold text-slate-900">
              {t(isEditing ? 'instagram_posts.form_edit_title' : 'instagram_posts.form_create_title')}
            </h2>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <InstagramImagesField slides={slides} onChange={(next) => { setSlides(next); setSlideErrors({}); setErrors((current) => ({ ...current, slides: undefined })); }} errors={{ general: errors.slides, bySlide: slideErrors }} />

            <Field id="ig-blog-post" label={t('instagram_posts.field_blog_post')} error={errors.blogPostId}>
              <select id="ig-blog-post" className={selectClass} value={values.blogPostId} onChange={(event) => setField('blogPostId', event.target.value)}>
                {/* New post: "No post" first. Edit post: the posts, the linked one selected, "No post" last. */}
                {isEditing ? <>{blogPostOptions}{noPostOption}</> : <>{noPostOption}{blogPostOptions}</>}
              </select>
            </Field>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="ig-title" className="block text-sm font-medium text-slate-700">{t('instagram_posts.field_title')}</label>
                <span aria-live="polite" className={`text-xs ${titleUsed > TITLE_MAX ? 'font-semibold text-red-600' : 'text-slate-400'}`}>
                  {titleUsed} / {TITLE_MAX}
                </span>
              </div>
              <Input id="ig-title" value={values.title} onChange={(event) => setField('title', event.target.value)} />
              {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title}</p>}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="ig-caption" className="block text-sm font-medium text-slate-700">{t('instagram_posts.field_caption')}</label>
                <span
                  aria-live="polite"
                  className={`text-xs ${captionUsed > CAPTION_MAX || tags > MAX_HASHTAGS ? 'font-semibold text-red-600' : 'text-slate-400'}`}
                >
                  {t('instagram_posts.caption_counter', { used: captionUsed.toLocaleString('en-US'), max: CAPTION_MAX.toLocaleString('en-US'), tags, maxTags: MAX_HASHTAGS })}
                </span>
              </div>
              <Textarea id="ig-caption" rows={8} value={values.caption} onChange={(event) => setField('caption', event.target.value)} />
              {errors.caption && <p className="mt-1 text-xs text-red-600">{errors.caption}</p>}
            </div>

            <Field id="ig-permalink" label={t('instagram_posts.field_permalink')} error={errors.permalink} hint={t('instagram_posts.permalink_hint')}>
              <Input id="ig-permalink" inputMode="url" value={values.permalink} onChange={(event) => setField('permalink', event.target.value)} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="ig-scheduled" label={t('instagram_posts.field_scheduled')} error={errors.scheduledDate}>
                <Input id="ig-scheduled" type="date" value={values.scheduledDate} onChange={(event) => setField('scheduledDate', event.target.value)} />
              </Field>
              <Field id="ig-posted-at" label={t('instagram_posts.field_posted_at')} error={errors.publishedAt} hint={t('instagram_posts.posted_at_hint')}>
                <Input id="ig-posted-at" type="datetime-local" value={values.publishedAt} onChange={(event) => setField('publishedAt', event.target.value)} />
              </Field>
            </div>

            <Field id="ig-status" label={t('instagram_posts.field_status')} error={errors.status ?? errors.confirm}>
              <select id="ig-status" className={selectClass} value={values.status} onChange={(event) => setField('status', event.target.value as InstagramSettableStatus)}>
                <option value="draft">{t('instagram_posts.status_draft')}</option>
                <option value="ready">{t('instagram_posts.status_ready')}</option>
                <option value="posted">{t('instagram_posts.status_posted')}</option>
              </select>
            </Field>
          </div>

          <div className="flex justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
            <Button type="button" variant="secondary" onClick={handleClose} disabled={saveMutation.isPending}>
              {t('instagram_posts.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={saveMutation.isPending}>
              {t(saveMutation.isPending ? 'instagram_posts.saving' : 'instagram_posts.save')}
            </Button>
          </div>
        </form>
      </div>

      <ConfirmModal
        open={confirming}
        title={t('instagram_posts.posted_change_title')}
        message={t(leavingPosted ? 'instagram_posts.posted_leave_message' : 'instagram_posts.posted_change_message')}
        confirmLabel={t('instagram_posts.posted_change_confirm')}
        isLoading={saveMutation.isPending}
        onConfirm={() => saveMutation.mutate(true)}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
