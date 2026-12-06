import { z } from 'zod';
import type { AttributeDefinition, AttributeValues, ProductDetail, ProductVariant, UpdateProductPayload, UpdateVariantPayload } from './api';
import { retailerLinkError } from './pickKind';

const optionalText = z.string().trim().transform((value) => value || null);
const optionalNumberText = z.string().trim().refine((value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) >= 0), 'products.validation.non_negative').transform((value) => value || null);

export const createProductSchema = z.object({
  name: z.string().trim().min(1, 'products.validation.name_required').max(255, 'products.validation.max_255'),
  product_type_id: z.coerce.number().int().positive('products.validation.product_type_required'),
  sku: z.string().trim().min(1, 'products.validation.sku_required').max(255, 'products.validation.max_255'),
  base_price: z.string().trim(),
  kind: z.enum(['pick', 'shop']),
  external_url: z.string().trim(),
}).superRefine((values, context) => {
  // Only a Shop product has a price typed in: a Pick's price is never entered by hand.
  if (values.kind !== 'pick') {
    if (values.base_price === '') context.addIssue({ code: 'custom', path: ['base_price'], message: 'products.validation.price_required' });
    else if (Number.isNaN(Number(values.base_price)) || Number(values.base_price) < 0) context.addIssue({ code: 'custom', path: ['base_price'], message: 'products.validation.non_negative' });

    return;
  }

  // A Pick is a product with a retailer link, so it cannot be created without one. A Shop product has no link at all.

  const message = retailerLinkError(values.external_url);

  if (message) context.addIssue({ code: 'custom', path: ['external_url'], message });
});
export type CreateProductValues = z.input<typeof createProductSchema>;

export const productFormSchema = z.object({
  slug: z.string().trim().toLowerCase(),
  status: z.enum(['draft', 'published']),
  brand_id: z.union([z.number().int().positive(), z.null()]),
  attributes: z.record(z.union([z.string(), z.object({ en: z.string(), vi: z.string() })])),
  collections: z.array(z.number().int().positive()),
  media: z.array(z.object({ id: z.string(), url: z.string(), source: z.enum(['spatie', 'curator']), alt: z.string() })),
  // The stores after the first one (the first is in `attributes`). A row's id is kept so its Buy link does not change.
  merchants: z.array(z.object({ id: z.number().nullable(), affiliate_network_id: z.number().nullable(), url: z.string(), price: z.string(), price_checked_date: z.string(), out_of_stock_date: z.string() })),
  seo: z.object({
    title: z.string().max(60),
    description: z.string().max(160),
    keyphrase: z.string().max(255),
    og_title: z.string().max(255),
    og_description: z.string().max(500),
    og_image: z.string().nullable(),
    canonical_url: z.union([z.literal(''), z.string().url()]),
    is_indexable: z.boolean(),
    is_followable: z.boolean(),
  }),
});
export type ProductFormValues = z.infer<typeof productFormSchema>;

export const variantFormSchema = z.object({
  sku: z.string().trim().min(1, 'products.validation.sku_required').max(255),
  gtin: optionalText, mpn: optionalText, ean: optionalText,
  stock: z.coerce.number().int().min(0), cost: optionalNumberText, backorder: z.coerce.number().int().min(0),
  purchasable: z.enum(['always', 'in_stock', 'in_stock_or_on_backorder']),
  unit_quantity: z.coerce.number().int().min(1), quantity_increment: z.coerce.number().int().min(1), min_quantity: z.coerce.number().int().min(1),
  tax_class_id: z.coerce.number().int().positive(), tax_ref: optionalText, shippable: z.boolean(),
  length_value: optionalNumberText, length_unit: z.string().nullable(), width_value: optionalNumberText, width_unit: z.string().nullable(),
  height_value: optionalNumberText, height_unit: z.string().nullable(), weight_value: optionalNumberText, weight_unit: z.string().nullable(),
  base_price: z.string().trim().refine((value) => value !== '' && !Number.isNaN(Number(value)) && Number(value) >= 0, 'products.validation.non_negative'),
  attributes: z.record(z.union([z.string(), z.object({ en: z.string(), vi: z.string() })])),
});
export type VariantFormValues = z.input<typeof variantFormSchema>;
export type VariantFormOutput = z.output<typeof variantFormSchema>;

export function validateRequiredAttributes(definitions: AttributeDefinition[], values: AttributeValues): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const definition of definitions) {
    if (!definition.required) continue;
    const value = values[definition.handle];
    if (definition.type === 'translated_text') {
      const translated = typeof value === 'object' ? value : { en: '', vi: '' };
      if (!translated.en.trim()) errors[`${definition.handle}.en`] = 'products.validation.required';
      if (!translated.vi.trim()) errors[`${definition.handle}.vi`] = 'products.validation.required';
    } else if (typeof value !== 'string' || !value.trim()) errors[definition.handle] = 'products.validation.required';
  }
  return errors;
}
export function productDefaults(product: ProductDetail): ProductFormValues { return { slug: product.slug ?? '', status: product.status, brand_id: product.brand_id, attributes: Object.fromEntries(product.product_attributes.map((a) => [a.handle, a.value])), collections: product.collection_ids, media: product.media, merchants: (product.merchants ?? []).map((merchant) => ({ id: merchant.id, affiliate_network_id: merchant.affiliate_network_id, url: merchant.url, price: merchant.price, price_checked_date: merchant.price_checked_date, out_of_stock_date: merchant.out_of_stock_date ?? '' })), seo: product.seo }; }
export function productPayload(values: ProductFormValues): UpdateProductPayload { return { slug: values.slug.trim().toLowerCase(), status: values.status, brand_id: values.brand_id, attributes: values.attributes, collections: values.collections, media: values.media.map((media) => ({ id: Number(media.id), source: media.source, alt: media.alt })), merchants: merchantsPayload(values.merchants), seo: values.seo }; }
/** A list row with nothing chosen and nothing typed is a blank the editor left behind, so it is not sent. */
export function merchantsPayload(rows: ProductFormValues['merchants']): NonNullable<UpdateProductPayload['merchants']> { return rows.filter((row) => row.affiliate_network_id !== null || row.url.trim() !== '').map((row) => ({ id: row.id, affiliate_network_id: row.affiliate_network_id as number, url: row.url.trim(), price: row.price.trim(), price_checked_date: row.price_checked_date.trim(), out_of_stock_date: row.out_of_stock_date.trim() })); }
export function variantDefaults(variant: ProductVariant): VariantFormValues { return { sku: variant.sku, gtin: variant.gtin ?? '', mpn: variant.mpn ?? '', ean: variant.ean ?? '', stock: variant.stock, cost: variant.cost ?? '', backorder: variant.backorder, purchasable: variant.purchasable, unit_quantity: variant.unit_quantity, quantity_increment: variant.quantity_increment, min_quantity: variant.min_quantity, tax_class_id: variant.tax_class_id, tax_ref: variant.tax_ref ?? '', shippable: variant.shippable, length_value: String(variant.length_value ?? ''), length_unit: variant.length_unit, width_value: String(variant.width_value ?? ''), width_unit: variant.width_unit, height_value: String(variant.height_value ?? ''), height_unit: variant.height_unit, weight_value: String(variant.weight_value ?? ''), weight_unit: variant.weight_unit, base_price: variant.base_price, attributes: Object.fromEntries(variant.attributes.map((a) => [a.handle, a.value])) }; }
export function variantPayload(values: z.output<typeof variantFormSchema>): UpdateVariantPayload { return values as UpdateVariantPayload; }
