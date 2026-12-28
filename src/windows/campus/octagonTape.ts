/* octagonTape — the last few seconds of a fight as it was drawn: where every joint of everybody was, and their gloves, frame by frame. When the
   end of it's seen again it's this that's drawn, and in between the frames too, so it's as smooth slowed right down as it was. */

import { fight } from './octagonState';

/** How long's kept (s), and no more frames than that has room for */
const KEEPS = 7;
const MOST = 460;

export class Tape {
  private readonly frames: Float32Array[] = [];
  private readonly at: number[] = [];
  private from = 0;

  /** Everything there is to be kept of a frame, in the order it's always in */
  constructor(private readonly parts: () => Float32Array[]) {}

  clear() {
    this.from = 0;
    this.spare.push(...this.frames.splice(0));
    this.at.length = 0;
  }
  private readonly spare: Float32Array[] = [];

  /** This frame, as it's been drawn */
  keep(clock = fight.clock) {
    const n = this.at.length;
    // (nothing's gone on, or it's begun again)
    if (n && clock <= this.at[n - 1] + 1e-4) {
      if (clock < this.at[n - 1] - 0.5) this.clear();
      else return;
    }
    const parts = this.parts();
    const f = this.spare.pop() ?? new Float32Array(parts.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of parts) {
      f.set(p, o);
      o += p.length;
    }
    this.frames.push(f);
    this.at.push(clock);
    while (this.at.length > MOST || clock - this.at[0] > KEEPS) {
      this.spare.push(this.frames.shift()!);
      this.at.shift();
    }
    if (this.spare.length > 4) this.spare.length = 4;
  }

  /** As it was then, back where it came from. Not if there's nothing of it */
  show(clock: number): boolean {
    const { at, frames } = this;
    const n = at.length;
    if (!n) return false;
    while (this.from > 0 && at[Math.min(this.from, n - 1)] > clock) this.from--;
    if (this.from > n - 1) this.from = n - 1;
    while (this.from < n - 1 && at[this.from + 1] <= clock) this.from++;
    const i = this.from;
    const j = Math.min(i + 1, n - 1);
    const k = j > i ? Math.max(0, Math.min(1, (clock - at[i]) / (at[j] - at[i]))) : 0;
    const [a, b] = [frames[i], frames[j]];
    let o = 0;
    for (const p of this.parts()) {
      for (let q = 0; q < p.length; q++, o++) p[q] = a[o] + (b[o] - a[o]) * k;
    }
    return true;
  }
}
