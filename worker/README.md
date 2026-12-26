# Redio Life stats counter

A small Cloudflare Worker that counts visits, plays and who's listening right now, for the
dashboard at **https://radio.cybergistplanet.com/dashboard.html**, which is open to everyone and
linked from the radio ("Full dashboard"). It runs on
`radio.cybergistplanet.com/api/*` and keeps its numbers in one Durable Object (a small
SQLite database). It fits in Cloudflare's free plan.

## What it counts

| On the dashboard | Where it comes from |
|---|---|
| Listening now, and which stations (also shown on the radio) | Each app checks in every minute while a station plays; anyone who hasn't checked in for 2½ minutes stops counting |
| Most listening at once | The highest "listening now" each day |
| Visitors | People told apart for one day only (see Privacy) |
| Visits | Each time the app or site is opened |
| Users all time | Each phone or browser the first time it opens the app (counting starts when this goes live). Also shown on the radio |
| Plays | A station that stayed on for 15 seconds or more, so Scan's 12-second stops don't count |
| Hours listened, busiest hours | Added up from the check-ins, in Lagos time |
| Where listeners are | The Nigerian state and country Cloudflare sees the visit coming from |
| How people found it | The website a visitor came from, such as google.com or whatsapp.com |
| How long people stay | How long someone listens to one station before switching or stopping |
| Stations not working right now | The counter's own stream check (below) |

Daily numbers are kept for 400 days.

## Stream check

Every 5 minutes the counter tests the stations it checked longest ago, about 15 at a time (the free
plan allows 50 connections per run), so each station with a link is checked about every 2 hours.
A station counts as working if any of its links answers like an audio stream, and it's listed as
not working after 2 failed checks in a row, so a short blip doesn't flag it. Links on unusual ports
are reached with a direct connection, since a Worker's `fetch` only reaches the standard ones.

The Lagos stations with no link in `stations.js` are found by a lookup on the listener's phone, so
they can't be checked here. The check runs from Cloudflare's servers, so a station that only lets in
listeners from Nigeria could show as not working even though it plays there.

## Privacy

- Each time the app opens it makes a random UUID v4 for that visit, kept in memory only.
- No cookies for listeners. The only thing saved on the listener's phone is a yes/no that it has been counted as a
  user, so "users all time" counts each phone once. Clearing the app's data or using a new phone counts again.
- No IP addresses are stored. A visitor is told apart for one day only, by a hash of their IP
  address, browser and that day's date mixed with a secret (`SALT`). Nobody can be followed from
  one day to the next, so "Visitors" over 7 or 30 days is the daily visitors added up.
- Stations people add themselves are counted together as "Stations people added", without their names.

## Protection against fake numbers

Anyone can send requests to a public counter, so it only trusts so much from each connection
(IP address). The limits are generous, because Nigerian mobile networks put many phones behind
one address:

| Limit | Per connection | What a real listener uses |
|---|---|---|
| Events | 60 a minute | about 1 a minute |
| Listening at once | 25 | 1 |
| New visitors | 300 a day | 1 |

Past a limit, extra events are quietly dropped and the radio carries on as normal. On top of that:

- Only stations in `stations.js` are counted, and the counter uses its own names for them, so nobody
  can put made-up names on your dashboard. Anything else shows as "Stations not in the counter's
  list yet". **After changing `stations.js`, redeploy the counter** (`npx wrangler deploy`) so new
  stations are counted under their names.
- Requests from scripts and bots (curl, Python and similar) and from other websites are ignored.
- "How people found Redio Life" only accepts real website names.
- Events must come in the real app's order. Each opening of the app makes a new visit id, which can
  open only once. A play only counts if that visit opened at least 15 seconds earlier (the app waits for
  15 seconds of sound), with at most 200 plays per visit. Check-ins and stops only count for a visit
  that opened. A fake play therefore costs a fake visit and a real wait, and one visit can't be replayed.

