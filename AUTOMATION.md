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
(Review 2026-12-03. Facebook Nov 26-Dec 2 via Windsor, 33 posts on Billiard Action Time; Windsor lags ~1 day. Page 101659817843047 = Billiard Action Time; 849318714932168 = Billiardaction, returns no posts.)
- BREAKOUT: long text "story" posts about pool history, with one credited photo, ending in a question. Efren vs Strickland 1996 comeback (Dec 1, 21:41 UTC): 167K reach, 1,067 reactions, 82 comments. Efren 2004 World 8-Ball comeback (Dec 2): 4,600 reach, 48 reactions. Bustamante 2002 story: 838. These are the first posts ever to get reactions. Make more.
- Story recipe: hook line ending in "..." (a deficit, a stake, a loss), then date and place, 4-6 short paragraphs with real scores and a quote, one closing question ("What's the greatest comeback you've seen?"), photo credit and sources line, 4-5 hashtags. Comeback and emotional-win stories beat everything. Efren is the strongest name; also try Strickland, Bustamante, Reyes, Mosconi, Fats, Shaw, Filler.
- The same format about plain news (Ouschan wins PBS San Antonio, Dec 1): 45 reach. A current result is not a story; use history, rivalries, comebacks, underdogs. A game-comparison story (one-pocket vs 9-ball): 216.
- Efren clips (own-edited, credited Sharkstream, name plus the surprising result in line one) are the steady base: 230-1,311 reach, exactly 1-2 comments, 0 reactions. Keep 1-2 a day, at 00:00-03:00 UTC, link in first comment.
- Never add the site link to the story posts; post the link in the first comment.
- Article-share posts with a link: 15-22 reach, 0-1 click each, all week. Articles are search content, not Facebook content. Skip the share on days a story or clip post is going out; never more than one article share a day.
- Text-only Mosconi posts, countdowns, polls, quizzes, tips, slideshows and "tell us below" questions: 14-47 reach. Do not post them. A lifestyle photo with "What would you choose?" got 445; a bare repost of another page's clip with no caption: 150-165.
- Mosconi Cup is over (Europe won 11-8, Nov 30). No more Mosconi posts. December events (Sevilla Dec 5-7, Hanoi Dec 10-13) work as site articles only.
- Best times: video 00:00-03:00 UTC; the story posts did well at 17:30-21:45 UTC (Dec 1-2), so test 1-2 stories a day at those hours.
- Post 3-5 times a day total, not 10+.
- Blog pace is about 2 articles a day (Dec 1-3: 5 published, all 200, all in the sitemap, 1,200 URLs). Evergreen beginner guides and calendar pieces; confirm the live URL returns 200 before sharing. Consider turning the top stories into blog articles too (search traffic).
- Railway watch paths skip nearly every push (all 12 latest deploys SKIPPED, no failures). After pushing, check the URL after ~3 minutes and redeploy via the Railway connector (project spectacular-vitality, service 88b3806f...) if it is not 200. Owner needs to clear the watch paths.
- YouTube channel was removed Nov 30: never link or embed YouTube; footage credit lines to Sharkstream as text are fine.
- Always confirm image URLs return 200 on the live site before posting to Facebook.
- The story posts are not in the activity log (some other process posts them). Whoever posts social content: log every post with its type and slug, or the review cannot link results to routines.
