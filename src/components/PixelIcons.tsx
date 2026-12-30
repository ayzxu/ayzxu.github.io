/* PixelIcons — hand-drawn 1-bit SVG artwork for the System 1 desktop.
   Every icon is pure black & white with crisp (un-antialiased) edges so it
   reads as authentic Macintosh pixel art at any scale. */

type IconProps = { className?: string };

/* Read Me document — a page with a folded corner and text lines */
export function DocumentIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      <path
        d="M7 2 H21 L26 7 V30 H7 Z"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      <path d="M21 2 V7 H26" fill="none" stroke="#000000" strokeWidth="2" />
      <g stroke="#000000" strokeWidth="2">
        <line x1="11" y1="13" x2="22" y2="13" />
        <line x1="11" y1="17" x2="22" y2="17" />
        <line x1="11" y1="21" x2="22" y2="21" />
        <line x1="11" y1="25" x2="18" y2="25" />
      </g>
    </svg>
  );
}

/* Classic Macintosh folder */
export function FolderIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      <path
        d="M3 9 H12 L15 12 H29 V27 H3 Z"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      <line
        x1="3"
        y1="14"
        x2="29"
        y2="14"
        stroke="#000000"
        strokeWidth="2"
      />
    </svg>
  );
}

/* MacTerminal — a tiny CRT with a prompt and cursor block */
export function TerminalIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      <rect
        x="3"
        y="5"
        width="26"
        height="20"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      <rect x="6" y="8" width="20" height="14" fill="#000000" />
      {/* prompt chevron */}
      <path
        d="M9 11 L13 14 L9 17"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2"
      />
      {/* cursor block */}
      <rect x="15" y="15" width="5" height="3" fill="#ffffff" />
      {/* stand */}
      <rect x="12" y="25" width="8" height="2" fill="#000000" />
      <rect x="9" y="27" width="14" height="2" fill="#000000" />
    </svg>
  );
}

/* Trash can — appears on every desktop */
export function TrashIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* lid */}
      <rect x="7" y="6" width="18" height="3" fill="#000000" />
      <rect x="13" y="3" width="6" height="3" fill="#000000" />
      {/* body */}
      <path
        d="M9 10 H23 L21 30 H11 Z"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      <g stroke="#000000" strokeWidth="2">
        <line x1="13" y1="13" x2="13" y2="27" />
        <line x1="16" y1="13" x2="16" y2="27" />
        <line x1="19" y1="13" x2="19" y2="27" />
      </g>
    </svg>
  );
}

/* Chess knight on a base — the Andy Chess Bot icon */
export function ChessIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* knight head & neck silhouette */}
      <path
        d="M12 28
           V20
           C12 14 14 12 16 10
           L14 7
           L17 5
           L19 8
           C23 10 24 14 24 20
           V28 Z"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* eye */}
      <rect x="18" y="11" width="2" height="2" fill="#000000" />
      {/* mane line */}
      <line x1="16" y1="11" x2="14" y2="18" stroke="#000000" strokeWidth="2" />
      {/* base */}
      <rect
        x="9"
        y="28"
        width="18"
        height="2"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
    </svg>
  );
}

/* Paint brush over a canvas — the Paint app icon */
export function PaintIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* canvas */}
      <rect
        x="3"
        y="8"
        width="22"
        height="20"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* painted squiggle */}
      <path
        d="M6 22 Q10 14 14 19 Q18 24 21 16"
        fill="none"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* brush handle + tip, angled over the corner */}
      <path d="M21 11 L27 3 L30 6 L24 13 Z" fill="#000000" />
      <path d="M19 16 L21 11 L24 13 Z" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
    </svg>
  );
}

/* Lined page with a fountain-pen nib — the AndyWrite icon */
export function AndyWriteIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* page */}
      <rect
        x="5"
        y="2"
        width="20"
        height="28"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* text lines */}
      <g fill="#000000">
        <rect x="9" y="7" width="12" height="2" />
        <rect x="9" y="11" width="12" height="2" />
        <rect x="9" y="15" width="8" height="2" />
      </g>
      {/* nib writing across the lower page */}
      <path d="M28 14 L31 17 L21 27 L17 28 L18 24 Z" fill="#000000" />
      <path d="M18 24 L20 26 L17 28 Z" fill="#ffffff" />
    </svg>
  );
}