Someone with many IP addresses could still add some fake numbers. That takes real effort, and each
address can only add a little. Treat the dashboard as an estimate: no counter without sign-ins can
prove that a person listened.

### Extra protection in Cloudflare (no code)

Both are set up in the Cloudflare dashboard for cybergistplanet.com (free plan):

1. **Rate limiting rule "Redio Life counter limit"** (Security > Security rules > Rate limiting rules).
   Match: `(http.host eq "radio.cybergistplanet.com" and http.request.uri.path eq "/api/hit")`.
   10 requests per 10 seconds, per IP. Action: Block for 10 seconds. The free plan allows one rule and
   only 10-second periods. One listener sends about one request a minute, so this never touches real
   listeners, even on a shared mobile connection. It covers only `/api/hit`: that's the only address that
   adds to the numbers, the other `/api` answers are cached, and a limit on the whole site could block
   phones sharing one address while the page loads its files.
2. **Bot Fight Mode: On** (Security > Settings). It challenges known bots before they reach the counter.
   If the radio or the Android app ever stops showing its numbers, turn it off. On the free plan it can't
   be skipped by a custom rule, so the scheduled ZAP scan may be challenged too (a 403 in its report).

The radio reads its two numbers from `/api/public`, which anyone can see and which is cached for
30 seconds. It's refreshed every 2 minutes while the radio is on screen.

## Now playing (`/api/now?id=<station>`)

The line "Now: Artist – Song" under the station name. For the station asked about, the counter reads
the current title from Zeno.fm's public live feed (most stations stream through Zeno), or else from the
stream's own Icecast/Shoutcast metadata (`worker/src/now.js`). Titles are often messy, so:

1. Rules remove download-site names, phone numbers, file names, "(Official Video)", bitrates and repeats,
   and drop titles that say nothing (adverts, "Unknown", the station saying its own name).
2. If what's left still looks messy (all capitals, "ft.", brackets, no artist–song split), a small Workers AI
   model (`@cf/meta/llama-3.1-8b-instruct-fast`, the `AI` binding in `wrangler.toml`) tidies it. It may only
   reuse words from the original title, or the rule-cleaned title is kept.
3. Each cleaned title is remembered for 30 days, so the AI sees a title only once, and each station's answer
   is cached for 30 seconds and shared by everyone listening.

AI use stays well inside Workers AI's free 10,000 Neurons a day at Redio Life's size. Nothing about
listeners is sent: only the station's title.

## Putting it live (one time)

You need Node.js and a Cloudflare account that has `cybergistplanet.com` on it.

```bash
cd worker
npm install
npx wrangler login
```

Set the secret. Use a long random value, for example from `openssl rand -base64 32`:

```bash
npx wrangler secret put SALT
```

`SALT` is never typed anywhere; it only mixes up the daily visitor hashes. The counter refuses to
run without one of at least 16 characters.

The dashboard needs no key: anyone can open it. Its numbers are cached for 20 seconds and shared
by everyone looking, so lots of visitors can't overload the counter.

Then deploy (this also builds the station list from `stations.js`):

```bash
npx wrangler deploy
```

To check it's working, open the radio, play a station for 15 seconds, then open
https://radio.cybergistplanet.com/dashboard.html. You should see yourself under "Listening now".

## Changing it later

- Run `npx wrangler deploy` from `worker/` after changing `src/index.js`.
- `npx wrangler tail` shows requests as they come in.
- To try it on your computer, put `SALT="..."` in `worker/.dev.vars`
  (git ignores this file) and run `npx wrangler dev`.

## Free plan limits

The free plan allows 100,000 requests a day. A listener uses about 60 requests an hour, so that's
roughly 1,500 listener-hours a day. Past that, extra check-ins are refused until the next day and
the radio keeps playing as normal. Cloudflare's $5 a month plan raises the limit to 10 million
requests a month.
