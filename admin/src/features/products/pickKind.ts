import type { AttributeDefinition, ProductKind } from './api';

// A Pick is a product with a retailer link. These fields only mean something on a Pick, so a Shop product does not
// show them (and nobody types an affiliate link into a product PetPosture sells itself). The list is the one the
// Pick attribute migrations add; other attributes stay visible on every product.
export const PICK_PRODUCT_HANDLES = ['external_url', 'affiliate_network_slug', 'reference_price', 'price_checked_date', 'out_of_stock_date', 'best_for_breeds', 'pros', 'cons', 'our_take', 'best_for_note', 'problem', 'approach', 'quick_specs', 'second_retailer_slug', 'second_retailer_url', 'second_retailer_price', 'second_retailer_price_checked_date'];
export const PICK_VARIANT_HANDLES = ['external_url', 'reference_price'];

// The stores of a Pick are edited in one list (the Merchants box), so a Pick's field list leaves these out: the first
// store lives in the first four, the old "second retailer" ones are kept in the database but no longer edited.
export const MERCHANT_ATTRIBUTE_HANDLES = ['external_url', 'affiliate_network_slug', 'reference_price', 'price_checked_date', 'out_of_stock_date', 'second_retailer_slug', 'second_retailer_url', 'second_retailer_price', 'second_retailer_price_checked_date'];

export function withoutMerchantFields(definitions: AttributeDefinition[]): AttributeDefinition[] {
  return definitions.filter((definition) => !MERCHANT_ATTRIBUTE_HANDLES.includes(definition.handle));
}

export function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());

    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

/** The translation key of what is wrong with a Pick's retailer link, or null when it is fine. */
export function retailerLinkError(value: string): string | null {
  if (value.trim() === '') return 'products.validation.pick_link_required';

  return isWebUrl(value) ? null : 'products.validation.pick_link_invalid';
}

/**
 * What is sent to create a product: a Shop product has no retailer link, even if one was typed before the kind was
 * switched. A Pick has no price of ours, so it is created with 0 (never shown), even if one was typed before switching.
 */
export function createProductPayload<T extends { kind: ProductKind; external_url: string; base_price?: string }>(values: T): T {
  return values.kind === 'shop' ? { ...values, external_url: '' } : { ...values, external_url: values.external_url.trim(), base_price: '0' };
}

/** The product fields to show: a Pick shows all of them with the retailer link required, a Shop product hides the Pick ones. */
export function productFieldsFor(definitions: AttributeDefinition[], isPick: boolean): AttributeDefinition[] {
  if (!isPick) return definitions.filter((definition) => !PICK_PRODUCT_HANDLES.includes(definition.handle));

  return definitions.map((definition) => (definition.handle === 'external_url' ? { ...definition, required: true } : definition));
}

/** A variant's reference price, which is only typed in for a retailer that is not Amazon (see VariantEditModal). */
export const VARIANT_PRICE_HANDLES = ['reference_price'];

/**
 * The variant fields to show: the retailer link of a variant only belongs to a Pick. A Pick's variant price is shown only
 * when `showPrice` says the variant's store is not Amazon; otherwise it is left out (its stored value is kept, see VariantEditModal).
 */
export function variantFieldsFor(definitions: AttributeDefinition[], isPick: boolean, showPrice = false): AttributeDefinition[] {
  if (!isPick) return definitions.filter((definition) => !PICK_VARIANT_HANDLES.includes(definition.handle));

  return definitions.filter((definition) => showPrice || !VARIANT_PRICE_HANDLES.includes(definition.handle));
}
