import type { ChecklistItem } from '@/lib/checklist';
import type { AttributeValue } from './api';

// A checklist, not a score: each line says whether one thing a Pick needs is there. Nothing here is saved or sent;
// it only reads what the form currently holds, so it updates as the fields are typed.

export interface PickChecklistInput {
  media: { alt: string }[];
  brandId: number | null;
  attributes: Record<string, AttributeValue | undefined>;
  /** The attribute handles this product has at all, so a field the product type does not offer is not asked for. */
  handles: string[];
}

function textOf(value: AttributeValue | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && 'en' in value) return String((value as { en?: string }).en ?? '').trim();

  return '';
}

function filled(input: PickChecklistInput, handle: string): boolean {
  return textOf(input.attributes[handle]) !== '';
}

export function pickChecklist(input: PickChecklistInput): ChecklistItem[] {
  const items: ChecklistItem[] = [];

  // 1. Every image has alt text (the one that is forgotten most when several photos are uploaded).
  if (input.media.length === 0) {
    items.push({ id: 'alt', status: 'missing', detail: 'products.checklist.detail.alt_no_images' });
  } else {
    const without = input.media.flatMap((item, index) => (item.alt.trim() === '' ? [index + 1] : []));
    items.push(without.length === 0
      ? { id: 'alt', status: 'ok', detail: 'products.checklist.detail.alt_ok', params: { count: input.media.length } }
      : { id: 'alt', status: 'missing', detail: 'products.checklist.detail.alt_missing', params: { positions: without.join(', ') } });
  }

  // 2. Brand.
  items.push(input.brandId ? { id: 'brand', status: 'ok', detail: 'products.checklist.detail.brand_ok' } : { id: 'brand', status: 'missing', detail: 'products.checklist.detail.brand_missing' });

  // 3. Real photos, not just the main one.
  items.push(input.media.length === 0
    ? { id: 'photos', status: 'missing', detail: 'products.checklist.detail.photos_none' }
    : input.media.length === 1
      ? { id: 'photos', status: 'warn', detail: 'products.checklist.detail.photos_one' }
      : { id: 'photos', status: 'ok', detail: 'products.checklist.detail.photos_ok', params: { count: input.media.length } });

  // 4. Best for (breeds) and solution tags.
  items.push(filled(input, 'best_for_breeds') ? { id: 'breeds', status: 'ok', detail: 'products.checklist.detail.breeds_ok' } : { id: 'breeds', status: 'missing', detail: 'products.checklist.detail.breeds_missing' });
  if (input.handles.includes('solution_tags')) {
    items.push(filled(input, 'solution_tags') ? { id: 'solutions', status: 'ok', detail: 'products.checklist.detail.solutions_ok' } : { id: 'solutions', status: 'missing', detail: 'products.checklist.detail.solutions_missing' });
  }

  // 5. A person has to judge this one; the checklist only reminds.
  items.push({ id: 'honest_take', status: 'note', detail: 'products.checklist.detail.honest_take' });

  return items;
}
