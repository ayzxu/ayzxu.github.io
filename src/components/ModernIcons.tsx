/* ModernIcons — full-color app and folder icons for the modern theme, the
   counterpart to the 1-bit PixelIcons. One component, keyed by id, so every
   place that shows an icon (desktop, Dock, folders, phone home screen) can
   swap it by theme.

   Drawn the way macOS draws its icons, on a 64-unit grid lit from above:
   - apps are superellipse tiles (52 units, the macOS proportion) holding a
     real object (a screen in its bezel, machined gears, a carved knight, a
     pen on paper) with its own light, material and contact shadow;
   - folders are the blue macOS folder, the subject embossed on the front;
   - documents are white pages with a turned-down corner;
   - the Trash is a perforated metal can, open at the top.
   Each instance namespaces its gradient, clip and filter ids with useId, so
   the same icon can appear many times on one page. */

import { useId, type ReactNode } from 'react';

export type ModernIconId =
  // desktop icons
  | 'readme'
  | 'projects'
  | 'fun'
  | 'about'
  | 'resume'
  | 'chess'
  | 'campus'
  | 'derby'
  | 'writings'
  | 'apps'
  | 'trash'
  // apps inside the Apps folder and the Apple menu
  | 'music'
  | 'terminal'
  | 'asteroids'
  | 'moore'
  | 'calc'
  | 'paint'
  | 'andywrite'
  | 'settings'
  | 'puzzle'
  // generic kinds
  | 'folder'
  | 'document'
  /** An essay: a page carrying AndyWrite's badge */
  | 'andywrite-doc';

type ModernIconProps = {
  id: ModernIconId;
  className?: string;
};

/* --- Geometry ------------------------------------------------------------- */

