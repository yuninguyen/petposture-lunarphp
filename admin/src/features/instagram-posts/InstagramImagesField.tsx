import { useEffect, useRef } from 'react';
import Sortable from 'sortablejs';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { InstagramImage } from './api';
import { MAX_IMAGES, MAX_IMAGE_BYTES } from './instagramRules';

/** One slide in the form: an image already saved on the post, or a file chosen but not uploaded yet. */
export interface Slide {
  key: string;
  existing?: InstagramImage;
  file?: File;
  previewUrl: string;
}

let slideCounter = 0;

export function newSlideKey(): string {
  slideCounter += 1;
  return `slide-${slideCounter}`;
}

export function slidesFromImages(images: InstagramImage[]): Slide[] {
  return images.map((image) => ({ key: `image-${image.id}`, existing: image, previewUrl: image.thumb_url }));
}

export function slideFromFile(file: File): Slide {
  return { key: newSlideKey(), file, previewUrl: URL.createObjectURL(file) };
}

/** Frees the preview of a file slide that is no longer shown. Saved images have no object URL. */
export function releaseSlide(slide: Slide): void {
  if (slide.file) URL.revokeObjectURL(slide.previewUrl);
}

/**
 * The numbered slides of a carousel: drag to reorder (SortableJS, so it works on touch too), replace or remove
 * each one, add more up to 10. Files are only kept in memory here and upload when the post is saved.
 */
export function InstagramImagesField({
  slides,
  onChange,
  errors,
}: {
  slides: Slide[];
  onChange: (slides: Slide[]) => void;
  /** Server errors by slide index, plus a general one for the whole list. */
  errors: { general?: string; bySlide: Record<number, string> };
}) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceIndex = useRef<number>(-1);
  const slidesRef = useRef(slides);
  const onChangeRef = useRef(onChange);
  slidesRef.current = slides;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!listRef.current) return undefined;

    const sortable = Sortable.create(listRef.current, {
      animation: 150,
      draggable: '[data-slide]',
      // Both mouse and touch: a short delay on touch so scrolling the modal still works.
      delayOnTouchOnly: true,
      delay: 150,
      onEnd: (event) => {
        const { oldIndex, newIndex, item, from } = event;
        if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return;

        // Put the node back where React expects it, then let React render the new order.
        from.removeChild(item);
        from.insertBefore(item, from.children[oldIndex] ?? null);

        const next = [...slidesRef.current];
        const [moved] = next.splice(oldIndex, 1);
        next.splice(newIndex, 0, moved);
        onChangeRef.current(next);
      },
    });

    return () => sortable.destroy();
  }, []);

  function accept(files: File[]): Slide[] {
    const accepted: Slide[] = [];

    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        toast.error(t('instagram_posts.image_too_big', { name: file.name }));
        continue;
      }

      accepted.push(slideFromFile(file));
    }

    return accepted;
  }

  function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;

    const room = MAX_IMAGES - slides.length;
    const chosen = Array.from(files);

    if (chosen.length > room) toast.error(t('instagram_posts.too_many_images', { max: MAX_IMAGES }));

    onChange([...slides, ...accept(chosen.slice(0, Math.max(room, 0)))]);
  }

  // Replace = remove + add at the same position.
  function replaceFile(files: FileList | null) {
    const index = replaceIndex.current;
    const [replacement] = files ? accept(Array.from(files).slice(0, 1)) : [];

    if (!replacement || index < 0 || index >= slides.length) return;

    releaseSlide(slides[index]);
    onChange(slides.map((slide, position) => (position === index ? replacement : slide)));
  }

  function remove(index: number) {
    releaseSlide(slides[index]);
    onChange(slides.filter((_, position) => position !== index));
  }

  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= slides.length) return;

    const next = [...slides];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  const full = slides.length >= MAX_IMAGES;

  return (
    <div>
      <p className="mb-1 text-sm font-medium text-slate-700">{t('instagram_posts.field_images')}</p>

      <div
        ref={listRef}
        data-testid="instagram-slides"
        className={`flex flex-wrap gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 ${slides.length === 0 ? 'min-h-[135px] items-center justify-center' : ''}`}
      >
        {slides.length === 0 && <p className="px-4 text-center text-xs text-slate-400">{t('instagram_posts.images_empty')}</p>}

        {slides.map((slide, index) => (
          <div key={slide.key} data-slide className="w-[92px] shrink-0 cursor-grab">
            <div className="relative h-[123px] w-[92px] overflow-hidden rounded-md border border-slate-200 bg-white">
              <img src={slide.previewUrl} alt="" draggable={false} className="h-full w-full object-cover" />
              <span className="absolute left-1 top-1 rounded bg-slate-900/70 px-1.5 text-[11px] font-semibold text-white">
                {String(index + 1).padStart(2, '0')}
              </span>
              <button
                type="button"
                aria-label={t('instagram_posts.remove_image', { n: index + 1 })}
                title={t('instagram_posts.remove_image', { n: index + 1 })}
                onClick={() => remove(index)}
                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/70 text-xs leading-none text-white hover:bg-red-600"
              >
                ✕
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between text-slate-500">
              <button type="button" aria-label={t('instagram_posts.move_earlier', { n: index + 1 })} disabled={index === 0} onClick={() => move(index, -1)} className="h-6 w-6 rounded hover:bg-slate-200 disabled:opacity-30">‹</button>
              <button
                type="button"
                aria-label={t('instagram_posts.replace_image', { n: index + 1 })}
                title={t('instagram_posts.replace_image', { n: index + 1 })}
                onClick={() => {
                  replaceIndex.current = index;
                  replaceInput.current?.click();
                }}
                className="h-6 rounded px-1 text-[11px] hover:bg-slate-200"
              >
                {t('instagram_posts.replace')}
              </button>
              <button type="button" aria-label={t('instagram_posts.move_later', { n: index + 1 })} disabled={index === slides.length - 1} onClick={() => move(index, 1)} className="h-6 w-6 rounded hover:bg-slate-200 disabled:opacity-30">›</button>
            </div>
            {errors.bySlide[index] && <p className="mt-1 text-[11px] leading-tight text-red-600">{errors.bySlide[index]}</p>}
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          disabled={full}
          onClick={() => addInput.current?.click()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {t('instagram_posts.add_images')}
        </button>
        <span className="text-xs text-slate-400">{slides.length} / {MAX_IMAGES}</span>
      </div>

      <input
        ref={addInput}
        type="file"
        accept="image/jpeg,.jpg,.jpeg"
        multiple
        className="hidden"
        data-testid="instagram-add-input"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = '';
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept="image/jpeg,.jpg,.jpeg"
        className="hidden"
        onChange={(event) => {
          replaceFile(event.target.files);
          event.target.value = '';
        }}
      />

      <p className="mt-2 text-xs text-slate-500">{t('instagram_posts.images_hint')}</p>
      {errors.general && <p className="mt-1 text-xs text-red-600">{errors.general}</p>}
    </div>
  );
}
