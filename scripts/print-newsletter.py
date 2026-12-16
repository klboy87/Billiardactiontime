#!/usr/bin/env python3
"""Weekly print newsletter: a two-sided 5x7 in card for mailing.

Builds an HTML page sized 5.25 x 7.25 in (5x7 trim plus 0.125 in bleed on every
side); scripts/render-print.cjs turns it into a print-ready PDF and PNG previews.

  python3 scripts/print-newsletter.py --state OH --start 2026-12-21 --out DIR
  node scripts/render-print.cjs DIR/newsletter.html DIR

--start is the Monday the card covers (default: the next Monday, so a card
printed and mailed this week lands before its week begins). --issue sets the
issue number printed on the masthead.
"""
import argparse, base64, datetime as dt, html, io, json, os, re, sys

import qrcode
import qrcode.image.svg

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'billiardactiontime.com'
EMAIL = 'Billiardactiontime@gmail.com'

STATES = {'AL':'Alabama','AK':'Alaska','AZ':'Arizona','AR':'Arkansas','CA':'California','CO':'Colorado','CT':'Connecticut','DE':'Delaware','FL':'Florida','GA':'Georgia','HI':'Hawaii','ID':'Idaho','IL':'Illinois','IN':'Indiana','IA':'Iowa','KS':'Kansas','KY':'Kentucky','LA':'Louisiana','ME':'Maine','MD':'Maryland','MA':'Massachusetts','MI':'Michigan','MN':'Minnesota','MS':'Mississippi','MO':'Missouri','MT':'Montana','NE':'Nebraska','NV':'Nevada','NH':'New Hampshire','NJ':'New Jersey','NM':'New Mexico','NY':'New York','NC':'North Carolina','ND':'North Dakota','OH':'Ohio','OK':'Oklahoma','OR':'Oregon','PA':'Pennsylvania','RI':'Rhode Island','SC':'South Carolina','SD':'South Dakota','TN':'Tennessee','TX':'Texas','UT':'Utah','VT':'Vermont','VA':'Virginia','WA':'Washington','WV':'West Virginia','WI':'Wisconsin','WY':'Wyoming','DC':'Washington DC'}

# Short, original tips. One per week, rotating by ISO week number.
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
    ("Grip loose", "Hold the cue like a bird: firm enough that it can't fly away, loose enough not to hurt it."),
    ("Pre-shot routine", "Do the same steps before every shot: look, chalk, step in, strokes, shoot. Routine beats nerves."),
    ("Watch the pros", "When you watch a pro match, follow the cue ball, not the object ball. That's where the lesson is."),
]

DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']


def esc(s):
    return html.escape(str(s or ''), quote=True)


def qr_svg(url):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=1)
    buf = io.BytesIO(); img.save(buf)
    return 'data:image/svg+xml;base64,' + base64.b64encode(buf.getvalue()).decode()


def fmt_time(t):
    if not t: return ''
    m = re.match(r'(\d{1,2}):(\d{2})\s*([AP])M', t.strip(), re.I)
    if not m: return esc(t)
    h, mi, ap = m.group(1), m.group(2), m.group(3).lower()
    return f"{h}{'' if mi == '00' else ':' + mi}{ap}"


def fmt_range(a, b):
    if a.month == b.month: return f"{a:%b} {a.day}–{b.day}, {b.year}"
    return f"{a:%b} {a.day} – {b:%b} {b.day}, {b.year}"


def recurring(t):
    return 'Recurring' in (t.get('notes') or '') or bool(re.match(r'(mon|tues|wednes|thurs|fri|satur|sun)day\b', t['name'], re.I))


def score(t):
    s = 0.0
    if not recurring(t): s += 3
    if t.get('entry'): s += 1 + min(t['entry'], 100) / 100
    if t.get('time'): s += 1
    if t.get('game'): s += .5
    if 'Confirmed' in (t.get('notes') or ''): s += .5
    return s


def norm_game(g):
    return re.sub(r'(\d+)\s*ball', r'\1-Ball', g or '', flags=re.I)


