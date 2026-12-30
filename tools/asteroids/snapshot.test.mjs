import { afterEach, expect, it, vi } from 'vitest';
import { writeFile } from 'node:fs/promises';

vi.mock('node:fs/promises', () => ({ writeFile: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.resetModules();
});

it('publishes only public NeoWs fields, with no request URLs or credentials', async () => {
  const key = 'test-private-key';
  vi.stubEnv('NASA_API_KEY', key);
  const day = new Date().toISOString().slice(0, 10);
  const fetch = vi.fn(async (url, options) => {
    expect(url.hostname).toBe('api.nasa.gov');
    expect(url.searchParams.get('api_key')).toBe(key);
    expect(options.redirect).toBe('error');
    const links = { self: url.href };
    if (url.pathname.endsWith('/feed')) {
      const neo = {
        id: '123', name: 'Test', links, estimated_diameter: { meters: {} },
        close_approach_data: [
          { close_approach_date: '2020-01-01' },
          { close_approach_date: day, relative_velocity: {}, miss_distance: { kilometers: '420000' } },
        ],
      };
      return Response.json({ links, near_earth_objects: { [day]: [neo, { ...neo, id: '../wrong' }] } });
    }
    return Response.json({ links, orbital_data: { links, semi_major_axis: '1.2' } });
  });
  vi.stubGlobal('fetch', fetch);
  await import('./snapshot.mjs');
  expect(fetch).toHaveBeenCalledTimes(2);
  const json = writeFile.mock.calls[0][1];
  expect(json).not.toMatch(/test-private-key|api_key|api.nasa.gov/);
  const { days, orbits } = JSON.parse(json);
  expect(days[day].map((n) => n.id)).toEqual(['123']);
  expect(orbits['123'].semi_major_axis).toBe('1.2');
});

it('makes no requests when the secret is absent', async () => {
  vi.stubEnv('NASA_API_KEY', '');
  vi.stubEnv('VITE_NASA_API_KEY', '');
  vi.stubGlobal('fetch', vi.fn());
  await import('./snapshot.mjs');
  expect(fetch).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});
