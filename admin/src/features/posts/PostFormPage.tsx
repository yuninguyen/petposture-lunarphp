import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { PostChecklistCard } from './PostChecklistCard';
import { easternReadout } from './postChecklist';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { fetchJson } from '@/lib/api';
import { fetchCurrentUser } from '@/lib/auth';
import { prettifyHtml } from '@/lib/htmlFormat';
import { easternInputToUtcIso, utcIsoToEasternInput } from '@/lib/easternTime';

// TipTap's Link extension only preserves href/target/rel/class(config default)
// by default and drops `style` entirely — so pasted CTA buttons like
// `<a class="pp-cta-primary" style="...">` collapse into a plain link.
// Extend it to read `class`/`style` straight off the parsed <a> element.
const LinkWithStyle = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('class'),
      },
      style: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('style'),
      },
    };
  },
});
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EyeIcon, TrashIcon, PlusIcon, MinusIcon } from '@/components/ui/icons';
import { MediaPicker } from '@/features/media/MediaPicker';
import { getPostFormSchema, PostFormValues } from './postSchema';
import { saveButtonLabelKey } from './saveButtonLabel';
import {
  useAffiliateNetworks,
  useBreeds,
  useBlogCategoryOptions,
  useBlogTags,
  useCreateCategory,
  useCreateTag,
  useDeletePost,
  usePickOptions,
  usePostPreview,
  useSolutions,
  useUsers,
} from './postsApi';
import { RelatedProductsField } from './RelatedProductsField';
import { ComparisonDetailsSection } from './ComparisonDetailsSection';
import { SeoSettingsSection } from './SeoSettingsSection';
import { TipTapToolbar } from './TipTapToolbar';
import toast from 'react-hot-toast';

interface ComparisonItemApiItem {
  product_name: string;
  image_url: string | null;
  image_alt: string | null;
  retailer: string | null;
  retailer_label: string | null;
  retailer_logo: string | null;
  highlight: string | null;
  in_stock: boolean;
  price_display: string | null;
  price_cents: number | null;
  rating: number | null;
  affiliate_url: string;
  redirect_url: string;
  pros: string[];
  cons: string[];
  in_house_match_url: string | null;
  metadata: { source_url?: string | null; checked_at?: string | null } | null;
}

interface PostDetail {
  id: string;
  title: string;
  slug: string;
  content: string;
  status: 'draft' | 'published' | 'scheduled';
  blog_category: { id: string; name: string } | null;
  featured_image: string | null;
  featured_media_id: string | null;
  featured_image_alt: string | null;
  author: string | null;
  type: 'article' | 'guide' | 'comparison';
  published_at: string | null;
  breeds: { id: string; name: string }[];
  solutions: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  product_ids?: number[];
  seo: {
    title: string | null;
    keyphrase: string | null;
    description: string | null;
    og_title: string | null;
    og_description: string | null;
    og_image: string | null;
  } | null;
  comparison: {
    intro: string | null;
    disclosure_shown: boolean;
    items: ComparisonItemApiItem[];
  } | null;
}

// Tailwind's `sm` breakpoint, the same one the form header switches on.
const PHONE_QUERY = '(max-width: 639.98px)';

