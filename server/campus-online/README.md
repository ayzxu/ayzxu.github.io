# campus-online

The room behind online play on the andyxu.dev campus: everyone with the
campus open sees everyone else walk, jump, jetpack and glide, trails and all.

- `src/index.ts`: a Cloudflare Worker that sends each visitor's WebSocket to
  one of four rooms (`/room/0` … `/room/3`), and the rooms themselves, one
  Durable Object each, up to 24 people. The page tries another room when one
  is full.
- `../../src/windows/campus/onlineProtocol.ts`: what's said, shared with the
  page. Only numbers (where you are, how you're moving); nobody types
  anything, so there's nothing to moderate. Both sides check and clamp them.
- `../../src/windows/campus/online.ts` and `Visitors.tsx`: the page's side.

What the room keeps: each open connection's random id, look and latest
position, gone when it closes. No names, no addresses, no logs. A connection
may send 20 messages a second (the page sends 10 while moving, 1 standing
still); past that the extra are dropped, and after five such seconds it's let
go. Only pages on the domains in `ALLOWED_ORIGINS` (wrangler.toml) can connect.

## Cost

It fits Cloudflare's free Workers plan. Durable Objects there are free with
SQLite storage (which this uses, though it stores nothing), up to 100,000
requests and 13,000 GB-s a day. Each 20 messages a visitor sends count as one
request, and messages sent back are free, so that's roughly 50 visitor-hours
of moving about a day. Past a limit, Cloudflare refuses new work until
midnight UTC (nothing is charged on the free plan) and the campus simply
carries on single-player.

## Setting it up (once)

1. Make a free Cloudflare account, and open **Workers & Pages** in its
   dashboard once, which has you pick your `workers.dev` name.
2. Make an API token: **My Profile → API Tokens → Create Token**, the
   **Edit Cloudflare Workers** template, limited to your account. Copy it.
3. In this repository on GitHub: **Settings → Secrets and variables → Actions**,
   **New repository secret**, named `CLOUDFLARE_API_TOKEN`, with the token.
   Then another, `CLOUDFLARE_ACCOUNT_ID`, with the account ID from the
   Cloudflare dashboard (shown on the Workers & Pages overview, or under
   your account's name).
4. Run the **Deploy the campus's online room** workflow (Actions tab →
   that workflow → Run workflow). Its Deploy step prints the room's address,
   `https://campus-online.YOUR-NAME.workers.dev`.
5. Back in **Settings → Secrets and variables → Actions**, the **Variables**
   tab: **New repository variable** `CAMPUS_ONLINE_URL` with that address.
   Then rerun **Deploy to GitHub Pages**. The campus is online from then on.

To take it offline again, delete the `CAMPUS_ONLINE_URL` variable and
redeploy the site.

## Working on it

```sh
npm ci
npx wrangler dev --port 8787 --var ALLOWED_ORIGINS:http://localhost:5173
node test/e2e.mjs                     # checks the room end to end
# and in the site: VITE_CAMPUS_ONLINE_URL=http://localhost:8787 npm run dev
```
