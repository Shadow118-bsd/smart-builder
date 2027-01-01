import { useEffect, useState } from 'react';
import { resolvePartImageUrl } from '../lib/format';
import type { ComponentCategory } from '../lib/types';

export const STUDIO_PART_IMAGES: Partial<Record<ComponentCategory, string>> = {
  CPU: '/assets/parts/cpu-studio.jpg',
  GPU: '/assets/parts/gpu-studio.jpg',
  MAINBOARD: '/assets/parts/mainboard-studio.jpg',
  RAM: '/assets/parts/ram-studio.jpg',
  SSD: '/assets/parts/ssd-studio.jpg',
  PSU: '/assets/parts/psu-studio.jpg',
  CASE: '/assets/parts/case-studio.jpg',
  COOLER: '/assets/parts/cooler-studio.jpg',
  HDD: '/assets/parts/ssd-studio.jpg',
  CASE_FAN: '/assets/parts/cooler-studio.jpg',
  EXPANSION_CARD: '/assets/parts/mainboard-studio.jpg',
  MONITOR: '/assets/parts/case-studio.jpg',
  KEYBOARD: '/assets/parts/ram-studio.jpg',
  MOUSE: '/assets/parts/ram-studio.jpg',
  AUDIO: '/assets/parts/cooler-studio.jpg',
};

function isDefaultSvg(url: string): boolean {
  return url.endsWith('.svg') && url.startsWith('/assets/parts/');
}

export function ProductThumb({
  category,
  imageUrl,
  alt,
  featured,
}: {
  category: ComponentCategory;
  imageUrl: string;
  alt: string;
  featured?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const studioSrc = STUDIO_PART_IMAGES[category];
  const hasCustomPhoto = Boolean(imageUrl && !isDefaultSvg(imageUrl) && !imgFailed);
  const resolvedUrl = resolvePartImageUrl(imageUrl);

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--img-backdrop)]">
      {hasCustomPhoto ? (
        <img
          src={resolvedUrl}
          alt={alt}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="part-cutout-img block h-full w-full object-contain p-3 transition-transform duration-200 group-hover:scale-[1.04]"
        />
      ) : studioSrc ? (
        <>
          <img
            src={studioSrc}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="block h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
          <img src={imageUrl} alt={alt} loading="lazy" className="sr-only" />
        </>
      ) : (
        <img
          src={imageUrl}
          alt={alt}
          loading="lazy"
          className="h-full w-full object-contain p-6"
        />
      )}

      {featured && (
        <span className="absolute right-2.5 bottom-2.5 rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
          Nổi bật
        </span>
      )}
    </div>
  );
}

export function PartThumbSm({
  category,
  imageUrl,
  alt,
}: {
  category: ComponentCategory;
  imageUrl: string;
  alt: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const studioSrc = STUDIO_PART_IMAGES[category];
  const hasCustomPhoto = Boolean(imageUrl && !isDefaultSvg(imageUrl) && !imgFailed);
  const resolvedUrl = resolvePartImageUrl(imageUrl);

  return (
    <div className="part-thumb-sm">
      {hasCustomPhoto ? (
        <img
          src={resolvedUrl}
          alt={alt}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="part-cutout-img-sm h-full w-full object-contain p-1"
        />
      ) : studioSrc ? (
        <>
          <img
            src={studioSrc}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="h-full w-full object-cover"
          />
          <img src={imageUrl} alt={alt} loading="lazy" className="sr-only" />
        </>
      ) : (
        <img src={imageUrl} alt={alt} loading="lazy" className="h-full w-full object-contain" />
      )}
    </div>
  );
}