function subscribeToPhoneQuery(onChange: () => void): () => void {
  const mql = window.matchMedia(PHONE_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function PostFormPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isPhone = useSyncExternalStore(subscribeToPhoneQuery, () => window.matchMedia(PHONE_QUERY).matches);

  const { data: categories } = useBlogCategoryOptions();

  const { data: mediaLibrary } = useQuery({
    queryKey: ['media'],
    queryFn: async () => {
      const res = await fetchJson<{ data: any[] }>('/admin/media');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const { data: existingPost } = useQuery({
    queryKey: ['posts', id],
    queryFn: () => fetchJson<{ data: PostDetail }>(`/admin/posts/${id}`).then((res) => res.data),
    enabled: isEdit,
  });

  const { data: affiliateNetworksData } = useAffiliateNetworks();
  const affiliateNetworks = affiliateNetworksData ?? [];

  const { data: breedsData } = useBreeds();
  const breeds = breedsData ?? [];

  const { data: solutionsData } = useSolutions();
  const solutions = solutionsData ?? [];

  const { data: tagsData } = useBlogTags();
  const tags = tagsData ?? [];

  const { data: pickOptionsData, isSuccess: pickOptionsReady } = usePickOptions();
  const pickOptions = pickOptionsData ?? [];

  const { data: usersData } = useUsers();
  const users = usersData ?? [];

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<PostFormValues>({
    resolver: zodResolver(getPostFormSchema(t)),
    defaultValues: {
      title: '',
      slug: '',
      content: '',
      blog_category_id: '',
      status: 'draft',
      featured_media_id: null,
      featured_image_alt: '',
      author: '',
      type: 'article',
      published_at: '',
      breeds: [],
      solutions: [],
      tags: [],
      product_ids: [],
      seo: {
        title: '',
        keyphrase: '',
        description: '',
        og_title: '',
        og_description: '',
        og_image: null,
      },
      comparison_intro: '',
      disclosure_shown: true,
      comparison_items: [],
    },
  });

  const selectedType = useWatch({ control, name: 'type' });
  const selectedStatus = useWatch({ control, name: 'status' });
  const publishedAtValue = useWatch({ control, name: 'published_at' }) ?? '';
  // Cancelling a schedule (Scheduled -> Draft) also clears the time, as the server does, so no old time is left behind.
  useEffect(() => {
    if (selectedStatus === 'draft' && existingPost?.status === 'scheduled') setValue('published_at', '');
  }, [selectedStatus, existingPost?.status, setValue]);
  const selectedTags = useWatch({ control, name: 'tags' });
  const previewSlug = useWatch({ control, name: 'slug' }) ?? '';
  const featuredMediaId = useWatch({ control, name: 'featured_media_id' });
  const featuredImageUrl = featuredMediaId
    ? mediaLibrary?.find((media) => media.id === featuredMediaId)?.url ?? existingPost?.featured_image ?? null
    : existingPost?.featured_image ?? null;

  const [slugTouched, setSlugTouched] = useState(false);
  const [showCreateCategory, setShowCreateCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showCreateTag, setShowCreateTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [sourceMode, setSourceMode] = useState(false);
  const [sourceHtml, setSourceHtml] = useState('');

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      LinkWithStyle.configure({ openOnClick: false, autolink: true, defaultProtocol: 'https' }),
      Image.configure({ inline: false }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content: '',
    onUpdate: ({ editor }) => {
      setValue('content', editor.getHTML(), { shouldValidate: true });
    },
  });

  function handleToggleSource() {
    if (sourceMode) return;
    setSourceHtml(prettifyHtml(editor?.getHTML() ?? ''));
    setSourceMode(true);
  }

  function handleApplySource() {
    if (editor) {
      editor.commands.setContent(sourceHtml);
      setValue('content', sourceHtml, { shouldValidate: true });
    }
    setSourceMode(false);
  }

  useEffect(() => {
    if (existingPost && editor) {
      reset({
        title: existingPost.title,
        slug: existingPost.slug,
        content: existingPost.content,
        blog_category_id: existingPost.blog_category?.id ?? '',
        status: existingPost.status,
        featured_media_id: existingPost.featured_media_id,
        featured_image_alt: existingPost.featured_image_alt ?? '',
        author: existingPost.author ?? '',
        type: existingPost.type ?? 'article',
        // Stored in UTC, shown and edited in US Eastern Time.
        published_at: utcIsoToEasternInput(existingPost.published_at),
        breeds: existingPost.breeds?.map((b) => b.id) ?? [],
        solutions: existingPost.solutions?.map((s) => s.id) ?? [],
        tags: existingPost.tags?.map((t) => t.id) ?? [],
        product_ids: existingPost.product_ids ?? [],
        seo: {
          title: existingPost.seo?.title ?? '',
          keyphrase: existingPost.seo?.keyphrase ?? '',
          description: existingPost.seo?.description ?? '',
          og_title: existingPost.seo?.og_title ?? '',
          og_description: existingPost.seo?.og_description ?? '',
          og_image: existingPost.seo?.og_image ?? null,
        },
        comparison_intro: existingPost.comparison?.intro ?? '',
        disclosure_shown: existingPost.comparison?.disclosure_shown ?? true,
        comparison_items: (existingPost.comparison?.items ?? []).map((item) => ({
          product_name: item.product_name,
          image_url: item.image_url,
          image_alt: item.image_alt ?? '',
          retailer: item.retailer ?? '',
          highlight: item.highlight ?? undefined,
          in_stock: item.in_stock,
          // Kept exactly as stored: the form no longer edits it, and a save must not change it.
          price_display: item.price_display ?? '',
          price_cents: item.price_cents ?? undefined,
          rating: item.rating ?? undefined,
          affiliate_url: item.affiliate_url,
          pros: item.pros ?? [],
          cons: item.cons ?? [],
          in_house_match_url: item.in_house_match_url ?? '',
          metadata: {
            source_url: item.metadata?.source_url ?? '',
            checked_at: item.metadata?.checked_at ?? '',
          },
        })),
      });
      editor.commands.setContent(existingPost.content);
    }
  }, [existingPost, editor, reset]);

  // Default the author to the logged-in user on create (legacy Filament
  // behavior: author is a Select of user names defaulting to the current user).
  useEffect(() => {
    if (isEdit) return;
    let cancelled = false;
    fetchCurrentUser()
      .then((user) => {
        if (!cancelled && !getValues('author')) {
          setValue('author', user.name, { shouldDirty: false, shouldValidate: false });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isEdit, getValues, setValue]);

  const mutation = useMutation({
    mutationFn: (values: PostFormValues) => {
      const method = isEdit ? 'PUT' : 'POST';
      const url = isEdit ? `/admin/posts/${id}` : '/admin/posts';
      return fetchJson(url, { method, body: values });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      toast.success(isEdit ? t('posts.update_success', { defaultValue: 'Post updated successfully' }) : t('posts.create_success', { defaultValue: 'Post created successfully' }));
      navigate('/posts');
    },
    onError: (err: any) => {
      toast.error(err.message || t('common.error_occurred', { defaultValue: 'An error occurred' }));
    }
  });

  const previewMutation = usePostPreview();

  const deletePost = useDeletePost();
  const createCategory = useCreateCategory();
  const createTag = useCreateTag();

  function handlePreview() {
    if (id) previewMutation.mutate(id);
  }

  function handleDeletePost() {
    if (!id) return;
    if (window.confirm(t('posts.confirm_delete', { title: existingPost?.title ?? '' }))) {
      deletePost.mutate(id, { 
        onSuccess: () => {
          toast.success(t('posts.delete_success', { defaultValue: 'Post deleted successfully' }));
          navigate('/posts');
        },
        onError: (err: any) => {
          toast.error(err.message || t('common.error_occurred', { defaultValue: 'An error occurred' }));
        }
      });
    }
  }

  function handleTitleBlur() {
    if (isEdit || slugTouched) return;
    const title = getValues('title');
    if (title?.trim()) {
      setValue('slug', slugify(title), { shouldValidate: true });
    }
  }

  function handleCreateCategory() {
    const name = newCategoryName.trim();
    if (!name || createCategory.isPending) return;
    createCategory.mutate(name, {
      onSuccess: (category) => {
        // The API returns numeric ids; the Zod schema expects a string.
        setValue('blog_category_id', String(category.id), { shouldValidate: true });
        setNewCategoryName('');
        setShowCreateCategory(false);
        toast.success(t('posts.category_create_success', { defaultValue: 'Category created successfully' }));
      },
      onError: (err: any) => {
        toast.error(err.message || t('common.error_occurred', { defaultValue: 'An error occurred' }));
      }
    });
  }

  function handleCreateTag() {
    const name = newTagName.trim();
    if (!name || createTag.isPending) return;
    createTag.mutate(name, {
      onSuccess: (tag) => {
        const current = getValues('tags') ?? [];
        setValue('tags', [...current, String(tag.id)], { shouldValidate: true });
        setNewTagName('');
        setShowCreateTag(false);
        toast.success(t('posts.tag_create_success', { defaultValue: 'Tag created successfully' }));
      },
      onError: (err: any) => {
        toast.error(err.message || t('common.error_occurred', { defaultValue: 'An error occurred' }));
      }
    });
  }

  const authorNames = users.map((u) => u.name);
  const currentAuthor = existingPost?.author ?? '';
  const authorOptions = currentAuthor && !authorNames.includes(currentAuthor) ? [...authorNames, currentAuthor] : authorNames;

  function onSubmit(values: PostFormValues) {
    mutation.mutate({
      ...values,
      content: editor?.getHTML() ?? values.content,
      // datetime-local sends an empty string when untouched; the backend's
      // `nullable|date` rule rejects "" — send null instead. The time typed is Eastern; the server gets the UTC moment.
      published_at: easternInputToUtcIso(values.published_at),
      // Same "" vs null issue as published_at: metadata.source_url/checked_at
      // are optional, but an empty string still fails their `url`/date-format
      // rules, so an unset one is sent as undefined.
      comparison_items: values.comparison_items?.map((item) => ({
        ...item,
        metadata: {
          source_url: item.metadata?.source_url || undefined,
          checked_at: item.metadata?.checked_at || undefined,
        },
      })),
    });
  }

  // Phone layout: two equal buttons under the save button, tall enough for a label wrapped onto two lines.
  const secondRowClassName = 'max-sm:min-h-11 max-sm:flex-1 max-sm:basis-0 max-sm:px-2 max-sm:py-1 max-sm:text-center max-sm:leading-4 max-sm:[&>svg]:shrink-0';

  const previewButton = isEdit && (
    <Button
      key="preview"
      type="button"
      variant="secondary"
      className={secondRowClassName}
      disabled={previewMutation.isPending}
      onClick={handlePreview}
    >
      <EyeIcon className="h-4 w-4" />
      {previewMutation.isPending ? t('posts.form_button_preview_loading') : t('posts.form_button_preview')}
    </Button>
  );
  const deleteButton = isEdit && (
    <Button key="delete" type="button" variant="danger" className={secondRowClassName} onClick={handleDeletePost}>
      <TrashIcon className="h-4 w-4" />
      {t('posts.action_delete')}
    </Button>
  );
  const saveButton = (
    <Button key="save" type="submit" variant="primary" className={isEdit ? 'max-sm:min-h-11 max-sm:w-full max-sm:whitespace-nowrap' : undefined} disabled={isSubmitting}>
      {t(saveButtonLabelKey(selectedStatus, isSubmitting))}
    </Button>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between mb-6">
        <h1 className="text-lg font-bold text-ink">{isEdit ? t('posts.form_title_edit') : t('posts.form_title_new')}</h1>
        <div className={isEdit ? 'flex items-center gap-2 max-sm:w-full max-sm:flex-wrap max-sm:items-stretch max-sm:gap-2.5' : 'flex items-center gap-2'}>
          {/* One set of buttons, reordered on phones so that focus order matches what is on screen. */}
          {isPhone ? [saveButton, previewButton, deleteButton] : [previewButton, deleteButton, saveButton]}
        </div>
      </div>

      {mutation.isError && (
        <p className="text-xs text-red-600 mb-4">{(mutation.error as Error).message}</p>
      )}
      {previewMutation.isError && (
        <p className="text-xs text-red-600 mb-4">{t('posts.preview_error')}</p>
      )}

        <div className="flex flex-col lg:flex-row gap-6 items-start">
          <div className="w-full lg:w-2/3 space-y-6">
          <Card className="space-y-4 p-5">
            <h3 className="text-lg font-semibold text-slate-800">{t('posts.section_content')}</h3>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_title')}</label>
              <Input {...register('title')} onBlur={handleTitleBlur} />
              {errors.title && <p className="text-xs text-red-600 mt-1">{errors.title.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_slug')}</label>
              <Input
                {...register('slug')}
                onFocus={() => setSlugTouched(true)}
                placeholder="my-post-slug"
              />
              {errors.slug && <p className="text-xs text-red-600 mt-1">{errors.slug.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_content')}</label>
              {sourceMode ? (
                <div className="border border-gray-300 rounded-lg overflow-hidden">
                  <div className="flex items-center justify-between bg-gray-50 px-3 py-2">
                    <span className="text-xs font-semibold text-gray-500">{t('posts.source_title')}</span>
                    <div className="flex gap-2">
                      <Button type="button" variant="primary" onClick={handleApplySource}>
                        {t('posts.source_apply')}
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setSourceMode(false)}>
                        {t('posts.source_cancel')}
                      </Button>
                    </div>
                  </div>
                  <textarea
                    value={sourceHtml}
                    onChange={(e) => setSourceHtml(e.target.value)}
                    className="h-64 w-full p-3 font-mono text-xs text-ink"
                    spellCheck={false}
                  />
                </div>
              ) : (
                <div className="border border-gray-300 rounded-lg overflow-hidden">
                  {editor && <TipTapToolbar editor={editor} onToggleSource={handleToggleSource} mediaContext="blog" />}
                  <div className="p-3 min-h-[220px]">
                    <EditorContent editor={editor} />
                  </div>
                </div>
              )}
              {errors.content && <p className="text-xs text-red-600 mt-1">{errors.content.message}</p>}
            </div>
          </Card>

          {selectedType === 'comparison' && (
            <ComparisonDetailsSection control={control} register={register} affiliateNetworks={affiliateNetworks} errors={errors} />
          )}

          <SeoSettingsSection control={control as any} register={register as any} setValue={setValue as any} getValues={getValues as any} mediaContext="blog" contentType="blog" googlePreviewImage={featuredImageUrl} googlePreviewPath={`blog/${previewSlug.trim() || 'post'}`} />
        </div>

        <div className="w-full lg:w-1/3 space-y-6">
          <PostChecklistCard control={control as any} hasFeaturedImage={Boolean(featuredImageUrl)} />
          <Card className="space-y-4 p-5">
            <h3 className="text-lg font-semibold text-slate-800">{t('posts.section_settings')}</h3>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_category')}</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <select
                    {...register('blog_category_id')}
                    className="appearance-none w-full px-3 py-2 pr-8 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white hover:bg-slate-50 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors cursor-pointer shadow-sm"
                  >
                    <option value="">{t('posts.form_label_category_placeholder')}</option>
                    {categories?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
                    </svg>
                  </div>
                </div>
                <button
                  type="button"
                  title={t('posts.create_category')}
                  onClick={() => setShowCreateCategory((v) => !v)}
                  className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-2.5 text-gray-500 hover:bg-gray-50 hover:text-primary"
                >
                  <PlusIcon />
                </button>
              </div>
              {showCreateCategory && (
                <div className="mt-2 flex gap-2">
                  <Input
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder={t('posts.create_category_name')}
                  />
                  <Button type="button" variant="secondary" disabled={createCategory.isPending} onClick={handleCreateCategory}>
                    {createCategory.isPending ? t('posts.form_button_saving') : t('posts.create_category_add')}
                  </Button>
                </div>
              )}
              {createCategory.isError && <p className="text-xs text-red-600 mt-1">{t('posts.create_category_error')}</p>}
              {errors.blog_category_id && <p className="text-xs text-red-600 mt-1">{errors.blog_category_id.message}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_type')}</label>
              <div className="relative">
                <select {...register('type')} className="appearance-none w-full px-3 py-2 pr-8 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white hover:bg-slate-50 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors cursor-pointer shadow-sm">
                  <option value="article">{t('posts.type.article')}</option>
                  <option value="guide">{t('posts.type.guide')}</option>
                  <option value="comparison">{t('posts.type.comparison')}</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
                  </svg>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_author')}</label>
              <div className="relative">
                <select {...register('author')} className="appearance-none w-full px-3 py-2 pr-8 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white hover:bg-slate-50 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors cursor-pointer shadow-sm">
                  {authorOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
                  </svg>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_breeds')}</label>
              <Controller
                name="breeds"
                control={control}
                render={({ field }) => (
                  <select
                    multiple
                    value={field.value}
                    onChange={(e) => field.onChange(Array.from(e.target.selectedOptions).map((o) => o.value))}
                    size={Math.min(breeds.length + 1, 6)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm"
                  >
                    {breeds.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_solutions')}</label>
              <Controller
                name="solutions"
                control={control}
                render={({ field }) => (
                  <select
                    multiple
                    value={field.value}
                    onChange={(e) => field.onChange(Array.from(e.target.selectedOptions).map((o) => o.value))}
                    size={Math.min(solutions.length + 1, 6)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm"
                  >
                    {solutions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_tags')}</label>
              <div className="flex gap-2">
                <Controller
                  name="tags"
                  control={control}
                  render={({ field }) => (
                    <select
                      multiple
                      value={field.value}
                      onChange={(e) => field.onChange(Array.from(e.target.selectedOptions).map((o) => o.value))}
                      size={Math.min(tags.length + 1, 6)}
                      className="flex-1 px-3 py-2 rounded-lg border border-gray-300 text-sm"
                    >
                      {tags.map((tag) => (
                        <option key={tag.id} value={tag.id}>
                          {tag.name}
                        </option>
                      ))}
                    </select>
                  )}
                />
                <button
                  type="button"
                  title={t('posts.create_tag')}
                  onClick={() => setShowCreateTag((v) => !v)}
                  className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-2.5 text-gray-500 hover:bg-gray-50 hover:text-primary"
                >
                  <PlusIcon />
                </button>
              </div>
              {selectedTags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedTags.map((tagId) => {
                    const tag = tags.find((t) => String(t.id) === String(tagId));
                    if (!tag) return null;
                    return (
                      <span
                        key={tagId}
                        className="flex items-center gap-1 rounded bg-gray-100 px-2 py-0.5 text-sm text-ink"
                      >
                        {tag.name}
                        <button
                          type="button"
                          onClick={() => setValue('tags', selectedTags.filter((id) => id !== tagId), { shouldValidate: true })}
                          className="text-gray-400 hover:text-red-600"
                          aria-label={`Remove ${tag.name}`}
                        >
                          <MinusIcon className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
              {showCreateTag && (
                <div className="mt-2 flex gap-2">
                  <Input
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder={t('posts.create_tag_name')}
                  />
                  <Button type="button" variant="secondary" disabled={createTag.isPending} onClick={handleCreateTag}>
                    {createTag.isPending ? t('posts.form_button_saving') : t('posts.create_category_add')}
                  </Button>
                </div>
              )}
              {createTag.isError && <p className="text-xs text-red-600 mt-1">{t('posts.create_tag_error')}</p>}
            </div>

            <Controller
              name="product_ids"
              control={control}
              render={({ field }) => (
                <RelatedProductsField options={pickOptions} value={field.value ?? []} onChange={field.onChange} ready={pickOptionsReady} />
              )}
            />

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">{t('posts.form_label_featured_image')}</label>
              <Controller
                name="featured_media_id"
                control={control}
                render={({ field }) => {
                  const mediaUrl = field.value && mediaLibrary
                    ? mediaLibrary.find(m => m.id === field.value)?.url ?? existingPost?.featured_image
                    : existingPost?.featured_image;

                  return (
                    <MediaPicker
                      context="blog"
                      value={field.value ? { id: field.value, url: mediaUrl ?? '' } : null}
                      onChange={(media) => field.onChange(media?.id ?? null)}
                    />
                  );
                }}
              />
              <div className="mt-3">
                <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_featured_image_alt')}</label>
                <Input {...register('featured_image_alt')} maxLength={255} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_status')}</label>
              <div className="relative">
                <select {...register('status')} className="appearance-none w-full px-3 py-2 pr-8 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white hover:bg-slate-50 focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-colors cursor-pointer shadow-sm">
                  <option value="draft">{t('posts.status_draft')}</option>
                  <option value="scheduled">{t('posts.status_scheduled')}</option>
                  <option value="published">{t('posts.status_published')}</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-400">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 9l4-4 4 4m0 6l-4 4-4-4" />
                  </svg>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">{t('posts.form_label_published_at')}</label>
              <input
                type="datetime-local"
                {...register('published_at')}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm"
              />
              {easternReadout(publishedAtValue) && <p className="mt-1 text-xs font-medium text-slate-700" data-testid="published-at-readout">{t('posts.form_readout_published_at', { time: easternReadout(publishedAtValue) })}</p>}
              {selectedStatus === 'scheduled' && <p className="mt-1 text-xs text-slate-500">{t('posts.form_hint_scheduled')}</p>}
              {errors.published_at?.message && <p className="mt-1 text-xs text-red-600">{String(errors.published_at.message)}</p>}
            </div>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
