/* fencePaint — painting the Fence, the way students have since the 1920s:
   a base coat, a second colour laid over it in a pattern, and a message in
   big letters along both sides. Kept in localStorage (it's yours until you
   paint over it), and shareable as a link (?fence=…) that opens the campus
   in front of it, painted that way, without touching the visitor's own. */

export type FencePattern = 'solid' | 'stripes' | 'dots' | 'band';

export type FencePaint = {
  /** colours, as #rrggbb */
  base: string;
  accent: string;
  ink: string;
  pattern: FencePattern;
  /** the message, at most MESSAGE_MAX characters (may be empty) */
  text: string;
};

export const PATTERNS: { id: FencePattern; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
  { id: 'band', label: 'Band' },
];

/** The paints in the bucket: Carnegie red, and the usual suspects */
export const SWATCHES = ['#c41230', '#1f4fa3', '#f2b705', '#2a8c4a', '#7b3fa0', '#ef6c1a', '#111111', '#f4f1ea'];

export const MESSAGE_MAX = 28;

export const DEFAULT_PAINT: FencePaint = { base: '#c41230', accent: '#f4f1ea', ink: '#f4f1ea', pattern: 'solid', text: '' };

const HEX = /^#[0-9a-f]{6}$/;

/** Only what's valid: an old or hand-made value can't break the Fence */
export function sanitizePaint(raw: unknown): FencePaint {
  const p = { ...DEFAULT_PAINT };
  if (!raw || typeof raw !== 'object') return p;
  const r = raw as Record<string, unknown>;
  for (const k of ['base', 'accent', 'ink'] as const) {
    const v = typeof r[k] === 'string' ? (r[k] as string).toLowerCase() : '';
    if (HEX.test(v)) p[k] = v;
  }
  if (PATTERNS.some((x) => x.id === r.pattern)) p.pattern = r.pattern as FencePattern;
  if (typeof r.text === 'string') p.text = cleanText(r.text);
  return p;
}

/** Printable characters only, one line, trimmed to fit */
export const cleanText = (t: string) =>
  t
    .replace(/[\p{C}]/gu, '')
    .replace(/\s+/g, ' ')
    .slice(0, MESSAGE_MAX);

/* --- Kept, and shared ------------------------------------------------------- */

const STORAGE_KEY = 'andyos-campus-fence-v1';

export function loadPaint(): FencePaint {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitizePaint(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_PAINT };
  }
}

export function savePaint(p: FencePaint) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* no storage: it lasts the visit */
  }
}

/** As it goes in a link: base.accent.ink.pattern.message */
export function encodePaint(p: FencePaint): string {
  return [p.base.slice(1), p.accent.slice(1), p.ink.slice(1), p.pattern, p.text].join('.');
}

export function decodePaint(code: string | null): FencePaint | null {
  if (!code) return null;
  const [base, accent, ink, pattern, ...rest] = code.split('.');
  if (!base || !accent || !ink || !pattern) return null;
  const p = sanitizePaint({ base: `#${base}`, accent: `#${accent}`, ink: `#${ink}`, pattern, text: rest.join('.') });
  return p.base === `#${base.toLowerCase()}` ? p : null;
}

export function paintLink(p: FencePaint): string {
  const q = new URLSearchParams({ fence: encodePaint(p) });
  return `${window.location.origin}${import.meta.env.BASE_URL}cmu/?${q.toString()}`;
}

/* --- The paint itself ------------------------------------------------------- */

/** Pixels a metre along the Fence, and the canvas's height (its 1.6 m) */
export const PAINT_PPM = 64;
export const PAINT_HEIGHT = 128;

/**
 * Paint a canvas `length` metres of Fence long: the base coat (with the
 * blotches of the coats under it), the pattern, and the message, centred,
 * as big as fits.
 */
export function paintCanvas(canvas: HTMLCanvasElement, p: FencePaint, length: number) {
  const w = Math.max(64, Math.min(4096, Math.round(length * PAINT_PPM)));
  canvas.width = w;
  canvas.height = PAINT_HEIGHT;
  const g = canvas.getContext('2d')!;
  const m = w / length; // px a metre
  g.fillStyle = p.base;
  g.fillRect(0, 0, w, PAINT_HEIGHT);
  // decades of coats show through as blotches, a shade either way
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < length * 14; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.07)';
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * PAINT_HEIGHT, 4 + rnd() * 14, 3 + rnd() * 9, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = p.accent;
  if (p.pattern === 'stripes') {
    // diagonal, a hand's width, every 0.9 m
    const step = 0.9 * m;
    const band = 0.3 * m;
    for (let x = -PAINT_HEIGHT; x < w + PAINT_HEIGHT; x += step) {
      g.beginPath();
      g.moveTo(x, PAINT_HEIGHT);
      g.lineTo(x + band, PAINT_HEIGHT);
      g.lineTo(x + band + PAINT_HEIGHT * 0.6, 0);
      g.lineTo(x + PAINT_HEIGHT * 0.6, 0);
      g.fill();
    }
  } else if (p.pattern === 'dots') {
    const step = 0.42 * m;
    for (let row = 0, y = step * 0.5; y < PAINT_HEIGHT; y += step * 0.87, row++)
      for (let x = (row % 2) * step * 0.5; x < w + step; x += step) {
        g.beginPath();
        g.arc(x, y, 0.11 * m, 0, Math.PI * 2);
        g.fill();
      }
  } else if (p.pattern === 'band') {
    g.fillRect(0, PAINT_HEIGHT * 0.62, w, PAINT_HEIGHT * 0.38);
  }
  const text = p.text.trim().toUpperCase();
  if (!text) return;
  // big block letters, as tall as will fit along the Fence
  let size = PAINT_HEIGHT * 0.56;
  g.font = `900 ${size}px Impact, "Arial Black", "Helvetica Neue", sans-serif`;
  const room = w * 0.92;
  const width = g.measureText(text).width;
  if (width > room) {
    size *= room / width;
    g.font = `900 ${size}px Impact, "Arial Black", "Helvetica Neue", sans-serif`;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  // a shadow line in the base colour keeps it legible on any pattern
  g.lineWidth = Math.max(3, size * 0.12);
  g.strokeStyle = p.base;
  g.strokeText(text, w / 2, PAINT_HEIGHT * 0.5);
  g.fillStyle = p.ink;
  g.fillText(text, w / 2, PAINT_HEIGHT * 0.5);
}
