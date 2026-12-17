#!/usr/bin/env python3
"""The Weekly Rack: an 8-page 5x7 in printed newsletter about tournament results
(4 sheets, printed front and back). Pages come out in reading order, which is the
order print shops want for double-sided printing: sheet 1 = pages 1-2, and so on.

Each issue lives in content/weekly-rack/<monday>.json as a list of pages:
  {"type": "cover", ...}   masthead, champion headline, score bar, stats, contents
  {"title": ..., "blocks": [...]}   an inside page; block types: kicker, score, para,
      table, note, source, result, h, list, next, tip
  {"type": "local"}        local results sent in through the site's form (last 14 days)
  {"type": "events"}       big pro events ahead, from content/pro-events.json
  {"type": "back"}         back cover: business call, QR codes, contact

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
    ("Watch the pros", "When you watch a pro match, follow the cue ball, not the object ball. That's where the lesson is. Pick one shot each game and ask: why did the cue ball go there?"),
]

CSS = '''
@page { size: 5.25in 7.25in; margin: 0 }
:root { --navy:#0b1b30; --gold:#f3c34a; --green:#148a38; --ink:#0f1b2d; --muted:#4a5a70; --line:#cfd8e4; --cream:#f6f1e3;
  --display:'Barlow Condensed','Arial Narrow',Arial,sans-serif; --body:'Barlow',Arial,sans-serif }
* { box-sizing:border-box; margin:0; padding:0 }
html,body { background:#fff; color:var(--ink); font-family:var(--body); -webkit-print-color-adjust:exact; print-color-adjust:exact }
.page { width:5.25in; height:7.25in; position:relative; overflow:hidden; page-break-after:always; background:#fff }
.safe { position:absolute; left:.325in; right:.325in; top:.325in; bottom:.4in; display:flex; flex-direction:column }
.guides .page::after { content:''; position:absolute; inset:.125in; outline:1px dashed red; pointer-events:none }
.guides .page::before { content:''; position:absolute; inset:.325in; outline:1px dashed #0a8; pointer-events:none; z-index:9 }
/* inside pages: running head + folio */
.run { position:absolute; left:0; right:0; top:0; height:.62in; background:var(--navy); color:#fff }
.run .in { position:absolute; left:.325in; right:.325in; top:.24in; display:flex; justify-content:space-between; align-items:baseline }
.run h3 { font:800 15pt/1 var(--display); text-transform:uppercase; letter-spacing:.01em } .run h3 span { color:var(--gold) }
.run small { font:600 6.8pt/1 var(--body); color:#c9d8ec; letter-spacing:.04em; text-transform:uppercase }
.run + .stripe { top:.62in }
.inside .safe { top:.82in }
.folio { position:absolute; left:.325in; right:.325in; bottom:.2in; display:flex; justify-content:space-between; font:600 6.4pt/1 var(--body); color:var(--muted); letter-spacing:.04em; text-transform:uppercase }
.folio b { color:var(--ink) }
.stripe { position:absolute; left:0; right:0; height:.06in; background:var(--gold) }
/* cover */
.mast { position:absolute; left:0; right:0; top:0; height:1.3in; background:var(--navy); color:#fff }
.mast .in { position:absolute; left:.325in; right:.325in; top:.28in }
.mast + .stripe { top:1.3in }
.brand { display:flex; align-items:center; gap:.09in; font:700 9pt/1 var(--display); letter-spacing:.14em; color:var(--gold); text-transform:uppercase }
.ball { width:.24in; height:.24in; border-radius:50%; background:#111; border:1.5px solid var(--gold); display:grid; place-items:center }
.ball i { width:.12in; height:.12in; border-radius:50%; background:#fff; color:#111; font:800 6pt/.12in var(--body); text-align:center; font-style:normal }
h1 { font:800 32pt/.92 var(--display); text-transform:uppercase; margin-top:.05in } h1 span { color:var(--gold) }
.issue { font:600 8pt/1 var(--body); color:#c9d8ec; margin-top:.06in }
.cover .safe { top:1.52in }
.cover h3 { font:800 26pt/1 var(--display); text-transform:uppercase; margin:.04in 0 .07in }
/* blocks */
h2 { font:800 11pt/1 var(--display); text-transform:uppercase; letter-spacing:.06em; margin:.12in 0 .06in; display:flex; align-items:center; gap:.06in }
h2::after { content:''; flex:1; height:1px; background:var(--line) }
.safe > :first-child { margin-top:0 }
.kick { font:700 7.8pt/1.3 var(--body); color:var(--green); text-transform:uppercase; letter-spacing:.03em; margin-bottom:.04in }
.score { display:flex; align-items:center; gap:.06in; background:var(--navy); color:#fff; border-radius:3px; padding:.06in .08in; margin:.02in 0 .07in }
.score .w { font:800 12pt/1 var(--display); color:var(--gold); text-transform:uppercase }
.score .d { font:600 7pt/1 var(--body); color:#c9d8ec }
.score .l { font:700 10pt/1 var(--display); text-transform:uppercase }
p.para { font:400 9.6pt/1.45 var(--body); margin-bottom:.06in }
.note { font:500 8.6pt/1.4 var(--body); background:var(--cream); border-left:3px solid var(--gold); padding:.05in .08in; margin:.06in 0 }
.src { font:500 7pt/1.3 var(--body); color:var(--muted); margin-top:.03in }
table { width:100%; border-collapse:collapse; margin:.06in 0 .06in; font:500 8.8pt/1.3 var(--body) }
caption { text-align:left; font:800 12pt/1 var(--display); text-transform:uppercase; letter-spacing:.04em; padding-bottom:.04in }
th { text-align:left; font:700 8pt/1.2 var(--body); color:#fff; background:var(--green); padding:.035in .05in }
td { padding:.04in .05in; border-bottom:1px solid var(--line) } tr:nth-child(even) td { background:#f4f7fb }
.stats { display:flex; gap:.06in; margin:.04in 0 .06in }
.stats div { flex:1; border:1.5px solid var(--ink); border-radius:3px; padding:.08in .04in; text-align:center }
.stats b { display:block; font:800 28pt/1 var(--display); color:var(--green) }
.stats span { display:block; font:600 7.6pt/1.2 var(--body); color:var(--muted); margin-top:.02in }
.toc { list-style:none; border-top:1.5px solid var(--ink) } .toc li { display:flex; gap:.08in; padding:.06in 0; border-bottom:1px solid var(--line); font:500 9.4pt/1.25 var(--body) }
.toc b { width:.2in; font:800 12pt/1 var(--display); color:var(--green) }
.res { border-bottom:1px solid var(--line); padding:.02in 0 .1in; margin-bottom:.12in }
.rw { font:500 10.4pt/1.25 var(--body); margin:.01in 0 .04in }
.rw b { font:800 17pt/1 var(--display); text-transform:uppercase }
.res p { font:400 9.4pt/1.45 var(--body) }
ul.list { list-style:none; margin:.03in 0 .05in } ul.list li { font:400 9pt/1.4 var(--body); padding-left:.12in; position:relative; margin-bottom:.035in }
ul.list li::before { content:''; position:absolute; left:0; top:.065in; width:.05in; height:.05in; border-radius:50%; background:var(--green) }
.next { font:700 9pt/1.3 var(--body); margin-top:.05in; background:var(--navy); color:var(--gold); padding:.05in .08in; border-radius:3px }
.tip { background:var(--cream); border-left:3px solid var(--gold); padding:.08in .1in; border-radius:2px }
.win { display:flex; gap:.12in; align-items:stretch; margin:.03in 0 .09in }
.frame { width:1.25in; height:1.5in; flex:none; border-radius:4px; overflow:hidden; position:relative; background:var(--navy); margin:0 }
.frame img { width:100%; height:100%; object-fit:cover; display:block }
.frame figcaption { position:absolute; left:0; right:0; bottom:0; font:500 5.6pt/1.2 var(--body); color:#fff; background:rgba(0,0,0,.55); padding:.02in .04in }
.frame.card { border:2px solid var(--gold); display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:.06in;
  background:radial-gradient(circle at 50% 35%, #1c3b63 0%, var(--navy) 70%) }
.frame.card .tro { font-size:30pt; line-height:1 } .frame.card .ch { font:700 6.8pt/1 var(--body); color:var(--gold); letter-spacing:.14em; text-transform:uppercase; margin-top:.06in }
.frame.card .nm { font:800 12.5pt/1 var(--display); color:#fff; text-transform:uppercase; margin-top:.04in }
.wt { flex:1; display:flex; flex-direction:column; justify-content:center; border-top:3px solid var(--gold); border-bottom:1px solid var(--line); padding:.04in 0 }
.wl { font:700 7pt/1 var(--body); color:var(--green); letter-spacing:.12em; text-transform:uppercase }
.wn { font:800 22pt/.95 var(--display); text-transform:uppercase; margin:.03in 0 }
.wd { font:600 9pt/1.3 var(--body) }
.wt ul { list-style:none; display:flex; flex-wrap:wrap; gap:.04in; margin-top:.06in } .wt li { font:700 7pt/1 var(--body); background:var(--cream); border:1px solid #e6d9b3; border-radius:20px; padding:.035in .07in }
.cvtop { display:flex; gap:.12in; align-items:flex-start } .cvtop .frame { width:1.3in; height:1.6in }
.drill { border:1.5px solid var(--ink); border-radius:3px; padding:.08in .1in; margin-top:.1in }
.drill .tl, .tip .tl { font:700 7pt/1 var(--body); color:var(--green); text-transform:uppercase; letter-spacing:.06em }
.drill b { display:block; font:800 15pt/1.05 var(--display); text-transform:uppercase; margin:.03in 0 .04in }
.drill ol { padding-left:.17in; font:400 9pt/1.4 var(--body) } .drill li { margin-bottom:.03in }
.drill p { font:600 8.4pt/1.35 var(--body); color:var(--green); margin-top:.03in }
.fact { font:500 9pt/1.4 var(--body); background:var(--navy); color:#fff; border-radius:3px; padding:.07in .1in; margin-top:.06in } .fact b { color:var(--gold); font:800 11pt/1 var(--display); text-transform:uppercase; margin-right:.03in }
.tip b { display:block; font:800 18pt/1.05 var(--display); text-transform:uppercase; margin:.03in 0 .04in }
.tip p { font:500 9.6pt/1.45 var(--body) }
.ev { display:flex; gap:.09in; padding:.06in 0; border-bottom:1px solid var(--line) }
.ev .dt { width:.62in; flex:none; background:var(--navy); color:var(--gold); border-radius:3px; text-align:center; font:800 9.5pt/1.05 var(--display); padding:.05in .02in; text-transform:uppercase }
.ev b { font:700 9pt/1.2 var(--body) } .ev .w { font:500 7.3pt/1.3 var(--body); color:var(--muted) } .ev .tv { font:600 7.3pt/1.3 var(--body); color:var(--green) }
.loc { font:400 7.8pt/1.35 var(--body); padding:.05in 0; border-bottom:1px solid var(--line) } .loc span { color:var(--muted) }
.empty { border:1.5px dashed var(--green); border-radius:4px; padding:.12in .14in; font:500 9.6pt/1.5 var(--body) }
.empty b.big { display:block; font:800 24pt/1 var(--display); text-transform:uppercase; color:var(--green); margin-bottom:.05in }
.qrrow { display:flex; gap:.12in; align-items:center; margin-top:auto; border-top:1.5px solid var(--ink); padding-top:.08in }
.qrrow img { width:.9in; height:.9in; flex:none }
.qrrow b { display:block; font:800 11pt/1.05 var(--display); text-transform:uppercase }
.qrrow p { font:500 7.4pt/1.35 var(--body); color:var(--muted); margin-top:.02in } .qrrow .u { font:700 8pt/1.2 var(--body); color:var(--ink) }
/* back cover */
.back { background:var(--navy); color:#fff }
.back .safe { top:.45in; bottom:.4in }
.back .brand { justify-content:center }
.back h4 { font:800 32pt/.95 var(--display); text-transform:uppercase; text-align:center; margin:.14in 0 .08in } .back h4 span { color:var(--gold) }
.back .lede { font:500 10pt/1.45 var(--body); color:#dbe6f3; text-align:center }
.bizlist { list-style:none; margin:.12in 0; display:grid; grid-template-columns:1fr 1fr; gap:.06in }
.bizlist li { background:#132a47; border:1px solid #24466e; border-radius:3px; padding:.09in .1in; font:600 8.6pt/1.3 var(--body) }
.bizlist li b { display:block; color:var(--gold); font:800 12pt/1.05 var(--display); text-transform:uppercase }
.mail { background:var(--gold); color:var(--navy); border-radius:4px; text-align:center; padding:.1in; font:800 16pt/1.1 var(--display) }
.mail small { display:block; font:600 7.2pt/1.2 var(--body); text-transform:none; margin-bottom:.03in }
.back .qrrow { border-top:1px solid #24466e } .back .qrrow img { background:#fff; padding:.03in; border-radius:3px }
.back .qrrow p { color:#c9d8ec } .back .qrrow .u { color:#fff }
.back .tiny { font:500 6.4pt/1.3 var(--body); color:#8ea3bd; text-align:center; margin-top:.06in }
'''


def esc(s):
    return html.escape(str(s or ''), quote=True)


def qr_svg(url):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1)
    buf = io.BytesIO(); img.save(buf)
    return 'data:image/svg+xml;base64,' + base64.b64encode(buf.getvalue()).decode()


PHOTO_DIR = os.environ.get('WEEKLY_RACK_PHOTOS') or os.path.join(ROOT, 'content/weekly-rack/photos')


def slug(name):
    import unicodedata
    n = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    return '-'.join(''.join(c if c.isalnum() else ' ' for c in n).split())


def frame(name, cls='frame'):
    """Winner photo from content/weekly-rack/photos/<slug>.jpg|png (credit in <slug>.txt). Only use photos
    we have permission to print. Without one, a designed champion card stands in."""
    for ext, mime in (('jpg', 'jpeg'), ('jpeg', 'jpeg'), ('png', 'png'), ('webp', 'webp')):
        f = os.path.join(PHOTO_DIR, f'{slug(name)}.{ext}')
        if os.path.exists(f):
            # Winner photos print in black and white, with a little extra contrast for paper.
            from PIL import Image, ImageOps
            im = ImageOps.autocontrast(ImageOps.grayscale(Image.open(f)), cutoff=1)
            buf = io.BytesIO(); im.save(buf, 'JPEG', quality=90)
            uri = 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()
            cf = os.path.join(PHOTO_DIR, f'{slug(name)}.txt')
            credit = open(cf).read().strip() if os.path.exists(cf) else ''
            return f'<figure class="{cls}"><img src="{uri}" alt="{esc(name)}">' + (f'<figcaption>Photo: {esc(credit)}</figcaption>' if credit else '') + '</figure>'
    return f'<figure class="{cls} card"><div class="tro">🏆</div><div class="ch">Champion</div><div class="nm">{esc(name)}</div></figure>'


def when(e):
    s, f = dt.date.fromisoformat(e['start']), dt.date.fromisoformat(e['end'])
    return f"{s:%b} {s.day}" + ('' if s == f else (f"–{f.day}" if s.month == f.month else f"–{f:%b} {f.day}"))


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
    pro_all = json.load(open(os.path.join(ROOT, 'content/pro-events.json')))['events']
    tip = TIPS[day.isocalendar()[1] % len(TIPS)]
    utm = f"utm_source=mailer&utm_medium=print&utm_campaign=weekly-rack-{day.isoformat()}"
    qr_results = qr_svg(f"https://{SITE}/tournament-results?{utm}")
    qr_home = qr_svg(f"https://{SITE}/?{utm}")
    n_pages = len(iss['pages'])

    def block(b):
        t = b['type']
        if t == 'kicker': return f'<div class="kick">{esc(b["text"])}</div>'
        if t == 'score': return f'<div class="score"><span class="w">🏆 {esc(b["winner"])}</span><span class="d">def.</span><span class="l">{esc(b["runnerUp"])}</span></div>'
        if t == 'para': return f'<p class="para">{esc(b["text"])}</p>'
        if t == 'note': return f'<div class="note">{esc(b["text"])}</div>'
        if t == 'source': return f'<div class="src">Source: {esc(b["text"])}</div>'
        if t == 'h': return f'<h2>{esc(b["text"])}</h2>'
        if t == 'next': return f'<div class="next">{esc(b["text"])}</div>'
        if t == 'list': return '<ul class="list">' + ''.join(f'<li>{x}</li>' for x in b['items']) + '</ul>'   # items may hold <b>
        if t == 'table':
            return (f'<table><caption>{esc(b.get("title"))}</caption><tr>' + ''.join(f'<th>{esc(c)}</th>' for c in b['cols']) + '</tr>'
                    + ''.join('<tr>' + ''.join(f'<td>{esc(c)}</td>' for c in r) + '</tr>' for r in b['rows']) + '</table>')
        if t == 'result':
            return (f'<div class="res"><div class="kick">{esc(b["kicker"])}</div><div class="rw">🏆 <b>{esc(b["winner"])}</b> {esc(b["line"])}</div>'
                    f'<p>{esc(b.get("text"))}</p><div class="src">Source: {esc(b.get("source"))}</div></div>')
        if t == 'drill':
            return (f'<div class="drill"><div class="tl">Practice drill</div><b>{esc(b["title"])}</b><ol>' + ''.join(f'<li>{esc(x)}</li>' for x in b['steps']) + f'</ol><p>{esc(b.get("goal"))}</p></div>')
        if t == 'fact': return f'<div class="fact"><b>Did you know?</b> {esc(b["text"])}</div>'
        if t == 'winner':
            facts = ''.join(f'<li>{esc(x)}</li>' for x in b.get('facts', []))
            return f'<div class="win">{frame(b["name"])}<div class="wt"><div class="wl">Champion</div><div class="wn">{esc(b["name"])}</div><div class="wd">{esc(b["line"])}</div><ul>{facts}</ul></div></div>'
        if t == 'tip': return f'<div class="tip"><div class="tl">Tip of the week</div><b>{esc(tip[0])}</b><p>{esc(tip[1])}</p></div>'
        raise SystemExit(f'unknown block type {t}')

    def inside(title, body, no):
        head, _, tail = title.partition(' ')
        return f'''<section class="page inside"><div class="run"><div class="in"><h3>{esc(head)} <span>{esc(tail)}</span></h3><small>The Weekly Rack · Issue {iss['issue']}</small></div></div><div class="stripe"></div>
<div class="safe">{body}</div><div class="folio"><span>{SITE}</span><b>{no}</b></div></section>'''

    pages = []
    for no, pg in enumerate(iss['pages'], 1):
        t = pg.get('type', 'page')
        if t == 'cover':
            stats = ''.join(f'<div><b>{esc(n)}</b><span>{esc(x)}</span></div>' for n, x in pg.get('stats', []))
            toc = ''.join(f'<li><b>{esc(n)}</b>{esc(x)}</li>' for n, x in pg.get('contents', []))
            pages.append(f'''<section class="page cover"><div class="mast"><div class="in"><div class="brand"><div class="ball"><i>8</i></div>Billiard Action Time</div>
<h1>The Weekly <span>Rack</span></h1><div class="issue">Issue {iss['issue']} · {esc(iss['covers'])}</div></div></div><div class="stripe"></div>
<div class="safe"><div class="kick">{esc(pg['kicker'])}</div><div class="cvtop"><h3 style="flex:1">{esc(pg['headline'])}</h3>{frame(pg['photo']['name']) if pg.get('photo') else ''}</div>
<div class="score"><span class="w">🏆 {esc(pg['winner'])}</span><span class="d">def.</span><span class="l">{esc(pg['runnerUp'])}</span></div>
<div class="stats">{stats}</div>{f'<p class="para" style="margin-top:.04in">{esc(pg["teaser"])}</p>' if pg.get('teaser') else ''}<h2>Inside this issue</h2><ul class="toc">{toc}</ul></div>
<div class="folio"><span>{SITE}</span><b>{no}</b></div></section>''')
        elif t == 'local':
            rows = ''.join(f'''<div class="loc"><b>{esc(r['event'])}</b> <span>{esc(r['where'])}</span><div>🏆 {esc(r['winner'])}{('; ' + esc(r['more'])) if r.get('more') else ''}{(' · ' + esc(r['game'])) if r.get('game') else ''}{f" · {r['players']} players" if r.get('players') else ''}</div></div>''' for r in local[:8])
            ask = '''<div class="empty"><b class="big">Your results here</b>Won a local tournament, or run one? Send us the results and we'll put your winners in print, in front of pool players all over the area.</div>''' if not local else ''
            body = (rows + ask + '''<p class="para" style="margin-top:.1in">Every week this page goes to pool players across the area. Room owners and tournament directors: sending results is free, and it's the easiest way to show players your events are worth the trip.</p><h2>What to send us</h2><ul class="list">
<li><b>Tournament name</b>, room, city and date</li><li><b>Game</b> (8-ball, 9-ball, 10-ball…) and how many played</li>
<li><b>1st, 2nd and 3rd</b> place names and payouts</li><li><b>A photo</b> of the winners, if you have one</li></ul>'''
                    + (block({'type': 'tip'}) if pg.get('tip') else '')
                    + f'''<div class="qrrow"><img src="{qr_results}" alt=""><div><b>Send results in one minute</b><p>Scan the code or go to the Tournament Results page. We check every result before it runs.</p><div class="u">{SITE}/tournament-results</div></div></div>''')
            pages.append(inside('Local results', body, no))
        elif t == 'events':
            evs = [e for e in pro_all if e['end'] >= day.isoformat()][:pg.get('count', 6)]
            body = ''.join(f'''<div class="ev"><div class="dt">{esc(when(e))}</div><div><b>{esc(e['name'])}</b><div class="w">{esc(e['city'])}{(' · ' + esc(e.get('format', '').rstrip('.'))) if e.get('format') else ''}</div><div class="tv">📺 {esc(e.get('watch', 'Stream to be announced'))}</div></div></div>''' for e in evs)
            body += f'<div class="src" style="margin-top:.06in">Dates and streams can change. The latest is always at {SITE}/pro-events</div>'
            pages.append(inside('Big events ahead', body, no))
        elif t == 'back':
            pages.append(f'''<section class="page back"><div class="safe">
<div class="brand"><div class="ball"><i>8</i></div>Billiard Action Time</div>
<h4>Get your tournament in <span>The Weekly Rack</span></h4>
<p class="lede">We're looking for pool rooms, bars, leagues and businesses to be part of every issue. Got a big tournament coming up? We want to announce it.</p>
<ul class="bizlist"><li><b>Big tournaments</b>Announce your next event</li><li><b>Results</b>Your winners in print</li><li><b>Pool rooms</b>Put your room in front of players</li><li><b>Leagues</b>Standings, sign-ups, news</li></ul>
<div class="mail"><small>Email us to join:</small>{EMAIL}</div>
<div class="qrrow"><img src="{qr_home}" alt=""><div><b>Every tournament, every night</b><p>Find pool tournaments near you, results and pro events, free. Sign up for the free email too.</p><div class="u">{SITE}</div></div></div>
<div class="tiny">The Weekly Rack is published by Billiard Action Time. Results come from the sources named with each story.</div>
</div></section>''')
        else:
            pages.append(inside(pg['title'], ''.join(block(b) for b in pg['blocks']), no))

    page = f'''<!doctype html><html><head><meta charset="utf-8"><title>The Weekly Rack — Issue {iss['issue']}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700&display=block" rel="stylesheet">
<style>{CSS}</style></head><body>{''.join(pages)}</body></html>'''
    os.makedirs(a.out, exist_ok=True)
    out = os.path.join(a.out, 'newsletter.html')
    open(out, 'w').write(page)
    print(out, f'{n_pages} pages, {len(local)} local results')
    if n_pages % 2: print('warning: odd page count; double-sided printing needs an even number')


if __name__ == '__main__':
    main()
