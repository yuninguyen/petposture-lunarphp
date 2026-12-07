import { fetchApi, fetchJson } from '@/lib/api';

export type InstagramStatus = 'draft' | 'ready' | 'publishing' | 'posted' | 'failed';
/** What a person can choose; publishing and failed are set by the system (Phase 2). */
export type InstagramSettableStatus = 'draft' | 'ready' | 'posted';

export interface InstagramImage {
  id: number;
  sort_order: number;
  width: number;
  height: number;
  alt_text: string | null;
  url: string;
  thumb_url: string;
}

export interface InstagramPost {
  id: number;
  title: string;
  caption: string | null;
  blog_post_id: number | null;
  post: { id: number; title: string; slug: string } | null;
  status: InstagramStatus;
  post_type: string;
  /** YYYY-MM-DD in America/New_York. */
  scheduled_date: string | null;
  published_at: string | null;
  /** The posted time as New York wall-clock time, ready for a datetime-local input. */
  published_at_local: string | null;
  /** e.g. "5 Dec 2026, 19:15" (America/New_York). */
  posted_label: string | null;
  permalink: string | null;
  image_count: number;
  images: InstagramImage[];
  created_at: string | null;
  updated_at: string | null;
  deleted_at: string | null;
}

export interface InstagramFilters {
  status: '' | InstagramStatus;
  postId: '' | number;
}

export interface InstagramOptions {
  posts: { id: number; title: string; slug: string }[];
}

/** One slide in the order the form shows: an existing image to keep, or a new file to upload. */
export type SlideInput = { id: number } | { file: File };

export interface InstagramPostPayload {
  title: string;
  caption: string;
  blogPostId: string;
  status: InstagramSettableStatus;
  permalink: string;
  scheduledDate: string;
  publishedAt: string;
  slides: SlideInput[];
  confirmPostedChange: boolean;
}

export const instagramPostsKey = ['instagram-posts'] as const;
export const instagramPostOptionsKey = ['instagram-posts', 'options'] as const;

export async function fetchInstagramPosts(filters: InstagramFilters): Promise<{ data: InstagramPost[] }> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.postId !== '') params.set('post_id', String(filters.postId));
  const query = params.toString();

  return fetchJson<{ data: InstagramPost[] }>(`/admin/instagram-posts${query ? `?${query}` : ''}`);
}

export async function fetchInstagramOptions(): Promise<InstagramOptions> {
  const response = await fetchJson<{ data: InstagramOptions }>('/admin/instagram-posts/options');

  return response.data;
}

/**
 * Builds the multipart body. Files only travel on save (never on select). `slides` is the ordered list: each entry
 * is an existing image id or a new file. PHP only reads files from POST, so an update is a POST with _method=PUT.
 */
export function buildInstagramFormData(payload: InstagramPostPayload, isUpdate: boolean): FormData {
  const form = new FormData();

  if (isUpdate) form.append('_method', 'PUT');

  form.append('title', payload.title);
  form.append('caption', payload.caption);
  form.append('blog_post_id', payload.blogPostId);
  form.append('status', payload.status);
  form.append('permalink', payload.permalink);
  form.append('scheduled_date', payload.scheduledDate);
  form.append('published_at', payload.publishedAt);
  // A list with no slides sends nothing, so say that the list was sent (and is empty on purpose).
  form.append('slides_sent', '1');
  if (payload.confirmPostedChange) form.append('confirm_posted_change', '1');

  payload.slides.forEach((slide, index) => {
    if ('file' in slide) form.append(`slides[${index}][file]`, slide.file);
    else form.append(`slides[${index}][id]`, String(slide.id));
  });

  return form;
}

export async function saveInstagramPost(id: number | null, payload: InstagramPostPayload): Promise<InstagramPost> {
  const response = await fetchJson<{ data: InstagramPost }>(id ? `/admin/instagram-posts/${id}` : '/admin/instagram-posts', {
    method: 'POST',
    body: buildInstagramFormData(payload, id !== null),
  });

  return response.data;
}

export async function markInstagramPostReady(id: number): Promise<InstagramPost> {
  const response = await fetchJson<{ data: InstagramPost }>(`/admin/instagram-posts/${id}/mark-ready`, { method: 'POST' });

  return response.data;
}

export async function markInstagramPostPosted(id: number, input: { permalink: string; published_at: string }): Promise<InstagramPost> {
  const response = await fetchJson<{ data: InstagramPost }>(`/admin/instagram-posts/${id}/mark-posted`, { method: 'POST', body: input });

  return response.data;
}

/** Publishes a Ready post through the Instagram API. A 422 carries `message` and `needs_confirmation`. */
export async function publishInstagramPost(id: number, confirmNotPosted = false): Promise<InstagramPost> {
  const response = await fetchJson<{ data: InstagramPost }>(`/admin/instagram-posts/${id}/publish`, {
    method: 'POST',
    body: confirmNotPosted ? { confirm_not_posted: true } : {},
  });

  return response.data;
}

export const instagramConnectionKey = ['instagram-connection'] as const;

/** What the connection screen shows. The access token is never part of it. */
export interface InstagramConnection {
  connected: boolean;
  /** `admin`: saved here. `env`: set on the server. `null`: not connected. */
  source: 'admin' | 'env' | null;
  account_id: string | null;
  username: string | null;
  connected_at: string | null;
  checked_username?: string | null;
}

export async function fetchInstagramConnection(): Promise<InstagramConnection> {
  return (await fetchJson<{ data: InstagramConnection }>('/admin/instagram/connection')).data;
}

/** Instagram is asked first; the details are only saved when it accepts them. A 422 carries `message`. */
export async function connectInstagram(accountId: string, accessToken: string): Promise<InstagramConnection> {
  return (await fetchJson<{ data: InstagramConnection }>('/admin/instagram/connection', {
    method: 'PUT',
    body: { account_id: accountId, access_token: accessToken },
  })).data;
}

export async function checkInstagramConnection(): Promise<InstagramConnection> {
  return (await fetchJson<{ data: InstagramConnection }>('/admin/instagram/connection/check', { method: 'POST' })).data;
}

export async function disconnectInstagram(): Promise<InstagramConnection> {
  return (await fetchJson<{ data: InstagramConnection }>('/admin/instagram/connection', { method: 'DELETE' })).data;
}

export async function deleteInstagramPost(id: number): Promise<void> {
  await fetchJson(`/admin/instagram-posts/${id}`, { method: 'DELETE' });
}

/** Downloads all the post's images as one ZIP (01.jpg, 02.jpg, … in slide order). */
export async function downloadInstagramZip(post: Pick<InstagramPost, 'id'>): Promise<void> {
  const response = await fetchApi(`/admin/instagram-posts/${post.id}/download`);

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? 'The ZIP could not be created.');
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `instagram-post-${post.id}.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
