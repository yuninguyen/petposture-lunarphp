import { describe, expect, it } from 'vitest';
import { isAmazonRetailer } from './isAmazonRetailer';

describe('isAmazonRetailer', () => {
  it.each([
    ['amazon', null],
    ['Amazon', 'https://www.chewy.com/dp/1'],
    ['amazon-uk', null],
    ['chewy', 'https://www.amazon.com/dp/B0EXAMPLE01'],
    ['chewy', 'https://www.amazon.co.uk/dp/B0EXAMPLE01'],
    ['petsmart', 'https://amzn.to/3AbCdEf'],
    ['', 'https://a.co/d/abc'],
  ])('treats slug %j with link %j as Amazon', (slug, url) => {
    expect(isAmazonRetailer(slug, url)).toBe(true);
  });

  it.each([
    ['chewy', 'https://www.chewy.com/dp/1'],
    ['petsmart', null],
    ['', ''],
    ['chewy', 'https://amazon.com.example.net/dp/1'],
    ['chewy', 'not a link'],
    ['chewy', 'amazon.com/dp/1'],
  ])('does not treat slug %j with link %j as Amazon', (slug, url) => {
    expect(isAmazonRetailer(slug, url)).toBe(false);
  });
});
