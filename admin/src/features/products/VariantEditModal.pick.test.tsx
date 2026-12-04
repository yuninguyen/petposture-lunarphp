// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { VariantEditModal } from './VariantEditModal';
import type { ProductVariant } from './api';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const attribute = (handle: string, value: string) => ({ handle, label: handle, type: 'text', section: 'main', system: false, required: false, value });

const variant = (attributes: unknown[]) => ({
  id: 1, product_id: 10, sku: 'PICK-1', gtin: null, mpn: null, ean: null, stock: 0, cost: null, backorder: 0, purchasable: 'always',
  unit_quantity: 1, quantity_increment: 1, min_quantity: 1, tax_class_id: 2, tax_ref: null, shippable: true,
  length_value: null, length_unit: null, width_value: null, width_unit: null, height_value: null, height_unit: null, weight_value: null, weight_unit: null,
  base_price: '22.71', formatted_price: '$22.71', has_order_history: false, option_values: [], attributes,
}) as ProductVariant;

async function save(value: ProductVariant, isPick: boolean) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<VariantEditModal inline variant={value} taxClasses={[{ id: 2, name: 'Default' }]} isSaving={false} onClose={vi.fn()} onSave={onSave} isPick={isPick} />);
  const priceField = document.querySelector('[name="base_price"]');
  fireEvent.click([...document.querySelectorAll('button')].find((button) => button.textContent === 'common.save')!);
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

  return { priceField, payload: onSave.mock.calls[0][0] };
}

describe('VariantEditModal price entry', () => {
  afterEach(() => cleanup());

  it('shows no price field on a Pick and saves the stored price and reference price back unchanged', async () => {
    const { priceField, payload } = await save(variant([attribute('external_url', 'https://www.chewy.com/a'), attribute('reference_price', '49.95')]), true);

    expect(priceField).toBeNull();
    expect(document.querySelector('[name="attributes.reference_price"]')).toBeNull();
    expect(payload.base_price).toBe('22.71');
    expect(payload.attributes).toEqual({ external_url: 'https://www.chewy.com/a', reference_price: '49.95' });
  });

  it('adds no reference price to a Pick whose product type has no such field, which the server would refuse', async () => {
    const { payload } = await save(variant([]), true);

    expect(payload.attributes).not.toHaveProperty('reference_price');
  });

  it('keeps the price field of a Shop product', async () => {
    const { priceField, payload } = await save(variant([]), false);

    expect(priceField).not.toBeNull();
    expect(payload.base_price).toBe('22.71');
  });
});