def short_name(t):
    n = re.sub(r'^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Weekly)\s+', '', t['name'].strip(), flags=re.I)
    n = re.sub(r'^(Weekly)\s+', '', n, flags=re.I)
    n = re.sub(r'\s+(Pool\s+)?Tournament$', '', n, flags=re.I)
    n = norm_game(n)
    return n if n and n.lower() != 'pool' else (norm_game(t.get('game')) or 'Pool tournament')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--state', default='OH')
    ap.add_argument('--start')
    ap.add_argument('--issue', type=int, default=1)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    st = a.state.upper(); sname = STATES[st]
    today = dt.date.today()
    start = dt.date.fromisoformat(a.start) if a.start else today + dt.timedelta(days=(7 - today.weekday()) % 7 or 7)
    end = start + dt.timedelta(days=6)
    week = [start + dt.timedelta(days=i) for i in range(7)]

    feed = json.load(open(os.path.join(ROOT, 'public/tournaments-feed.json')))['tournaments']
    ev = [t for t in feed if t['state'] == st and start.isoformat() <= t['date'] <= end.isoformat()]
    # The sources overlap: keep one listing per room per day per game ("Time Out" = "Timeout", "Alehouse Grill" = "Alehouse Bar & Grill").
    def vkey(t):
        v = re.sub(r'\b(bar|grill|and|the|sports|pub|billiards?)\b|[^a-z0-9]', '', t['venue'].lower().split(' - ')[0])
        return (t['date'], v[:7], norm_game(t.get('game')).lower())
    best = {}
    for t in ev:
        k = vkey(t)
        if k not in best or score(t) > score(best[k]): best[k] = t
    ev = list(best.values())
    ev.sort(key=lambda t: (t['date'], dt.datetime.strptime(t['time'], '%I:%M %p').time() if re.match(r'\d{1,2}:\d{2} [AP]M$', t.get('time') or '') else dt.time(23, 59), t['name']))

    # Front-page picks: specials (not a weekly night), then biggest entry.
    feat = sorted(ev, key=lambda t: -score(t))[:3]
    feat.sort(key=lambda t: t['date'])

    pro_all = json.load(open(os.path.join(ROOT, 'content/pro-events.json')))['events']
    pro = [e for e in pro_all if e['end'] >= start.isoformat()][:3]

    tip = TIPS[start.isocalendar()[1] % len(TIPS)]
    state_url = f"https://{SITE}/tournaments/{sname.lower().replace(' ', '-')}?utm_source=mailer&utm_medium=print&utm_campaign=weekly-{start.isoformat()}"
    qr = qr_svg(state_url)
    holiday = any(d.month == 12 and d.day in (24, 25, 31) or (d.month == 1 and d.day == 1) or (d.month == 7 and d.day == 4) or (d.month == 11 and d.weekday() == 3 and 22 <= d.day <= 28) for d in week)

    def feat_html(t):
        d = dt.date.fromisoformat(t['date'])
        bits = [x for x in (t.get('game'), f"${t['entry']} entry" if t.get('entry') else '', fmt_time(t.get('time'))) if x]
        return f'''<div class="feat"><div class="fd"><b>{DAYS[d.weekday()]}</b><span>{d:%b} {d.day}</span></div>
<div class="fb"><div class="fn">{esc(t['name'])}</div><div class="fv">{esc(t['venue'])} · {esc(t['city'])}</div>
<div class="fm">{esc(' · '.join(bits))}</div></div></div>'''

    def pro_html(e):
        s, f = dt.date.fromisoformat(e['start']), dt.date.fromisoformat(e['end'])
        when = f"{s:%b} {s.day}" + ('' if s == f else (f"–{f.day}" if s.month == f.month else f" – {f:%b} {f.day}"))
        return f'<li><b>{esc(when)}</b> {esc(e["name"])} <i>{esc(e["city"])}</i></li>'

    rows = []
    for i, t in enumerate(ev):
        d = dt.date.fromisoformat(t['date'])
        meta = ' · '.join(x for x in (norm_game(t.get('game')) if t.get('game') and norm_game(t.get('game')).lower() not in short_name(t).lower() else '', f"${t['entry']}" if t.get('entry') else '') if x)
        rows.append(f'''<div class="row" data-day="{d.isoformat()}" data-score="{score(t):.2f}" data-i="{i}"><span class="tm">{fmt_time(t.get('time')) or 'call'}</span>
<span class="nm"><b>{esc(t['venue'])}</b>, {esc(t['city'])} — {esc(short_name(t))}{(' · ' + esc(meta)) if meta else ''}</span></div>''')
    days_html = ''.join(f'<div class="dayh" data-day="{d.isoformat()}">{DAYS[d.weekday()]} {d:%b} {d.day}</div>' for d in week)

    issue_line = f"Issue {a.issue} · Week of {fmt_range(start, end)}"
    page = f'''<!doctype html><html><head><meta charset="utf-8"><title>The Weekly Rack — {esc(sname)} — {start}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700&display=block" rel="stylesheet">
<style>
@page {{ size: 5.25in 7.25in; margin: 0 }}
:root {{ --navy:#0b1b30; --gold:#f3c34a; --green:#148a38; --ink:#0f1b2d; --muted:#4a5a70; --line:#cfd8e4; --cream:#f6f1e3;
  --display:'Barlow Condensed','Arial Narrow',Arial,sans-serif; --body:'Barlow',Arial,sans-serif }}
* {{ box-sizing:border-box; margin:0; padding:0 }}
html,body {{ background:#fff; color:var(--ink); font-family:var(--body); -webkit-print-color-adjust:exact; print-color-adjust:exact }}
.page {{ width:5.25in; height:7.25in; position:relative; overflow:hidden; page-break-after:always; background:#fff }}
/* safe area = 0.125 bleed + 0.2 in margin */
.safe {{ position:absolute; left:.325in; right:.325in; top:.325in; bottom:.325in; display:flex; flex-direction:column }}
.guides .page::after {{ content:''; position:absolute; inset:.125in; outline:1px dashed red; pointer-events:none }}
.guides .page::before {{ content:''; position:absolute; inset:.325in; outline:1px dashed #0a8; pointer-events:none; z-index:9 }}

.mast {{ position:absolute; left:0; right:0; top:0; height:1.38in; background:var(--navy); color:#fff }}
.mast .in {{ position:absolute; left:.325in; right:.325in; top:.3in }}
.brand {{ display:flex; align-items:center; gap:.09in; font:700 9pt/1 var(--display); letter-spacing:.14em; color:var(--gold); text-transform:uppercase }}
.ball {{ width:.24in; height:.24in; border-radius:50%; background:#111; border:1.5px solid var(--gold); display:grid; place-items:center }}
.ball i {{ width:.12in; height:.12in; border-radius:50%; background:#fff; color:#111; font:800 6pt/.12in var(--body); text-align:center; font-style:normal }}
h1 {{ font:800 34pt/.92 var(--display); letter-spacing:.01em; text-transform:uppercase; margin-top:.06in }}
h1 span {{ color:var(--gold) }}
.issue {{ font:600 8pt/1 var(--body); color:#c9d8ec; margin-top:.07in }}
.stripe {{ position:absolute; left:0; right:0; top:1.38in; height:.06in; background:var(--gold) }}
.front .safe {{ top:1.6in }}

.count {{ display:flex; align-items:baseline; gap:.08in; border-bottom:1.5px solid var(--ink); padding-bottom:.05in }}
.count b {{ font:800 26pt/1 var(--display); color:var(--green) }}
.count span {{ font:700 10.5pt/1.1 var(--display); text-transform:uppercase; letter-spacing:.03em }}
h2 {{ font:800 11pt/1 var(--display); text-transform:uppercase; letter-spacing:.06em; margin:.1in 0 .05in; display:flex; align-items:center; gap:.06in }}
h2::after {{ content:''; flex:1; height:1px; background:var(--line) }}
.feat {{ display:flex; gap:.08in; margin-bottom:.06in }}
.fd {{ width:.46in; flex:none; background:var(--navy); color:#fff; border-radius:3px; text-align:center; padding:.04in 0 }}
.fd b {{ display:block; font:800 9.5pt/1 var(--display); color:var(--gold); letter-spacing:.05em }}
.fd span {{ font:600 7pt/1.2 var(--body) }}
.fn {{ font:700 9pt/1.1 var(--body) }}
.fv {{ font:500 7.5pt/1.2 var(--body); color:var(--muted) }}
.fm {{ font:600 7.5pt/1.2 var(--body); color:var(--green) }}
.pro {{ list-style:none }}
.pro li {{ font:500 7.6pt/1.3 var(--body); margin-bottom:.025in }}
.pro b {{ font-weight:700; color:var(--green); margin-right:.03in }}
.pro i {{ color:var(--muted); font-style:normal }}
.tip {{ background:var(--cream); border-left:3px solid var(--gold); padding:.06in .09in; border-radius:2px }}
.tip b {{ display:block; font:800 9.5pt/1.1 var(--display); text-transform:uppercase; letter-spacing:.03em; margin-bottom:.02in }}
.tip p {{ font:500 7.8pt/1.3 var(--body) }}
.biz {{ margin-top:auto; border:1.5px dashed var(--green); border-radius:3px; padding:.05in .08in; font:500 7.4pt/1.3 var(--body) }}
.biz b {{ font:800 9.5pt/1 var(--display); text-transform:uppercase; color:var(--green); margin-right:.03in }}
.biz u {{ text-decoration:none; font-weight:700 }}
.foot {{ margin-top:.08in; display:flex; gap:.1in; align-items:center; border-top:1.5px solid var(--ink); padding-top:.07in }}
.foot img {{ width:.82in; height:.82in; flex:none }}
.foot .t b {{ display:block; font:800 11pt/1.05 var(--display); text-transform:uppercase }}
.foot .t p {{ font:500 7.4pt/1.3 var(--body); color:var(--muted); margin-top:.02in }}
.foot .t .u {{ font:700 8pt/1.2 var(--body); color:var(--ink) }}

.back .bar {{ position:absolute; left:0; right:0; top:0; height:.78in; background:var(--navy); color:#fff }}
.back .bar .in {{ position:absolute; left:.325in; right:.325in; top:.27in; display:flex; justify-content:space-between; align-items:baseline }}
.back .bar h3 {{ font:800 16pt/1 var(--display); text-transform:uppercase }}
.back .bar h3 span {{ color:var(--gold) }}
.back .bar small {{ font:600 7pt/1 var(--body); color:#c9d8ec }}
.back .stripe {{ top:.78in }}
.back .safe {{ top:.98in }}
.list {{ flex:1; overflow:hidden; column-count:2; column-gap:.16in; column-fill:auto }}
.dayh {{ font:800 8.6pt/1 var(--display); letter-spacing:.06em; color:#fff; background:var(--green); padding:.025in .05in; margin:.05in 0 .03in; break-after:avoid; border-radius:2px }}
.dayh:first-child {{ margin-top:0 }}
.row {{ display:flex; gap:.04in; font:400 6.5pt/1.22 var(--body); margin-bottom:.022in; break-inside:avoid }}
.row .tm {{ width:.32in; flex:none; font-weight:700; color:var(--green) }}
.row .nm b {{ font-weight:700 }}
.more {{ font:600 7pt/1.3 var(--body); color:var(--muted); margin-top:.05in; text-align:center }}
.note {{ font:500 6.4pt/1.3 var(--body); color:var(--muted); border-top:1px solid var(--line); padding-top:.05in; margin-top:.05in }}
.contact {{ display:flex; justify-content:space-between; font:700 7.6pt/1.2 var(--body); margin-top:.04in }}
</style></head><body>
<section class="page front">
  <div class="mast"><div class="in">
    <div class="brand"><div class="ball"><i>8</i></div>Billiard Action Time</div>
    <h1>The Weekly <span>Rack</span></h1>
    <div class="issue">{esc(issue_line)} · {esc(sname)}</div>
  </div></div><div class="stripe"></div>
  <div class="safe">
    <div class="count"><b>{len(ev)}</b><span>pool tournaments in {esc(sname)} this week</span></div>
    <h2>Don't miss</h2>
    {''.join(feat_html(t) for t in feat)}
    <h2>On the pro tour</h2>
    <ul class="pro">{''.join(pro_html(e) for e in pro)}</ul>
    <h2>Tip of the week</h2>
    <div class="tip"><b>{esc(tip[0])}</b><p>{esc(tip[1])}</p></div>
    <div class="biz"><b>Your tournament here</b> Pool rooms, leagues and businesses: want your big tournament in The Weekly Rack? Email <u>{EMAIL}</u></div>
    <div class="foot"><img src="{qr}" alt="QR code">
      <div class="t"><b>Every tournament, every night</b>
      <p>Scan for the full {esc(sname)} schedule, times and entry fees. Get it free by email too.</p>
      <div class="u">{SITE}</div></div></div>
  </div>
</section>
<section class="page back">
  <div class="bar"><div class="in"><h3>This week in <span>{esc(sname)}</span></h3><small>{esc(fmt_range(start, end))}</small></div></div><div class="stripe"></div>
  <div class="safe">
    <div class="list" id="list">{days_html}</div>
    <div class="more" id="more"></div>
    <div class="note">{'Holiday week: many rooms change hours, so call before you go. ' if holiday else ''}Times and fees come from the venues and can change. Call ahead. Run a tournament? List it free at {SITE}.</div>
    <div class="contact"><span>{SITE}</span><span>{EMAIL}</span></div>
  </div>
</section>
<template id="rows">{''.join(rows)}</template>
<script>
// Put each row under its day, then drop the lowest-scored rows until the list fits.
(function () {{
  const list = document.getElementById('list');
  const rows = [...document.getElementById('rows').content.children].map(r => r.cloneNode(true));
  const place = () => {{
    list.querySelectorAll('.row').forEach(r => r.remove());
    rows.filter(r => !r.dropped).forEach(r => {{
      const heads = [...list.querySelectorAll('.dayh')];
      const h = heads.find(x => x.dataset.day === r.dataset.day);
      let after = h; while (after.nextElementSibling && after.nextElementSibling.classList.contains('row')) after = after.nextElementSibling;
      after.after(r);
    }});
    list.querySelectorAll('.dayh').forEach(h => {{ h.style.display = (h.nextElementSibling && h.nextElementSibling.classList.contains('row')) ? '' : 'none'; }});
  }};
  const overflows = () => {{
    const box = list.getBoundingClientRect();
    return [...list.children].some(c => c.style.display !== 'none' && (c.getBoundingClientRect().right > box.right + 1 || c.getBoundingClientRect().bottom > box.bottom + 1));
  }};
  window.fitList = () => {{
    place();
    const order = [...rows].sort((a, b) => a.dataset.score - b.dataset.score || b.dataset.i - a.dataset.i);
    let k = 0;
    while (overflows() && k < order.length) {{ order[k++].dropped = true; place(); }}
    const shown = rows.filter(r => !r.dropped).length;
    document.getElementById('more').textContent = k ? `Showing ${{shown}} of ${{rows.length}}. See all ${{rows.length}} at {SITE}` : '';
    return {{ shown, total: rows.length }};
  }};
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(window.fitList); else window.fitList();
}})();
</script>
</body></html>'''
    os.makedirs(a.out, exist_ok=True)
    out = os.path.join(a.out, 'newsletter.html')
    open(out, 'w').write(page)
    print(out, f'{len(ev)} events, featured:', [t['name'] for t in feat])


if __name__ == '__main__':
    main()
