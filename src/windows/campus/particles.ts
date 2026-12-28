/* particles — a small pool of glowing points: drift sparks, boost flames,
   puffs of snow. Each lives a moment, falls a little, and fades out. They
   add light rather than cover what's behind them, so they need no sorting,
   and their colours can run brighter than white to catch the bloom. */

import * as THREE from 'three';

function dotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const g = canvas.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

const WARM = 6;

export class Particles {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly base: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly span: Float32Array;
  private readonly gravity: number;
  private next = 0;
  private live = 0;
  /** frames gone by with none: after a few (time for it to have been drawn once, and be ready) there's nothing to draw */
  private idle = 0;

  constructor(count: number, size: number, gravity = 12) {
    this.gravity = gravity;
    this.pos = new Float32Array(count * 3).fill(-1e5);
    this.col = new Float32Array(count * 3);
    this.base = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.span = new Float32Array(count).fill(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size,
      map: dotTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.userData.noAO = true;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: THREE.Color, brightness: number, life: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.life.length;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.base.set([colour.r * brightness, colour.g * brightness, colour.b * brightness], i * 3);
    this.life[i] = life;
    this.span[i] = life;
    this.live = Math.max(this.live, 1);
    this.points.visible = true;
  }

  update(dt: number) {
    if (!this.live) {
      if (++this.idle > WARM) this.points.visible = false;
      return;
    }
    this.idle = 0;
    let any = 0;
    const n = this.life.length;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = i * 3;
      if (this.life[i] <= 0) {
        this.col[k] = this.col[k + 1] = this.col[k + 2] = 0;
        this.pos[k + 1] = -1e5;
        continue;
      }
      any++;
      this.vel[k + 1] -= this.gravity * dt;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      const f = this.life[i] / this.span[i];
      const fade = f * f;
      this.col[k] = this.base[k] * fade;
      this.col[k + 1] = this.base[k + 1] * fade;
      this.col[k + 2] = this.base[k + 2] * fade;
    }
    this.live = any;
    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    const m = this.points.material as THREE.PointsMaterial;
    m.map?.dispose();
    m.dispose();
  }
}
