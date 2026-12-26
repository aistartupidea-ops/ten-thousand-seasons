# Put it online

About 30 minutes. GitHub and Cloudflare's free plans cover it. No sports API key is needed.

## 1. GitHub

The code is already at https://github.com/aistartupidea-ops/ten-thousand-seasons.

## 2. Cloudflare database

1. On https://dash.cloudflare.com open **Storage & databases** > **D1** > **Create**, name it `tts-stats`.
2. Open its **Console** tab, paste everything in `worker/schema.sql`, and run it.
3. Copy its **Database ID**. On GitHub, open `wrangler.jsonc`, click the pencil, paste the ID over the zeros, and commit.

## 3. Connect the site

1. **Workers & Pages** > **Create** > **Import a repository**, then pick `ten-thousand-seasons`.
2. Build command `npm run build`, deploy command `npx wrangler deploy`. Then deploy.
3. In the Worker's **Settings** > **Variables and Secrets**, add a secret named `STATS_KEY` (a long random password).
4. On GitHub, Actions > **Update forecasts** > **Run workflow**. It then refreshes scores every 4 hours, and Cloudflare republishes after each one.

## 4. See who visits

Go to `/stats` on your site and type your key. You'll see people so far, who's on right now, visits, time spent, pages, leagues, where people came from, countries, devices, what they clicked, how many come back, speed and errors. **Download CSV** gives you the raw rows.

- Your own visits count too. To leave them out, turn on Do Not Track or Global Privacy Control in your browser.
- To see which post brought people, add `?utm_source=reddit&utm_campaign=launch` to the link you share.
- The free database allows 100,000 row writes a day. Each event uses about two, so that's roughly 50,000 events. Past that, counting pauses until the next day and the site itself keeps working.

## Check it worked

- The home page shows a poster, and "Updated" says less than 4 hours ago.
- `/stats` shows at least one person: you.
- Paste the link into a message. The preview should be the pink poster.

## If something breaks

| Problem | Fix |
| --- | --- |
| "Stats aren't set up" or "Wrong key" | Redo step 2.6, then try again. |
| Stats stay at zero | Check the `database_id` in `wrangler.jsonc` and that step 2.4 ran with `--remote`. |
| A league looks old | Open the latest **Update forecasts** run. One broken feed keeps its last good forecast and the others carry on. |
| Updates stopped | GitHub pauses schedules after 60 days without activity. Press Run workflow. |

## Before mid March

The college basketball pages simulate the 76 team fields. Once the real brackets are announced, someone needs to add code that reads them. See `docs/DECISIONS.md`.
