/* racers — who's in the derby: you, and five from around campus, each on
   a kart from the garage (vehicle.ts) whose wheels and paint give it its
   own stats, and each driving their own way. Their bodies are the campus's
   MakeHuman figures (humans.ts), picked by outfit and coloured here.

   Later phases add Andy's pixel sprite, the AndyAI cursor and character
   select; a profile is all a new racer needs. */

import type { Garage } from '../campus/vehicle';

export type Driving = {
  /** 0…1: how close to the kart's top speed they dare, and how clean their line is */
  skill: number;
  /** 0…1: how often they drift a corner rather than steer round it */
  drift: number;
  /** metres off the centreline they like to run (positive: left) */
  lane: number;
  /** how much their line wanders, metres */
  wobble: number;
};

export type RacerProfile = {
  id: string;
  name: string;
  /** a word on who they are, for the grid and the results */
  note: string;
  garage: Garage;
  /** which figure (humans.ts outfit name and sex) and its colours */
  figure: { outfit: string; sex: 'male' | 'female'; skin: string; hair: string; top: string; bottom: string; heavy: number };
  /** null for whoever's at the keys */
  driving: Driving | null;
  /** the colour they're marked in on the map and the standings */
  colour: string;
};

export const PLAYER: RacerProfile = {
  id: 'you',
  name: 'You',
  note: 'The student who runs around campus',
  garage: { body: 'kart', wheels: 'standard', paint: 'cmu' },
  // the same body and red jacket as on campus
  figure: { outfit: 'jacket', sex: 'male', skin: '#c8977a', hair: '#1c1613', top: '#a01b2e', bottom: '#2e4164', heavy: 0.15 },
  driving: null,
  colour: '#c41230',
};

export const RIVALS: RacerProfile[] = [
  {
    id: 'regular',
    name: 'The Regular',
    note: 'Left the chess table empty for this',
    garage: { body: 'kart', wheels: 'neon', paint: 'green' },
    // dressed as at the table
    figure: { outfit: 'sweater', sex: 'female', skin: '#8a5a3c', hair: '#1b1410', top: '#2f6d58', bottom: '#3a3d48', heavy: 0.1 },
    driving: { skill: 0.97, drift: 0.9, lane: 0.6, wobble: 0.6 },
    colour: '#2f9d6f',
  },
  {
    id: 'pusher',
    name: 'Buggy Pusher',
    note: 'Runs Hill 1 every Carnival',
    garage: { body: 'kart', wheels: 'slick', paint: 'gold' },
    figure: { outfit: 'sport', sex: 'female', skin: '#d9a57f', hair: '#47301f', top: '#e2b23a', bottom: '#1c1c1f', heavy: 0 },
    driving: { skill: 0.94, drift: 0.6, lane: -1.2, wobble: 1.1 },
    colour: '#e2b23a',
  },
  {
    id: 'painter',
    name: 'Fence Painter',
    note: 'Out at midnight with a roller',
    garage: { body: 'kart', wheels: 'monster', paint: 'bubblegum' },
    figure: { outfit: 'tee-shorts', sex: 'female', skin: '#f3d6c1', hair: '#a47a48', top: '#ff74b4', bottom: '#2e3d5c', heavy: 0.2 },
    driving: { skill: 0.9, drift: 0.75, lane: 1.6, wobble: 1.6 },
    colour: '#ff74b4',
  },
  {
    id: 'builder',
    name: 'Booth Builder',
    note: 'Two weeks of hammering on the CFA lot',
    garage: { body: 'kart', wheels: 'standard', paint: 'tartan' },
    figure: { outfit: 'shirt', sex: 'male', skin: '#77492f', hair: '#17120e', top: '#7c2a2a', bottom: '#6b6458', heavy: 0.35 },
    driving: { skill: 0.88, drift: 0.45, lane: -0.4, wobble: 1.3 },
    colour: '#b3122b',
  },
  {
    id: 'drummer',
    name: 'Kiltie Drummer',
    note: 'Keeps the beat, mostly',
    garage: { body: 'kart', wheels: 'neon', paint: 'midnight' },
    figure: { outfit: 'polo-cargo', sex: 'male', skin: '#eac0a0', hair: '#6a4a2c', top: '#1f3a5f', bottom: '#47474b', heavy: 0.05 },
    driving: { skill: 0.86, drift: 0.55, lane: 2.2, wobble: 1.8 },
    colour: '#4a6fd6',
  },
];

/** Everyone on the grid, you first */
export const FIELD: RacerProfile[] = [PLAYER, ...RIVALS];
