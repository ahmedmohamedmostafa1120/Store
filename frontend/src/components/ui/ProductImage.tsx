import { cn } from '@/lib/cn';

/** 4:3 studio frame. The image fills it with `contain`, so mixed photography never crops. */
export function ProductImage({ src, alt, zoom = true, className, priority }: { src: string; alt: string; zoom?: boolean; className?: string; priority?: boolean }) {
  return (
    <div className={cn('relative aspect-[4/3] overflow-hidden bg-studio', className)}>
      <img
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className={cn('absolute inset-0 h-full w-full object-contain transition-transform duration-500 ease-out', zoom && 'group-hover:scale-[1.06]')}
      />
    </div>
  );
}
