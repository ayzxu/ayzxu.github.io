/* The room behind online play on the andyxu.dev campus.

   A Worker that sends each visitor's WebSocket to one of a few rooms, and
   the rooms themselves: Durable Objects that pass each visitor's position on
   to everyone else in the room. The sockets hibernate between messages, so
   an empty or quiet room costs nothing.

   What's kept: nothing beyond each open socket's id, look and latest
   position, gone when it closes. No addresses, no logs. What's accepted:
   numbers only (onlineProtocol.ts), checked and clamped, at a capped rate. */

import { DurableObject } from 'cloudflare:workers';
import { LOOKS, MAX_RATE, ROOM_SIZE, ROOMS, readFromVisitor, type State } from '../../../src/windows/campus/onlineProtocol';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  /** comma-separated pages allowed to connect */
  ALLOWED_ORIGINS: string;
}

/** What each socket carries through hibernation */
type Visitor = {
  id: number;
  look: number;
  s: State | null;
  /** the second this rate window began, and messages in it */
  win: number;
  n: number;
  /** windows in which they went over the rate */
  strikes: number;
};

/** Sent past the rate this many times, a visitor is let go */
const STRIKES = 5;
/** WebSocket close codes: room full, too chatty */
const FULL = 4001;
const CHATTY = 4002;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('campus-online\n', { headers: { 'content-type': 'text/plain' } });
    }
    const m = /^\/room\/(\d+)$/.exec(url.pathname);
    if (!m || Number(m[1]) >= ROOMS) return new Response('Not found\n', { status: 404 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket\n', { status: 426 });
    }
    const origin = request.headers.get('Origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return new Response('Forbidden\n', { status: 403 });
    const room = env.ROOMS.get(env.ROOMS.idFromName(`campus-${m[1]}`));
    return room.fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // keep-alive pings are answered without waking the room
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const here = this.visitors();
    this.ctx.acceptWebSocket(server);
    if (here.length >= ROOM_SIZE) {
      server.send(JSON.stringify({ t: 'full' }));
      server.close(FULL, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    const ids = new Set(here.map((v) => v.id));
    let id: number;
    do id = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 999_999_999);
    while (ids.has(id));
    // the look worn by fewest here
    const worn = new Array(LOOKS).fill(0);
    for (const v of here) worn[v.look]++;
    const fewest = Math.min(...worn);
    const free = worn.flatMap((c, i) => (c === fewest ? [i] : []));
    const look = free[crypto.getRandomValues(new Uint32Array(1))[0] % free.length];
    const me: Visitor = { id, look, s: null, win: 0, n: 0, strikes: 0 };
    server.serializeAttachment(me);
    server.send(JSON.stringify({ t: 'hi', id, look, peers: here.map((v) => [v.id, v.look, v.s]) }));
    this.tell(JSON.stringify({ t: 'join', id, look }), server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const me = ws.deserializeAttachment() as Visitor | null;
    if (!me) return;
    // a few a second, no more
    const now = Math.floor(Date.now() / 1000);
    if (now !== me.win) {
      me.win = now;
      me.n = 0;
    }
    me.n++;
    if (me.n > MAX_RATE) {
      if (me.n === MAX_RATE + 1) me.strikes++;
      ws.serializeAttachment(me);
      if (me.strikes >= STRIKES) ws.close(CHATTY, 'too many messages');
      return;
    }
    if (typeof message !== 'string') return;
    const s = readFromVisitor(message);
    if (!s) return;
    me.s = s;
    ws.serializeAttachment(me);
    this.tell(JSON.stringify({ t: 's', id: me.id, s }), ws);
  }

  async webSocketClose(ws: WebSocket, code: number) {
    this.leave(ws);
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye');
    } catch {
      /* already closed */
    }
  }

  async webSocketError(ws: WebSocket) {
    this.leave(ws);
  }

  private leave(ws: WebSocket) {
    const me = ws.deserializeAttachment() as Visitor | null;
    if (!me) return;
    ws.serializeAttachment(null);
    this.tell(JSON.stringify({ t: 'bye', id: me.id }), ws);
  }

  /** Everyone in the room (not the sockets on their way out) */
  private visitors(): Visitor[] {
    const out: Visitor[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const v = ws.deserializeAttachment() as Visitor | null;
      if (v && ws.readyState === 1) out.push(v);
    }
    return out;
  }

  /** Pass a message to everyone but `from` */
  private tell(text: string, from: WebSocket) {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === from || !ws.deserializeAttachment()) continue;
      try {
        ws.send(text);
      } catch {
        /* closing */
      }
    }
  }
}