/** A superellipse (|x|^n + |y|^n = 1): the continuous-corner app tile */
function squircle(x: number, y: number, w: number, h: number, n = 5): string {
  const a = w / 2;
  const b = h / 2;
  const steps = 144;
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = x + a + a * Math.sign(c) * Math.abs(c) ** (2 / n);
    const py = y + b + b * Math.sign(s) * Math.abs(s) ** (2 / n);
    pts.push(`${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

/** A gear outline: `teeth` trapezoid teeth between radii `ri` and `ro` */
function gear(cx: number, cy: number, ro: number, ri: number, teeth: number): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    for (const [r, da] of [
      [ri, -step * 0.3],
      [ro, -step * 0.17],
      [ro, step * 0.17],
      [ri, step * 0.3],
    ]) {
      pts.push(`${(cx + r * Math.cos(a + da)).toFixed(2)} ${(cy + r * Math.sin(a + da)).toFixed(2)}`);
    }
  }
  return `M${pts.join('L')}Z`;
}

/** A pie slice from the centre, angles in degrees clockwise from east */
function wedge(cx: number, cy: number, r: number, from: number, to: number): string {
  const p = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  };
  return `M${cx} ${cy}L${p(from)}A${r} ${r} 0 0 1 ${p(to)}Z`;
}

/* The macOS app grid: the tile is 52 of 64 units, a little above centre so
   its shadow has room to fall */
const TILE = squircle(6, 5.4, 52, 52);
const BADGE = squircle(36.5, 42.5, 16, 16);
const GEAR_OUTER = gear(32, 31.4, 21.6, 19.2, 32);
const GEAR_INNER = gear(32, 31.4, 13.6, 11.6, 14);

const FOLDER_BACK =
  'M4 15.6C4 13.7 5.6 12.1 7.5 12.1H21.4C22.7 12.1 23.9 12.7 24.6 13.7L26.1 15.8C26.8 16.7 27.8 17.3 29 17.3H56.5C58.4 17.3 60 18.9 60 20.8V51.6C60 53.5 58.4 55.1 56.5 55.1H7.5C5.6 55.1 4 53.5 4 51.6Z';
const FOLDER_FRONT =
  'M4 23.6C4 21.7 5.6 20.1 7.5 20.1H56.5C58.4 20.1 60 21.7 60 23.6V51.6C60 53.5 58.4 55.1 56.5 55.1H7.5C5.6 55.1 4 53.5 4 51.6Z';

const PAGE =
  'M15.6 4.5H40L51 15.5V56.9C51 58.3 49.8 59.5 48.4 59.5H15.6C14.2 59.5 13 58.3 13 56.9V7.1C13 5.7 14.2 4.5 15.6 4.5Z';
const PAGE_FOLD = 'M40 4.5V12.9C40 14.3 41.2 15.5 42.6 15.5H51Z';

/** A fountain-pen nib, upright, tip down, centred on (32, 32) */
const NIB =
  'M32 50L24.6 35C23.4 32.4 23.9 29.4 25.9 27.4L28 25.3V15.5C28 14.7 28.7 14 29.5 14H34.5C35.3 14 36 14.7 36 15.5V25.3L38.1 27.4C40.1 29.4 40.6 32.4 39.4 35Z';

const KNIGHT =
  'M24 41C24 37 25.8 34.2 28 32.1L22.2 32.6C20.2 32.8 18.7 31 19.4 29.2L21.1 25.9C23.2 22.1 26.8 19.6 30 18.6L32.5 14.5L34.6 18.1C39.2 19.6 42.2 25.2 42.2 32C42.2 35.8 41.3 38.8 40 41Z';

const PUZZLE =
  'M20 20H28.5A4.5 4.5 0 1 1 35.5 20H44V28.5A4.5 4.5 0 1 1 44 35.5V44H20V35.5A4.5 4.5 0 1 0 20 28.5Z';

/* The Trash's perforations: rows of slots wrapping round the can, narrower
   toward its sides and dipping in front, as on a cylinder seen from above */
const TRASH_TOP = 14.6;
const TRASH_FOOT = 54.4;
const TRASH_HOLES = (() => {
  const out: { x: number; y: number; w: number; h: number; o: number }[] = [];
  const cols = [-1.1, -0.733, -0.367, 0, 0.367, 0.733, 1.1];
  for (let r = 0; r < 8; r++) {
    const y = 21.2 + r * 4.15;
    const t = (y - TRASH_TOP) / (TRASH_FOOT - TRASH_TOP);
    const half = 19.2 - 3.6 * t - 2.7;
    for (const a of cols) {
      out.push({
        x: 32 + (half * Math.sin(a)) / Math.sin(1.1),
        y: y + 1.1 * Math.cos(a),
        w: 2.1 * Math.cos(a) + 0.45,
        h: 2.5,
        o: 0.3 + 0.28 * Math.cos(a),
      });
    }
  }
  return out;
})();

/* --- Shared materials ----------------------------------------------------- */

type ArtProps = { p: string };

const ref = (p: string, key: string) => `url(#${p}-${key})`;

function Grad({
  id,
  stops,
  x1 = 0,
  y1 = 0,
  x2 = 0,
  y2 = 1,
}: {
  id: string;
  stops: [number, string, number?][];
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}) {
  return (
    <linearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      {stops.map(([o, c, a], i) => (
        <stop key={i} offset={o} stopColor={c} stopOpacity={a ?? 1} />
      ))}
    </linearGradient>
  );
}

function Radial({
  id,
  cx = 0.5,
  cy = 0.5,
  r = 0.5,
  fx,
  fy,
  stops,
}: {
  id: string;
  cx?: number;
  cy?: number;
  r?: number;
  fx?: number;
  fy?: number;
  stops: [number, string, number?][];
}) {
  return (
    <radialGradient id={id} cx={cx} cy={cy} r={r} fx={fx ?? cx} fy={fy ?? cy}>
      {stops.map(([o, c, a], i) => (
        <stop key={i} offset={o} stopColor={c} stopOpacity={a ?? 1} />
      ))}
    </radialGradient>
  );
}

/** Filters and gradients every icon draws with */
function Materials({ p }: ArtProps) {
  return (
    <defs>
      {/* The icon's own shadow: a tight contact shadow and a soft one under it */}
      <filter id={`${p}-drop`} x="-30%" y="-25%" width="160%" height="170%" colorInterpolationFilters="sRGB">
        <feDropShadow dx="0" dy="0.6" stdDeviation="0.5" floodColor="#000" floodOpacity="0.28" />
        <feDropShadow dx="0" dy="1.8" stdDeviation="1.7" floodColor="#000" floodOpacity="0.2" />
      </filter>
      {/* Objects resting on a tile */}
      <filter id={`${p}-lift`} x="-30%" y="-30%" width="160%" height="170%" colorInterpolationFilters="sRGB">
        <feDropShadow dx="0" dy="0.8" stdDeviation="0.7" floodColor="#000" floodOpacity="0.32" />
      </filter>
      {/* Set into a surface: a shadow under the top inside edge */}
      <filter id={`${p}-inset`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
        <feComponentTransfer in="SourceAlpha" result="hole">
          <feFuncA type="table" tableValues="1 0" />
        </feComponentTransfer>
        <feGaussianBlur in="hole" stdDeviation="0.9" />
        <feOffset dy="0.9" result="blur" />
        <feFlood floodColor="#000" floodOpacity="0.55" />
        <feComposite in2="blur" operator="in" />
        <feComposite in2="SourceAlpha" operator="in" result="shade" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="shade" />
        </feMerge>
      </filter>
      <filter id={`${p}-soft`} x="-40%" y="-80%" width="180%" height="260%">
        <feGaussianBlur stdDeviation="1" />
      </filter>
      {/* Light on the top edge, a little weight at the foot */}
      <Grad
        id={`${p}-rim`}
        stops={[
          [0, '#ffffff', 0.7],
          [0.14, '#ffffff', 0.12],
          [0.6, '#000000', 0],
          [1, '#000000', 0.22],
        ]}
      />
      <radialGradient id={`${p}-sheen`} cx="0.5" cy="0" r="0.85">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.24" />
        <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** The app tile: body, sheen, the object, then the rim over all */
function Tile({
  p,
  from,
  to,
  children,
}: ArtProps & { from: string; to: string; children: ReactNode }) {
  return (
    <>
      <defs>
        <Grad id={`${p}-tile`} stops={[[0, from], [1, to]]} />
        <clipPath id={`${p}-tclip`}>
          <path d={TILE} />
        </clipPath>
      </defs>
      <path d={TILE} fill={ref(p, 'tile')} filter={ref(p, 'drop')} />
      <path d={TILE} fill={ref(p, 'sheen')} />
      <g clipPath={ref(p, 'tclip')}>
        {children}
        <path d={TILE} fill="none" stroke={ref(p, 'rim')} strokeWidth="1.2" />
      </g>
    </>
  );
}

/** The blue macOS folder; `glyph` (drawn in currentColor) is embossed on the front */
function Folder({ p, glyph }: ArtProps & { glyph?: ReactNode }) {
  return (
    <>
      <defs>
        <Grad id={`${p}-fback`} stops={[[0, '#4aa9f3'], [1, '#2b8be0']]} />
        <Grad id={`${p}-ffront`} stops={[[0, '#86cffb'], [0.5, '#6cc0f8'], [1, '#55b0f3']]} />
        <Grad id={`${p}-flip`} stops={[[0, '#ffffff', 0.75], [1, '#ffffff', 0]]} />
        <clipPath id={`${p}-fclip`}>
          <path d={FOLDER_FRONT} />
        </clipPath>
      </defs>
      <g filter={ref(p, 'drop')}>
        <path d={FOLDER_BACK} fill={ref(p, 'fback')} />
        {/* the front's shadow on the back */}
        <path d={FOLDER_FRONT} fill="#0d5fae" opacity="0.32" transform="translate(0 -0.9)" />
        <path d={FOLDER_FRONT} fill={ref(p, 'ffront')} />
      </g>
      <g clipPath={ref(p, 'fclip')}>
        <rect x="4" y="20.1" width="56" height="1.4" fill={ref(p, 'flip')} />
        <path d={FOLDER_FRONT} fill="none" stroke="#0b5aa8" strokeOpacity="0.18" strokeWidth="0.8" />
      </g>
      {glyph && (
        <>
          {/* Embossed: a light lip under a darker, recessed glyph */}
          <g color="#ffffff" opacity="0.5" transform="translate(0 0.7)">
            {glyph}
          </g>
          <g color="#2d86d6" opacity="0.85">
            {glyph}
          </g>
        </>
      )}
    </>
  );
}

/** A white page with a turned-down corner; `children` is what's printed on it */
function Page({ p, children }: ArtProps & { children?: ReactNode }) {
  return (
    <>
      <defs>
        <Grad id={`${p}-page`} stops={[[0, '#ffffff'], [1, '#f3f3f6']]} />
        <Grad id={`${p}-fold`} x1={0} y1={1} x2={1} y2={0} stops={[[0, '#f7f7f9'], [0.5, '#e6e6ea'], [1, '#c9c9cf']]} />
      </defs>
      <path d={PAGE} fill={ref(p, 'page')} filter={ref(p, 'drop')} />
      <path d={PAGE} fill="none" stroke="#000" strokeOpacity="0.1" strokeWidth="0.5" />
      {/* the corner's shadow on the page */}
      <path d="M40 15.5H51L49.6 17.2H41.4Z" fill="#000" opacity="0.06" />
      <path d={PAGE_FOLD} fill={ref(p, 'fold')} stroke="#000" strokeOpacity="0.12" strokeWidth="0.5" strokeLinejoin="round" />
      {children}
    </>
  );
}

/** Lines of text on a page */
function TextLines({ x = 18, ys, ws, fill = '#c9c9cf' }: { x?: number; ys: number[]; ws: number[]; fill?: string }) {
  return (
    <g fill={fill}>
      {ys.map((y, i) => (
        <rect key={y} x={x} y={y} width={ws[i % ws.length]} height="1.6" rx="0.8" />
      ))}
    </g>
  );
}

const SYSTEM_FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', 'Segoe UI', Arial, sans-serif";

/* --- Embossed folder glyphs (currentColor, centred on the front panel) ---- */

const GLYPH_CODE = (
  <path
    d="M25.5 32.8L21 37.3L25.5 41.8M38.5 32.8L43 37.3L38.5 41.8M34 31.3L30 43.3"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

const GLYPH_SPARKLE = (
  <path
    fill="currentColor"
    d="M30.5 29.3C31.3 33.7 32.4 34.8 36.8 35.6C32.4 36.4 31.3 37.5 30.5 41.9C29.7 37.5 28.6 36.4 24.2 35.6C28.6 34.8 29.7 33.7 30.5 29.3ZM38.2 28.3C38.6 30.3 39.1 30.8 41 31.2C39.1 31.6 38.6 32.1 38.2 34.1C37.8 32.1 37.3 31.6 35.4 31.2C37.3 30.8 37.8 30.3 38.2 28.3Z"
  />
);

const GLYPH_PERSON = (
  <path
    fill="currentColor"
    d="M32 29.5A3.9 3.9 0 1 1 32 37.3A3.9 3.9 0 1 1 32 29.5ZM24.6 44.9C24.6 40.8 27.9 38.7 32 38.7C36.1 38.7 39.4 40.8 39.4 44.9Z"
  />
);

/* The nib with its breather hole and slit cut through */
const GLYPH_NIB = (
  <path
    fill="currentColor"
    fillRule="evenodd"
    d={`${NIB}M32 31.6A2.4 2.4 0 1 0 32 36.4A2.4 2.4 0 1 0 32 31.6ZM31.25 36.8H32.75V47.4H31.25Z`}
    transform="translate(32 37.7) rotate(45) scale(0.56) translate(-32 -32)"
  />
);

const GLYPH_GRID = (
  <g fill="currentColor">
    <rect x="25.6" y="30.9" width="5.8" height="5.8" rx="1.6" />
    <rect x="32.6" y="30.9" width="5.8" height="5.8" rx="1.6" />
    <rect x="25.6" y="37.9" width="5.8" height="5.8" rx="1.6" />
    <rect x="32.6" y="37.9" width="5.8" height="5.8" rx="1.6" />
  </g>
);

/* --- The artwork ---------------------------------------------------------- */

const ART: Record<ModernIconId, (props: ArtProps) => ReactNode> = {
  /* Folders */
  folder: ({ p }) => <Folder p={p} />,
  projects: ({ p }) => <Folder p={p} glyph={GLYPH_CODE} />,
  fun: ({ p }) => <Folder p={p} glyph={GLYPH_SPARKLE} />,
  about: ({ p }) => <Folder p={p} glyph={GLYPH_PERSON} />,
  writings: ({ p }) => <Folder p={p} glyph={GLYPH_NIB} />,
  apps: ({ p }) => <Folder p={p} glyph={GLYPH_GRID} />,

  /* Documents */
  document: ({ p }) => (
    <Page p={p}>
      <TextLines ys={[11.5, 16, 20.5, 25, 29.5, 34, 38.5, 43, 47.5]} ws={[20, 28, 26, 28, 22, 28, 27, 24, 15]} />
    </Page>
  ),
  readme: ({ p }) => (
    <Page p={p}>
      <rect x="18" y="10.5" width="16" height="3" rx="1.5" fill="#1a7cf0" />
      <TextLines ys={[18, 22.5, 27, 31.5, 36, 40.5, 45, 49.5]} ws={[28, 26, 28, 20, 28, 24, 27, 14]} />
    </Page>
  ),
  resume: ({ p }) => (
    <Page p={p}>
      <defs>
        <Grad id={`${p}-av`} stops={[[0, '#9ac9f8'], [1, '#3d84dc']]} />
        <clipPath id={`${p}-avc`}>
          <circle cx="21.6" cy="13.4" r="4.4" />
        </clipPath>
      </defs>
      <circle cx="21.6" cy="13.4" r="4.4" fill={ref(p, 'av')} />
      <g clipPath={ref(p, 'avc')} fill="#ffffff">
        <circle cx="21.6" cy="12.2" r="1.7" />
        <ellipse cx="21.6" cy="17.6" rx="3.3" ry="2.9" />
      </g>
      <rect x="28.4" y="10.4" width="9.4" height="2.2" rx="1.1" fill="#48484c" />
      <rect x="28.4" y="14.4" width="6.6" height="1.5" rx="0.75" fill="#aeaeb4" />
      <rect x="18" y="21.6" width="8" height="1.8" rx="0.9" fill="#1a7cf0" />
      <TextLines ys={[25.4, 28.8, 32.2]} ws={[28, 24, 26]} />
      <rect x="18" y="36.4" width="8" height="1.8" rx="0.9" fill="#1a7cf0" />
      <TextLines ys={[40.2, 43.6]} ws={[26, 20]} />
      {/* PDF in outlines, so the tiny badge isn't read as part of the app's name. */}
      <path fill="none" stroke="#e5483f" strokeWidth=".85"
        d="M26.6 54.6v-4h1.6a1.1 1.1 0 0 1 0 2.2h-1.6 M30.8 50.6v4h1a2 2 0 0 0 0-4z M38 50.6h-2.6v4m0-2h2" />
    </Page>
  ),
  'andywrite-doc': ({ p }) => (
    <Page p={p}>
      <defs>
        <Grad id={`${p}-badge`} stops={[[0, '#6f8eff'], [1, '#2a44cc']]} />
      </defs>
      <TextLines ys={[11.5, 16, 20.5, 25, 29.5, 34]} ws={[20, 28, 26, 28, 22, 27]} />
      <TextLines ys={[38.5, 43]} ws={[15, 12]} />
      <path d={BADGE} fill={ref(p, 'badge')} filter={ref(p, 'lift')} />
      <path d={NIB} fill="#ffffff" transform="translate(44.5 50.5) rotate(45) scale(0.3) translate(-32 -32)" />
    </Page>
  ),

  /* The Trash: a perforated metal can, open at the top */
  trash: ({ p }) => (
    <>
      <defs>
        <Grad
          id={`${p}-can`}
          x2={1}
          y2={0}
          stops={[
            [0, '#b3b3ba'],
            [0.18, '#dcdce1'],
            [0.42, '#fafafb'],
            [0.62, '#f1f1f4'],
            [0.86, '#cfcfd5'],
            [1, '#a9a9b1'],
          ]}
        />
        <Grad id={`${p}-lip`} stops={[[0, '#ffffff'], [1, '#c3c3c9']]} />
        <Grad id={`${p}-mouth`} stops={[[0, '#5c5c63'], [1, '#9d9da5']]} />
        <clipPath id={`${p}-canclip`}>
          <path d={`M12.8 ${TRASH_TOP}L16.4 ${TRASH_FOOT}Q32 60.4 47.6 ${TRASH_FOOT}L51.2 ${TRASH_TOP}Z`} />
        </clipPath>
      </defs>
      <g filter={ref(p, 'drop')}>
        <path d={`M12.8 ${TRASH_TOP}L16.4 ${TRASH_FOOT}Q32 60.4 47.6 ${TRASH_FOOT}L51.2 ${TRASH_TOP}Z`} fill={ref(p, 'can')} />
        <ellipse cx="32" cy={TRASH_TOP} rx="20.2" ry="4.4" fill={ref(p, 'lip')} />
      </g>
      <g clipPath={ref(p, 'canclip')}>
        {/* the rim's shadow on the can */}
        <ellipse cx="32" cy={TRASH_TOP + 2.2} rx="20" ry="4.2" fill="#000" opacity="0.1" />
        {TRASH_HOLES.map((h, i) => (
          <g key={i}>
            <rect x={h.x - h.w / 2} y={h.y + 0.5} width={h.w} height={h.h} rx={Math.min(h.w, h.h) / 2.4} fill="#ffffff" opacity="0.7" />
            <rect x={h.x - h.w / 2} y={h.y} width={h.w} height={h.h} rx={Math.min(h.w, h.h) / 2.4} fill="#4d4d55" opacity={h.o} />
          </g>
        ))}
        <path
          d={`M12.8 ${TRASH_TOP}L16.4 ${TRASH_FOOT}Q32 60.4 47.6 ${TRASH_FOOT}L51.2 ${TRASH_TOP}`}
          fill="none"
          stroke="#000"
          strokeOpacity="0.16"
          strokeWidth="0.8"
        />
      </g>
      <ellipse cx="32" cy={TRASH_TOP} rx="20.2" ry="4.4" fill="none" stroke="#000" strokeOpacity="0.16" strokeWidth="0.5" />
      <ellipse cx="32" cy={TRASH_TOP + 0.15} rx="17.8" ry="3.1" fill={ref(p, 'mouth')} />
      <ellipse cx="32" cy={TRASH_TOP + 0.15} rx="17.8" ry="3.1" fill="none" stroke="#000" strokeOpacity="0.2" strokeWidth="0.4" />
    </>
  ),

  /* Apps */
  campus: ({ p }) => (
    <Tile p={p} from="#5aaaf0" to="#cde7fb">
      <defs>
        <Grad id={`${p}-brick`} stops={[[0, '#f3dfb2'], [1, '#cfab72']]} />
        <Grad id={`${p}-side`} stops={[[0, '#dcc08b'], [1, '#b48f58']]} />
        <Grad id={`${p}-lawn`} stops={[[0, '#82c556'], [1, '#3b8531']]} />
        <Grad id={`${p}-dome`} x2={1} y2={0} stops={[[0, '#7fa99a'], [0.4, '#b9d6c9'], [1, '#5e8a7b']]} />
        <Grad id={`${p}-glass`} stops={[[0, '#6f8db0'], [1, '#2f4561']]} />
        <Radial id={`${p}-leaf`} cx={0.4} cy={0.3} r={0.7} stops={[[0, '#7fc65a'], [1, '#2f7a2c']]} />
      </defs>
      {/* a cloud */}
      <g fill="#ffffff" opacity="0.85">
        <ellipse cx="17" cy="15.5" rx="6.5" ry="2.6" />
        <ellipse cx="21" cy="13.6" rx="4" ry="2.8" />
      </g>
      {/* the lawn, mown in stripes */}
      <path d="M4 44.2C18 41.6 46 41.6 60 44.2V60H4Z" fill={ref(p, 'lawn')} />
      <g fill="#ffffff" opacity="0.08">
        <path d="M22 43L14 60H20L26 42.6Z" />
        <path d="M34 42.4L36 60H42L38 42.4Z" />
        <path d="M46 42.8L56 60H60V56L50 43.2Z" />
      </g>
      {/* the walk up to the door */}
      <path d="M29.6 43.4H34.4L38.5 60H25.5Z" fill="#ece4d0" />
      {/* the hall: two wings, a rotunda, a copper dome */}
      <g filter={ref(p, 'lift')}>
        <rect x="11" y="31" width="42" height="12.8" fill={ref(p, 'brick')} />
        <rect x="11" y="29.6" width="42" height="1.8" fill="#e9d5a6" />
        <rect x="11" y="31.4" width="42" height="0.6" fill="#a8844f" opacity="0.5" />
        <rect x="24.5" y="25.6" width="15" height="18.2" fill={ref(p, 'side')} />
        <path d="M24 26.2C24 18.6 40 18.6 40 26.2Z" fill={ref(p, 'dome')} />
        <rect x="23.6" y="25.4" width="16.8" height="1.4" rx="0.4" fill="#ecdcb5" />
        <ellipse cx="29" cy="22.4" rx="1.6" ry="2.4" fill="#ffffff" opacity="0.35" />
        {/* columns of the rotunda */}
        <g fill="#f6e8c6">
          <rect x="25.8" y="27.4" width="1.3" height="15.8" />
          <rect x="29.3" y="27.4" width="1.3" height="15.8" />
          <rect x="33.4" y="27.4" width="1.3" height="15.8" />
          <rect x="36.9" y="27.4" width="1.3" height="15.8" />
        </g>
        <g fill={ref(p, 'glass')}>
          {[13.6, 18.2, 42, 46.6].map((x) => (
            <g key={x}>
              <rect x={x} y="33.4" width="3" height="3.6" rx="0.4" />
              <rect x={x} y="38.6" width="3" height="3.6" rx="0.4" />
            </g>
          ))}
          <path d="M30.8 43.8V38.6C30.8 37.2 33.2 37.2 33.2 38.6V43.8Z" />
        </g>
        <rect x="31.5" y="12.8" width="0.9" height="6.6" fill="#6a6f74" />
        <path d="M32.4 12.8H38.2L36.6 14.5L38.2 16.2H32.4Z" fill="#c41230" />
      </g>
      {/* two trees in front */}
      <g filter={ref(p, 'lift')}>
        <rect x="9.6" y="41" width="1.4" height="6" fill="#6b4a2f" />
        <circle cx="10.3" cy="38.6" r="5.2" fill={ref(p, 'leaf')} />
        <rect x="53" y="41.6" width="1.4" height="5.6" fill="#6b4a2f" />
        <circle cx="53.7" cy="39.4" r="4.6" fill={ref(p, 'leaf')} />
      </g>
    </Tile>
  ),

  /* Desktop Derby: a red kart on a kerbed corner, the chequered flag behind */
  derby: ({ p }) => (
    <Tile p={p} from="#62b3f2" to="#d8ecfb">
      <defs>
        <Grad id={`${p}-road`} stops={[[0, '#6b6f76'], [1, '#3b3e44']]} />
        <Grad id={`${p}-body`} stops={[[0, '#ff4a5e'], [0.55, '#c41230'], [1, '#86091f']]} />
        <Grad id={`${p}-grass`} stops={[[0, '#7ec653'], [1, '#3e8a31']]} />
      </defs>
      {/* the lawn and the track sweeping across it */}
      <path d="M0 38C16 34 44 34 64 38V64H0Z" fill={ref(p, 'grass')} />
      <path d="M0 50C18 42 46 41 64 45V60C44 55 20 56 0 64Z" fill={ref(p, 'road')} />
      <g>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
          <path key={k} d={`M${k * 8} ${49.6 - k * 0.7}l8 -0.7v2.2l-8 0.7z`} fill={k % 2 ? '#ffffff' : '#d0202f'} />
        ))}
      </g>
      {/* the flag on its pole */}
      <rect x="45" y="9" width="1.2" height="26" fill="#3d4047" />
      <g>
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3].map((c) => (
            <rect key={`${r}${c}`} x={46.2 + c * 3.2} y={9.6 + r * 3.2} width="3.2" height="3.2" fill={(r + c) % 2 ? '#111111' : '#ffffff'} />
          )),
        )}
      </g>
      {/* the kart, side on, nose left */}
      <g filter={ref(p, 'lift')}>
        <ellipse cx="31" cy="55.6" rx="17" ry="2.2" fill="#000" opacity="0.35" />
        <path d="M13 50.5C13 46.5 17 45 22 45H40L47 47.5C49 48.3 49.6 50.4 48.6 51.6H14C13.4 51.6 13 51.2 13 50.5Z" fill={ref(p, 'body')} />
        <path d="M44 41H50.5V43H44Z" fill="#1e1f23" />
        <path d="M46 43L44.6 47" stroke="#1e1f23" strokeWidth="1.2" />
        {/* the driver: helmet and shoulders */}
        <path d="M28 45C28 41.5 30.5 40 33 40H35.5L37 45Z" fill="#26324a" />
        <circle cx="32.6" cy="36.4" r="4.4" fill="#f4f1ea" />
        <path d="M29.2 36.4H35.6V38.4H29.2Z" fill="#2f3a52" opacity="0.85" />
        <path d="M27.8 45L23 41.4" stroke="#1e1f23" strokeWidth="1.3" strokeLinecap="round" />
        {/* wheels */}
        {[19, 43].map((x) => (
          <g key={x}>
            <circle cx={x} cy="52.2" r="4.4" fill="#141414" />
            <circle cx={x} cy="52.2" r="1.9" fill="#c5c9ce" />
          </g>
        ))}
        {/* speed lines */}
        <g stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" opacity="0.85">
          <path d="M52 45H59" />
          <path d="M53 49H61" />
        </g>
      </g>
    </Tile>
  ),

  chess: ({ p }) => (
    <Tile p={p} from="#3f9c64" to="#124d33">
      <defs>
        <Radial id={`${p}-spot`} cx={0.5} cy={0.25} r={0.6} stops={[[0, '#ffffff', 0.22], [1, '#ffffff', 0]]} />
        <Grad id={`${p}-ivory`} x2={1} y2={0} stops={[[0, '#fffef9'], [0.45, '#f5ecd8'], [1, '#c5b088']]} />
        <Grad
          id={`${p}-turned`}
          x2={1}
          y2={0}
          stops={[
            [0, '#d9c9a4'],
            [0.3, '#fffaf0'],
            [0.55, '#f1e6cf'],
            [1, '#b7a178'],
          ]}
        />
      </defs>
      <rect x="0" y="0" width="64" height="64" fill={ref(p, 'spot')} />
      {/* its shadow on the felt */}
      <ellipse cx="32.6" cy="51.4" rx="14" ry="2.6" fill="#000" opacity="0.4" filter={ref(p, 'soft')} />
      <path d={KNIGHT} fill={ref(p, 'ivory')} stroke="#a89068" strokeOpacity="0.5" strokeWidth="0.5" />
      {/* the mane, the eye, the nostril */}
      <path d="M36.6 20.4C39.8 23.2 41 27.8 40.6 33" fill="none" stroke="#c2ad85" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M35 19.4C37.8 22 38.8 26 38.4 30" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="0.6" strokeLinecap="round" />
      <ellipse cx="28.8" cy="23.9" rx="1.15" ry="0.95" fill="#3d2f1d" />
      <circle cx="21.4" cy="29.6" r="0.6" fill="#8d7754" />
      {/* the turned base */}
      <rect x="22.6" y="40.6" width="18.8" height="3.4" rx="1.2" fill={ref(p, 'turned')} />
      <path d="M21.4 47.4C21.4 45.5 22.9 44 24.8 44H39.2C41.1 44 42.6 45.5 42.6 47.4V47.8H21.4Z" fill={ref(p, 'turned')} />
      <rect x="19.2" y="47.2" width="25.6" height="4" rx="1.8" fill={ref(p, 'turned')} />
      <rect x="19.2" y="47.2" width="25.6" height="1" rx="0.5" fill="#ffffff" opacity="0.45" />
    </Tile>
  ),

  music: ({ p }) => (
    <Tile p={p} from="#ff9168" to="#ee355f">
      <defs>
        <Radial id={`${p}-disc`} cx={0.5} cy={0.45} r={0.55} stops={[[0, '#3a3a40'], [1, '#101012']]} />
        <Radial id={`${p}-label`} cx={0.4} cy={0.35} r={0.7} stops={[[0, '#ffe7da'], [1, '#ff8d68']]} />
        <Radial id={`${p}-metal`} cx={0.35} cy={0.3} r={0.75} stops={[[0, '#ffffff'], [1, '#a4a4ab']]} />
      </defs>
      <g filter={ref(p, 'lift')}>
        <circle cx="29" cy="35" r="18" fill={ref(p, 'disc')} />
      </g>
      <g fill="none" stroke="#ffffff" strokeWidth="0.45">
        {[16.4, 15, 13.6, 12.2, 10.8, 9.4].map((r, i) => (
          <circle key={r} cx="29" cy="35" r={r} strokeOpacity={0.05 + (i % 2) * 0.04} />
        ))}
      </g>
      {/* light catching the grooves */}
      <path d={wedge(29, 35, 17.6, 205, 238)} fill="#ffffff" opacity="0.13" />
      <path d={wedge(29, 35, 17.6, 25, 58)} fill="#ffffff" opacity="0.1" />
      <circle cx="29" cy="35" r="6.4" fill={ref(p, 'label')} />
      <circle cx="29" cy="35" r="1.1" fill="#1a1a1d" />
      {/* the tonearm */}
      <g filter={ref(p, 'lift')}>
        <circle cx="48.6" cy="15.6" r="4.4" fill={ref(p, 'metal')} />
        <path d="M48.6 15.6L47 30.4L41.6 36" fill="none" stroke="#5d5d63" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M48.6 15.6L47 30.4L41.6 36" fill="none" stroke="#f0f0f3" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="38.8" y="34.6" width="4.4" height="3.2" rx="0.7" fill="#d4d4d9" transform="rotate(-44 41 36.2)" />
        <circle cx="48.6" cy="15.6" r="1.6" fill="#7d7d84" />
      </g>
    </Tile>
  ),

  terminal: ({ p }) => (
    <Tile p={p} from="#f4f4f6" to="#a9aab0">
      <defs>
        <Grad id={`${p}-screen`} stops={[[0, '#36363b'], [1, '#121214']]} />
        <Grad id={`${p}-glare`} x2={1} y2={1} stops={[[0, '#ffffff', 0.1], [0.5, '#ffffff', 0.02], [0.5, '#ffffff', 0], [1, '#ffffff', 0]]} />
      </defs>
      <rect x="10.4" y="10.2" width="43.2" height="40.4" rx="5" fill={ref(p, 'screen')} filter={ref(p, 'inset')} />
      <rect x="10.4" y="10.2" width="43.2" height="40.4" rx="5" fill={ref(p, 'glare')} />
      <rect x="10.4" y="10.2" width="43.2" height="40.4" rx="5" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="0.5" />
      <path
        d="M16.2 17.6L22.4 22.2L16.2 26.8"
        fill="none"
        stroke="#f2f2f4"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="24.8" y="25.2" width="8.2" height="2.4" rx="0.8" fill="#f2f2f4" />
      {/* the stand's shadow line on the bezel */}
      <rect x="10.4" y="52.4" width="43.2" height="0.8" rx="0.4" fill="#000" opacity="0.1" />
    </Tile>
  ),

  moore: ({ p }) => (
    <Tile p={p} from="#ffd772" to="#f08a24">
      <defs>
        <Grad id={`${p}-cog`} stops={[[0, '#6aa6ff'], [1, '#2c5fc4']]} />
        <Grad id={`${p}-foe`} stops={[[0, '#ff8a75'], [1, '#c23c2c']]} />
      </defs>
      {/* the desk, and the wire along it */}
      <rect x="0" y="50" width="64" height="14" fill="#8a4a12" opacity="0.55" />
      <rect x="0" y="53.5" width="64" height="1.6" fill="#3d2208" opacity="0.7" />
      {/* theirs, further off */}
      <g stroke="#1c1e2b" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M44.5 44 V50 M49.5 44 V50" fill="none" />
        <path d="M53.5 34.4 L56.6 34.8 L56.6 39.2 L53.5 39.6 L53.4 39.8 L55.3 42.2 L52.2 45.3 L49.8 43.4 L49.6 43.5 L49.2 46.6 L44.8 46.6 L44.4 43.5 L44.2 43.4 L41.8 45.3 L38.7 42.2 L40.6 39.8 L40.5 39.6 L37.4 39.2 L37.4 34.8 L40.5 34.4 L40.6 34.2 L38.7 31.8 L41.8 28.7 L44.2 30.6 L44.4 30.5 L44.8 27.4 L49.2 27.4 L49.6 30.5 L49.8 30.6 L52.2 28.7 L55.3 31.8 L53.4 34.2 Z" fill={ref(p, 'foe')} />
      </g>
      <circle cx="44.6" cy="36" r="1.9" fill="#ffffff" />
      <circle cx="44" cy="36" r="0.9" fill="#1c1e2b" />
      {/* yours */}
      <g stroke="#1c1e2b" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M22 41 V50 M32 41 V50 M21 50.4 H25.5 M31 50.4 H35.5" fill="none" />
        <path d="M38.6 24.4 L43.6 25.2 L43.6 32.8 L38.6 33.6 L38.5 34.0 L41.4 38.0 L36.0 43.4 L32.0 40.5 L31.6 40.6 L30.8 45.6 L23.2 45.6 L22.4 40.6 L22.0 40.5 L18.0 43.4 L12.6 38.0 L15.5 34.0 L15.4 33.6 L10.4 32.8 L10.4 25.2 L15.4 24.4 L15.5 24.0 L12.6 20.0 L18.0 14.6 L22.0 17.5 L22.4 17.4 L23.2 12.4 L30.8 12.4 L31.6 17.4 L32.0 17.5 L36.0 14.6 L41.4 20.0 L38.5 24.0 Z" fill={ref(p, 'cog')} />
      </g>
      <circle cx="27" cy="29" r="4" fill="#e9b24a" stroke="#1c1e2b" strokeWidth="1.4" opacity="0.35" />
      <g>
        <circle cx="25" cy="27" r="3.4" fill="#ffffff" stroke="#1c1e2b" strokeWidth="1" />
        <circle cx="33.4" cy="27" r="3.4" fill="#ffffff" stroke="#1c1e2b" strokeWidth="1" />
        <circle cx="26.2" cy="27.2" r="1.5" fill="#1c1e2b" />
        <circle cx="34.6" cy="27.2" r="1.5" fill="#1c1e2b" />
      </g>
    </Tile>
  ),

  asteroids: ({ p }) => (
    <Tile p={p} from="#222870" to="#05061a">
      <defs>
        <Radial id={`${p}-nebula`} cx={0.3} cy={0.3} r={0.55} stops={[[0, '#8a5ce0', 0.55], [1, '#8a5ce0', 0]]} />
        <Radial id={`${p}-planet`} cx={0.3} cy={0.25} r={0.8} stops={[[0, '#6fc3ff'], [0.6, '#2a69c2'], [1, '#0f2350']]} />
        <Radial id={`${p}-rock`} cx={0.35} cy={0.3} r={0.75} stops={[[0, '#e3ddd3'], [0.55, '#8d867d'], [1, '#3b3733']]} />
        <Radial id={`${p}-flame`} cx={0.5} cy={0.2} r={0.8} stops={[[0, '#fff2b8'], [0.5, '#ffa53b'], [1, '#ff5a1f', 0]]} />
      </defs>
      <rect x="0" y="0" width="64" height="64" fill={ref(p, 'nebula')} />
      <g fill="#ffffff">
        <circle cx="15.5" cy="15" r="0.7" opacity="0.9" />
        <circle cx="30" cy="11.5" r="0.5" opacity="0.6" />
        <circle cx="50.5" cy="12.5" r="0.6" opacity="0.8" />
        <circle cx="12.5" cy="31" r="0.45" opacity="0.6" />
        <circle cx="25" cy="53" r="0.5" opacity="0.5" />
        <circle cx="46" cy="27.5" r="0.4" opacity="0.7" />
      </g>
      {/* a planet's limb, with its air lit */}
      <circle cx="54" cy="58" r="17" fill={ref(p, 'planet')} />
      <circle cx="54" cy="58" r="17" fill="none" stroke="#9fdcff" strokeOpacity="0.7" strokeWidth="0.9" />
      {/* the big rock and a small one */}
      <g filter={ref(p, 'lift')}>
        <path d="M13.5 37.5L17.4 29.6L25.6 28L31.6 32.8L31.4 41.2L26.4 47.6L18.2 47.4L13.6 43Z" fill={ref(p, 'rock')} stroke="#2e2b28" strokeOpacity="0.4" strokeWidth="0.5" strokeLinejoin="round" />
        <path d="M37.8 20.6L41.6 16.6L46.6 17.6L48.2 22.4L45.4 26.4L40 25.8Z" fill={ref(p, 'rock')} stroke="#2e2b28" strokeOpacity="0.4" strokeWidth="0.5" strokeLinejoin="round" />
      </g>
      <g>
        <ellipse cx="21" cy="35.4" rx="2.4" ry="1.9" fill="#2f2b27" opacity="0.45" />
        <path d="M18.7 36.2A2.4 1.9 0 0 0 23.3 36.2" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="0.5" />
        <ellipse cx="26.6" cy="42" rx="1.5" ry="1.2" fill="#2f2b27" opacity="0.45" />
        <ellipse cx="43.2" cy="20.8" rx="1.2" ry="1" fill="#2f2b27" opacity="0.45" />
      </g>
      {/* the ship, under thrust */}
      <g transform="translate(40.5 40) rotate(38)">
        <ellipse cx="0" cy="8.4" rx="2.6" ry="4.6" fill={ref(p, 'flame')} />
        <path d="M0 -6.6L4.6 5.4L0 3.3L-4.6 5.4Z" fill="#ffffff" />
        <path d="M0 -6.6L0 3.3L-4.6 5.4Z" fill="#d6dbe8" />
      </g>
    </Tile>
  ),

  calc: ({ p }) => (
    <Tile p={p} from="#5b5b61" to="#1d1d20">
      <defs>
        <Grad id={`${p}-light`} stops={[[0, '#e6e6e4'], [1, '#bdbdbb']]} />
        <Grad id={`${p}-dark`} stops={[[0, '#6a6a70'], [1, '#48484d']]} />
        <Grad id={`${p}-op`} stops={[[0, '#ffb340'], [1, '#f58a07']]} />
      </defs>
      <text
        x="49.5"
        y="19.6"
        textAnchor="end"
        fontFamily={SYSTEM_FONT}
        fontSize="9"
        fontWeight="300"
        fill="#ffffff"
      >
        42
      </text>
      <g filter={ref(p, 'lift')}>
        {[0, 1, 2, 3].map((row) =>
          [0, 1, 2, 3].map((col) => {
            const fill = col === 3 ? 'op' : row === 0 ? 'light' : 'dark';
            return <circle key={`${row}${col}`} cx={17 + col * 10} cy={27 + row * 8.6} r="3.7" fill={ref(p, fill)} />;
          }),
        )}
      </g>
      <g fill="none" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round">
        <path d="M45.5 27H48.5" />
        <path d="M47 34.1V37.1M45.5 35.6H48.5" />
        <path d="M45.5 43.4H48.5M45.5 45.2H48.5" />
      </g>
    </Tile>
  ),

  paint: ({ p }) => (
    <Tile p={p} from="#ffffff" to="#e4e7ee">
      <defs>
        <Grad id={`${p}-wood`} x2={1} y2={1} stops={[[0, '#f4cf9a'], [1, '#c4874a']]} />
        <Grad id={`${p}-handle`} stops={[[0, '#ef5a4f'], [1, '#a91f26']]} />
        <Grad id={`${p}-ferrule`} stops={[[0, '#f4f4f6'], [1, '#9b9ba2']]} />
      </defs>
      {/* the palette, with its thumb hole */}
      <path
        filter={ref(p, 'lift')}
        fillRule="evenodd"
        fill={ref(p, 'wood')}
        d="M11.5 35C11.5 23.6 23.4 15.6 35 16.4C46 17.2 52.6 24.4 50.6 32.4C49.6 36.6 44.4 36.4 41.8 39C39.2 41.6 42.4 45.4 40 49C37.2 53.2 29.4 54 23.2 52C16 49.6 11.5 43.2 11.5 35ZM21.8 40.8A2.9 2.9 0 1 0 21.8 46.6A2.9 2.9 0 1 0 21.8 40.8Z"
      />
      <path
        d="M14 31C16.4 23.6 25 18.4 34 18.6"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.45"
        strokeWidth="0.8"
        strokeLinecap="round"
      />
      {/* paint */}
      {(
        [
          [21, 28.6, '#ff3b30'],
          [29.4, 23.6, '#ffcc00'],
          [38.6, 23.2, '#34c759'],
          [45.4, 28.8, '#0a84ff'],
          [30.4, 33.6, '#ffffff'],
        ] as [number, number, string][]
      ).map(([x, y, c]) => (
        <g key={c}>
          <circle cx={x} cy={y} r="3.4" fill={c} stroke="#000" strokeOpacity="0.12" strokeWidth="0.4" />
          <ellipse cx={x - 1} cy={y - 1.2} rx="1.3" ry="0.8" fill="#ffffff" opacity="0.6" />
        </g>
      ))}
      {/* the brush */}
      <g transform="translate(33.5 40.5) rotate(38)" filter={ref(p, 'lift')}>
        <path d="M0 0C1.2 -0.6 3.4 -1.7 6.2 -1.9V1.9C3.4 1.7 1.2 0.6 0 0Z" fill="#0a84ff" />
        <path d="M2.6 -1.1C3.8 -1.6 5 -1.85 6.2 -1.9V1.9C5 1.85 3.8 1.6 2.6 1.1Z" fill="#3a2d22" />
        <rect x="6" y="-2.1" width="5.4" height="4.2" rx="0.6" fill={ref(p, 'ferrule')} />
        <path d="M11.2 -2.1L28 -1.1C28.6 -1.1 29 -0.6 29 0C29 0.6 28.6 1.1 28 1.1L11.2 2.1Z" fill={ref(p, 'handle')} />
      </g>
    </Tile>
  ),

  andywrite: ({ p }) => (
    <Tile p={p} from="#6b8dff" to="#2640c6">
      <defs>
        <Grad id={`${p}-paper`} stops={[[0, '#fffefb'], [1, '#efede6']]} />
        <Grad id={`${p}-barrel`} stops={[[0, '#55555c'], [0.35, '#1e1e22'], [1, '#050506']]} />
        <Grad id={`${p}-steel`} stops={[[0, '#ffffff'], [1, '#a9adb8']]} />
        <Grad id={`${p}-gold`} stops={[[0, '#ffe8a3'], [1, '#c3912f']]} />
      </defs>
      {/* a sheet of ruled paper */}
      <g transform="rotate(-7 31 33)" filter={ref(p, 'lift')}>
        <rect x="15" y="11.5" width="30" height="39" rx="1.4" fill={ref(p, 'paper')} />
        <g fill="#b9c8ee">
          {[19, 23.2, 27.4, 31.6, 35.8, 40, 44.2].map((y) => (
            <rect key={y} x="17" y={y} width="26" height="0.6" />
          ))}
        </g>
        <rect x="20.6" y="11.5" width="0.6" height="39" fill="#f08c8c" opacity="0.75" />
      </g>
      {/* a fountain pen across it */}
      <g transform="translate(19.5 50.5) rotate(-48)" filter={ref(p, 'lift')}>
        <path d="M0 0L9.4 -2.3V2.3Z" fill={ref(p, 'steel')} />
        <path d="M0.6 0H7.6" stroke="#4b4f5a" strokeWidth="0.35" />
        <circle cx="7.4" cy="0" r="0.55" fill="#4b4f5a" />
        <rect x="9.2" y="-2.5" width="5.2" height="5" rx="0.6" fill={ref(p, 'barrel')} />
        <rect x="14.2" y="-2.9" width="1.4" height="5.8" fill={ref(p, 'gold')} />
        <path d="M15.6 -2.9H36.2C37.6 -2.9 38.6 -1.6 38.6 0C38.6 1.6 37.6 2.9 36.2 2.9H15.6Z" fill={ref(p, 'barrel')} />
        <rect x="27" y="-3.15" width="1" height="6.3" fill={ref(p, 'gold')} />
        <rect x="16.2" y="-2.2" width="20.4" height="0.7" rx="0.35" fill="#ffffff" opacity="0.28" />
      </g>
    </Tile>
  ),

  settings: ({ p }) => (
    <Tile p={p} from="#9d9da4" to="#55555c">
      <defs>
        <Grad id={`${p}-steel`} x1={0} y1={0} x2={1} y2={1} stops={[[0, '#fbfbfc'], [0.5, '#d2d2d7'], [1, '#8c8c93']]} />
        <Grad id={`${p}-steel2`} x1={0} y1={0} x2={1} y2={1} stops={[[0, '#f1f1f3'], [1, '#9a9aa1']]} />
        <Grad id={`${p}-well`} stops={[[0, '#2c2c30'], [1, '#57575d']]} />
        <Radial id={`${p}-hub`} cx={0.38} cy={0.32} r={0.75} stops={[[0, '#ffffff'], [1, '#9e9ea5']]} />
      </defs>
      <g filter={ref(p, 'lift')}>
        <path d={GEAR_OUTER} fill={ref(p, 'steel')} />
      </g>
      <circle cx="32" cy="31.4" r="16.4" fill={ref(p, 'well')} filter={ref(p, 'inset')} />
      <g filter={ref(p, 'lift')}>
        <path d={GEAR_INNER} fill={ref(p, 'steel2')} />
      </g>
      <circle cx="32" cy="31.4" r="8.4" fill={ref(p, 'well')} filter={ref(p, 'inset')} />
      <circle cx="32" cy="31.4" r="5.6" fill={ref(p, 'hub')} filter={ref(p, 'lift')} />
      <circle cx="32" cy="31.4" r="1.8" fill="#3a3a3f" />
    </Tile>
  ),

  puzzle: ({ p }) => (
    <Tile p={p} from="#5fe0cf" to="#0e9aa1">
      <defs>
        <Grad id={`${p}-piece`} x2={1} y2={1} stops={[[0, '#ffffff'], [1, '#cdeeea']]} />
      </defs>
      <g filter={ref(p, 'lift')}>
        <path
          d={PUZZLE}
          transform="translate(-3.4 2.9)"
          fill={ref(p, 'piece')}
          stroke={ref(p, 'piece')}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </g>
      <path
        d={PUZZLE}
        transform="translate(-3.4 2.9)"
        fill="none"
        stroke="#0b7f86"
        strokeOpacity="0.25"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </Tile>
  ),
};

export function ModernIcon({ id, className }: ModernIconProps) {
  // useId's characters aren't all safe inside url(#…); keep letters and digits
  const p = `mi${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" className={className} overflow="visible" aria-hidden focusable="false">
      <Materials p={p} />
      {ART[id]({ p })}
    </svg>
  );
}
