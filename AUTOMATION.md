# AUTOMATION.md — guide for automated agents

Site: https://billiardactiontime.com (repo `klboy87/billiardactiontime`). Node (>=22.13), no framework, no build step.

## STOP: no Instagram posts (owner instruction, Nov 23, 2026, 9:57 PM ET)
- **Do not post anything to Instagram** (@timetoenjoynow, account 17841417500359155): no image posts, no Reels, no stories, through Windsor.ai or any other way. This overrides any task prompt that says Instagram posting is required. Skip the Instagram step and say "Instagram skipped (owner stop)" in your log line.
- Everything else continues: site work, blog articles, Facebook (Billiard Action Time Page), YouTube Shorts delivered to the owner.
- Replying to comments on existing Instagram posts is not posting; it may continue unless the owner says otherwise.

## Deploy
- Deploy branch: **`main`**. Railway (Nixpacks, `railway.json`) auto-deploys every push to `main`. Start: `node server.js`, healthcheck `/api/health`.
- Workflow: `git pull --rebase origin main`, commit, `git push origin main`.
- The live service is Railway project **spectacular-vitality** (it has the billiardactiontime.com domain, env vars and the `/app/data` volume). The project **earnest-adaptation** is a duplicate with no domain, vars or data; ignore it. If pushes stop deploying, the service's GitHub source link is probably stale: reconnect the service's source to `klboy87/Billiardactiontime` branch `main`.
- Confirm a deploy is live: poll the live URL of what you added (e.g. `curl -s -o /dev/null -w '%{http_code}' https://billiardactiontime.com/blog/<slug>`) every ~30s until it returns 200, up to ~10 minutes.
- Never commit secrets (`.env`, tokens, `data/*.db`). Do not change admin credentials/auth (`ADMIN_TOKEN` env var on Railway).

## Add a blog article (one file)
- Create `content/blog/<slug>.json`. The file is picked up automatically at server start (i.e. on deploy). No index or sitemap step: `/blog/`, the article page and `sitemap.xml` are generated from the folder.
- Format:
```json
{
  "slug": "lowercase-hyphen-slug",
  "title": "Article title",
  "date": "YYYY-MM-DD",
  "description": "1-2 sentence meta description (also the Facebook preview text)",
  "body": "<p>HTML body. Use <h2> for sections, <p>, <ul>, <a href>.</p>",
  "sources": [{"title": "Source name", "url": "https://..."}],
  "image": "https://... (optional; used as the Open Graph/Facebook image)"
}
```
- Required: `slug` (a-z, 0-9, hyphens, 2-80 chars, unique), `title`, `date`, `description`, `body`. `sources` and `image` are optional (`sources` may also be plain URL strings). Invalid files are skipped with a warning in the server log, so verify the live URL.
- Live URL: `https://billiardactiontime.com/blog/<slug>`; index: `https://billiardactiontime.com/blog/` (newest first). Ads are AdSense auto ads added by the shared page layout; nothing to do per article.
- Separate from this, `content/articles/*.json` are the daily *guide* articles shown under `/guides/` (fields `slug,title,desc,date,cat,body,faq`).

## Mosconi Cup 2026 hub
- `/mosconi-cup-2026` is built by `src/mosconi.js`. Fill in daily results (Nov 27-30) in `content/mosconi-2026.json`: `{"days":[{"date":"2026-11-27","score":"USA 3 - 2 Europe","summary":"Plain-text recap"}]}`, then push. The nav/home links switch off on Dec 1 by themselves.
- Live tracker (Nov 27-30 only): add `"liveScore":"Europe 3 - USA 2"` and `"matches":[{"date":"2026-11-27","match":"Match 1: Singles","players":"A vs B","score":"5-3","status":"Final"}]` to the same file. The hub shows that day's matches in a text-only "Today's matches" table at the top; the home page shows a "Mosconi Cup live" score banner. Both hide themselves outside play days or when empty.

- Results by email: the hub has a "Get each day's Mosconi Cup result by email" box (shown until Nov 30). Signups join the normal daily list with campaign `mosconi` (see the admin Campaigns table). **Daily email task, Nov 28-Dec 1:** put the previous day's Mosconi score and one-line recap (from `content/mosconi-2026.json`) at the very top of the email, with a link to `/mosconi-cup-2026`.

## Sevilla Open (Dec 5-7, 2026)
- Confirmed results only go in the `#sevilla-results` section of `content/blog/pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch.json` (with "Updated <date> ET"). Never guess scores.
- Short link for Facebook score posts: `billiardactiontime.com/sevilla` (302 to that section, utm_campaign=sevilla).
- **Daily email task, Dec 6, 7 and 8:** the first item links `https://billiardactiontime.com/blog/pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch#sevilla-results` with the previous day's confirmed Sevilla results. On Dec 8, lead with the "Sevilla Open winner" article instead if it is live (200).

