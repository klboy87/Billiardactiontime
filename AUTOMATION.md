# AUTOMATION.md — guide for automated agents

Site: https://billiardactiontime.com (repo `klboy87/billiardactiontime`). Node (>=22.13), no framework, no build step.

## STOP: no Instagram posts (owner instruction, Nov 23, 2026, 9:57 PM ET)
- **Do not post anything to Instagram** (@timetoenjoynow, account 17841417500359155): no image posts, no Reels, no stories, through Windsor.ai or any other way. This overrides any task prompt that says Instagram posting is required. Skip the Instagram step and say "Instagram skipped (owner stop)" in your log line.
- Everything else continues: site work, blog articles, Facebook (Billiard Action Time Page), YouTube Shorts delivered to the owner.
- Replying to comments on existing Instagram posts is not posting; it may continue unless the owner says otherwise.

## Owner's name (owner instruction, Dec 16, 2026)
- Never put the owner's personal name on anything: pages, posts, emails, issue or PR text, commit messages, logs, code or tests.
- Use **"Billiard Action Time"** as the owner's name everywhere a name is needed.

## Tournament posting: email only (owner instruction, Dec 17, 2026)
- Nobody posts tournaments on their own. The "Post a Tournament" page (/post) only offers emailing the details to **billiardactiontime@gmail.com**; `POST /api/tournaments` refuses anyone without the admin token.
- The owner's posting form is at the bottom of the admin page (what the owner posts goes live right away). Don't bring back public posting.
- When the owner sends Claude a tournament to add, put it in `content/tournaments/*.json` (format in `content/tournaments/README.md`) and push to `main`; it goes live on the deploy.

