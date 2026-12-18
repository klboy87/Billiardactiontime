#!/usr/bin/env python3
"""The Weekly Rack: an 8-page 5x7 in printed newsletter about tournament results, laid out
like an old black-and-white newspaper (4 sheets, printed front and back). Pages come out in
reading order, which is the order print shops want for double-sided printing.

Each issue lives in content/weekly-rack/<monday>.json as a list of pages:
  cover   masthead, giant headline, ticker, winner photo, winners + contents boxes
  event   one tournament: headline, label bar, photo, story, sidebar boxes (paths, payouts)
  local   local results sent in through the site's form (approved, last 14 days) + tip
  events  big pro events ahead, from content/pro-events.json
  back    classified-ad style back cover for businesses

  python3 scripts/print-newsletter.py content/weekly-rack/2026-12-14.json --out DIR
  node scripts/render-print.cjs DIR/newsletter.html DIR

Pages are 5.25 x 7.25 in: 5x7 trim plus 0.125 in bleed on every side. Photos print in
black and white. Never print a quote or a score we can't source.
"""
import argparse, base64, datetime as dt, html, io, json, os, unicodedata, urllib.request

import qrcode
import qrcode.image.svg
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'billiardactiontime.com'
EMAIL = 'Billiardactiontime@gmail.com'
PHOTO_DIR = os.environ.get('WEEKLY_RACK_PHOTOS') or os.path.join(ROOT, 'content/weekly-rack/photos')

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

CROWN = '<svg class="crown" viewBox="0 0 40 22" aria-hidden="true"><path d="M3 20h34v2H3zM4 18 2 5l9 7 9-11 9 11 9-7-2 13z" fill="currentColor"/><circle cx="2" cy="4" r="2" fill="currentColor"/><circle cx="20" cy="2" r="2" fill="currentColor"/><circle cx="38" cy="4" r="2" fill="currentColor"/></svg>'

