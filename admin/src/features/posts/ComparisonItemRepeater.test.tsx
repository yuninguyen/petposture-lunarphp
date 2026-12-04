import { cleanup, render } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComparisonItemRepeater } from './ComparisonItemRepeater';
import type { PostFormValues } from './postSchema';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../media/MediaPicker', () => ({ MediaPicker: () => null }));

const NETWORKS = [
  { id: 3, name: 'Chewy', slug: 'chewy', active: true, logo: null },
  { id: 5, name: 'Amazon', slug: 'amazon', active: true, logo: null },
] as any;

function item(extra: Record<string, unknown> = {}) {
  return {
    product_name: 'Necoichi bowl',
    image_url: null,
    image_alt: '',
    retailer: 'chewy',
    highlight: undefined,
    in_stock: true,
    price_display: '64.99',
    price_cents: 6499,
    rating: 4.5,
    affiliate_url: 'https://www.chewy.com/dp/123',
    pros: [],
    cons: [],
    in_house_match_url: '',
    metadata: { source_url: 'https://www.chewy.com/dp/123', checked_at: '2026-12-04T10:00:00Z' },
    ...extra,
  };
}

let formRef: { getValues: () => PostFormValues } | null = null;

function Harness({ items }: { items: unknown[] }) {
  const form = useForm<PostFormValues>({ defaultValues: { comparison_items: items } as any });
  formRef = form as any;

  return <ComparisonItemRepeater control={form.control} register={form.register} affiliateNetworks={NETWORKS} errors={{}} />;
}

const priceInput = (container: HTMLElement) => container.querySelector('input[inputmode="decimal"]') as HTMLInputElement | null;
const markVerified = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'posts.comparison.mark_verified_now') ?? null;

afterEach(() => cleanup());

describe('ComparisonItemRepeater price fields', () => {
  it('shows the price and its checked date for a retailer that is not Amazon, with the stored values', () => {
    const { container } = render(<Harness items={[item()]} />);

    expect(priceInput(container)?.value).toBe('64.99');
    expect(markVerified(container)).not.toBeNull();
    expect(container.textContent).toContain('Dec 4, 2026');
  });

  it('hides the price and its date for an Amazon retailer and keeps both stored values unchanged', () => {
    const { container } = render(<Harness items={[item({ retailer: 'amazon', affiliate_url: 'https://www.amazon.com/dp/B0EXAMPLE01' })]} />);

    expect(priceInput(container)).toBeNull();
    expect(markVerified(container)).toBeNull();
    expect(formRef!.getValues().comparison_items?.[0]).toMatchObject({
      price_display: '64.99',
      price_cents: 6499,
      metadata: expect.objectContaining({ checked_at: '2026-12-04T10:00:00Z' }),
    });
  });

  it('hides the price for a retailer whose link is Amazon, even when the retailer is not', () => {
    const { container } = render(<Harness items={[item({ affiliate_url: 'https://amzn.to/3AbCdEf' })]} />);

    expect(priceInput(container)).toBeNull();
    expect(markVerified(container)).toBeNull();
  });

  it('never shows a rating field', () => {
    const { container } = render(<Harness items={[item()]} />);

    expect(container.querySelector('input[name$=".rating"][type="number"]')).toBeNull();
    expect(container.querySelector('input[name$=".rating"]')).not.toBeNull();
  });
});
