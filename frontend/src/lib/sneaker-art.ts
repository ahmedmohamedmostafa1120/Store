/**
 * Generated studio renders. Mock products (and seeded backend products, whose images are
 * placehold.co text tiles) get a clean, brand-free sneaker illustration tinted from the
 * colorway, so the catalog looks consistent without shipping third-party photography.
 * Every render is 4:3 on the #F4F4F5 studio background.
 */
import { parseColorway } from './colors';

export type RenderView = 'side' | 'medial' | 'detail' | 'sole';
export const renderViews: RenderView[] = ['side', 'medial', 'detail', 'sole'];
const viewLabel: Record<RenderView, string> = { side: 'Lateral', medial: 'Medial', detail: 'Detail', sole: 'Outsole' };

type Shape = 'low' | 'high' | 'runner';

function shapeOf(silhouette: string): Shape {
  const s = silhouette.toLowerCase();
  if (/\bhigh\b|\bhi\b|chuck|jordan 1(?! low)/.test(s)) return 'high';
  if (/air max|9060|990|kayano|gel|350|boost|runner|pegasus|vomero|2002r|xt-6/.test(s)) return 'runner';
  return 'low';
}

function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 186;
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + amt)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function palette(colorway: string) {
  const colors = parseColorway(colorway);
  const base = colors[0]!.hex;
  const overlay = colors[1]?.hex ?? shade(base, isLight(base) ? -60 : 50);
  const accent = colors[2]?.hex ?? overlay;
  const gum = colors.find((c) => c.family === 'brown');
  const lightest = colors.find((c) => isLight(c.hex))?.hex ?? '#F2F2F0';
  return {
    base,
    overlay,
    accent,
    midsole: lightest,
    outsole: gum?.hex ?? (isLight(overlay) ? shade(overlay, -40) : overlay),
    lace: isLight(base) ? shade(base, -6) : base,
  };
}

function sideSvg(colorway: string, shape: Shape) {
  const p = palette(colorway);
  const runner = shape === 'runner';
  const mt = runner ? 334 : 352; // midsole top
  const collar = shape === 'high' ? 150 : runner ? 236 : 232;
  const tongue = shape === 'high' ? 112 : runner ? 196 : 200;
  const ink = 'rgba(17,17,17,.55)';
  const stitch = isLight(p.overlay) ? 'rgba(17,17,17,.28)' : 'rgba(255,255,255,.35)';

  const upper = `M126 ${mt} L132 ${mt - 60} Q138 ${collar + 18} 176 ${collar + 4} L232 ${collar} Q280 ${collar + 30} 322 ${collar + 20}
    L350 ${tongue + 8} Q372 ${tongue - 4} 394 ${tongue + 8} L404 ${collar} L612 ${mt - 52} Q694 ${mt - 32} 714 ${mt} Z`;
  const heel = `M126 ${mt} L132 ${mt - 60} Q138 ${collar + 30} 160 ${collar + 16} L226 ${collar + 30} Q248 ${mt - 50} 262 ${mt} Z`;
  const mudguard = `M286 ${mt} L292 ${mt - 18} Q470 ${mt - 28} 606 ${mt - 40} Q690 ${mt - 36} 714 ${mt} Z`;
  // Eyestay: a band parallel to the throat line.
  const eyestay = `M404 ${collar} L612 ${mt - 52} L604 ${mt - 26} L384 ${collar + 30} Z`;

  const laces: string[] = [];
  const eyelets: string[] = [];
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.6) / 6.6;
    const x = 404 + (612 - 404) * t;
    const y = collar + (mt - 52 - collar) * t;
    laces.push(`<path d="M${x - 10} ${y - 14} L${x + 16} ${y + 6}" stroke="${p.lace}" stroke-width="9" stroke-linecap="square"/>`);
    laces.push(`<path d="M${x - 10} ${y - 14} L${x + 16} ${y + 6}" stroke="${ink}" stroke-width="1.2" opacity=".5"/>`);
    eyelets.push(`<circle cx="${x - 4}" cy="${y + 16}" r="3.2" fill="${ink}" opacity=".55"/>`);
  }

  const midsole = `M120 ${mt} L704 ${mt} Q726 ${mt + 4} 726 ${mt + 30} L726 ${mt + 40} L120 ${mt + 40} Q110 ${mt + 20} 120 ${mt} Z`;
  const outsole = `M120 ${mt + 40} L726 ${mt + 40} Q726 ${mt + 62} 702 ${mt + 64} L138 ${mt + 64} Q118 ${mt + 62} 120 ${mt + 40} Z`;
  const window = runner
    ? `<rect x="168" y="${mt + 10}" width="120" height="22" fill="${p.accent}" opacity=".9"/><rect x="168" y="${mt + 10}" width="120" height="22" fill="none" stroke="${ink}" stroke-width="1.5"/>`
    : '';

  return `
  <ellipse cx="420" cy="${mt + 72}" rx="300" ry="10" fill="#E4E4E7"/>
  <path d="${outsole}" fill="${p.outsole}" stroke="${ink}" stroke-width="2"/>
  <path d="${midsole}" fill="${p.midsole}" stroke="${ink}" stroke-width="2"/>
  ${window}
  <path d="M130 ${mt + 20} L716 ${mt + 20}" stroke="${ink}" stroke-width="1" stroke-dasharray="2 6" opacity=".6"/>
  <path d="${upper}" fill="${p.base}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="${mudguard}" fill="${p.overlay}" stroke="${ink}" stroke-width="1.8"/>
  <path d="M296 ${mt - 10} Q470 ${mt - 20} 606 ${mt - 31}" fill="none" stroke="${stitch}" stroke-width="1.5" stroke-dasharray="5 5"/>
  <path d="${heel}" fill="${p.overlay}" stroke="${ink}" stroke-width="1.8"/>
  <path d="${eyestay}" fill="${p.overlay}" stroke="${ink}" stroke-width="1.6"/>
  <rect x="146" y="${collar + 30}" width="26" height="40" fill="${p.accent}" stroke="${ink}" stroke-width="1.5" transform="rotate(-8 159 ${collar + 50})"/>
  ${eyelets.join('')}
  ${laces.join('')}
  <path d="M232 ${collar} Q280 ${collar + 30} 322 ${collar + 20}" fill="none" stroke="${ink}" stroke-width="3"/>`;
}