CSS = '''
@page { size: 5.25in 7.25in; margin: 0 }
:root { --paper:#f1eadb; --ink:#141414; --gray:#4b4740; --rule:#141414;
  --mast:'Playfair Display',Georgia,serif; --cond:'Oswald','Arial Narrow',Impact,sans-serif; --serif:'Source Serif 4',Georgia,serif }
* { box-sizing:border-box; margin:0; padding:0 }
html,body { background:var(--paper); color:var(--ink); font-family:var(--serif); -webkit-print-color-adjust:exact; print-color-adjust:exact }
.page { width:5.25in; height:7.25in; position:relative; overflow:hidden; page-break-after:always; background:var(--paper) }
.safe { position:absolute; left:.31in; right:.31in; top:.3in; bottom:.52in; display:flex; flex-direction:column }
.guides .page::after { content:''; position:absolute; inset:.125in; outline:1px dashed red; pointer-events:none }
.guides .page::before { content:''; position:absolute; inset:.31in; outline:1px dashed #0a8; pointer-events:none; z-index:9 }
.foot { position:absolute; left:.31in; right:.31in; bottom:.24in; border-top:1.5px solid var(--rule); padding-top:.05in; display:flex; justify-content:space-between; align-items:baseline }
.foot span { font:500 6pt/1 var(--cond); letter-spacing:.12em; text-transform:uppercase }
.foot b { font:700 8.5pt/1 var(--mast) }
/* masthead */
.meta { display:flex; justify-content:space-between; align-items:flex-start }
.meta .l { font:500 6.4pt/1.25 var(--cond); letter-spacing:.1em; text-transform:uppercase }
.meta .ed { border:1.5px solid var(--ink); outline:1px solid var(--ink); outline-offset:1.5px; padding:.03in .07in; text-align:center; font:500 5.8pt/1.1 var(--cond); letter-spacing:.1em; text-transform:uppercase }
.meta .ed b { display:block; font:700 9pt/1.05 var(--cond); letter-spacing:.06em }
.crown { display:block; width:.3in; height:.17in; margin:-.06in auto .01in; color:var(--ink) }
.mh { font:900 25pt/1 var(--mast); text-align:center; letter-spacing:-.01em }
.bar { background:var(--ink); color:var(--paper); text-align:center; font:500 6.4pt/1 var(--cond); letter-spacing:.16em; text-transform:uppercase; padding:.045in .05in; margin:.04in 0 .05in }
.hl { font:700 46pt/.88 var(--cond); text-transform:uppercase; text-align:center; letter-spacing:-.005em }
.deck { font:500 12pt/1 var(--cond); text-transform:uppercase; text-align:center; letter-spacing:.2em; margin:.05in 0 .05in }
.ticker { border-top:1px solid var(--ink); border-bottom:1px solid var(--ink); text-align:center; font:500 6.6pt/1.2 var(--cond); letter-spacing:.07em; text-transform:uppercase; padding:.04in 0; margin-bottom:.07in }
/* photos (black and white) */
figure.ph { margin:0 0 .05in; border:1px solid var(--ink); padding:.03in; background:#fff }
figure.ph .img { width:100%; height:100%; background-size:cover; background-position:center 25%; filter:contrast(1.05) }
figure.ph.card { display:flex; flex-direction:column; align-items:center; justify-content:center; background:var(--paper); border:1.5px solid var(--ink); outline:1px solid var(--ink); outline-offset:-4px; text-align:center }
figure.ph.card .x { font:700 7pt/1 var(--cond); letter-spacing:.2em; text-transform:uppercase }
figure.ph.card .n { font:900 15pt/1 var(--mast); margin-top:.05in; padding:0 .08in }
.cap { font:italic 400 7pt/1.3 var(--serif); text-align:center; color:var(--gray); margin:-.01in 0 .06in }
/* sections */
.sec { display:flex; justify-content:space-between; align-items:baseline; border-bottom:2px solid var(--ink); padding-bottom:.02in }
.sec h2 { font:700 15pt/1 var(--cond); text-transform:uppercase; letter-spacing:.01em }
.sec span { font:500 7pt/1 var(--cond); letter-spacing:.12em; text-transform:uppercase }
.where { font:500 6.2pt/1.2 var(--cond); letter-spacing:.1em; text-transform:uppercase; color:var(--gray); margin:.035in 0 .03in }
.head { font:900 17pt/1.02 var(--mast); margin:.02in 0 .05in }
.lab { display:inline-block; background:var(--ink); color:var(--paper); font:500 7.2pt/1 var(--cond); letter-spacing:.06em; text-transform:uppercase; padding:.04in .06in; margin-bottom:.06in }
.cols { display:flex; gap:.14in; flex:1; min-height:0 }
.main { flex:1.55; min-width:0; border-right:1px solid var(--ink); padding-right:.14in }
.side { flex:1; min-width:0; display:flex; flex-direction:column; gap:.08in }
.story p { font:400 8.9pt/1.42 var(--serif); text-align:justify; hyphens:auto; margin-bottom:.05in }
.story p:first-child::first-letter { font-weight:700 }
.box { border:1.5px solid var(--ink); outline:1px solid var(--ink); outline-offset:2px; padding:.06in .07in; margin:2px }
.box h4 { font:700 11.5pt/1 var(--cond); text-transform:uppercase; border-bottom:1px solid var(--ink); padding-bottom:.03in; margin-bottom:.04in }
.box table { width:100%; border-collapse:collapse }
.box td { font:500 8pt/1.3 var(--cond); padding:.022in 0; border-bottom:1px dotted #8a857b; vertical-align:top }
.box tr:last-child td { border-bottom:0 }
.box td:first-child { font-weight:700; padding-right:.06in; white-space:nowrap }
.box td.r { text-align:right; font-weight:700 }
.box p { font:400 8pt/1.4 var(--serif) }
.src { font:italic 400 6.2pt/1.3 var(--serif); color:var(--gray); margin-top:.04in }
.after { border-top:2px solid var(--ink); margin-top:.08in; padding-top:.04in }
.after h3 { display:flex; justify-content:space-between; align-items:baseline; font:700 11.5pt/1 var(--cond); text-transform:uppercase }
.after h3 span { font:500 6.6pt/1 var(--cond); letter-spacing:.12em }
.after p { font:400 8pt/1.38 var(--serif); text-align:justify; hyphens:auto; margin-top:.04in }
.cover .boxes { display:flex; gap:.1in } .cover .boxes .box { flex:1 }
/* local page: fill in the blanks */
.blank { display:flex; align-items:flex-end; gap:.06in; font:500 8pt/1 var(--cond); text-transform:uppercase; letter-spacing:.06em; margin-top:.11in }
.blank i { flex:1; border-bottom:1px solid var(--ink); height:.01in }
.qr { display:flex; gap:.1in; align-items:center; border-top:2px solid var(--ink); padding-top:.07in; margin-top:auto }
.qr img { width:.85in; height:.85in; background:#fff; padding:.03in; border:1px solid var(--ink) }
.qr b { display:block; font:700 11pt/1.05 var(--cond); text-transform:uppercase }
.qr p { font:400 7.4pt/1.35 var(--serif); margin-top:.02in } .qr .u { font:700 8pt/1.2 var(--mast); margin-top:.03in }
.loc { border-bottom:1px dotted #8a857b; padding:.05in 0 } .loc b { font:700 8.4pt/1.2 var(--cond); text-transform:uppercase } .loc p { font:400 7.8pt/1.35 var(--serif) }
/* events */
.ev { display:flex; gap:.1in; padding:.065in 0; border-bottom:1px solid var(--ink) }
.ev .d { width:.62in; flex:none; font:700 10pt/1.05 var(--cond); text-transform:uppercase }
.ev b { font:700 9pt/1.15 var(--cond); text-transform:uppercase; letter-spacing:.01em }
.ev .w { font:italic 400 7.2pt/1.3 var(--serif); color:var(--gray) } .ev .t { font:400 7.4pt/1.3 var(--serif) }
/* back: classifieds */
.cl { display:grid; grid-template-columns:1fr 1fr; gap:.08in; margin:.06in 0 }
.cl .box h4 { font-size:11pt } .cl .box p { font-size:8.6pt; line-height:1.4 } .cl .box { padding:.09in .09in }
.big { text-align:center; border:2px solid var(--ink); padding:.07in; margin:.04in 0 }
.big small { display:block; font:500 7pt/1 var(--cond); letter-spacing:.16em; text-transform:uppercase; margin-bottom:.04in }
.big b { font:900 15pt/1.1 var(--mast) }
'''


