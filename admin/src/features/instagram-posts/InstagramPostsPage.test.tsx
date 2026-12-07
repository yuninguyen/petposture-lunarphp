import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, fetchJson: vi.fn(), fetchApi: vi.fn() };
});

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/features/pinterest-pins/clipboard', () => ({ copyToClipboard: vi.fn() }));

import toast from 'react-hot-toast';
import { fetchJson } from '@/lib/api';
import { copyToClipboard } from '@/features/pinterest-pins/clipboard';
import { InstagramPostsPage } from './InstagramPostsPage';
import type { InstagramImage, InstagramPost } from './api';

const image = (id: number): InstagramImage => ({
  id,
  sort_order: id,
  width: 1080,
  height: 1440,
  alt_text: null,
  url: `https://api.test/img/${id}`,
  thumb_url: `https://api.test/img/${id}/thumb`,
});

const base: InstagramPost = {
  id: 1,
  title: 'Slow feeders',
  caption: 'Line one\n\nLine two #frenchie',
  blog_post_id: 5,
  post: { id: 5, title: 'Tilted Bowl vs Slow Feeder', slug: 'tilted-bowl-vs-slow-feeder' },
  status: 'ready',
  post_type: 'carousel',
  scheduled_date: '2026-12-09',
  published_at: null,
  published_at_local: null,
  posted_label: null,
  permalink: null,
  image_count: 6,
  images: [1, 2, 3, 4, 5, 6].map(image),
  created_at: null,
  updated_at: null,
  deleted_at: null,
};

const posted: InstagramPost = {
  ...base,
  id: 2,
  title: 'Article 4',
  status: 'posted',
  scheduled_date: '2026-12-06',
  published_at: '2026-12-06T00:15:00.000000Z',
  published_at_local: '2026-12-05T19:15',
  posted_label: '5 Dec 2026, 19:15',
  permalink: 'https://www.instagram.com/p/Dgli2lADofL/',
  image_count: 1,
  images: [image(9)],
};

const draft: InstagramPost = { ...base, id: 3, title: 'A draft', status: 'draft', scheduled_date: null, post: null, blog_post_id: null, caption: null, image_count: 0, images: [] };
const failed: InstagramPost = { ...base, id: 4, title: 'A failed one', status: 'failed' };

const options = { posts: [{ id: 5, title: 'Tilted Bowl vs Slow Feeder', slug: 'tilted-bowl-vs-slow-feeder' }] };

const connected = { connected: true, source: 'admin', account_id: '17841433652650312', username: 'petposture', connected_at: null };

