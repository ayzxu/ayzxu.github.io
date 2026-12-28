/* The ground's picture, painted off the page (groundPaint.ts) */

import { paintJob, type Job } from './groundPaint';

self.onmessage = (e: MessageEvent<Job>) => {
  const g = new OffscreenCanvas(e.data.w, e.data.h).getContext('2d', { willReadFrequently: true });
  if (!g) {
    self.postMessage(null);
    return;
  }
  const pixels = paintJob(e.data, g);
  self.postMessage(pixels, { transfer: [pixels.buffer] });
};
