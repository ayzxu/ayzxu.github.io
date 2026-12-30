/* Shared by Read Me and the progress counter on the phone. */
import type { WindowId } from '../components/windowConfig';

export const README_CHECKLIST = [
  { id: 'projects', label: 'Browse my projects' },
  { id: 'chess', label: 'Play my chess bot' },
  { id: 'writings', label: 'Read my essays' },
  { id: 'derby', label: 'Race Desktop Derby' },
  { id: 'asteroids', label: "Track today’s asteroids" },
  { id: 'about', label: 'See my work history' },
] as const satisfies readonly { id: WindowId; label: string }[];
