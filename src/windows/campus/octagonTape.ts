/* octagonTape — the last of a fight as it was drawn: where every joint of everybody was, and their gloves, sixty times a second. When the
   end of it's seen again it's this that's drawn, and in between the frames too, so it's as smooth slowed right down as it was. It goes back
   far enough for a knockdown to be seen again once they've been counted out from it (all of it's a bit over two megabytes). */

import { fight } from './octagonState';

/** How many frames are kept, and how near together (s): sixteen seconds of them. A quicker screen than that's every other one is */
export const FRAMES = 980;
export const APART = 1 / 60;

export class Tape {
  /** round and round: the first of them's at `first` */
  private all: Float32Array | null = null;
  private readonly at = new Float64Array(FRAMES);
  private first = 0;
  private n = 0;
  private size = 0;
  /** where it was last looked at (it's nearly always the next one on) */
  private from = 0;

  /** Everything there is to be kept of a frame, in the order it's always in */
  constructor(private readonly parts: () => Float32Array[]) {}

  clear() {
    this.first = this.n = this.from = 0;
  }
  private when = (i: number) => this.at[(this.first + i) % FRAMES];
  /** How far back it goes, and up to when (on the fight's clock) */
  span(): [number, number] | null {
    return this.n ? [this.when(0), this.when(this.n - 1)] : null;
  }

  /** This frame, as it's been drawn */
  keep(clock = fight.clock) {
    if (this.n) {
      const last = this.when(this.n - 1);
      // (begun again)
      if (clock < last - 0.5) this.clear();
      // (nothing's gone on, or not enough to be worth another)
      else if (clock - last < APART * 0.8) return;
    }
    const parts = this.parts();
    if (!this.all) {
      this.size = parts.reduce((s, p) => s + p.length, 0);
      this.all = new Float32Array(this.size * FRAMES);
    }
    if (this.n === FRAMES) {
      this.first = (this.first + 1) % FRAMES;
      this.n--;
    }
    const slot = (this.first + this.n) % FRAMES;
    let o = slot * this.size;
    for (const p of parts) {
      this.all.set(p, o);
      o += p.length;
    }
    this.at[slot] = clock;
    this.n++;
  }

  /** As it was then, back where it came from. Not if there's nothing of it */
  show(clock: number): boolean {
    const { n, all, size } = this;
    if (!n || !all) return false;
    let i = Math.min(this.from, n - 1);
    while (i > 0 && this.when(i) > clock) i--;
    while (i < n - 1 && this.when(i + 1) <= clock) i++;
    this.from = i;
    const j = Math.min(i + 1, n - 1);
    const k = j > i ? Math.max(0, Math.min(1, (clock - this.when(i)) / (this.when(j) - this.when(i)))) : 0;
    let a = ((this.first + i) % FRAMES) * size;
    let b = ((this.first + j) % FRAMES) * size;
    for (const p of this.parts()) for (let q = 0; q < p.length; q++, a++, b++) p[q] = all[a] + (all[b] - all[a]) * k;
    return true;
  }
}