/* Beamed eighth notes — the AndyMusic icon */
export function MusicIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* beam — outlined parallelogram, slanting up to the right */}
      <path
        d="M12 7 L27 4 L27 9 L12 12 Z"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* stems */}
      <line x1="13" y1="11" x2="13" y2="24" stroke="#000000" strokeWidth="2.5" />
      <line x1="26" y1="8.5" x2="26" y2="21" stroke="#000000" strokeWidth="2.5" />
      {/* open note heads */}
      <circle cx="9.5" cy="24" r="4" fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
      <circle cx="22.5" cy="21" r="4" fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
    </svg>
  );
}

/* Moore's War — its smallest soldier: a cog on two legs, looking for trouble */
export function MooreIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className}>
      <path d="M23.4 10.1 L26.7 10.5 L26.7 15.5 L23.4 15.9 L23.3 16.2 L25.3 18.8 L21.8 22.3 L19.2 20.3 L18.9 20.4 L18.5 23.7 L13.5 23.7 L13.1 20.4 L12.8 20.3 L10.2 22.3 L6.7 18.8 L8.7 16.2 L8.6 15.9 L5.3 15.5 L5.3 10.5 L8.6 10.1 L8.7 9.8 L6.7 7.2 L10.2 3.7 L12.8 5.7 L13.1 5.6 L13.5 2.3 L18.5 2.3 L18.9 5.6 L19.2 5.7 L21.8 3.7 L25.3 7.2 L23.3 9.8 Z" fill="#ffffff" stroke="#000000" strokeWidth="2" strokeLinejoin="round" />
      <g shapeRendering="crispEdges">
        {/* eyes, and a brow over them */}
        <rect x="12" y="11" width="3" height="4" fill="#000000" />
        <rect x="18" y="11" width="3" height="4" fill="#000000" />
        <rect x="11" y="8" width="5" height="2" fill="#000000" />
        <rect x="17" y="8" width="5" height="2" fill="#000000" />
        {/* legs and feet */}
        <rect x="11" y="23" width="2" height="5" fill="#000000" />
        <rect x="19" y="23" width="2" height="5" fill="#000000" />
        <rect x="10" y="28" width="6" height="2" fill="#000000" />
        <rect x="18" y="28" width="6" height="2" fill="#000000" />
      </g>
    </svg>
  );
}

/* Asteroids — a planet ringed by an orbit with a tumbling rock on it */
export function AsteroidsIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* orbit ring (tilted ellipse) */}
      <ellipse
        cx="16"
        cy="16"
        rx="14"
        ry="7"
        fill="none"
        stroke="#000000"
        strokeWidth="2"
        transform="rotate(-20 16 16)"
      />
      {/* central planet */}
      <circle
        cx="16"
        cy="16"
        r="6"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* a couple of surface pits for the 1-bit globe feel */}
      <rect x="14" y="13" width="2" height="2" fill="#000000" />
      <rect x="17" y="17" width="2" height="2" fill="#000000" />
      {/* the asteroid riding the orbit */}
      <rect x="25" y="9" width="4" height="4" fill="#000000" />
    </svg>
  );
}

/* Campus — a hall with a domed rotunda and a flag, in Hamerschlag's spirit */
export function CampusIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      <rect x="2" y="27" width="28" height="2" fill="#000000" />
      <rect x="4" y="16" width="24" height="11" fill="#ffffff" stroke="#000000" strokeWidth="2" />
      <rect x="12" y="10" width="8" height="6" fill="#ffffff" stroke="#000000" strokeWidth="2" />
      <path d="M12 10 H20 V8 H18 V6 H14 V8 H12 Z" fill="#000000" />
      <rect x="15" y="1" width="2" height="5" fill="#000000" />
      <rect x="17" y="1" width="5" height="3" fill="#000000" />
      <g fill="#000000">
        <rect x="7" y="19" width="2" height="6" />
        <rect x="11" y="19" width="2" height="6" />
        <rect x="15" y="19" width="2" height="6" />
        <rect x="19" y="19" width="2" height="6" />
        <rect x="23" y="19" width="2" height="6" />
      </g>
    </svg>
  );
}

