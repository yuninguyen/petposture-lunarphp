import { describe, expect, it } from 'vitest';
import { captionPreview, charCount, hashtagCount, nowInAdminTimezone, normalizeLineBreaks } from './instagramRules';

describe('instagram counting rules (same convention as the server)', () => {
  it('counts a paw emoji as one code point, not two UTF-16 units', () => {
    expect(charCount('🐾')).toBe(1);
    expect('🐾'.length).toBe(2);
  });

  it('counts a multi-code-point emoji as several', () => {
    expect(charCount('👨‍👩‍👧')).toBe(5);
  });

  it('normalises CRLF and CR line breaks to LF so each counts once', () => {
    expect(charCount(normalizeLineBreaks('a\r\nb'))).toBe(3);
    expect(normalizeLineBreaks('a\rb')).toBe('a\nb');
  });

  it('counts every hashtag occurrence, duplicates included', () => {
    expect(hashtagCount('#dog #dog #Dachshund')).toBe(3);
  });

  it('counts a hashtag followed by punctuation once', () => {
    expect(hashtagCount('Love this #tag, really')).toBe(1);
  });

  it('does not count a hash glued to a word or an ampersand', () => {
    expect(hashtagCount('abc#def')).toBe(0);
    expect(hashtagCount('&#39;')).toBe(0);
    expect(hashtagCount('C# and a lone # sign')).toBe(0);
  });

  it('matches unicode letters in hashtags', () => {
    expect(hashtagCount('#chó #Dachshund_love')).toBe(2);
  });

  it('gives the same count when called twice (the pattern is global and stateful)', () => {
    expect(hashtagCount('#a #b')).toBe(2);
    expect(hashtagCount('#a #b')).toBe(2);
  });
});

describe('captionPreview', () => {
  it('collapses whitespace and line breaks into single spaces', () => {
    expect(captionPreview('Line one\n\n  line   two\t#tag ')).toBe('Line one line two #tag');
  });

  it('is empty for no caption and never cuts a multi-byte character', () => {
    expect(captionPreview(null)).toBe('');
    expect(captionPreview('🐾🐾')).toBe('🐾🐾');
  });
});

describe('nowInAdminTimezone', () => {
  it('reads the wall clock in America/New_York (EST in winter)', () => {
    expect(nowInAdminTimezone(new Date('2026-12-06T00:15:00Z'))).toBe('2026-12-05T19:15');
  });

  it('follows daylight saving time (EDT in summer)', () => {
    expect(nowInAdminTimezone(new Date('2026-07-01T23:15:00Z'))).toBe('2026-07-01T19:15');
  });
});
