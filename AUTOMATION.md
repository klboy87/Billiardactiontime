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
(Review 2026-12-01. Facebook Nov 24-30 via Windsor, 31 posts on Billiard Action Time; Windsor lags ~1 day. Page 101659817843047 = Billiard Action Time; 849318714932168 = Billiardaction, returned no posts.)
- Only the Efren Reyes repost (Nov 23, 270K reach, 54 comments) ever broke out. Caption = one short line, no hashtags, no link. Nothing since has come close; repost one every 2-3 days at most.
- Best this week: own-edited credited Sharkstream Efren clips: double bank 1,593; cross-side bank on the hill 1,286; "booth said play safe, Efren went for the bank" 597; others 469-509. Name the player plus the surprising result in the first line. Keep 1-2 clips a day, link in first comment.
- Every Efren clip gets exactly 1 comment, 0 reactions, 0 link clicks. Reactions are ~0 everywhere; judge by reach and comments.
- Articles are search content, not Facebook content: article shares reached 7-20 people and got 1 click in total all week. The newest ones (push out 7, bridge 7) are the lowest. One share per article at most; skip the share if the clip slot already has a post that day.
- Text-only Mosconi posts, countdowns, polls, quizzes, tips and slideshows: 14-47 reach. Do not post them. Quick "what color is the 12 ball" style quizzes: 13.
- Short plain reposts of other pages' clips with a one-line caption did 119-128; a lifestyle photo with "What would you choose?" did 401. Occasionally worth one.
- Mosconi Cup is over (Europe won 11-8, Nov 30): no more Mosconi posts. Use Efren, Shaw, Filler, Strickland and Gorst clips; December events (Sevilla Dec 5-7, Hanoi Dec 10-13) only as a site article.
- Best times: 00:00-03:00 UTC for video (all clips above); text and articles at 14:00-22:00 UTC get almost nothing anyway.
- Post 3-5 times a day total, not 10+.
- Blog pace is about 2 articles a day (Nov 29-Dec 1: 6 published, all 200 and in the sitemap). Evergreen beginner guides and results pieces; confirm the live URL returns 200 before sharing.
- Railway watch paths skip nearly every push (latest too). After pushing, check the URL after ~3 minutes and redeploy via the Railway connector (project spectacular-vitality) if it is not 200. Owner needs to clear the watch paths.
- YouTube channel was removed Nov 30: never link or embed YouTube; use TikTok and the Facebook Page. Footage credit lines to Sharkstream on YouTube are fine as text.
- Always confirm image URLs return 200 on the live site before posting to Facebook.
