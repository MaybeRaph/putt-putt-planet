# Room service

Lets friends join with one 6-letter code. The host's game keeps a line open to this service; when a
friend types the code, the service passes one connection offer and one answer between the two games.
After that the game runs directly between the players. No names, profiles or game data go through it.

It runs on Cloudflare Workers: one Durable Object per room code, asleep whenever nothing is said.

| File                     | What it is                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `src/desk.ts`            | The rules of a room (who may host, who may join, what is passed on). Tested by `npm test` in the main folder. |
| `src/index.ts`           | The Cloudflare side: sockets, storage, rate limit, relay logins                                               |
| `../shared/src/rooms.ts` | The messages, shared with the game                                                                            |

## Try it on your own PC (no account needed)

In this folder:

```bash
npm install
npm run dev
```

Then start the game with `npm run dev -w client` in the main folder and open two tabs:
`http://localhost:5173/?profile=a&rooms=ws://localhost:8788` and the same with `profile=b`.

## Put it online

It is live at `https://ppp-rooms.ppp-service.workers.dev` (since 2026-12-21), without the relay. After a
change, `npm run deploy` updates it. Rooms stay open: every host's game dials in again by itself. To set it
up on another account:

1. Make a free account at cloudflare.com.
2. In this folder: `npm install`, then `npx wrangler login` (opens the browser).
3. `npm run deploy`. It prints the address, like `https://ppp-rooms.<name>.workers.dev`.
4. Put that address in `LIVE_SERVICE` in `client/src/net/rendezvous.ts`, starting with `wss://`
   instead of `https://`. From then on the packaged apps show the one-code screens.

**The relay** (for networks that block direct links) is optional and can come later. In the Cloudflare
dashboard, make a TURN key under Realtime, then store its two parts here:

```bash
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_TOKEN
```

They live only at Cloudflare. Never put them in the repo, the game or a chat.

## Limits

- 30 tries a minute per internet address, so codes can't be guessed.
- 12 friends on their way into one room at the same moment.
- A code stays the host's for 15 minutes after their line drops.
- 2,000 relay logins a month (`RELAY_LOGINS_PER_MONTH` in `wrangler.jsonc`), each good for 6 hours.
  When they run out, direct links still work.
