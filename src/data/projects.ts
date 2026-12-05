/* Projects — each entry is a "document" in the Projects folder that opens
   into its own case-study window. Richer metadata (tech stack, year, impact
   metrics) is rendered consistently by ProjectWindow. */

import squatformAnalyze from '../assets/projectpics/squatform/analyze.webp';
import squatformFeedback from '../assets/projectpics/squatform/feedback.png';
import spoilerblockExtension from '../assets/projectpics/spoilerblock/extension.png';
import spoilerblockRedacted from '../assets/projectpics/spoilerblock/redacted.png';
import spoilerblockFurtherRedaction from '../assets/projectpics/spoilerblock/furtherredaction.webp';
import chessaiGameplay from '../assets/projectpics/chessai/gameplay.png';

import type { WindowId } from '../components/windowConfig';
import type { ImageItem } from './types';

export type Project = {
  /** Stable id — also forms the case-study window id (`project-<slug>`) */
  slug: string;
  title: string;
  date: string;
  year: number;
  /** Technologies, rendered as a consistent tag row in the case study */
  techStack: string[];
  /** Headline metrics / outcomes, rendered as a bulleted "Impact" block */
  impact?: string[];
  description: string;
  link?: string;
  /** Opens a window inside the desktop (e.g. the live Andy Chess app) instead
     of linking out. When set, this takes precedence over `link`. */
  openApp?: WindowId;
  openAppLabel?: string;
  images?: ImageItem[];
};

export const projects: Project[] = [
  {
    slug: 'chess-ai',
    title: "Andy's Chess AI",
    date: 'Jun 2026',
    year: 2026,
    techStack: ['TypeScript', 'Web Workers', 'chess.js', 'Node.js', 'Chess.com API'],
    impact: [
      'Plays at my ~1900 Chess.com rapid level, mistakes fitted to my real games',
      'Runs entirely in the browser — no server, no Stockfish',
      'Retrains on my latest games via an offline data pipeline',
    ],
    description:
      'A chess engine that plays like me, built from my real Chess.com games. ' +
      'It opens with my actual repertoire, leans toward the moves I\'d pick, and ' +
      'makes my mistakes, as often as I make them: its humanizer is fitted to 11,432 ' +
      'of my moves, graded by Stockfish. A hand-written search engine that runs ' +
      'entirely in your browser — no server, no Stockfish. It gets stronger as I do: ' +
      'the bot retrains on my latest games.',
    openApp: 'chess',
    openAppLabel: 'Play Andy Chess',
    images: [{ src: chessaiGameplay, alt: 'Chess AI Gameplay' }],
  },
  {
    slug: 'asteroids',
    title: 'Asteroids – Near-Earth Object Tracker',
    date: 'Jun 2026',
    year: 2026,
    techStack: ['TypeScript', 'WebGL2', 'NASA NeoWs API', 'JPL Small-Body Database'],
    impact: [
      "Today's close approaches to Earth from NASA's NeoWs feed, closest first",
      "Real paths from JPL orbital elements, propagated by solving Kepler's equation",
      'Rendered in WebGL2 and dithered to one bit by a Bayer shader',
    ],
    description:
      'A live map of the asteroids passing Earth today. It pulls NASA\'s Near ' +
      'Earth Object feed, fetches each rock\'s orbital elements from JPL, and ' +
      'draws its real path over the 48 hours either side of its closest ' +
      'approach, with a time bar to scrub through the flyby. No server, no paid ' +
      'API.',
    openApp: 'asteroids',
    openAppLabel: 'Open Asteroids',
  },
  {
    slug: 'squat-form',
    title: 'Squat Form Analyzer',
    date: 'Nov 2025',
    year: 2025,
    techStack: ['Python', 'OpenCV', 'MediaPipe', 'Flask'],
    impact: [
      'Scores squat form 0–100 from a single uploaded video',
      'Actionable feedback on knee tracking, back angle, depth, and alignment',
    ],
    description:
      'Python + OpenCV web application that analyzes squat form from uploaded ' +
      'videos using MediaPipe pose estimation. Provides detailed ratings ' +
      '(0-100) and actionable feedback on knee tracking, back angle, depth, ' +
      'and alignment.',
    link: 'https://github.com/ayzxu/squatform',
    images: [
      { src: squatformAnalyze, alt: 'Squat Form Analysis Interface' },
      { src: squatformFeedback, alt: 'Detailed Feedback' },
    ],
  },
  {
    slug: 'spoiler-block',
    title: 'Spoiler-block Chrome Extension',
    date: 'Nov 2024 - Ongoing',
    year: 2024,
    techStack: ['JavaScript', 'NLP', 'Chrome Extensions API'],
    impact: ['40% increase in spoiler-blocking efficiency'],
    description:
      'NLP-based Chrome extension that blocks spoilers with 40% efficiency increase.',
    link: 'https://github.com/ayzxu/spoilerblock',
    images: [
      { src: spoilerblockExtension, alt: 'Extension Interface' },
      { src: spoilerblockRedacted, alt: 'Spoiler Redaction Example' },
      { src: spoilerblockFurtherRedaction, alt: 'Advanced Redaction Features' },
    ],
  },
  {
    slug: 'campus',
    title: 'Carnegie Mellon, Open World',
    date: 'Dec 2026',
    year: 2026,
    techStack: ['Three.js', 'React Three Fiber', 'OpenStreetMap', 'WebGL'],
    impact: [
      '1,135 buildings, 2,000 roads and paths and 1,900 trees from OpenStreetMap, on the real hills',
      'Walk it in first person or take the flyover, and paint the Fence',
      "Follows the desktop's look: full colour, or dithered to one bit",
    ],
    description:
      "Carnegie Mellon's campus as a world you can walk around, built in Three.js. " +
      "A build script turns OpenStreetMap's buildings, roads and trees and AWS " +
      'elevation tiles into one compact file. The app stands every building on the ' +
      "ground under it, gives CMU's buildings their real heights by hand, and draws " +
      'their windows at the right floor spacing.',
    openApp: 'campus',
    openAppLabel: 'Walk around campus',
  },
];

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}
