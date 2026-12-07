export const TITLE_MAX = 100;
export const CAPTION_MAX = 2200;
export const MAX_HASHTAGS = 5;
export const MAX_IMAGES = 10;
export const MIN_IMAGES_PUBLISHED = 2;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const ADMIN_TIMEZONE = 'America/New_York';

/** Same rule as the server (InstagramText::HASHTAG_PATTERN): a # followed by letters, numbers or _, not glued to a word or &. */
export const HASHTAG_PATTERN = /(?<![\p{L}\p{N}_&])#[\p{L}\p{N}_]+/gu;

/** Unicode code points, as the server counts them (PHP mb_strlen): an emoji is one, not two UTF-16 units. */
export function charCount(value: string): number {
  return [...value].length;
}

/** Textarea line breaks are \r\n in some browsers; the server stores \n, so count the same way. */
export function normalizeLineBreaks(value: string): string {
  return value.replace(/\r\n?/g, '\n');
}

export function hashtagCount(value: string): number {
  return (value.match(HASHTAG_PATTERN) ?? []).length;
}

/** The current time in New York as a datetime-local value (YYYY-MM-DDTHH:mm). */
export function nowInAdminTimezone(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ADMIN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';

  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** The caption as the list shows it: whitespace collapsed to single spaces (CSS clamps the lines). */
export function captionPreview(caption: string | null): string {
  return (caption ?? '').replace(/\s+/g, ' ').trim();
}