def esc(s):
    return html.escape(str(s or ''), quote=True)


def qr_svg(url):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1)
    buf = io.BytesIO(); img.save(buf)
    return 'data:image/svg+xml;base64,' + base64.b64encode(buf.getvalue()).decode()


def slug(name):
    n = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    return '-'.join(''.join(c if c.isalnum() else ' ' for c in n).split())


def photo(name, h):
    """Winner photo from PHOTO_DIR/<slug>.jpg|png (credit in <slug>.txt), printed in black and white.
    Without one, a 'Champion' card stands in. Height h in inches."""
    for ext in ('jpg', 'jpeg', 'png', 'webp'):
        f = os.path.join(PHOTO_DIR, f'{slug(name)}.{ext}')
        if os.path.exists(f):
            im = Image.open(f)
            if im.mode in ('RGBA', 'LA', 'P'):
                im = im.convert('RGBA'); bg = Image.new('RGB', im.size, (60, 60, 60)); bg.paste(im, mask=im.split()[3]); im = bg
            im = ImageOps.autocontrast(ImageOps.grayscale(im), cutoff=1)
            buf = io.BytesIO(); im.save(buf, 'JPEG', quality=88)
            uri = 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()
            cf = os.path.join(PHOTO_DIR, f'{slug(name)}.txt')
            credit = open(cf).read().strip() if os.path.exists(cf) else ''
            return f'<figure class="ph" style="height:{h}in"><div class="img" style="background-image:url({uri})"></div></figure>', credit
    return f'<figure class="ph card" style="height:{h}in"><div class="x">Champion</div><div class="n">{esc(name)}</div></figure>', ''


def table(rows, right=False):
    return '<table>' + ''.join('<tr>' + ''.join(f'<td{" class=r" if right and i == len(r) - 1 else ""}>{esc(c)}</td>' for i, c in enumerate(r)) + '</tr>' for r in rows) + '</table>'


def box(b, right=False):
    inner = table(b['rows'], right) if b.get('rows') else f'<p>{esc(b.get("text"))}</p>'
    return f'<div class="box"><h4>{esc(b["title"])}</h4>{inner}</div>'


def when(e):
    s, f = dt.date.fromisoformat(e['start']), dt.date.fromisoformat(e['end'])
    return f"{s:%b} {s.day}" + ('' if s == f else (f"–{f.day}" if s.month == f.month else f"–{f:%b} {f.day}"))