function mockApi(posts: InstagramPost[], connection: Record<string, unknown> = connected) {
  vi.mocked(fetchJson).mockImplementation(async (endpoint: string) => {
    if (endpoint.includes('/instagram/connection')) return { data: connection };
    if (endpoint.includes('/options')) return { data: options };
    return { data: posts };
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <InstagramPostsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const rowOf = (title: string) => screen.getByText(title).closest('tr') as HTMLElement;
const labels = (row: HTMLElement) => within(row).queryAllByRole('button').map((button) => button.getAttribute('aria-label'));

describe('InstagramPostsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the heading, subtitle, info card and the six columns in order', async () => {
    mockApi([base]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Instagram Posts' })).toBeInTheDocument();
    expect(screen.getByText('Prepare carousels here, then download the images and copy the caption to post them on Instagram by hand.')).toBeInTheDocument();
    expect(screen.getByText('Instagram posting')).toBeInTheDocument();
    expect(screen.getByText(/^Publish to Instagram from here with one click/)).toBeInTheDocument();

    const headers = await screen.findAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual(['Images', 'Caption', 'Post', 'Status', 'Scheduled', 'Actions']);
  });

  it('prefixes the filter options with Status: and Post:', async () => {
    mockApi([base]);
    renderPage();

    await screen.findByText('Slow feeders');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Post: Tilted Bowl vs Slow Feeder' })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: 'Status: All statuses' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Status: Draft' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Post: All posts' })).toBeInTheDocument();
  });

  it('shows 4 thumbnails, a +N chip for the rest, and the image count line', async () => {
    mockApi([base, posted]);
    renderPage();
    await screen.findByText('Slow feeders');

    const ready = rowOf('Slow feeders');
    expect(ready.querySelectorAll('img')).toHaveLength(4);
    expect(within(ready).getByText('+2')).toBeInTheDocument();
    expect(within(ready).getByText('6 images · 3:4')).toBeInTheDocument();
    expect(within(rowOf('Article 4')).getByText('1 image · 3:4')).toBeInTheDocument();
    expect(ready.querySelectorAll('img')[0]).toHaveAttribute('loading', 'lazy');
  });

  it('shows a Posted row with its real posted time and the five actions', async () => {
    mockApi([posted]);
    renderPage();
    await screen.findByText('Article 4');

    const row = rowOf('Article 4');
    expect(within(row).getByText('Posted')).toBeInTheDocument();
    expect(within(row).getByText('Posted 5 Dec 2026, 19:15')).toBeInTheDocument();
    expect(within(row).getByText('2026-12-06')).toBeInTheDocument();
    expect(labels(row)).toEqual(['Download images (.zip)', 'Copy caption', 'Edit post', 'Delete post']);

    const open = within(row).getByRole('link', { name: 'Open on Instagram' });
    expect(open).toHaveAttribute('href', 'https://www.instagram.com/p/Dgli2lADofL/');
    expect(open).toHaveAttribute('target', '_blank');
  });

  it('gives a Ready row the publish button and the mark-as-posted tick', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');

    const row = rowOf('Slow feeders');
    expect(labels(row)).toEqual(['Download images (.zip)', 'Copy caption', 'Publish to Instagram', 'Mark as posted', 'Edit post', 'Delete post']);
  });

  it('gives a Draft row the mark-as-ready arrow, disables Download without images, and shows a dash for no post or date', async () => {
    mockApi([draft]);
    renderPage();
    await screen.findByText('A draft');

    const row = rowOf('A draft');
    expect(labels(row)).toEqual(['Download images (.zip)', 'Copy caption', 'Mark as ready', 'Edit post', 'Delete post']);
    expect(within(row).getByRole('button', { name: 'Download images (.zip)' })).toBeDisabled();
    expect(within(row).getAllByText('—')).toHaveLength(2);
  });

  it('offers only Edit and Delete for a post in a system state', async () => {
    mockApi([failed]);
    renderPage();
    await screen.findByText('A failed one');

    expect(labels(rowOf('A failed one'))).toEqual(['Edit post', 'Delete post']);
  });

  it('copies the full caption with its line breaks', async () => {
    mockApi([base]);
    vi.mocked(copyToClipboard).mockResolvedValue(true);
    renderPage();
    await screen.findByText('Slow feeders');

    fireEvent.click(within(rowOf('Slow feeders')).getByRole('button', { name: 'Copy caption' }));

    await waitFor(() => expect(copyToClipboard).toHaveBeenCalledWith('Line one\n\nLine two #frenchie'));
    expect(toast.success).toHaveBeenCalled();
  });

  it('says so when the clipboard is not available', async () => {
    mockApi([base]);
    vi.mocked(copyToClipboard).mockResolvedValue(false);
    renderPage();
    await screen.findByText('Slow feeders');

    fireEvent.click(within(rowOf('Slow feeders')).getByRole('button', { name: 'Copy caption' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('clipboard')));
  });

  it('shows the empty states without fake rows', async () => {
    mockApi([]);
    renderPage();

    expect(await screen.findByText('No Instagram posts yet')).toBeInTheDocument();
    expect(screen.queryAllByRole('row')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ready' } });
    expect(await screen.findByText('No posts match these filters.')).toBeInTheDocument();
  });

  it('opens the New post modal with the fields in order, No post first, and no maxlength on title or caption', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');

    fireEvent.click(screen.getByRole('button', { name: /New post/ }));

    const dialog = await screen.findByRole('dialog', { name: 'New post' });
    const labelTexts = within(dialog).getAllByText((_, element) => element?.tagName === 'LABEL' || element?.tagName === 'P' && element.className.includes('font-medium')).map((element) => element.textContent);
    expect(labelTexts.slice(0, 8)).toEqual([
      'Images',
      'Blog post',
      'Title (internal, shown in the list)',
      'Caption',
      'Instagram permalink',
      'Scheduled date',
      'Posted at (America/New_York)',
      'Status',
    ]);

    const select = within(dialog).getByLabelText('Blog post') as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));
    expect(select.options[0].textContent).toBe('No post');
    expect(select.value).toBe('');
    expect((within(dialog).getByLabelText('Status') as HTMLSelectElement).value).toBe('draft');
    expect(within(dialog).getByLabelText('Title (internal, shown in the list)')).not.toHaveAttribute('maxlength');
    expect(within(dialog).getByLabelText('Caption')).not.toHaveAttribute('maxlength');
    expect(within(dialog).getByText('No images yet — 3:4 · 1080 × 1440')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '+ Add images' })).toBeInTheDocument();
    expect(within(dialog).queryByText(/destination/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/board/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Failed' })).not.toBeInTheDocument();
  });

  it('puts No post last in the Edit modal, with the linked post selected, and prefills the New York posted time', async () => {
    mockApi([posted]);
    renderPage();
    await screen.findByText('Article 4');

    fireEvent.click(within(rowOf('Article 4')).getByRole('button', { name: 'Edit post' }));

    const dialog = await screen.findByRole('dialog', { name: 'Edit post' });
    const select = within(dialog).getByLabelText('Blog post') as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));
    expect(select.options[0].textContent).toBe('Tilted Bowl vs Slow Feeder');
    expect(select.options[1].textContent).toBe('No post');
    expect(select.value).toBe('5');
    expect(within(dialog).getByLabelText('Posted at (America/New_York)')).toHaveValue('2026-12-05T19:15');
  });

  it('counts the caption by code point and shows the hashtag count live', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');
    fireEvent.click(screen.getByRole('button', { name: /New post/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New post' });

    fireEvent.change(within(dialog).getByLabelText('Caption'), { target: { value: '🐾 #a #b' } });

    expect(within(dialog).getByText('7 / 2,200 · 2 hashtags (max 5)')).toBeInTheDocument();
  });

  it('refuses a sixth hashtag before sending anything', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');
    fireEvent.click(screen.getByRole('button', { name: /New post/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New post' });

    fireEvent.change(within(dialog).getByLabelText('Title (internal, shown in the list)'), { target: { value: 'T' } });
    fireEvent.change(within(dialog).getByLabelText('Caption'), { target: { value: '#a #b #c #d #e #f' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save post' }));

    expect(await within(dialog).findByText(/too many hashtags/i)).toBeInTheDocument();
    expect(vi.mocked(fetchJson).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('asks for confirmation before moving a Posted post back to Ready', async () => {
    mockApi([posted]);
    renderPage();
    await screen.findByText('Article 4');
    fireEvent.click(within(rowOf('Article 4')).getByRole('button', { name: 'Edit post' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit post' });

    fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'ready' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save post' }));

    expect(await screen.findByText('Change a Posted post?')).toBeInTheDocument();
    expect(vi.mocked(fetchJson).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('opens the Mark as posted dialog with the time prefilled and both fields required', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');

    fireEvent.click(within(rowOf('Slow feeders')).getByRole('button', { name: 'Mark as posted' }));

    const dialog = await screen.findByRole('dialog', { name: 'Mark as posted' });
    expect((within(dialog).getByLabelText(/Posted at \(America\/New_York\)/) as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(within(dialog).getByPlaceholderText('https://www.instagram.com/p/…')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as posted' }));
    expect(await within(dialog).findByText('Instagram permalink is required.')).toBeInTheDocument();
  });

  it('warns before deleting a Posted post', async () => {
    mockApi([posted]);
    renderPage();
    await screen.findByText('Article 4');

    fireEvent.click(within(rowOf('Article 4')).getByRole('button', { name: 'Delete post' }));

    expect(await screen.findByText(/already on Instagram/i)).toBeInTheDocument();
  });

  it('shows the caption and image count before publishing, and posts only after the owner confirms', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');

    fireEvent.click(within(rowOf('Slow feeders')).getByRole('button', { name: 'Publish to Instagram' }));

    const dialog = await screen.findByRole('dialog', { name: 'Publish to Instagram' });
    expect(within(dialog).getByText(/6 images/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Line one/)).toBeInTheDocument();
    expect(vi.mocked(fetchJson).mock.calls.some(([endpoint]) => String(endpoint).includes('/publish'))).toBe(false);

    vi.mocked(fetchJson).mockImplementation(async (endpoint: string) => {
      if (endpoint.includes('/publish')) return { data: { ...base, status: 'posted' } };
      if (endpoint.includes('/options')) return { data: options };
      return { data: [base] };
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish now' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('The post was published to Instagram.'));
    expect(vi.mocked(fetchJson)).toHaveBeenCalledWith('/admin/instagram-posts/1/publish', { method: 'POST', body: {} });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Publish to Instagram' })).not.toBeInTheDocument());
  });

  it('keeps the dialog open with the reason when Instagram refuses, and offers no retry', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');
    fireEvent.click(within(rowOf('Slow feeders')).getByRole('button', { name: 'Publish to Instagram' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish to Instagram' });

    vi.mocked(fetchJson).mockImplementation(async (endpoint: string) => {
      if (endpoint.includes('/publish')) {
        throw Object.assign(new Error('x'), { status: 422, data: { message: 'Instagram did not accept the post, and nothing was published. The image could not be fetched.', needs_confirmation: false } });
      }
      return { data: endpoint.includes('/options') ? options : [base] };
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish now' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The image could not be fetched.');
    expect(within(dialog).getByRole('button', { name: 'Publish now' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
  });

  it('asks the owner to check Instagram first when an attempt may have gone out, and retries only with confirmation', async () => {
    mockApi([base]);
    renderPage();
    await screen.findByText('Slow feeders');
    fireEvent.click(within(rowOf('Slow feeders')).getByRole('button', { name: 'Publish to Instagram' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish to Instagram' });

    vi.mocked(fetchJson).mockImplementation(async (endpoint: string) => {
      if (endpoint.includes('/publish')) {
        throw Object.assign(new Error('x'), { status: 422, data: { message: 'The answer from Instagram was lost.', needs_confirmation: true } });
      }
      return { data: endpoint.includes('/options') ? options : [base] };
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish now' }));

    expect(await within(dialog).findByText(/Open the PetPosture Instagram profile first/)).toBeInTheDocument();
    const retry = within(dialog).getByRole('button', { name: 'I checked: it is not on Instagram, try again' });

    vi.mocked(fetchJson).mockImplementation(async (endpoint: string) => {
      if (endpoint.includes('/publish')) return { data: { ...base, status: 'posted' } };
      return { data: endpoint.includes('/options') ? options : [base] };
    });
    fireEvent.click(retry);

    await waitFor(() => expect(vi.mocked(fetchJson)).toHaveBeenCalledWith('/admin/instagram-posts/1/publish', { method: 'POST', body: { confirm_not_posted: true } }));
  });

  it('offers no publish button on Draft, Posted or system-state rows', async () => {
    mockApi([draft, posted, failed]);
    renderPage();
    await screen.findByText('A draft');

    for (const title of ['A draft', 'Article 4', 'A failed one']) {
      expect(within(rowOf(title)).queryByRole('button', { name: 'Publish to Instagram' })).not.toBeInTheDocument();
    }
  });
});

describe('Instagram connection panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows who Instagram is connected as, with check and disconnect', async () => {
    mockApi([base]);
    renderPage();

    expect(await screen.findByText('Connected as @petposture')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check connection' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
  });

  it('says so when the connection comes from the server settings', async () => {
    mockApi([base], { ...connected, source: 'env' });
    renderPage();

    expect(await screen.findByText(/Connected through the server/)).toBeInTheDocument();
  });

  it('asks before disconnecting, then disconnects', async () => {
    mockApi([base]);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(screen.getByText(/Publishing stops until you connect again/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, disconnect' }));

    await waitFor(() => expect(fetchJson).toHaveBeenCalledWith('/admin/instagram/connection', { method: 'DELETE' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Instagram is disconnected.'));
  });

  it('checks the connection without sending any token', async () => {
    mockApi([base]);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Check connection' }));

    await waitFor(() => expect(fetchJson).toHaveBeenCalledWith('/admin/instagram/connection/check', { method: 'POST' }));
  });

  it('asks for the account id and token when not connected, and connects', async () => {
    mockApi([base], { connected: false, source: null, account_id: null, username: null, connected_at: null });
    renderPage();

    expect(await screen.findByText(/Not connected/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Instagram account id'), { target: { value: '17841433652650312' } });
    fireEvent.change(screen.getByLabelText('Access token'), { target: { value: 'EAAtesttokenvalue1234567890abcdef' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    await waitFor(() => expect(fetchJson).toHaveBeenCalledWith('/admin/instagram/connection', {
      method: 'PUT',
      body: { account_id: '17841433652650312', access_token: 'EAAtesttokenvalue1234567890abcdef' },
    }));
  });

  it('keeps Connect disabled until both fields are filled', async () => {
    mockApi([base], { connected: false, source: null, account_id: null, username: null, connected_at: null });
    renderPage();

    const button = await screen.findByRole('button', { name: 'Connect' });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Instagram account id'), { target: { value: '17841433652650312' } });
    expect(button).toBeDisabled();
  });

  it('shows Instagram’s refusal and keeps the form', async () => {
    vi.mocked(fetchJson).mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (endpoint.includes('/instagram/connection') && init?.method === 'PUT') {
        throw Object.assign(new Error('Instagram refused these details: Invalid OAuth access token.'), { status: 422, data: {} });
      }
      if (endpoint.includes('/instagram/connection')) return { data: { connected: false, source: null, account_id: null, username: null, connected_at: null } };
      if (endpoint.includes('/options')) return { data: options };
      return { data: [base] };
    });
    renderPage();

    fireEvent.change(await screen.findByLabelText('Instagram account id'), { target: { value: '17841433652650312' } });
    fireEvent.change(screen.getByLabelText('Access token'), { target: { value: 'EAAtesttokenvalue1234567890abcdef' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Instagram refused these details');
    expect(screen.getByLabelText('Access token')).toHaveValue('EAAtesttokenvalue1234567890abcdef');
  });
});