## Never sound new or empty (owner instruction, Dec 17, 2026)
- Don't write "coming soon", "we're starting", "just launched", "be one of the first", "looking for people to join" or anything that hints we're just getting started or that few people get our emails, newsletter or mail. It makes players and businesses wary.
- Don't print issue numbers on The Weekly Rack; it shows "Week of <date>" instead. Don't publish subscriber, reader or mailing-list counts.
- Talk about everything as established and ongoing. Stay truthful: don't claim numbers or features we don't have (Shot Line is "invite only", and its own page says it isn't open to the public yet).

## Deploy
- Deploy branch: **`main`**. Railway (Nixpacks, `railway.json`) auto-deploys every push to `main`. Start: `node server.js`, healthcheck `/api/health`.
- Workflow: `git pull --rebase origin main`, commit, `git push origin main`.
- The live service is Railway project **spectacular-vitality** (it has the billiardactiontime.com domain, env vars and the `/app/data` volume). The project **earnest-adaptation** is a duplicate with no domain, vars or data; ignore it. If pushes stop deploying, the service's GitHub source link is probably stale: reconnect the service's source to `klboy87/Billiardactiontime` branch `main`.
- Check which build is live: `https://billiardactiontime.com/version.json` gives `{commit, built}` (commit = Railway's `RAILWAY_GIT_COMMIT_SHA`). After a push, compare `commit` with the pushed hash (WebFetch with `?v=<hash>` to dodge caches). If it still differs after ~15 minutes, log a `type:"error"` line "deploy failed" with the hash and redeploy through Railway.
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

## FindTourneys source links
- Every `ft-*` listing carries `source_url` (its own `https://www.findtourneys.com/tournament.php?id=...` page, or their home page if unknown) and its tournament page shows a clickable "Source: FindTourneys" link. Keep these links.
- `scripts/nightly-feed.py` sets them for new listings and upgrades home-page links to event links when tonight's download has the event. Nothing to do by hand.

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
- Dec 29 review: Windsor.ai reads STILL paused (Free plan, 4 accounts), so no Facebook numbers since Dec 11; do not retry get_data. Dec 27-29: 5 articles (cushions, cue joints, cue wraps, ferrules, plus three-cushion), all 200, in sitemap, /version.json matches HEAD. Cue/gear explainers are the current topic vein; keep 2 a day. Only 2 social posts logged in 2 days: social routines are not running or not logging. Railway MCP gives no viewer access, so use /version.json for deploy checks.
- Dec 27 review: Windsor.ai reads STILL paused (Free plan, 4 accounts), so no Facebook numbers since Dec 11; do not retry get_data. Dec 25-27: 4 articles (keeping score, table cloth, table lighting, three-cushion), all 200, in sitemap, /version.json matches HEAD. Pace ~2/day. Only 2 social posts logged in 2 days (target 4-6/day): social routines are not running or not logging.
- Dec 25 review: Windsor.ai reads STILL paused (Free plan, 4 accounts), so no Facebook numbers since Dec 11; do not retry get_data. Dec 23-25: 4 articles (first tournament, off-table practice, table level, bank pool rules), all 200, in sitemap, /version.json matches latest commit. Only 2 social posts were logged in 2 days; posting routines should log every post.
- Dec 23 review: Windsor.ai reads STILL paused (Free plan, 4 accounts), so no Facebook numbers since Dec 11; do not retry get_data. Dec 21-23: 3 articles (World Pool Masters Taipei, World Nineball Bahrain, New Year's resolutions), all 200, in sitemap, Railway deploys all SUCCESS, /version.json matches latest commit. Only 1 Facebook post was logged in 2 days (target 4-6/day): the social routines appear not to be running or not logging. Pace is ~1.5 articles/day, below the 2/day target.
- Dec 17 review: Windsor.ai reads are STILL paused (Free plan, 4 accounts connected); no Facebook numbers since Dec 11, so do not retry get_data. Dec 15-17: 5 articles (pool glove, lag, 10-ball rules, scratch, scotch doubles), all 200, all in sitemap, Railway deploys all SUCCESS (older ones REMOVED = normal). Only 2 social posts were logged in these 2 days (target 4-6/day): every routine must log each Facebook post/story as a social_post entry, and at least one new-person human-stakes story a day should go out.
- Dec 19 review: Windsor.ai reads still paused (Free plan, 4 accounts), so no Facebook numbers since Dec 11; do not retry get_data until the owner upgrades or disconnects accounts. Dec 17-19: 4 articles (gift ideas, diamonds, head string/foot spot, Jayson Shaw All Stars win), all 200, all in sitemap, /version.json matched latest commit. Only 2 Facebook posts were logged in 2 days: log EVERY post (type + slug) so reviews can count them. Timely pro-results articles (like the Shaw win) should go out the same day.
(Review 2026-12-11, adds to Dec 9 review. Dec 4-10 Facebook via Windsor: 31 posts on Billiard Action Time 101659817843047, 0 link clicks again; Billiardaction 849318714932168 has no posts. Best post of the week 920 reach; most posts under 300. Windsor lags ~1 day.)
- BREAKOUTS were all Dec 1-3: long Efren/Strickland/Bustamante comeback or money "story" posts (Dec 1 Strickland 240K reach, 1,446 reactions, 109 comments; Dec 2 Bustamante Cardiff 85K / 319; Dec 3 IPT Reno $500K 49K / 371; Dec 2 World 8-Ball 13K / 116).
- Since Dec 3 the same format has NOT repeated it: Dec 3 IPT King of the Hill 1.5K, Dec 4 Tokyo 909, Derby City 211-238, Hohmann $350K 354. Treat Dec 1-3 as a one-off viral spike. Do not assume every Efren story will travel; stop re-posting the same Efren comeback template daily.
- What the breakouts shared: emotional human stakes (a dead daughter, a 4-0 deficit, a rival's meltdown) plus a big number in line one, not just a prize amount. Try new people/emotional arcs (Bustamante, Strickland, Sigel, Hohmann childhood or underdog stories) rather than another Efren tournament recap.
- Short Efren shot clips: 200-650 reach, 1-2 comments, 0 reactions. Steady base, keep 1-2 a day (00:00-03:00 UTC).
- Text-hook how-to clips (Dec 6 "Stop Missing Cut Shots" 234, "Bank Shots" 117): comparable to Efren clips; fine as filler but not growth.
- Article-share posts with a link (cut shots 18, history 20, nerves 27, home table 19, bridge 29): 0 clicks every time. Facebook does not send traffic to articles. Max 1 a day, never the main post; put link in first comment.
- Pro Billiard Series / current-results stories flop (55-148 reach, 0 reactions). Mosconi posts are dead (Mosconi ended; 24-66 reach). Stop both.
- FIX NEEDED IN POSTING ROUTINE: the Dec 7 14:04 post went out with the literal words "Caption:" and "Hashtags:" and unhashed tags in the text (reach 5). Post only the final caption text, with # on every hashtag.
- Quizzes, "tell us below" posts, product/tip-tool posts (Dec 1 07:33): 12-49 reach. Stop.
- Best times so far: stories 17:36-21:45 UTC. Post 4-6 times a day, not more; weak posts dilute reach.
- Blog pace is on target: 2 a day (Dec 5-7: 6 articles, all 200, in sitemap, 1,486 URLs, /learn-pool/ hub live). Keep evergreen beginner guides; add search-style titles ("Efren Reyes biggest wins").
- Railway watch paths were cleared on Dec 6, 2026 (they had made Railway skip nearly every push). Every push to main should now deploy on its own within a few minutes. If a deployment ever shows SKIPPED again, redeploy via Railway (project spectacular-vitality a2eaea26..., service 88b3806f-64a5-4e52-a3d8-a39e4867adcb) and check that the service's Watch Paths are still empty.
- Dec 8-9, 2026: pushes stopped deploying because Railway lost its GitHub link (auto-deploy showed canEnable false, reason NO_INSTALLATION) and the trial had expired. A paid plan was chosen and the repo was reconnected in the service's Settings > Source (Disconnect, then Connect Repo, branch main). If pushes stop deploying again, check those two things first; until fixed, trigger the deploy by hand through Railway.
- Dec 9 review: Dec 4-8 had no breakout. Best were a 2001 Tokyo Efren story (920 reach, 14 reactions) and short Efren/how-to clips (130-400). Everything else (Pro Billiard Series results, Sevilla winner 37, calendar post 84, tool promo 278) got 0 reactions. Only the long human-stakes stories with a big number in line one ever moved; keep 1 a day of those with NEW people/arcs, rest are low-cost filler.
- The Dec 7 off-brand post ("#broke #christmas #gingerbreadhouse #elmo", 62 reach) should not happen; every post must be about pool. The "Caption:/Hashtags:" bug has not repeated since Dec 7.
- Posts for sites/tools (Dec 8 "Snap a Photo, See the Shot") did not drive visits (0 clicks). Don't count on Facebook for site traffic; SEO articles are the traffic engine.
- Never link or embed YouTube (channel removed Nov 30); text credit to Sharkstream is fine. No Instagram posting (owner stop).
- Confirm image URLs return 200 on the live site before posting to Facebook.
- Log every social post with type and slug; story posts still are not logged, so the review cannot tie them to a routine.
- Dec 11 review: the whole week had no breakout. Dec 4-10 top reach: Efren Tokyo story 920, Efren/Dechaine shot clips 260-400, Hohmann $350K story 373. Reach of article-link posts: 13-33 (stop shot 13, vision center 16, pro-pool guide 25). Link posts are the worst post type; the shortest, plain "Tricky Rack For The Killer" clip got 301 reach and 28 post clicks, the only clicks seen. Short clips of a named star beat everything else; try more non-Efren clips (Filler, Hohmann, Sigel).
- Since Dec 8 no new human-stakes story with a big number has been posted; the last breakouts were Dec 1-3. Post one NEW-person story a day again (not Efren every time, not Mosconi, not Pro Billiard Series results), with the money/score in line one.
- Posts with hashtags only and no sentence ("Kick shot #efrenreyes #usapool", 48 reach) and Shot Line/app promos (17) do poorly. Always write at least one full sentence and end with a real question.
- Article-share posts: cut to at most 1 every 2 days, link in the first comment. Articles are fed by search, not Facebook; keep 2 a day (Dec 9-11: 5 articles, all 200, in sitemap, 2,153 URLs, /version.json matches latest commit).

## Owner decisions (do not undo)
- Dec 18, 2026: the home page "The Weekly Rack" box is for SPONSORS of the printed newsletter ("Sponsor The Weekly Rack", "Become a sponsor" email button) plus a form where players sign up to get it by mail with name and address (/api/mail-club). Do not reword it to "Email us your tournament" or remove the mail form.
