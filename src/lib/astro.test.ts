/* The night sky's positions against a full ephemeris (astronomy-engine,
   which agrees with JPL's to arcseconds): the Sun, the Moon, the planets and
   a star, over Pittsburgh at many moments across 2026–2027. */

import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import {
  PITTSBURGH,
  PLANET_NAMES,
  altAz,
  fromRaDec,
  moonTopocentric,
  mul,
  planetApparent,
  separation,
  skyFrame,
  sunEquatorial,
  type PlanetName,
} from './astro';
import type { Vec3 } from './kepler';

const DEG = Math.PI / 180;
const site = new A.Observer(PITTSBURGH.latDeg, PITTSBURGH.lonDeg, 300);

/** Their horizon coordinates as one of our horizon vectors (x east, y up, z south) */
function theirs(h: A.HorizontalCoordinates): Vec3 {
  const alt = h.altitude * DEG;
  const az = h.azimuth * DEG;
  return { x: Math.cos(alt) * Math.sin(az), y: Math.sin(alt), z: -Math.cos(alt) * Math.cos(az) };
}

function theirBody(body: A.Body, date: Date): Vec3 {
  const eq = A.Equator(body, date, site, true, true);
  return theirs(A.Horizon(date, site, eq.ra, eq.dec));
}

/** Every 37 hours and 13 minutes through 2026 into 2027, so every hour of
    the night, phase of the Moon and season comes round */
const moments = Array.from({ length: 240 }, (_, k) => new Date(Date.UTC(2026, 0, 1) + k * (37 * 3600 + 13 * 60) * 1000));

const maxError = (f: (d: Date) => number) => Math.max(...moments.map(f)) / DEG;

describe('the sky over Pittsburgh', () => {
  it('puts the Sun within 0.05°', () => {
    const err = maxError((d) => {
      const f = skyFrame(d.getTime());
      return separation(mul(f.horizon, sunEquatorial(f.jd)), theirBody(A.Body.Sun, d));
    });
    expect(err).toBeLessThan(0.05);
  });

  it('puts the Moon within 0.4°, parallax included', () => {
    const err = maxError((d) => {
      const f = skyFrame(d.getTime());
      return separation(mul(f.horizon, moonTopocentric(f).dir), theirBody(A.Body.Moon, d));
    });
    expect(err).toBeLessThan(0.4);
  });

  it("gives the Moon's phase within 2% of its face", () => {
    for (const d of moments) {
      const ours = moonTopocentric(skyFrame(d.getTime())).illuminated;
      expect(Math.abs(ours - A.Illumination(A.Body.Moon, d).phase_fraction)).toBeLessThan(0.02);
    }
  });

  it.each(PLANET_NAMES)('puts %s within 0.1° and its magnitude within 0.8', (p: PlanetName) => {
    for (const d of moments) {
      const f = skyFrame(d.getTime());
      const ours = planetApparent(p, f);
      const body = A.Body[p];
      expect(separation(mul(f.horizon, ours.dir), theirBody(body, d)) / DEG).toBeLessThan(0.1);
      // Saturn's rings and the phases move the real magnitude about; close enough to size a dot
      expect(Math.abs(ours.mag - A.Illumination(body, d).mag)).toBeLessThan(0.8);
    }
  });

  it('turns a J2000 star (Vega, Sirius, Polaris) onto the horizon within 0.05°', () => {
    const stars: [number, number][] = [
      [18.6156, 38.7837],
      [6.7525, -16.7161],
      [2.5303, 89.2641],
    ];
    for (const [ra, dec] of stars) {
      A.DefineStar(A.Body.Star1, ra, dec, 1000);
      const err = maxError((d) => {
        const f = skyFrame(d.getTime());
        return separation(mul(f.j2000ToHorizon, fromRaDec(ra * 15 * DEG, dec * DEG)), theirBody(A.Body.Star1, d));
      });
      expect(err).toBeLessThan(0.05);
    }
  });

  it('has Polaris standing at the latitude, due north', () => {
    const f = skyFrame(Date.UTC(2026, 11, 11, 5));
    const { alt, az } = altAz(mul(f.j2000ToHorizon, fromRaDec(2.5303 * 15 * DEG, 89.2641 * DEG)));
    expect(Math.abs(alt / DEG - PITTSBURGH.latDeg)).toBeLessThan(0.8);
    expect(Math.min(az, 2 * Math.PI - az) / DEG).toBeLessThan(1.2);
  });
});
