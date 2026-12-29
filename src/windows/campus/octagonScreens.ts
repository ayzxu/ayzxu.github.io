/* octagonScreens — what's on the screens over the octagon: what's on tonight, who's fighting, the round and the clock, and who won. One picture, on
   all four of them, drawn again only when there's something else to say. */

import { fight, type Finish } from './octagonState';
import { NAVY, RED, tartan, WHITE } from './octagonStage';

export const SCREEN: [number, number] = [1024, 540];
const FACE = '"Arial Black", Impact, "Arial Narrow", sans-serif';
const HOW: Record<Finish, string> = { ko: 'KNOCKOUT', tko: 'TECHNICAL KNOCKOUT', legs: 'TKO, LEG KICKS', body: 'KNOCKOUT, BODY SHOT', cards: 'DECISION', draw: 'A DRAW' };

const clock = (s: number) => {
  const n = Math.max(0, Math.ceil(s));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
};

/** What it'd say now, in a word: the same word, the same picture */
export function saying(): string {
  if (!fight.on) return 'idle';
  const [a, b] = fight.fighters;
  const names = `${a.name}|${b.name}`;
  if (fight.phase === 'walkout' || fight.phase === 'faceoff') return `versus|${names}|${a.nick}|${b.nick}`;
  if (fight.phase === 'count') return `count|${fight.count}|${a.act === 'down' || a.act === 'rise' ? a.name : b.name}`;
  if (fight.phase === 'result') return `won|${fight.winner === null ? '' : fight.fighters[fight.winner].name}|${fight.how ?? ''}|${fight.winner ?? ''}`;
  if (fight.phase === 'stopped' || fight.phase === 'replay') return `over|${fight.how ?? ''}`;
  return `live|${names}|${fight.phase === 'corner' ? `END OF ROUND ${fight.round}` : `ROUND ${fight.round} OF ${fight.rounds}`}|${clock(fight.left)}`;
}

/** Drawn: `said` is what \`saying\` came to */
export function drawScreen(g: CanvasRenderingContext2D, said: string) {
  const [w, h] = SCREEN;
  const [what, ...on] = said.split('|');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const words = (say: string, x: number, y: number, size: number, ink: string, most: number) => {
    g.fillStyle = ink;
    g.font = `900 ${size}px ${FACE}`;
    g.fillText(say, x, y, most);
  };
  const ground = (left: string, right = left) => {
    const sky = g.createLinearGradient(0, 0, w, 0);
    sky.addColorStop(0, left);
    sky.addColorStop(0.46, left);
    sky.addColorStop(0.54, right);
    sky.addColorStop(1, right);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
  };
  const stripes = () => {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? WHITE : RED;
      g.fillRect(0, h - 28 + i * 7, w, 7);
      g.fillRect(0, i * 7, w, 7);
    }
  };
  if (what === 'versus') {
    ground('#8e1024', '#17357c');
    stripes();
    words(on[0].toUpperCase(), w * 0.25, h * 0.4, 64, WHITE, w * 0.43);
    words(on[1].toUpperCase(), w * 0.75, h * 0.4, 64, WHITE, w * 0.43);
    words(`“${on[2]}”`, w * 0.25, h * 0.56, 34, '#ffc72c', w * 0.4);
    words(`“${on[3]}”`, w * 0.75, h * 0.56, 34, '#ffc72c', w * 0.4);
    words('VS', w / 2, h * 0.78, 92, WHITE, 200);
    return;
  }
  if (what === 'live') {
    ground('#8e1024', '#17357c');
    g.fillStyle = '#0b0f1a';
    g.fillRect(0, h * 0.34, w, h * 0.66);
    stripes();
    words(on[0].toUpperCase(), w * 0.25, h * 0.2, 54, WHITE, w * 0.43);
    words(on[1].toUpperCase(), w * 0.75, h * 0.2, 54, WHITE, w * 0.43);
    words(on[3], w / 2, h * 0.61, 230, WHITE, w * 0.8);
    words(on[2], w / 2, h * 0.88, 44, '#ffc72c', w * 0.8);
    return;
  }
  if (what === 'count') {
    ground('#0b0f1a');
    stripes();
    words(`${on[1].toUpperCase()} IS DOWN`, w / 2, h * 0.2, 56, '#ffc72c', w * 0.9);
    words(on[0] === '0' ? '' : on[0], w / 2, h * 0.62, 330, WHITE, w * 0.8);
    return;
  }
  if (what === 'over') {
    ground(RED);
    stripes();
    words(HOW[on[0] as Finish] ?? 'IT’S OVER', w / 2, h / 2, 150, WHITE, w * 0.92);
    return;
  }
  if (what === 'won') {
    ground(on[2] === '1' ? '#17357c' : '#8e1024');
    stripes();
    words(on[0] ? 'THE WINNER' : HOW.draw, w / 2, h * 0.24, 56, '#ffc72c', w * 0.9);
    words(on[0].toUpperCase(), w / 2, h * 0.52, 130, WHITE, w * 0.92);
    words(HOW[on[1] as Finish] ?? '', w / 2, h * 0.8, 50, WHITE, w * 0.9);
    return;
  }
  // nothing on: what it's here for
  ground(NAVY);
  tartan(g, 0, h * 0.72, w, h * 0.28, 74);
  g.fillStyle = RED;
  g.fillRect(0, h * 0.72 - 12, w, 6);
  g.fillStyle = WHITE;
  g.fillRect(0, h * 0.72 - 6, w, 6);
  for (let i = 0; i < 13; i++) words('★', 50 + (i * (w - 100)) / 12, 44, 34, WHITE, 60);
  words('FIGHT NIGHT', w / 2, h * 0.37, 158, WHITE, w * 0.94);
  words('AT THE COLLEGE OF FINE ARTS', w / 2, h * 0.6, 46, '#ffc72c', w * 0.9);
}