## Thanksgiving weekend page (Nov 2026)
- `/tournaments/thanksgiving-weekend` (built by `thanksgivingPage` in `src/seo.js`) lists events dated Nov 26-29 grouped by state. Linked from home and /tonight Nov 23-29 only; in the sitemap until Nov 29; noindex afterwards. Nothing to update by hand.

## Activity log
- File: `automation/activity-log.jsonl` — one JSON object per line, append only:
```json
{"time":"2026-11-12T18:00:00Z","routine":"daily-article","type":"article","summary":"Plain English, 1-2 sentences.","links":["https://billiardactiontime.com/blog/slug"],"status":"ok"}
```
- `time`: ISO 8601 UTC. `type`: one of `article, social_post, research, review, fix, error, suggestion, setup`. `status`: `ok` or `failed`. `links`: array of URLs (may be empty).
- Append with e.g. `echo '{...}' >> automation/activity-log.jsonl` (single line, valid JSON, ends with newline), then commit and push. Malformed lines are ignored by the viewer. The file is read at request time, so a deploy of the new line is all that is needed.
- Admin viewer: https://billiardactiontime.com/#/admin/activity (log in with the existing admin token at `/#/admin`). Data API `GET /api/admin/activity` returns 401 without a valid admin bearer token (403 if `ADMIN_TOKEN` is unset). It is not in the nav or sitemap and is noindex.

## Build / test
- No build step. Run locally: `npm start` (needs Node 22.13+; set `ADMIN_TOKEN`, `PORT` env vars; see `src/config.js`).
- `npm test` runs `node --test "test/*.test.js"` (tests in `test/`).
- Quick check: `node --check src/blog.js src/activity.js src/app.js`.

## Learnings
(Review 2026-12-05. Facebook Nov 28-Dec 4 via Windsor, 33 posts, all on Billiard Action Time 101659817843047; Billiardaction 849318714932168 returns no posts. Windsor lags ~1 day.)
- BREAKOUT: long text "story" posts about Efren Reyes pool history (one credited photo, closing question). Dec 1 Strickland comeback: 240K reach, 1,435 reactions, 109 comments. Dec 3 IPT Reno $500K: 48K reach, 359 reactions. Dec 2 World 8-Ball: 10K / 97 reactions. Bustamante Cardiff: 8.7K / 61.
- Story hooks that won: a big deficit or stake in line one ("Down 0-4 in a world final", "$500,000 on the line", "Day three... $100,000"), ending in "...". Money and comebacks both work. Always end with a question.
- Reach is uneven: same format on Dec 4 got only 380 (Tokyo $160K), 156 (Mohegan), 87 and 143 (PBS results). Lesson: stories about pros other than Efren's biggest wins, and PBS/current results, do not travel. Stick to Efren (also try Strickland, Bustamante, Reyes vs Sigel/Morris rivalries) and big-money or emotional moments.
- Best story times so far: 17:36-21:45 UTC. Run at most 2 stories a day, spaced out; do not repeat the same Efren photo/format back to back with a weak topic.
- Efren clips (own-edited, Sharkstream credit): 130-1,320 reach, 1-2 comments, 0 reactions. They are the steady base, not the growth driver. Keep 1 a day at 00:00-03:00 UTC.
- Article-share posts with a link (bridge, warm-up, pressure, home pool table): 12-43 reach, 0 clicks. Facebook does not send traffic to articles; do not spend a post slot on them more than once a day, and never put the link in a story post (put it in the first comment).
- Text-only quizzes, "tell us below" questions, ball-number cheat sheets, game-night lists: 12-37 reach. Stop.
- Dec 4 posted a Mosconi recap (13 reach) and a PBS results story (87 reach) even though Mosconi is over and results stories flop. Stop both.
- Post 3-5 times a day. Dec 4 had 8 posts; the low ones dilute reach.
- Blog pace is on target: 2 a day (Dec 3-5: 6 articles, all 200, in sitemap, 1,468 URLs). Keep evergreen beginner guides; consider turning top stories into search articles ("Efren Reyes biggest wins").
- Railway watch paths SKIP nearly every push (no failures). After every push, check the live URL after ~3 min and redeploy via Railway (project spectacular-vitality a2eaea26..., service 88b3806f-64a5-4e52-a3d8-a39e4867adcb) if not 200. The final log-only commit is also skipped, so redeploy after the last push or the activity log viewer lags. Owner needs to clear the watch paths.
- Never link or embed YouTube (channel removed Nov 30); text credit to Sharkstream is fine. No Instagram posting (owner stop).
- Confirm image URLs return 200 on the live site before posting to Facebook.
- Log every social post with type and slug; story posts still are not logged, so the review cannot tie them to a routine.
