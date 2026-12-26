# Put it online

About 30 minutes. GitHub and Cloudflare's free plans cover it. No sports API key is needed.

## 1. GitHub

1. Make a new **public** repository named `ten-thousand-seasons` (public means free, unlimited automation).
2. In this folder:
   ```
   git init -b main
   git add .
   git commit -m "Ten Thousand Seasons"
   git remote add origin https://github.com/YOUR-NAME/ten-thousand-seasons.git
   git push -u origin main
   ```
3. Settings > Actions > General > Workflow permissions: choose **Read and write**.

## 2. Cloudflare

1. Make a free account at https://dash.cloudflare.com.
2. In this folder:
   ```
   npm install
   npx wrangler login
   npx wrangler d1 create tts-stats
   ```
3. That prints a `database_id`. Paste it into `wrangler.jsonc` over the zeros.
4. Create the tables:
   ```
   npx wrangler d1 execute tts-stats --remote --file worker/schema.sql
   ```
5. Publish:
   ```
   npm run build
   npx wrangler deploy
   ```
   It prints your address, like `https://ten-thousand-seasons.YOU.workers.dev`.
6. Set the password for your stats page. Use a long random one and save it in a password manager:
   ```
   npx wrangler secret put STATS_KEY
   ```

## 3. Make it update itself

1. Cloudflare > My Profile > API Tokens > Create Token > template **Edit Cloudflare Workers**. Add the permission **Account, D1, Edit**.
2. GitHub repo > Settings > Secrets and variables > Actions:
   - Secret `CLOUDFLARE_API_TOKEN`: that token
   - Secret `CLOUDFLARE_ACCOUNT_ID`: shown on the Cloudflare Workers page
   - Variable `SITE_URL`: your site's address, so link previews show the poster
3. Commit the `wrangler.jsonc` change and push.
4. Actions > **Update forecasts** > Run workflow. It then runs every 4 hours by itself.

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
