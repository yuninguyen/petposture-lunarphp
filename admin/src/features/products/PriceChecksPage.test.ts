import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const rows = [
  { product_id: 1, merchant_id: null, product_name: 'First', status: 'published', store_name: 'Chewy', store_url: 'https://www.chewy.com/first', price: '49.90', price_checked_date: '2026-12-05', out_of_stock_date: null },
  { product_id: 2, merchant_id: 7, product_name: 'Second', status: 'draft', store_name: 'PetSmart', store_url: 'https://www.petsmart.com/second', price: '40.99', price_checked_date: null, out_of_stock_date: null },
  { product_id: 3, merchant_id: 8, product_name: 'Third', status: 'published', store_name: 'PetSmart', store_url: 'https://www.petsmart.com/third', price: null, price_checked_date: null, out_of_stock_date: '2026-12-02' },
];

const mocks = vi.hoisted(() => ({
  mark: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) => (options?.count !== undefined ? `${key} (${options.count})` : key),
  }),
}));
vi.mock('react-router-dom', () => ({
  Link: ({ to, className, children }: { to: string; className?: string; children: unknown }) => createElement('a', { href: to, className }, children as never),
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));
vi.mock('./api', () => ({
  usePriceChecks: () => ({ data: rows, isLoading: false }),
  useMarkPriceChecked: () => ({ mutateAsync: mocks.mark, isPending: false }),
}));

import { PriceChecksPage, isPriceCheckStale } from './PriceChecksPage';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderPage() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(createElement(PriceChecksPage)));
  return { host, root };
}

function rowCheckboxes(host: HTMLElement): HTMLInputElement[] {
  return Array.from(host.querySelectorAll('tbody input[type="checkbox"]')) as HTMLInputElement[];
}

function markButton(host: HTMLElement): HTMLButtonElement {
  return Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.startsWith('products.price_checks.mark_button'))!;
}

function outOfStockButton(host: HTMLElement): HTMLButtonElement {
  return Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.startsWith('products.price_checks.out_of_stock_button'))!;
}

describe('isPriceCheckStale', () => {
  const now = new Date('2026-12-06T10:00:00Z');

  it('treats a missing date as stale', () => {
    expect(isPriceCheckStale(null, now)).toBe(true);
  });

  it('is not stale up to seven days old, and stale after that', () => {
    expect(isPriceCheckStale('2026-11-29', now)).toBe(false);
    expect(isPriceCheckStale('2026-11-28', now)).toBe(true);
  });
});

describe('PriceChecksPage', () => {
  it('lists each store with a link that opens in a new tab, and has no select-all control', () => {
    mocks.mark.mockClear();
    const { host, root } = renderPage();

    expect(rowCheckboxes(host)).toHaveLength(3);
    expect(host.querySelectorAll('thead input[type="checkbox"]')).toHaveLength(0);

    const chewy = host.querySelector('a[href="https://www.chewy.com/first"]') as HTMLAnchorElement;
    expect(chewy.target).toBe('_blank');
    expect(chewy.rel).toBe('noopener noreferrer');
    expect(host.querySelector('a[href="/products/1"]')?.textContent).toBe('First');

    act(() => root.unmount());
    host.remove();
  });

  it('marks a row that has no date, and keeps the button disabled until a row is ticked', () => {
    const { host, root } = renderPage();

    expect(host.textContent).toContain('products.price_checks.missing');
    expect(markButton(host).disabled).toBe(true);

    act(() => root.unmount());
    host.remove();
  });

  it('posts only the ticked rows, with the price that was on screen, and reports saved and skipped', async () => {
    mocks.mark.mockReset();
    mocks.mark.mockResolvedValue({ stamped: 1, skipped: [{ product_id: 2, merchant_id: 7, reason: 'price_changed' }] });
    const { host, root } = renderPage();

    act(() => rowCheckboxes(host)[1].click());
    expect(markButton(host).textContent).toBe('products.price_checks.mark_button (1)');

    await act(async () => markButton(host).click());

    expect(mocks.mark).toHaveBeenCalledWith({ items: [{ product_id: 2, merchant_id: 7, price: '40.99' }], status: 'checked' });
    expect(host.textContent).toContain('products.price_checks.saved (1)');
    expect(host.textContent).toContain('Second: products.price_checks.reason.price_changed');
    expect(rowCheckboxes(host).every((checkbox) => !checkbox.checked)).toBe(true);

    act(() => root.unmount());
    host.remove();
  });

  it('shows a store marked out of stock with its date and no price', () => {
    const { host, root } = renderPage();

    expect(host.textContent).toContain('products.price_checks.out_of_stock_since');
    expect(host.textContent).toContain('products.price_checks.no_price');

    act(() => root.unmount());
    host.remove();
  });

  it('keeps the price-unchanged button off while a ticked row has no price, and marks out of stock without one', async () => {
    mocks.mark.mockReset();
    mocks.mark.mockResolvedValue({ stamped: 1, skipped: [] });
    const { host, root } = renderPage();

    act(() => rowCheckboxes(host)[2].click());
    expect(markButton(host).disabled).toBe(true);
    expect(host.textContent).toContain('products.price_checks.needs_price');
    expect(outOfStockButton(host).disabled).toBe(false);

    await act(async () => outOfStockButton(host).click());

    expect(mocks.mark).toHaveBeenCalledWith({ items: [{ product_id: 3, merchant_id: 8, price: null }], status: 'out_of_stock' });
    expect(host.textContent).toContain('products.price_checks.saved_out_of_stock (1)');

    act(() => root.unmount());
    host.remove();
  });
});