/* Desktop Derby — a kart side on, a chequered flag over it */
export function DerbyIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* the flag */}
      <rect x="20" y="2" width="1" height="13" fill="#000000" />
      <rect x="21" y="2" width="9" height="6" fill="#ffffff" stroke="#000000" strokeWidth="1" />
      <g fill="#000000">
        <rect x="21" y="2" width="3" height="3" />
        <rect x="27" y="2" width="3" height="3" />
        <rect x="24" y="5" width="3" height="3" />
      </g>
      {/* the driver's helmet */}
      <rect x="11" y="12" width="6" height="5" fill="#ffffff" stroke="#000000" strokeWidth="2" />
      <rect x="13" y="14" width="4" height="1" fill="#000000" />
      {/* the kart */}
      <path d="M3 22 V19 H8 L10 17 H22 L27 19 H29 V23 H3 Z" fill="#ffffff" stroke="#000000" strokeWidth="2" />
      <rect x="6" y="20" width="20" height="1" fill="#000000" />
      {/* wheels */}
      <rect x="4" y="23" width="7" height="6" fill="#000000" />
      <rect x="21" y="23" width="7" height="6" fill="#000000" />
      <rect x="6" y="25" width="3" height="2" fill="#ffffff" />
      <rect x="23" y="25" width="3" height="2" fill="#ffffff" />
      {/* the road */}
      <rect x="0" y="30" width="32" height="2" fill="#000000" />
    </svg>
  );
}

/* Control Panel — the System 1 desk accessory: a panel of slider controls */
export function SettingsIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      <rect
        x="3"
        y="4"
        width="26"
        height="24"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="2"
      />
      {/* title strip */}
      <rect x="3" y="4" width="26" height="5" fill="#000000" />
      {/* three slider tracks with their knobs at different settings */}
      <g fill="#000000">
        <rect x="7" y="13" width="18" height="2" />
        <rect x="7" y="18" width="18" height="2" />
        <rect x="7" y="23" width="18" height="2" />
        <rect x="18" y="11" width="4" height="6" />
        <rect x="9" y="16" width="4" height="6" />
        <rect x="14" y="21" width="4" height="6" />
      </g>
      <g fill="#ffffff">
        <rect x="19" y="12" width="2" height="4" />
        <rect x="10" y="17" width="2" height="4" />
        <rect x="15" y="22" width="2" height="4" />
      </g>
    </svg>
  );
}

/* Speaker (sound on) — used by the menu-bar SFX toggle */
export function SpeakerOnIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* speaker body + cone */}
      <path d="M4 12 H10 L17 5 V27 L10 20 H4 Z" fill="currentColor" />
      {/* sound waves */}
      <g stroke="currentColor" strokeWidth="2" fill="none">
        <path d="M21 12 Q23 16 21 20" />
        <path d="M25 9 Q29 16 25 23" />
      </g>
    </svg>
  );
}

/* Speaker (muted) — speaker with a strike-through X */
export function SpeakerOffIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* speaker body + cone */}
      <path d="M4 12 H10 L17 5 V27 L10 20 H4 Z" fill="currentColor" />
      {/* mute X */}
      <g stroke="currentColor" strokeWidth="2.5">
        <line x1="21" y1="12" x2="29" y2="20" />
        <line x1="29" y1="12" x2="21" y2="20" />
      </g>
    </svg>
  );
}

/* Solid 1-bit Apple — used in the menu bar */
export function AppleIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 32 32" className={className} shapeRendering="crispEdges">
      {/* leaf */}
      <path d="M17 3 Q22 3 21 9 Q16 9 17 3 Z" fill="#000000" />
      {/* body with a bite taken from the right */}
      <path
        d="M16 9
           C10 7 4 11 5 19
           C6 27 11 30 14 28
           C15 27 17 27 18 28
           C21 30 26 27 27 19
           C28 12 23 8 18 10
           C20 12 21 15 19 16
           C16 17 14 13 16 9 Z"
        fill="#000000"
      />
    </svg>
  );
}
