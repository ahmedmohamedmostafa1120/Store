import { useState } from 'react';
import { cn } from '@/lib/cn';

type Img = { src: string; alt: string; label: string };

/** Multi-angle gallery: main 4:3 frame with hover zoom that follows the cursor, thumbnail rail. */
export function Gallery({ images }: { images: Img[] }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const current = images[active] ?? images[0];
  if (!current) return null;

  return (
    <div className="flex flex-col-reverse gap-3 lg:flex-row">
      <div className="flex gap-2 overflow-x-auto lg:w-20 lg:flex-col lg:overflow-visible" role="tablist" aria-label="Product angles">
        {images.map((img, i) => (
          <button
            key={img.src + i}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-label={img.label}
            onClick={() => setActive(i)}
            onMouseEnter={() => setActive(i)}
            className={cn('aspect-[4/3] w-20 shrink-0 border bg-studio', i === active ? 'border-ink' : 'border-line hover:border-line-strong')}
          >
            <img src={img.src} alt="" className="h-full w-full object-contain" />
          </button>
        ))}
      </div>

      <div
        className="relative aspect-[4/3] flex-1 cursor-zoom-in overflow-hidden border border-line bg-studio"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onMouseLeave={() => setZoom(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setActive((a) => (a + 1) % images.length);
          if (e.key === 'ArrowLeft') setActive((a) => (a - 1 + images.length) % images.length);
        }}
        tabIndex={0}
        role="tabpanel"
        aria-label={`${current.label}. Use arrow keys for other angles.`}
      >
        <img
          src={current.src}
          alt={current.alt}
          className="absolute inset-0 h-full w-full object-contain transition-transform duration-200 ease-out"
          style={zoom ? { transform: 'scale(1.6)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
          draggable={false}
        />
        <span className="absolute bottom-3 left-3 font-mono text-[11px] uppercase tracking-wider text-muted">
          {String(active + 1).padStart(2, '0')} / {String(images.length).padStart(2, '0')} · {current.label}
        </span>
      </div>
    </div>
  );
}