def fetch_local(issue_day, state=None):
    """Results from the site's Results tab (sent in by rooms and players, or imported from DigitalPool) for the
    7 days before the issue, biggest fields first. Optional state (e.g. "OH") keeps one state."""
    lo, hi = (issue_day - dt.timedelta(days=7)).isoformat(), issue_day.isoformat()
    rows = []
    for mon in sorted({lo[:7], (issue_day - dt.timedelta(days=1)).isoformat()[:7]}):
        offset = 0
        while True:
            q = f'month={mon}&limit=200&offset={offset}' + (f'&state={state}' if state else '')
            try:
                with urllib.request.urlopen(f'https://{SITE}/api/tournament-results?{q}', timeout=30) as r:
                    d = json.load(r)
            except Exception as e:
                print('local results not fetched:', e); return []
            rows += d.get('results', [])
            offset += 200
            if offset >= d.get('total', 0): break
    out = []
    for x in rows:
        if not (lo <= str(x.get('date', '')) < hi) or not x.get('places'): continue
        p = x['places']
        win = ' & '.join(f"{w['name']}" for w in p if w['place'] == 1) + (f" ({p[0]['payout']})" if p[0].get('payout') else '')
        rest = '; '.join(f"{['', '1st', '2nd', '3rd'][w['place']]} {w['name']}" for w in p if w['place'] > 1)
        out.append({'event': x.get('name'), 'where': f"{x.get('venue')}, {x.get('city')}, {x.get('state')}", 'winner': win,
                    'more': rest, 'players': x.get('players'), 'game': x.get('game')})
    return sorted(out, key=lambda r: -(r['players'] or 0))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('issue')
    ap.add_argument('--out', required=True)
    ap.add_argument('--no-fetch', action='store_true')
    a = ap.parse_args()

    iss = json.load(open(a.issue))
    day = dt.date.fromisoformat(os.path.basename(a.issue)[:10])
    local = list(iss.get('local') or []) + ([] if a.no_fetch else fetch_local(day, iss.get('localState')))
    pro_all = json.load(open(os.path.join(ROOT, 'content/pro-events.json')))['events']
    tip = TIPS[day.isocalendar()[1] % len(TIPS)]
    utm = f"utm_source=mailer&utm_medium=print&utm_campaign=weekly-rack-{day.isoformat()}"
    qr_results = qr_svg(f"https://{SITE}/tournament-results?{utm}")
    qr_home = qr_svg(f"https://{SITE}/?{utm}")
    n_pages = len(iss['pages'])
    # No issue numbers in print (owner, Dec 2026): a low number reads as "just getting started". Show the week instead.
    week_of = f"Week of {day.strftime('%b')} {day.day}, {day.year}"
    issue_tag = f"The Weekly Rack · {week_of}"

    def wrap(cls, body, no):
        return f'''<section class="page {cls}"><div class="safe">{body}</div>
<div class="foot"><span>{esc(issue_tag)}</span><b>{SITE}</b><span>Page {no}</span></div></section>'''

    def tipbox():
        return f'<div class="box"><h4>Tip of the week: {esc(tip[0])}</h4><p>{esc(tip[1])}</p></div>'

    pages = []
    for no, pg in enumerate(iss['pages'], 1):
        t = pg['type']
        if t == 'cover':
            ph, credit = photo(pg['photo']['name'], 2.05)
            cap = esc(pg['photo'].get('caption', '')) + (f' Photo: {esc(credit)}' if credit else '')
            body = f'''<div class="meta"><div class="l">{esc(week_of)}<br>{esc(iss['covers'])}</div>
<div class="ed">Weekly<b>{esc(pg.get('edition', 'Results Edition'))}</b></div></div>
{CROWN}<div class="mh">The Weekly Rack</div>
<div class="bar">{esc(iss['dateline'])}</div>
<div class="hl">{esc(pg['headline'])}</div><div class="deck">{esc(pg['deck'])}</div>
<div class="ticker">{' &nbsp;•&nbsp; '.join(esc(x) for x in pg['ticker'])}</div>
{ph}<div class="cap">{cap}</div>
<div class="boxes">{box(pg['boxes'][0], True)}{box(pg['boxes'][1], True)}</div>'''
            pages.append(wrap('cover', body, no))
        elif t == 'event':
            ph, credit = photo(pg['photo'], pg.get('photoH', 1.8))
            cap = esc(pg.get('caption', '')) + (f' Photo: {esc(credit)}' if credit else '')
            story = ''.join(f'<p>{esc(x)}</p>' for x in pg['story'])
            extra = box(pg['box']) if pg.get('box') else ''
            after = ''
            if pg.get('after'):
                A = pg['after']
                after = f'<div class="after"><h3>{esc(A["title"])}<span>{esc(A.get("date"))}</span></h3><p>{esc(A["text"])}</p></div>'
            body = f'''<div class="sec"><h2>{esc(pg['section'])}</h2><span>{esc(pg['date'])}</span></div>
<div class="where">{esc(pg['where'])}</div>
<div class="head">{esc(pg['headline'])}</div>
<div><span class="lab">{esc(pg['label'])}</span></div>
<div class="cols"><div class="main">{ph}<div class="cap">{cap}</div><div class="story">{story}</div>{extra}<div class="src">Source: {esc(pg['source'])}</div></div>
<div class="side">{''.join(box(b) for b in pg.get('sidebars', []))}</div></div>{after}'''
            pages.append(wrap('event', body, no))
        elif t == 'local':
            rows = ''.join(f'''<div class="loc"><b>{esc(r['event'])}</b><p>{esc(r['where'])}. Winner: {esc(r['winner'])}{('; ' + esc(r['more'])) if r.get('more') else ''}{(' · ' + esc(r['game'])) if r.get('game') else ''}{f" · {r['players']} players" if r.get('players') else ''}</p></div>''' for r in local[:6])
            blanks = '' if local else '''<div class="box" style="margin-top:.06in"><h4>Fill in the blanks</h4><p>Won a local tournament, or ran one? Tell us and we'll print your winners here.</p>
<div class="blank">Tournament<i></i></div><div class="blank">Room &amp; city<i></i></div><div class="blank">Date<i></i></div><div class="blank">Winner<i></i></div><div class="blank">Runner-up<i></i></div><div class="blank">Players / payout<i></i></div>
<div style="height:.06in"></div></div>'''
            body = f'''<div class="sec"><h2>Local Results</h2><span>Your area</span></div>
<div class="head" style="margin-top:.05in">Your winners belong in print</div>
<div class="story"><p>Every week this page goes to pool players across the area. Room owners and tournament directors: sending results is free, and it's the easiest way to show players your events are worth the trip. Send the tournament name, room, date, game, how many played, the top three with payouts, and a photo of the winners if you have one.</p></div>
{rows}{blanks}<div style="margin-top:.08in">{tipbox() if pg.get('tip') else ''}</div>
<div class="qr"><img src="{qr_results}" alt=""><div><b>Send results in one minute</b><p>Scan the code or go to the Tournament Results page. We check every result before it runs.</p><div class="u">{SITE}/tournament-results</div></div></div>'''
            pages.append(wrap('local', body, no))
        elif t == 'events':
            evs = [e for e in pro_all if e['end'] >= day.isoformat()][:pg.get('count', 6)]
            body = '<div class="sec"><h2>Big Events Ahead</h2><span>Mark the calendar</span></div>' + ''.join(
                f'''<div class="ev"><div class="d">{esc(when(e))}</div><div><b>{esc(e['name'])}</b><div class="w">{esc(e['city'])}</div><div class="t">{esc((e.get('format') or '').rstrip('.'))}{'. ' if e.get('format') else ''}Watch: {esc(e.get('watch', 'to be announced'))}.</div></div></div>''' for e in evs)
            body += f'<div class="src">Dates and streams can change. The latest is always at {SITE}/pro-events</div>'
            pages.append(wrap('events', body, no))
        elif t == 'back':
            ads = [("Wanted: big tournaments", "Got a big event coming up? We'll announce it to players across the area."),
                   ("Wanted: results", "Send your winners and payouts. We'll put them in print, free."),
                   ("Pool rooms", "Put your room, your leagues and your specials in front of players every week."),
                   ("Leagues", "Standings, sign-up nights and season news. Tell us what's happening.")]
            body = f'''{CROWN}<div class="mh" style="font-size:22pt">The Weekly Rack</div>
<div class="bar">Classifieds · Get your tournament in the paper</div>
<div class="hl" style="font-size:34pt">Join Us</div><div class="deck" style="font-size:9.5pt">Pool rooms · bars · leagues · businesses</div>
<div class="cl">{''.join(f'<div class="box"><h4>{esc(h)}</h4><p>{esc(p)}</p></div>' for h, p in ads)}</div>
<div class="big"><small>Email us to join</small><b>{EMAIL}</b></div>
<div class="qr"><img src="{qr_home}" alt=""><div><b>Every tournament, every night</b><p>Find pool tournaments near you, results and pro events, free. Sign up for the free email too.</p><div class="u">{SITE}</div></div></div>'''
            pages.append(wrap('back', body, no))
        else:
            raise SystemExit(f'unknown page type {t}')

    page = f'''<!doctype html><html><head><meta charset="utf-8"><title>The Weekly Rack — {esc(week_of)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Oswald:wght@500;700&family=Playfair+Display:wght@900&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,700;1,8..60,400&display=block" rel="stylesheet">
<style>{CSS}</style></head><body>{''.join(pages)}</body></html>'''
    os.makedirs(a.out, exist_ok=True)
    out = os.path.join(a.out, 'newsletter.html')
    open(out, 'w').write(page)
    print(out, f'{n_pages} pages, {len(local)} local results')
    if n_pages % 2: print('warning: odd page count; double-sided printing needs an even number')


if __name__ == '__main__':
    main()