function soleSvg(colorway: string) {
  const p = palette(colorway);
  const outline =
    'M150 300 C150 236 204 222 262 230 C332 240 382 252 442 236 C522 214 644 212 680 270 C704 312 692 352 662 370 C612 398 522 386 442 368 C382 352 332 364 262 372 C202 378 150 362 150 300 Z';
  const lines: string[] = [];
  for (let x = 170; x < 690; x += 18) lines.push(`<path d="M${x} 200 L${x + 30} 400" stroke="rgba(17,17,17,.22)" stroke-width="5"/>`);
  return `
  <defs><clipPath id="sole"><path d="${outline}"/></clipPath></defs>
  <path d="${outline}" fill="${p.outsole}"/>
  <g clip-path="url(#sole)">${lines.join('')}
    <ellipse cx="590" cy="300" rx="62" ry="48" fill="none" stroke="rgba(17,17,17,.35)" stroke-width="3"/>
    <ellipse cx="590" cy="300" rx="38" ry="28" fill="none" stroke="rgba(17,17,17,.35)" stroke-width="3"/>
    <rect x="330" y="250" width="110" height="110" fill="${p.midsole}" opacity=".85"/>
  </g>
  <path d="${outline}" fill="none" stroke="rgba(17,17,17,.55)" stroke-width="2.4"/>`;
}

const cache = new Map<string, string>();

export function sneakerRender(colorway: string, silhouette: string, view: RenderView = 'side'): string {
  const key = `${colorway}|${silhouette}|${view}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const shape = shapeOf(silhouette);
  let body: string;
  let viewBox = '0 0 800 600';
  if (view === 'sole') body = soleSvg(colorway);
  else {
    body = sideSvg(colorway, shape);
    if (view === 'medial') body = `<g transform="translate(840 0) scale(-1 1)">${body}</g>`;
    if (view === 'detail') viewBox = shape === 'high' ? '300 80 440 330' : '330 150 420 315';
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice"><rect x="-100" y="-100" width="1000" height="800" fill="#F4F4F5"/>${body}</svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' '))}`;
  cache.set(key, uri);
  return uri;
}

/** Use real photography when it exists; swap placeholder tiles for a generated render. */
export function resolveImage(
  image: { url: string; alt: string } | null | undefined,
  product: { colorway: string; silhouette: string; title: string },
  view: RenderView = 'side',
): { src: string; alt: string } {
  if (image?.url && !/placehold\.co|placeholder/i.test(image.url)) return { src: image.url, alt: image.alt };
  return { src: sneakerRender(product.colorway, product.silhouette, view), alt: `${product.title}, ${viewLabel[view].toLowerCase()} view` };
}

/** Gallery angles for a product detail page. */
export function galleryImages(product: { colorway: string; silhouette: string; title: string; images: { url: string; alt: string }[] }) {
  const real = product.images.filter((i) => !/placehold\.co|placeholder/i.test(i.url));
  if (real.length) return real.map((i) => ({ src: i.url, alt: i.alt, label: i.alt }));
  return renderViews.map((v) => ({ ...resolveImage(null, product, v), label: viewLabel[v] }));
}
