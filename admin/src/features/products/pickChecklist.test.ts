import { describe, expect, it } from 'vitest';
import { pickChecklist, type PickChecklistInput } from './pickChecklist';

const base: PickChecklistInput = {
  media: [{ alt: 'Front view' }, { alt: 'Side view' }],
  brandId: 7,
  attributes: { best_for_breeds: 'pug,french-bulldog', solution_tags: 'mobility-support' },
  handles: ['best_for_breeds', 'solution_tags'],
};
const item = (input: PickChecklistInput, id: string) => pickChecklist(input).find((entry) => entry.id === id);

describe('pickChecklist', () => {
  it('has no gaps for a complete Pick and always ends with the reminder about the honest take', () => {
    const items = pickChecklist(base);

    expect(items.map((entry) => entry.id)).toEqual(['alt', 'brand', 'photos', 'breeds', 'solutions', 'honest_take']);
    expect(items.filter((entry) => entry.id !== 'honest_take').every((entry) => entry.status === 'ok')).toBe(true);
    expect(items[items.length - 1]).toMatchObject({ id: 'honest_take', status: 'note' });
  });

  it('asks for no price, check date or store: they are no longer typed in, so nothing in the list can be missing for them', () => {
    const ids = pickChecklist({ ...base, attributes: { ...base.attributes, reference_price: '', price_checked_date: '' } }).map((entry) => entry.id);

    expect(ids.some((id) => id === 'price' || id.startsWith('store_'))).toBe(false);
  });

  it('lists the images that have no alt text by position', () => {
    const result = item({ ...base, media: [{ alt: 'Front' }, { alt: '  ' }, { alt: '' }] }, 'alt');

    expect(result).toMatchObject({ status: 'missing', detail: 'products.checklist.detail.alt_missing', params: { positions: '2, 3' } });
  });

  it('reports no images for the alt text and the photos lines alike', () => {
    expect(item({ ...base, media: [] }, 'alt')).toMatchObject({ status: 'missing', detail: 'products.checklist.detail.alt_no_images' });
    expect(item({ ...base, media: [] }, 'photos')).toMatchObject({ status: 'missing', detail: 'products.checklist.detail.photos_none' });
  });

  it('warns when only the main photo is there', () => {
    expect(item({ ...base, media: [{ alt: 'Front' }] }, 'photos')).toMatchObject({ status: 'warn', detail: 'products.checklist.detail.photos_one' });
  });

  it('asks for a brand', () => {
    expect(item({ ...base, brandId: null }, 'brand')).toMatchObject({ status: 'missing' });
  });

  it('asks for the breeds and the solution tags, and skips the tags when the product type has none', () => {
    const empty = { ...base, attributes: { ...base.attributes, best_for_breeds: '  ', solution_tags: '' } };

    expect(item(empty, 'breeds')).toMatchObject({ status: 'missing' });
    expect(item(empty, 'solutions')).toMatchObject({ status: 'missing' });
    expect(item({ ...empty, handles: ['best_for_breeds'] }, 'solutions')).toBeUndefined();
  });

  it('reads the English text of a translated attribute', () => {
    const translated = { ...base, attributes: { ...base.attributes, best_for_breeds: { en: 'pug', vi: '' } } };

    expect(item(translated, 'breeds')).toMatchObject({ status: 'ok' });
  });

  it('never produces a total score', () => {
    const json = JSON.stringify(pickChecklist(base));

    expect(json).not.toMatch(/score|\/100/i);
  });
});
