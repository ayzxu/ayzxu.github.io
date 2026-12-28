/* octagonCard — who there is to fight, in order, up to whoever's got the belt. */

export type FighterLook = { skin: string; hair: [string, 'male' | 'female']; hairColour: string; trunks: string; trim: string; gloves: string; build: 'm' | 'f'; heavy: number };
export type Foe = {
  name: string;
  nick: string;
  /** won and lost, before you */
  record: [number, number];
  style: string;
  lead: 1 | -1;
  look: FighterLook;
};
export const CARD: Foe[] = [
  { name: 'Sam Okafor', nick: 'Office Hours', record: [3, 2], style: 'A bit of everything', lead: 1, look: { skin: '#7a4a2e', hair: ['white-tee', 'male'], hairColour: '#17120f', trunks: '#1b3a78', trim: '#ffc72c', gloves: '#1b3a78', build: 'm', heavy: 0.3 } },
];
