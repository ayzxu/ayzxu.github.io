/* Every circuit the derby knows. Phase 1 has the one; the Mac desktop,
   the chessboard, the Carnival at night and the orbit join it here. */

import type { TrackDef } from '../track';
import { CAMPUS_CIRCUIT } from './campus';

export const TRACKS: TrackDef[] = [CAMPUS_CIRCUIT];

export const trackById = (id: string): TrackDef => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
