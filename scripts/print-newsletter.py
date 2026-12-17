#!/usr/bin/env python3
"""The Weekly Rack: a two-sided 5x7 in printed newsletter about tournament results.

Each issue's stories live in content/weekly-rack/<monday>.json (lead result, more results,
local results). Local results people sent in through the site's Tournament Results form
(approved ones from the last 14 days) are added automatically unless --no-fetch is given.

  python3 scripts/print-newsletter.py content/weekly-rack/2026-12-14.json --out DIR
  node scripts/render-print.cjs DIR/newsletter.html DIR

Pages are 5.25 x 7.25 in: 5x7 trim plus 0.125 in bleed on every side.
"""
import argparse, base64, datetime as dt, html, io, json, os, urllib.request

import qrcode
import qrcode.image.svg

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'billiardactiontime.com'
EMAIL = 'Billiardactiontime@gmail.com'

# Short, original tips. One per issue, rotating by ISO week number.
TIPS = [
    ("Stay down", "Keep your head still until the cue ball stops. Most missed easy shots come from looking up early, not from bad aim."),
    ("Pick a spot", "Aim at a small spot on the object ball, not the whole ball. A sharper target gives you a sharper shot."),
    ("Slow practice strokes", "Make your warm-up strokes slow and even. Your final stroke copies the rhythm you just practiced."),
    ("Play position first", "Before you shoot, decide where the cue ball should stop. Making the ball is half the shot."),
    ("Bridge length", "Keep about 6 to 8 inches between your bridge and the cue ball for most shots. Shorten it when you need control."),
    ("Chalk every shot", "Chalk before every shot, with light brushing strokes. Miscues cost more matches than bad luck does."),
    ("Know the stop shot", "Hit slightly below center on a straight-in shot and the cue ball stops dead. Master it before you add spin."),
    ("Count the rails", "On banks and kicks, a cue ball hit with no side spin comes off the rail at about the angle it went in."),
    ("Break smart", "A controlled break that keeps the cue ball near the center often beats a wild full-power break."),
    ("Safety is a shot", "If you have no good shot, leave your opponent nothing. A good safety can win the rack."),
    ("Grip loose", "Hold the cue firm enough that it can't slip, loose enough that your wrist stays relaxed."),
    ("Pre-shot routine", "Do the same steps before every shot: look, chalk, step in, strokes, shoot. Routine beats nerves."),
    ("Watch the pros", "When you watch a pro match, follow the cue ball, not the object ball. That's where the lesson is."),
]


def esc(s):
    return html.escape(str(s or ''), quote=True)


def qr_svg(url):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1)
    buf = io.BytesIO(); img.save(buf)
    return 'data:image/svg+xml;base64,' + base64.b64encode(buf.getvalue()).decode()


def when(e):
    s, f = dt.date.fromisoformat(e['start']), dt.date.fromisoformat(e['end'])
    return f"{s:%b} {s.day}" + ('' if s == f else (f"–{f.day}" if s.month == f.month else f" – {f:%b} {f.day}"))


