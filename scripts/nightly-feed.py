# Nightly tournament import: reads downloaded findtourneys / rackradar pages, adds the
# recurring venue events, dedupes against public/tournaments-feed.json and appends new ones.
# Usage: python3 -I scripts/nightly-feed.py <download-dir> <YYYY-MM-DD today> [--write]
#   <download-dir> must hold ft.html (findtourneys.com/tournaments.php), ftf.json
#   (findtourneys ajaxFetchResults.php) and rr.html (rackradar.com/tournaments?reset=true).
import json, re, sys, html, datetime as dt
from pathlib import Path

DL, TODAY = Path(sys.argv[1]), sys.argv[2]
WRITE = '--write' in sys.argv
FEED = Path(__file__).resolve().parent.parent / 'public' / 'tournaments-feed.json'
DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
STATES = {'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR', 'california': 'CA', 'colorado': 'CO', 'connecticut': 'CT', 'delaware': 'DE', 'district of columbia': 'DC', 'florida': 'FL', 'georgia': 'GA', 'hawaii': 'HI', 'idaho': 'ID', 'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS', 'kentucky': 'KY', 'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD', 'massachusetts': 'MA', 'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS', 'missouri': 'MO', 'montana': 'MT', 'nebraska': 'NE', 'nevada': 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK', 'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', 'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT', 'vermont': 'VT', 'virginia': 'VA', 'washington': 'WA', 'west virginia': 'WV', 'wisconsin': 'WI', 'wyoming': 'WY'}

def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')
def norm(s): return re.sub(r'[^a-z0-9 ]+', '', (s or '').lower()).strip()
STOP = {'night', 'tournament', 'tournaments', 'weekly', 'pool', 'the', 'tourney', *DAYS}
def words(s): return {w for w in norm(s).split() if w not in STOP}
def state_code(s):
    s = (s or '').strip()
    return s.upper() if len(s) == 2 else STATES.get(s.lower(), '')

def clean_name(n):
    n = html.unescape(re.sub(r'\s+', ' ', n or '')).strip(' -!.,')
    n = re.sub(r'(?i)\s*every \w+ night\s*@.*$', '', n)
    n = re.sub(r'(?i)\b(\d+) bal\b', r'\1 Ball', n)  # source typo "8 Bal"
    for _ in range(3):  # collapse repeated phrases ("Friday Night Friday Night 8 Ball")
        n = re.sub(r'(?i)\b((?:\w+ ){1,3})\1', r'\1', n + ' ').strip()
    return n

def game_of(n, hint=''):
    s = f'{n} {hint}'.lower()
    if re.search(r'8\s*/\s*9|laggers?\s*choice|lagger.s choice|rackers?\s*choice|8 ball winners', s): return None
    if 'scotch' in s: return 'Scotch Doubles'
    if re.search(r'one pocket|1 pocket|1-pocket', s): return 'One Pocket'
    if re.search(r'\b10[- ]?ball\b', s): return '10-Ball'
    if re.search(r'\b9[- ]?ball\b|nine ball', s): return '9-Ball'
    if re.search(r'\b8[- ]?ball\b|eight ball|straight 8', s): return '8-Ball'
    return None

def weekday_ok(name, date):
    wd = dt.date.fromisoformat(date).weekday(); n = name.lower()
    return not any(d in n for i, d in enumerate(DAYS) if i != wd)

# One spelling per city, and the right city for halls a source files under a neighbouring postal town
# (checked against the US Census address lookup, Dec 2026).
CITY_SPELLING = {('saint augustine', 'FL'): 'St. Augustine', ('port saint lucie', 'FL'): 'Port St. Lucie'}
CITY_BY_VENUE = [(r'^ice breakers', 'OH', 'Austintown'), (r'^job billiards', 'TN', 'Madison')]
def fix_city(venue, city, state):
    for pat, st, c in CITY_BY_VENUE:
        if st == state and re.search(pat, (venue or '').lower()): return c
    return CITY_SPELLING.get(((city or '').strip().lower(), state), city)

def parse_fee(v):
    """RackRadar entry fee -> whole dollars. It comes as a number or as text like "$20", "$$20" (escaped) or "$20 + $5 greens"; take the first amount."""
    if isinstance(v, (int, float)): return int(v) if v > 0 else None
    m = re.search(r'(\d+(?:\.\d+)?)', str(v or ''))
    if not m: return None
    n = float(m.group(1))
    return int(n) if 0 < n < 10000 else None

def entry(prefix, name, date, venue, city, state, address='', zip_='', game=None, fee=None, notes='', venue_in_id=True, source_url=None):
    city = fix_city(venue, city, state)
    e = {'id': f'{prefix}{slug(name)}-{slug(venue) + "-" if venue_in_id else ""}{date}', 'name': name, 'date': date, 'venue': venue}
    if address: e['address'] = address
    e['city'] = city; e['state'] = state
    if zip_: e['zip'] = zip_
    if game: e['game'] = game
    if fee: e['entry'] = fee
    e['notes'] = notes
    if source_url: e['source_url'] = source_url
    return e

def ft_url(s):
    """The event's own FindTourneys page, from any text holding its tournament.php?id=... link; their home page if there is none."""
    m = re.search(r'tournament\.php\?id=(\d+)', s or '')
    return f'https://www.findtourneys.com/tournament.php?id={m.group(1)}' if m else 'https://www.findtourneys.com'

cands, skipped = [], []

# findtourneys weekly list (schema.org Event rows)
h = (DL / 'ft.html').read_text(errors='ignore')
for row in re.findall(r'<tr itemscope itemtype="https://schema.org/Event">(.*?)</tr>', h, re.S):
    g = lambda p: (re.search(p, row, re.S) or [None, ''])[1].strip()
    name = clean_name(g(r'itemprop="name">([^<]*)</span>\s*</a>'))
    date = g(r'itemprop="startDate" content="([^"]+)"')
    venue = html.unescape(g(r'itemtype="https://schema.org/Place">\s*<span itemprop="name">([^<]*)</span>'))
    if not (name and date and venue): continue
    if not weekday_ok(name, date): skipped.append(('weekday', name, date)); continue
    if 'bulldogs billiards bar' in venue.lower() and '9-ball open' in name.lower(): continue
    cands.append(entry('ft-', name, date, venue, html.unescape(g(r'addressLocality" content="([^"]*)"')),
                       state_code(g(r'addressRegion" content="([^"]*)"')), html.unescape(g(r'streetAddress" content="([^"]*)"')),
                       g(r'postalCode" content="([^"]*)"'), game_of(name), notes='Source: findtourneys.com', source_url=ft_url(row)))

# findtourneys future events
for x in json.loads((DL / 'ftf.json').read_text()):
    name = clean_name(x.get('headline') or ''); date = x.get('date') or ''
    venue = html.unescape(x.get('pool_hall') or '')
    if not (name and date and venue): continue
    freq = x.get('frequency') or 'once'
    if not weekday_ok(name, date): skipped.append(('weekday', name, date)); continue
    m = re.match(r'monthly_(\w+)_(\w+)', freq)
    if m and m.group(1) == 'last':  # "last <day>" must really be the last one of the month
        d0 = dt.date.fromisoformat(date)
        if (d0 + dt.timedelta(days=7)).month == d0.month: skipped.append(('not-last', name, date)); continue
    notes = 'Source: findtourneys.com' + (f'. Recurring monthly {m.group(1)} {m.group(2)}' if m else (f'. Recurring {freq.replace("_", " ")}' if freq != 'once' else ''))
    cands.append(entry('ft-', name, date, venue, x.get('city') or '', state_code(x.get('state')), game=game_of(name, x.get('game_type') or ''), notes=notes, source_url=ft_url(x.get('detailsUrl'))))

# rackradar (one-off events here; recurring ones are expanded below)
rr_recurring = []
r = (DL / 'rr.html').read_text(errors='ignore')
blob = ''.join(json.loads('"' + s + '"') for s in re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)', r))
i = blob.find('"tournaments":[')
if i >= 0:
    arr, depth, j = blob[i + len('"tournaments":'):], 0, 0
    for j, ch in enumerate(arr):
        depth += ch == '['; depth -= ch == ']'
        if depth == 0: break
    for t in json.loads(arr[:j + 1]):
        if t.get('recurringInfo'): rr_recurring.append(t); continue
        v = t.get('venue') or {}
        date = str(t.get('date') or '')[:10]; name = clean_name(t.get('name') or '')
        if not (name and re.match(r'\d{4}-\d\d-\d\d$', date) and v.get('name')): continue
        addr = v.get('address') or ''
        zm = re.search(r'\b(\d{5})\b(?=[^\d]*$)', addr)
        street = addr.split(',')[0].strip() if addr else ''
        fee = parse_fee(t.get('entryFee'))
        cands.append(entry('rr-', name, date, v['name'], v.get('city') or '', state_code(v.get('state')), street,
                           zm.group(1) if zm else '', game_of(name, t.get('gameType') or ''), fee, 'Source: rackradar.com'))

# recurring venue events: next 2 upcoming dates for each
today = dt.date.fromisoformat(TODAY)
def nth_weekday(d, wd): return (d.day - 1) // 7 + 1 if d.weekday() == wd else 0
REC = [
    ('mrcues2-com-', 'Open 9-Ball Tournament', 0, None, "Mr. Cue's II Billiards", 'Atlanta', 'GA', '9-Ball', None, 'Source: mrcues2.com. Recurring weekly Monday 8pm'),
    ('mrcues2-com-', '9-Ball C & D Tournament', 4, None, "Mr. Cue's II Billiards", 'Atlanta', 'GA', '9-Ball', None, 'Source: mrcues2.com. Recurring weekly Friday 8pm'),
    ('mrcues2-com-', '8 Ball Tournament', 6, None, "Mr. Cue's II Billiards", 'Atlanta', 'GA', '8-Ball', None, 'Source: mrcues2.com. Recurring weekly Sunday 7pm'),
    ('legendsjax-com-', 'Open 9-Ball Tournament', 6, None, 'Legends Billiards', 'Jacksonville', 'FL', '9-Ball', 20, 'Source: legendsjax.com. Recurring weekly Sunday 1pm'),
    ('legendsjax-com-', 'Short Race 8-Ball Tournament', 6, None, 'Legends Billiards', 'Jacksonville', 'FL', '8-Ball', 20, 'Source: legendsjax.com. Recurring weekly Sunday 4pm'),
    ('playhoboken-com-', 'Casual Tournament', 6, 'not3', 'Play! Hoboken', 'Hoboken', 'NJ', None, 35, 'Source: playhoboken.com. Recurring every Sunday except third Sunday, double elimination'),
    ('playhoboken-com-', 'Competitive Tournament', 6, 3, 'Play! Hoboken', 'Hoboken', 'NJ', None, 75, 'Source: playhoboken.com. Recurring third Sunday, double elimination'),
    ('californiabilliards-com-', 'One Pocket Tournament', 5, 3, 'California Billiards', 'Fremont', 'CA', 'One Pocket', 30, 'Source: californiabilliards.com. Recurring: third Saturday of the month'),
    ('californiabilliards-com-', '9 Ball Tournament', 6, 3, 'California Billiards', 'Fremont', 'CA', '9-Ball', 30, 'Source: californiabilliards.com. Recurring: third Sunday of the month'),
    ('springfield-tavern-', '9-Ball Luck of the Draw Doubles', 4, None, 'Springfield Tavern', 'Springfield', 'MI', '9-Ball', 15,
     'Every Friday. $15 per person, 100% payback (1st 50%, 2nd 30%, 3rd 20%). Luck-of-the-draw doubles, alternate shots, 625 max Fargo. '
     'Call the 9 (cheese/pocket), 9 on the break counts, loser breaks, no 3-foul rule. Double elimination, race to 3 winners side / 2 losers side, 16-team limit. '
     'Sign-up 6:00 PM, team draw 6:50 PM, play starts 7:00 PM. Valley bar box tables, recently refelted. Source: venue flyer'),
]
REC_ADDR = {'Springfield Tavern': ('30 Ave A', '49037')}
REC_CLOSED = {('Springfield Tavern', '2026-12-25')}  # venue closed that day: never list it
feed = json.loads(FEED.read_text())
have = {e['id'] for e in feed['tournaments']}
for pre, name, wd, nth, venue, city, st, game, fee, notes in REC:
    got, d = 0, today
    while got < 2 and d < today + dt.timedelta(days=120):
        n = nth_weekday(d, wd)
        if n and (venue, d.isoformat()) not in REC_CLOSED and (nth is None or (nth == 'not3' and n != 3) or nth == n):
            e = entry(pre, name, d.isoformat(), venue, city, st, *REC_ADDR.get(venue, ('', '')), game=game, fee=fee, notes=notes, venue_in_id=False)  # recurring ids have no venue part
            if e['id'] in have: got += 1  # already listed counts toward the next two
            else: cands.append(e); got += 1
        d += dt.timedelta(days=1)

# rackradar recurring ("Regular") tournaments: the next 2 dates of each. recurringInfo's exact shape
# isn't documented, so read it as text: weekday names, ordinals (1st..4th, last), every other week.
ORD = {'1st': 1, 'first': 1, '2nd': 2, 'second': 2, '3rd': 3, 'third': 3, '4th': 4, 'fourth': 4, 'last': -1}
rr_unparsed, rr_unparsed_n = [], 0
ABBR = [r'mon', r'tues?', r'wed', r'thu(?:rs?)?', r'fri', r'sat', r'sun']
def weekdays_in(s):
    return [i for i, d in enumerate(DAYS) if re.search(r'\b' + d + r's?\b', s) or re.search(r'\b' + ABBR[i] + r'\b\.?', s)
            or re.search(r'"(?:day|dayofweek|weekday)"\s*:\s*"?' + d[:3], s)]
def next_dates(info_text, anchor, name=''):
    s = info_text.lower()
    wds = weekdays_in(s)
    if not wds and name: wds = [i for i, d in enumerate(DAYS) if re.search(r'\b' + d + r's?\b', name.lower())]  # "Weekly" + "Sunday Funday" -> Sunday
    if not wds:
        m = re.search(r'"(?:dayofweek|weekday|day)"\s*:\s*(\d)', s)  # numeric day: 0=Sunday (JS)
        if m: wds = [(int(m.group(1)) - 1) % 7]
    if not wds and anchor: wds = [anchor.weekday()]
    if not wds: return None
    ords = [v for k, v in ORD.items() if re.search(r'\b' + k + r'\b', s)]
    biweekly = bool(re.search(r'every other|bi-?weekly|every 2 weeks|"interval"\s*:\s*2', s))
    if not ords and re.search(r'month', s) and not anchor: return None
    out, d = [], today
    while len(out) < 2 and d < today + dt.timedelta(days=120):
        if d.weekday() in wds:
            n = (d.day - 1) // 7 + 1; last = (d + dt.timedelta(days=7)).month != d.month
            if ords: ok = n in ords or (-1 in ords and last)
            elif re.search(r'month', s) and anchor: ok = n == (anchor.day - 1) // 7 + 1
            elif biweekly and anchor: ok = ((d - anchor).days // 7) % 2 == 0
            else: ok = True
            if ok: out.append(d.isoformat())
        d += dt.timedelta(days=1)
    return out
for t in rr_recurring:
    v = t.get('venue') or {}; name = clean_name(t.get('name') or '')
    if not (name and v.get('name')): continue
    raw = str(t.get('date') or '')[:10]
    anchor = dt.date.fromisoformat(raw) if re.match(r'\d{4}-\d\d-\d\d$', raw) else None
    info = t['recurringInfo']; info_text = info if isinstance(info, str) else json.dumps(info)
    dates = next_dates(info_text, anchor, name)
    if not dates:
        rr_unparsed_n += 1
        if len(rr_unparsed) < 3: rr_unparsed.append(info_text[:200])
        continue
    addr = v.get('address') or ''
    zm = re.search(r'\b(\d{5})\b(?=[^\d]*$)', addr)
    fee = parse_fee(t.get('entryFee'))
    rec = info if isinstance(info, str) else (info.get('description') or info.get('text') or info.get('label') or '') if isinstance(info, dict) else ''
    for date in dates:
        if not weekday_ok(name, date): continue
        cands.append(entry('rr-', name, date, v['name'], v.get('city') or '', state_code(v.get('state')), addr.split(',')[0].strip(),
                           zm.group(1) if zm else '', game_of(name, t.get('gameType') or ''), fee,
                           'Source: rackradar.com. Recurring' + (f' {rec}' if rec and len(rec) < 80 else '')))
print(f'rackradar recurring: {len(rr_recurring)} listed, {rr_unparsed_n} unparsed; examples: {rr_unparsed}')

# partner listings (optional; partner-*.json in the download dir): {venues:{key:{name,address,city,state}}, tournaments:[...]}.
# The partner asked not to be named, so these rows carry no source line. One-offs as listed; "weekly"/"biweekly"
# repeats get their next 2 dates (skipping cancelledDates, stopping at repeatUntil). id prefix "pl-".
pl_n = 0
for f in sorted(DL.glob('partner-*.json')):
    try: P = json.loads(f.read_text())
    except Exception as ex: print('partner file unreadable:', f.name, ex); continue
    vens = P.get('venues') or {}
    for t in P.get('tournaments') or []:
        v = vens.get(t.get('venue')) or {}
        name = clean_name(t.get('name') or ''); raw = str(t.get('date') or '')[:10]
        if not (name and v.get('name') and re.match(r'\d{4}-\d\d-\d\d$', raw)) or t.get('cancelled'): continue
        g = t.get('game') or ''
        game = g if g in ('8-Ball', '9-Ball', '10-Ball', 'One Pocket') else None
        addr = v.get('address') or ''; zm = re.search(r'\b(\d{5})\b(?=[^\d]*$)', addr)
        bits = [b for b in (t.get('time'), t.get('fee'), t.get('format')) if b]
        rep = t.get('repeat'); step = {'weekly': 7, 'biweekly': 14}.get(rep)
        notes = ' · '.join(bits) + (f'. Recurring {rep}' if step else '') + ('. Call ahead to confirm.' if t.get('warning') else '')
        start = dt.date.fromisoformat(raw); dates = []
        if step:
            until = dt.date.fromisoformat(t['repeatUntil'][:10]) if re.match(r'\d{4}-\d\d-\d\d', str(t.get('repeatUntil') or '')) else None
            d = start
            while d < today: d += dt.timedelta(days=step)
            while len(dates) < 2 and (until is None or d <= until) and d < today + dt.timedelta(days=120):
                if d.isoformat() not in (t.get('cancelledDates') or {}): dates.append(d.isoformat())
                d += dt.timedelta(days=step)
        else: dates = [raw]
        for date in dates:
            e = entry('pl-', name, date, v['name'], v.get('city') or '', state_code(v.get('state')), addr.split(',')[0].strip(),
                      zm.group(1) if zm else '', game, parse_fee(t.get('fee')), notes[:600],
                      source_url=t.get('link') or t.get('flyerLink') or None)
            cands.append(e); pl_n += 1
print('partner listings:', pl_n)

# dedupe against the feed and within the new list
def dup(e, pool):
    for o in pool:
        if o['id'] == e['id']: return True
        if o.get('date') != e['date']: continue
        va, vb = norm(o.get('venue')), norm(e['venue'])
        same_venue = va and vb and (va.startswith(vb) or vb.startswith(va))
        wa, wb = words(o.get('name')), words(e['name'])
        share = (not wa and not wb) or (wa and wb and len(wa & wb) >= max(1, min(len(wa), len(wb))) / 2)
        if same_venue and share: return True
        if norm(o.get('city')) == norm(e['city']) and (norm(o.get('name')) == norm(e['name']) or (share and len(wa & wb) >= len(wa | wb) / 2)): return True
    return False

# Listings already in the feed without their own FindTourneys link get it from tonight's download. A weekly
# event keeps one FindTourneys page as its date rolls forward, so other dates of it (same name, room and weekday) match too.
series = lambda e: (e['id'][:-11], dt.date.fromisoformat(e['date']).weekday())
links = {}
for e in cands:
    if 'tournament.php' in e.get('source_url', ''): links.setdefault(series(e), e['source_url'])
linked = 0
for e in feed['tournaments']:
    if e['id'].startswith('ft-') and 'tournament.php' not in e.get('source_url', ''):
        url = links.get(series(e), 'https://www.findtourneys.com')
        if url != e.get('source_url'): e['source_url'] = url; linked += 1
print('findtourneys links filled in:', linked)

existing = [e for e in feed['tournaments']]
new = []
for e in cands:
    if e['date'] < TODAY or not (e['name'] and e['city'] and e['state']): continue
    if dup(e, existing) or dup(e, new): continue
    new.append(e)

for e in new: print(f"{e['id']} | {e['name']} | {e['venue']} | {e['city']} {e['state']} | {e.get('game')} | {e.get('entry')}")
from collections import Counter
print('skipped:', skipped)
print('by source:', dict(Counter(e['id'].split('-')[0] for e in new)))
old = len(feed['tournaments'])
if WRITE and (new or linked):
    feed['tournaments'] += new
    ids = [e['id'] for e in feed['tournaments']]; assert len(ids) == len(set(ids))
    FEED.write_text(json.dumps(feed, indent=2, ensure_ascii=False) + '\n')
print(f'{old} -> {old + len(new)}')
