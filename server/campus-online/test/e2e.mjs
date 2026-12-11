// End-to-end check of the room, against `wrangler dev` running locally:
//   npx wrangler dev --port 8787 --var ALLOWED_ORIGINS:http://localhost:5173
//   node test/e2e.mjs            (or BASE=ws://localhost:8787 node test/e2e.mjs)
import assert from 'node:assert/strict';

const BASE = process.env.BASE ?? 'ws://localhost:8787';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:5173';
const ROOM_SIZE = 24;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function join(room = 0, origin = ORIGIN) {
  const ws = new WebSocket(`${BASE}/room/${room}`, { headers: { Origin: origin } });
  const heard = [];
  const c = { ws, heard, closed: null };
  ws.onmessage = (e) => heard.push(JSON.parse(e.data));
  ws.onclose = (e) => (c.closed = e.code);
  c.ready = new Promise((ok, no) => {
    ws.onopen = () => ok();
    ws.onerror = (e) => no(e);
  });
  c.next = async (t, ms = 3000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const i = heard.findIndex((m) => m.t === t);
      if (i >= 0) return heard.splice(i, 1)[0];
      await sleep(10);
    }
    throw new Error(`no "${t}" within ${ms} ms; heard ${JSON.stringify(heard)}`);
  };
  return c;
}
const state = (x) => [x, 1, 2, 0.5, 3, 0, 8, 0, 0, 0, 0, 0, 0];

async function main() {
  // the health page
  const h = await fetch(BASE.replace(/^ws/, 'http') + '/');
  assert.equal(h.status, 200);

  // a page that isn't allowed is turned away
  const stranger = join(0, 'https://evil.example');
  await assert.rejects(stranger.ready);

  // two visitors see each other, and each other's moves
  const a = join(1);
  await a.ready;
  const hiA = await a.next('hi');
  assert.equal(hiA.peers.length, 0);
  const b = join(1);
  await b.ready;
  const hiB = await b.next('hi');
  assert.deepEqual(hiB.peers.map((p) => p[0]), [hiA.id]);
  assert.notEqual(hiA.id, hiB.id);
  assert.notEqual(hiA.look, hiB.look, 'different looks while there are spare');
  const joined = await a.next('join');
  assert.equal(joined.id, hiB.id);

  a.ws.send(JSON.stringify({ s: state(10.123) }));
  const moved = await b.next('s');
  assert.equal(moved.id, hiA.id);
  assert.equal(moved.s[0], 10.12);
  // nothing comes back to the sender
  await sleep(200);
  assert.equal(a.heard.filter((m) => m.t === 's').length, 0);

  // rubbish is ignored, and doesn't disconnect
  for (const junk of ['{', 'null', '{"s":[1,2]}', JSON.stringify({ s: state(NaN) }), 'x'.repeat(5000), '{"t":"bye","id":1}']) a.ws.send(junk);
  await sleep(300);
  assert.equal(b.heard.filter((m) => m.t === 's').length, 0);
  assert.equal(a.closed, null);

  // a newcomer is told where everyone is
  const c = join(1);
  await c.ready;
  const hiC = await c.next('hi');
  const seenA = hiC.peers.find((p) => p[0] === hiA.id);
  assert.deepEqual(seenA[2], state(10.12));

  // leaving tells the others
  c.ws.close();
  const gone = await a.next('bye');
  assert.equal(gone.id, hiC.id);

  // too many messages: the extra are dropped, then the visitor is let go
  const loud = join(2);
  await loud.ready;
  await loud.next('hi');
  const ear = join(2);
  await ear.ready;
  await ear.next('hi');
  for (let i = 0; i < 100; i++) loud.ws.send(JSON.stringify({ s: state(i) }));
  await sleep(500);
  const passed = ear.heard.filter((m) => m.t === 's').length;
  assert.ok(passed <= 40, `at most two seconds' worth passed on (${passed})`);
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < 40; i++) loud.ws.send(JSON.stringify({ s: state(i) }));
    await sleep(1050);
  }
  assert.equal(loud.closed, 4002, 'let go for sending too much');

  // a full room says so
  const crowd = [];
  for (let i = 0; i < ROOM_SIZE; i++) {
    const v = join(3);
    await v.ready;
    await v.next('hi');
    crowd.push(v);
  }
  const late = join(3);
  await late.ready;
  await late.next('full');
  late.ws.close();

  for (const v of [a, b, ear, ...crowd]) v.ws.close();
  await sleep(200);
  console.log('room e2e: all good');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
