/* wallpapers — the desktop photos, shared by the Desktop (which shows them)
   and Settings (which picks one or shuffles them).

   Portrait photos are cropped by a landscape desktop to about their middle
   half; `focus` is the background-position that keeps the subject (faces,
   the bridge) inside that band. The landscape originals sit centred. The two
   sets alternate so consecutive wallpapers feel different. */

import desktopBg1 from '../assets/backgrounds/bg1.webp';
import desktopBg2 from '../assets/backgrounds/bg2.webp';
import desktopBg3 from '../assets/backgrounds/bg3.webp';
import desktopBg4 from '../assets/backgrounds/bg4.webp';
import desktopBg5 from '../assets/backgrounds/bg5.webp';
import bgPond from '../assets/backgrounds/pond.webp';
import bgBeachNight from '../assets/backgrounds/beach-night.webp';
import bgBayBridgeNight from '../assets/backgrounds/bay-bridge-night.webp';
import bgBayBridgePier from '../assets/backgrounds/bay-bridge-pier.webp';
import bgFriendsNight from '../assets/backgrounds/friends-night.webp';

/** How bright the photo is where glass sits on it: under the menu bar
    (`menu`) and under the Dock (`dock`). Measured from each photo's top 6%
    and bottom 14% as a 16:10 screen crops them; the modern theme's glass and
    the text on it adapt, the way macOS does over a light or dark picture. */
export type Tone = 'light' | 'mid' | 'dark';

export type Wallpaper = {
  src: string;
  focus: string;
  label: string;
  menu: Tone;
  dock: Tone;
};

export const WALLPAPERS: Wallpaper[] = [
  { src: desktopBg1, focus: '50% 50%', label: 'Graduation on the lawn', menu: 'light', dock: 'dark' },
  { src: bgPond, focus: '50% 40%', label: 'Pond', menu: 'light', dock: 'dark' },
  { src: desktopBg2, focus: '50% 50%', label: 'Grads on the grass', menu: 'mid', dock: 'dark' },
  { src: bgBeachNight, focus: '50% 40%', label: 'Beach at night', menu: 'dark', dock: 'dark' },
  { src: desktopBg3, focus: '50% 50%', label: 'Carnegie Mellon campus', menu: 'light', dock: 'dark' },
  { src: bgBayBridgeNight, focus: '50% 60%', label: 'Bay Bridge at night', menu: 'dark', dock: 'dark' },
  { src: desktopBg4, focus: '50% 50%', label: 'Parasailing at the beach', menu: 'mid', dock: 'light' },
  { src: bgBayBridgePier, focus: '50% 55%', label: 'Bay Bridge from the pier', menu: 'light', dock: 'dark' },
  { src: desktopBg5, focus: '50% 50%', label: 'Temple in Japan', menu: 'light', dock: 'mid' },
  { src: bgFriendsNight, focus: '50% 50%', label: 'Friends at night', menu: 'dark', dock: 'dark' },
];
