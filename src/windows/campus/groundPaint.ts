/* groundPaint — the picture of the ground (world.ts groundMask: where there's lawn, woods, paving, and how
   near a path or a wall it is), painted somewhere else. It's a couple of thousand
   pixels each way and tens of thousands of strokes, and took half a second that nothing else could
   happen in as the campus opened. So what's to be painted is only written down, as
   it would have been painted, and a worker does it (groundPaint.worker.ts).

   Nothing in here but what both of them need. */

/** What's written down: numbers, one after another, and the words they stand for */
export type Job = { w: number; h: number; ops: Float64Array; words: string[] };

const OP = { fillStyle: 0, strokeStyle: 1, composite: 2, width: 3, join: 4, cap: 5, transform: 6, rect: 7, begin: 8, move: 9, line: 10, arc: 11, close: 12, fill: 13, stroke: 14, take: 15 } as const;

/** Drawn on as a canvas is, as far as this goes, and it's all kept */
export class Marks {
  private readonly ops: number[] = [];
  private readonly words: string[] = [];
  private word(op: number, s: string) {
    let i = this.words.indexOf(s);
    if (i < 0) i = this.words.push(s) - 1;
    this.ops.push(op, i);
  }
  set fillStyle(s: string) {
    this.word(OP.fillStyle, s);
  }
  set strokeStyle(s: string) {
    this.word(OP.strokeStyle, s);
  }
  set globalCompositeOperation(s: GlobalCompositeOperation) {
    this.word(OP.composite, s);
  }
  set lineJoin(s: CanvasLineJoin) {
    this.word(OP.join, s);
  }
  set lineCap(s: CanvasLineCap) {
    this.word(OP.cap, s);
  }
  set lineWidth(w: number) {
    this.ops.push(OP.width, w);
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.ops.push(OP.transform, a, b, c, d, e, f);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.ops.push(OP.rect, x, y, w, h);
  }
  beginPath() {
    this.ops.push(OP.begin);
  }
  moveTo(x: number, y: number) {
    this.ops.push(OP.move, x, y);
  }
  lineTo(x: number, y: number) {
    this.ops.push(OP.line, x, y);
  }
  arc(x: number, y: number, r: number, from: number, to: number) {
    this.ops.push(OP.arc, x, y, r, from, to);
  }
  closePath() {
    this.ops.push(OP.close);
  }
  fill() {
    this.ops.push(OP.fill);
  }
  stroke() {
    this.ops.push(OP.stroke);
  }
  /** That's the first picture: what comes after's another, over the top of it */
  take() {
    this.ops.push(OP.take);
  }
  job(w: number, h: number): Job {
    return { w, h, ops: Float64Array.from(this.ops), words: this.words };
  }
}

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Painted, for real. The first picture's colours; and folded into its alpha, how much redder than green the second is at each place */
export function paintJob({ w, h, ops, words }: Job, g: Canvas2D): Uint8Array<ArrayBuffer> {
  let first: Uint8Array<ArrayBuffer> | null = null;
  for (let i = 0; i < ops.length; ) {
    switch (ops[i++]) {
      case OP.fillStyle:
        g.fillStyle = words[ops[i++]];
        break;
      case OP.strokeStyle:
        g.strokeStyle = words[ops[i++]];
        break;
      case OP.composite:
        g.globalCompositeOperation = words[ops[i++]] as GlobalCompositeOperation;
        break;
      case OP.join:
        g.lineJoin = words[ops[i++]] as CanvasLineJoin;
        break;
      case OP.cap:
        g.lineCap = words[ops[i++]] as CanvasLineCap;
        break;
      case OP.width:
        g.lineWidth = ops[i++];
        break;
      case OP.transform:
        g.setTransform(ops[i], ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4], ops[i + 5]);
        i += 6;
        break;
      case OP.rect:
        g.fillRect(ops[i], ops[i + 1], ops[i + 2], ops[i + 3]);
        i += 4;
        break;
      case OP.begin:
        g.beginPath();
        break;
      case OP.move:
        g.moveTo(ops[i], ops[i + 1]);
        i += 2;
        break;
      case OP.line:
        g.lineTo(ops[i], ops[i + 1]);
        i += 2;
        break;
      case OP.arc:
        g.arc(ops[i], ops[i + 1], ops[i + 2], ops[i + 3], ops[i + 4]);
        i += 5;
        break;
      case OP.close:
        g.closePath();
        break;
      case OP.fill:
        g.fill();
        break;
      case OP.stroke:
        g.stroke();
        break;
      case OP.take:
        first = new Uint8Array(g.getImageData(0, 0, w, h).data);
        break;
      default:
        throw new Error('not something that can be painted');
    }
  }
  const near = g.getImageData(0, 0, w, h).data;
  const pixels = first ?? new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) pixels[i * 4 + 3] = Math.max(0, Math.min(255, 128 + near[i * 4] - near[i * 4 + 1]));
  return pixels;
}

/** On a canvas of the page's own, there and then */
function paintHere(job: Job): Uint8Array<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  canvas.width = job.w;
  canvas.height = job.h;
  return paintJob(job, canvas.getContext('2d', { willReadFrequently: true })!);
}

/** Painted, away from the page if there's anywhere to do it (a browser with no such thing, or where it goes wrong: here) */
export function paint(job: Job): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return Promise.resolve(paintHere(job));
  return new Promise((done) => {
    let worker: Worker | null = null;
    const here = () => {
      worker?.terminate();
      worker = null;
      done(paintHere(job));
    };
    try {
      worker = new Worker(new URL('./groundPaint.worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = here;
      worker.onmessage = (e: MessageEvent<Uint8Array<ArrayBuffer> | null>) => {
        if (!e.data) return here();
        worker?.terminate();
        done(e.data);
      };
      worker.postMessage(job);
    } catch {
      here();
    }
  });
}
