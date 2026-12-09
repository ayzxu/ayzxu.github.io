/* Every circuit the derby knows, in the order the title card offers
   them. The Mac desktop, the chessboard and the orbit join them here. */

import type { TrackDef } from '../track';
import { CAMPUS_CIRCUIT } from './campus';
import { SWEEPSTAKES } from './sweepstakes';
import { MIDWAY } from './midway';

export const TRACKS: TrackDef[] = [CAMPUS_CIRCUIT, SWEEPSTAKES, MIDWAY];

export const trackById = (id: string): TrackDef => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