def fetch_local(issue_day):
    """Approved results sent in through the site's form, played in the 14 days before the issue."""
    try:
        with urllib.request.urlopen(f'https://{SITE}/api/tournament-results', timeout=20) as r:
            d = json.load(r)
    except Exception as e:
        print('local results not fetched:', e); return []
    rows = d if isinstance(d, list) else d.get('results', [])
    lo = (issue_day - dt.timedelta(days=14)).isoformat()
    out = []
    for x in rows:
        if not (lo <= str(x.get('date', '')) < issue_day.isoformat()): continue
        pay = f" ({x['firstPay']})" if x.get('firstPay') else ''
        rest = '; '.join(f"{k} {x[n]}" for k, n in (('2nd', 'secondName'), ('3rd', 'thirdName')) if x.get(n))
        out.append({'event': x.get('name'), 'where': f"{x.get('venue')}, {x.get('city')}, {x.get('state')}",
                    'winner': x.get('firstName') + pay, 'more': rest, 'players': x.get('players'), 'game': x.get('game')})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('issue')
    ap.add_argument('--out', required=True)
    ap.add_argument('--no-fetch', action='store_true')
    a = ap.parse_args()

    iss = json.load(open(a.issue))
    day = dt.date.fromisoformat(os.path.basename(a.issue)[:10])
    local = list(iss.get('local') or []) + ([] if a.no_fetch else fetch_local(day))

    pro = [e for e in json.load(open(os.path.join(ROOT, 'content/pro-events.json')))['events'] if e['end'] >= day.isoformat()][:4]
    tip = TIPS[day.isocalendar()[1] % len(TIPS)]
    qr = qr_svg(f"https://{SITE}/tournament-results?utm_source=mailer&utm_medium=print&utm_campaign=weekly-rack-{day.isoformat()}")
    L = iss['lead']

    def result_html(r):
        return f'''<div class="res"><div class="rk">{esc(r['kicker'])}</div>
<div class="rw"><span class="cup">🏆</span><b>{esc(r['winner'])}</b> {esc(r['line'])}</div>
<div class="rn">{esc(r.get('note'))}{f' <i>Source: {esc(r["source"])}</i>' if r.get('source') else ''}</div></div>'''

    def local_html(r):
        bits = ' · '.join(str(x) for x in (r.get('game'), f"{r['players']} players" if r.get('players') else '') if x)
        return f'''<div class="loc"><b>{esc(r['event'])}</b> <span>{esc(r['where'])}</span>
<div>🏆 {esc(r['winner'])}{('; ' + esc(r['more'])) if r.get('more') else ''}{(' · ' + esc(bits)) if bits else ''}</div></div>'''

    local_block = ''.join(local_html(r) for r in local[:6]) if local else f'''<div class="empty"><b>Your results here.</b>
Won a local tournament or run one? Send us the winners, payouts and a photo and we'll put them in print.
Scan the code on the front or go to {SITE}/tournament-results.</div>'''

    page = f'''<!doctype html><html><head><meta charset="utf-8"><title>The Weekly Rack — Issue {iss['issue']}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700&display=block" rel="stylesheet">
<style>
@page {{ size: 5.25in 7.25in; margin: 0 }}
:root {{ --navy:#0b1b30; --gold:#f3c34a; --green:#148a38; --ink:#0f1b2d; --muted:#4a5a70; --line:#cfd8e4; --cream:#f6f1e3;
  --display:'Barlow Condensed','Arial Narrow',Arial,sans-serif; --body:'Barlow',Arial,sans-serif }}
* {{ box-sizing:border-box; margin:0; padding:0 }}
html,body {{ background:#fff; color:var(--ink); font-family:var(--body); -webkit-print-color-adjust:exact; print-color-adjust:exact }}
.page {{ width:5.25in; height:7.25in; position:relative; overflow:hidden; page-break-after:always; background:#fff }}
.safe {{ position:absolute; left:.325in; right:.325in; top:.325in; bottom:.325in; display:flex; flex-direction:column }}
.guides .page::after {{ content:''; position:absolute; inset:.125in; outline:1px dashed red; pointer-events:none }}
.guides .page::before {{ content:''; position:absolute; inset:.325in; outline:1px dashed #0a8; pointer-events:none; z-index:9 }}
.mast {{ position:absolute; left:0; right:0; top:0; height:1.3in; background:var(--navy); color:#fff }}
.mast .in {{ position:absolute; left:.325in; right:.325in; top:.28in }}
.brand {{ display:flex; align-items:center; gap:.09in; font:700 9pt/1 var(--display); letter-spacing:.14em; color:var(--gold); text-transform:uppercase }}
.ball {{ width:.24in; height:.24in; border-radius:50%; background:#111; border:1.5px solid var(--gold); display:grid; place-items:center }}
.ball i {{ width:.12in; height:.12in; border-radius:50%; background:#fff; color:#111; font:800 6pt/.12in var(--body); text-align:center; font-style:normal }}
h1 {{ font:800 32pt/.92 var(--display); text-transform:uppercase; margin-top:.05in }}
h1 span {{ color:var(--gold) }}
.issue {{ font:600 8pt/1 var(--body); color:#c9d8ec; margin-top:.06in }}
.stripe {{ position:absolute; left:0; right:0; top:1.3in; height:.06in; background:var(--gold) }}
.front .safe {{ top:1.5in }}
h2 {{ font:800 11pt/1 var(--display); text-transform:uppercase; letter-spacing:.06em; margin:.13in 0 .06in; display:flex; align-items:center; gap:.06in }}
h2::after {{ content:''; flex:1; height:1px; background:var(--line) }}
.lead .lk {{ font:700 7.4pt/1.2 var(--body); color:var(--green); text-transform:uppercase; letter-spacing:.04em }}
.lead h3 {{ font:800 19pt/1 var(--display); text-transform:uppercase; margin:.03in 0 .05in }}
.score {{ display:flex; align-items:center; gap:.06in; background:var(--navy); color:#fff; border-radius:3px; padding:.05in .08in; margin-bottom:.06in }}
.score .w {{ font:800 11pt/1 var(--display); color:var(--gold); text-transform:uppercase }}
.score .d {{ font:600 7pt/1 var(--body); color:#c9d8ec }}
.score .l {{ font:700 9.5pt/1 var(--display); text-transform:uppercase }}
.lead p {{ font:400 8.7pt/1.42 var(--body) }}
.stats {{ display:flex; gap:.06in; margin-top:.07in }}
.stats div {{ flex:1; border:1.5px solid var(--ink); border-radius:3px; padding:.05in .04in; text-align:center }}
.stats b {{ display:block; font:800 20pt/1 var(--display); color:var(--green) }}
.stats span {{ display:block; font:600 6.6pt/1.2 var(--body); color:var(--muted); margin-top:.02in }}
.src {{ font:500 6.3pt/1.2 var(--body); color:var(--muted); margin-top:.03in }}
.tip {{ background:var(--cream); border-left:3px solid var(--gold); padding:.05in .09in; border-radius:2px }}
.tip b {{ display:block; font:800 9.5pt/1.1 var(--display); text-transform:uppercase; margin-bottom:.02in }}
.tip p {{ font:500 8.2pt/1.35 var(--body) }}
.foot {{ margin-top:auto; display:flex; gap:.1in; align-items:center; border-top:1.5px solid var(--ink); padding-top:.06in }}
.foot img {{ width:.78in; height:.78in; flex:none }}
.foot .t b {{ display:block; font:800 10.5pt/1.05 var(--display); text-transform:uppercase }}
.foot .t p {{ font:500 7.2pt/1.3 var(--body); color:var(--muted); margin-top:.02in }}
.foot .t .u {{ font:700 7.8pt/1.2 var(--body); color:var(--ink) }}
.back .bar {{ position:absolute; left:0; right:0; top:0; height:.78in; background:var(--navy); color:#fff }}
.back .bar .in {{ position:absolute; left:.325in; right:.325in; top:.27in; display:flex; justify-content:space-between; align-items:baseline }}
.back .bar h3 {{ font:800 16pt/1 var(--display); text-transform:uppercase }}
.back .bar h3 span {{ color:var(--gold) }}
.back .bar small {{ font:600 7pt/1 var(--body); color:#c9d8ec }}
.back .stripe {{ top:.78in }}
.back .safe {{ top:.96in }}
.back h2:first-child {{ margin-top:0 }}
.res {{ border-bottom:1px solid var(--line); padding:.06in 0 .07in }}
.rk {{ font:700 7pt/1.2 var(--body); color:var(--green); text-transform:uppercase; letter-spacing:.03em }}
.rw {{ font:500 9pt/1.25 var(--body); margin:.015in 0 }}
.rw b {{ font:800 12pt/1 var(--display); text-transform:uppercase }}
.cup {{ margin-right:.03in }}
.rn {{ font:400 7.8pt/1.35 var(--body); color:var(--muted) }}
.rn i {{ font-style:normal; font-size:6.3pt }}
.next {{ font:700 7.6pt/1.3 var(--body); margin-top:.05in; color:var(--ink) }}
.loc {{ font:400 7.2pt/1.3 var(--body); margin-bottom:.04in }} .loc span {{ color:var(--muted) }}
.empty {{ border:1.5px dashed var(--green); border-radius:3px; padding:.07in .09in; font:500 8pt/1.4 var(--body) }}
.empty b {{ font:800 9.5pt/1 var(--display); text-transform:uppercase; color:var(--green) }}
.pro {{ list-style:none }} .pro li {{ font:500 8pt/1.4 var(--body); margin-bottom:.02in }}
.pro b {{ color:var(--green); margin-right:.03in }} .pro i {{ color:var(--muted); font-style:normal }}
.biz {{ margin-top:auto; background:var(--navy); color:#fff; border-radius:3px; padding:.07in .09in; font:500 7.4pt/1.35 var(--body) }}
.biz b {{ display:block; font:800 10.5pt/1.05 var(--display); text-transform:uppercase; color:var(--gold); margin-bottom:.02in }}
.biz u {{ text-decoration:none; font-weight:700; color:#fff }}
.contact {{ display:flex; justify-content:space-between; font:700 7.4pt/1.2 var(--body); margin-top:.05in }}
</style></head><body>
<section class="page front">
  <div class="mast"><div class="in">
    <div class="brand"><div class="ball"><i>8</i></div>Billiard Action Time</div>
    <h1>The Weekly <span>Rack</span></h1>
    <div class="issue">Issue {iss['issue']} · {esc(iss['covers'])}</div>
  </div></div><div class="stripe"></div>
  <div class="safe">
    <h2 style="margin-top:0">Champion of the week</h2>
    <div class="lead">
      <div class="lk">{esc(L['kicker'])}</div>
      <h3>{esc(L['headline'])}</h3>
      <div class="score"><span class="w">🏆 {esc(L['winner'])}</span><span class="d">def.</span><span class="l">{esc(L['runnerUp'])}</span></div>
      <p>{esc(L['story'])}</p>
      {('<div class="stats">' + ''.join(f'<div><b>{esc(n)}</b><span>{esc(t)}</span></div>' for n, t in L['stats']) + '</div>') if L.get('stats') else ''}
      <div class="src">Source: {esc(L['source'])}</div>
    </div>
    <h2>Tip of the week</h2>
    <div class="tip"><b>{esc(tip[0])}</b><p>{esc(tip[1])}</p></div>
    <div class="foot"><img src="{qr}" alt="QR code">
      <div class="t"><b>Send us your results</b>
      <p>Won or ran a tournament? Scan to send the winners and a photo. The best ones go in next week's issue.</p>
      <div class="u">{SITE}</div></div></div>
  </div>
</section>
<section class="page back">
  <div class="bar"><div class="in"><h3>Results <span>roundup</span></h3><small>{esc(iss['covers'])}</small></div></div><div class="stripe"></div>
  <div class="safe">
    <h2>Around the pro tour</h2>
    {''.join(result_html(r) for r in iss['results'])}
    {f'<div class="next">{esc(iss["nextIssue"])}</div>' if iss.get('nextIssue') else ''}
    <h2>Local results</h2>
    {local_block}
    <h2>Big events ahead</h2>
    <ul class="pro">{''.join(f'<li><b>{esc(when(e))}</b> {esc(e["name"])} <i>{esc(e["city"])}</i></li>' for e in pro)}</ul>
    <div class="biz"><b>Get your tournament in The Weekly Rack</b>Pool rooms, leagues and businesses: have a big tournament coming up, or results to share? Email <u>{EMAIL}</u></div>
    <div class="contact"><span>{SITE}</span><span>{EMAIL}</span></div>
  </div>
</section>
<script>window.fitList = () => ({{ shown: 0, total: 0 }});</script>
</body></html>'''
    os.makedirs(a.out, exist_ok=True)
    out = os.path.join(a.out, 'newsletter.html')
    open(out, 'w').write(page)
    print(out, f'{len(iss["results"])} pro results, {len(local)} local results')


if __name__ == '__main__':
    main()
