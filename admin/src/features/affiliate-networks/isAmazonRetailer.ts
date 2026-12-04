/**
 * Whether a retailer or a link is Amazon, decided as the storefront decides it (AffiliatePriceVisibility): a retailer
 * slug that starts with "amazon", or a link on an Amazon store (amazon.<domain>, the amzn.to and amzn.com short links,
 * and a.co). A price is never shown for an Amazon item, so the admin does not ask for one.
 */
export function isAmazonRetailer(slug: string | null | undefined, url: string | null | undefined): boolean {
  if ((slug ?? '').trim().toLowerCase().startsWith('amazon')) return true;

  return isAmazonUrl(url);
}

export function isAmazonUrl(url: string | null | undefined): boolean {
  const raw = (url ?? '').trim();
  if (raw === '') return false;

  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return false;
  }

  return /(^|\.)amazon\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) || host === 'amzn.to' || host === 'amzn.com' || host === 'a.co';
}
