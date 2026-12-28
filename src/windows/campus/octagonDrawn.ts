/* octagonDrawn — where each fighter really is this frame, as they're drawn: for the cameras and the noise. In the cage's frame
   (octagon.ts), metres. Nothing in it means anything till `seen.on`. */

export type Place = [x: number, y: number, z: number];
export type Drawn = {
  head: Place;
  chest: Place;
  hips: Place;
  /** left, right: the knuckles, and the balls of the feet */
  hands: [Place, Place];
  feet: [Place, Place];
  /** each foot's just come down (true for the one frame), or is off the canvas */
  stepped: [boolean, boolean];
  /** off their feet: lying, or on the way there */
  down: boolean;
};
const one = (): Drawn => ({ head: [0, 1.6, 0], chest: [0, 1.25, 0], hips: [0, 0.9, 0], hands: [[0, 1.4, 0], [0, 1.4, 0]], feet: [[0, 0, 0], [0, 0, 0]], stepped: [false, false], down: false });
/** You, and them */
export const drawn: [Drawn, Drawn] = [one(), one()];
export const seen = { on: false };
