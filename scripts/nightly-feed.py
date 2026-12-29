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
STOP = {'night', 'tournament', 'tournaments', 'weekly', 'pool', 'the', 'tourney', 'ball', *DAYS}
# "8-Ball", "8 Ball" and "8Ball" all compare the same; "ball" itself is ignored so 8-ball and 10-ball stay apart
def words(s): return {w for w in norm(re.sub(r'(\d)\s*-?\s*ball', r'\1 ball', (s or '').lower().replace('-', ' '))).split() if w not in STOP}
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

# Plus codes ("773M+R8, 900 Gallatin Pike S") are map codes, not street addresses: drop them.
def strip_plus_code(a): return re.sub(r'^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3},?\s*', '', (a or '').strip(), flags=re.I)

def tidy_text(t):
    """Organizer notes: "$$" (escaped dollar) -> "$", trimmed lines, no blank lines."""
    t = str(t or '').replace('$$', '$').replace('\\n', '\n')
    return '\n'.join(l.strip(' -•\t') for l in t.splitlines() if l.strip(' -•\t'))

def details(text):
    """Pull structured fields out of a flyer / organizer write-up: start time, added money, race, player cap, table size."""
    s = str(text or ''); low = s.lower(); d = {}
    m = re.search(r'\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\b', low)
    if m: d['time'] = f"{int(m.group(1))}:{m.group(2) or '00'} {m.group(3).upper()}M"
    m = re.search(r'\$\s?([\d,]{2,7})\s*(?:guaranteed\s+)?(?:added|gtd added|guaranteed)', low)
    if m:
        n = int(m.group(1).replace(',', ''))
        if 0 < n < 1000000: d['added'] = n
    m = re.search(r'races?\s+to\s+(\d{1,2})(?:\s*(?:/|&|and)\s*(\d{1,2}))?', low)
    if m: d['race'] = f"Race to {m.group(1)}" + (f" / {m.group(2)}" if m.group(2) and m.group(2) != m.group(1) else '')
    m = re.search(r'(\d{2,3})\s*(?:players?|entry|entries|teams?)\s*(?:max|cap|limit)\b', low) or re.search(r'(?:max(?:imum)?|cap(?:ped)?(?: at)?|limit(?:ed)? to)\s*(?:of\s*)?(\d{2,3})\s*(?:players|entries|teams)', low)
    if m:
        n = int(m.group(1))
        if 4 <= n <= 1024: d['player_limit'] = n
    if re.search(r'\b(bar ?box|7\s?(?:ft|foot|\'))', low): d['table_size'] = '7 ft (bar box)'
    elif re.search(r'\b9\s?(?:ft|foot|\')', low): d['table_size'] = '9 ft'
    return d

def date_range(a, b):
    """'Jan 13–17, 2027' style text for a multi-day event."""
    x, y = dt.date.fromisoformat(a), dt.date.fromisoformat(b)
    mo = lambda d: d.strftime('%b')
    return f"{mo(x)} {x.day}–{y.day}, {y.year}" if x.month == y.month else f"{mo(x)} {x.day} – {mo(y)} {y.day}, {y.year}"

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

# findtourneys weekly list. Since Dec 29, 2026 it is a plain table split over several pages (ft.html, ft-2.html,
# ft-3.html ... = tournaments.php?page=N): name + event link, date, city, state, game, pool hall (no street address).
ft_pages = sorted(DL.glob('ft*.html'), key=lambda f: int(re.sub(r'\D', '', f.stem) or 1))
ft_new_rows = 0
for f in ft_pages:
    h = f.read_text(errors='ignore')
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', h, re.S):
        if 'data-label="Tournament"' not in row: continue
        g = lambda p: html.unescape(re.sub(r'\s+', ' ', (re.search(p, row, re.S) or [None, ''])[1])).strip()
        name = clean_name(g(r'data-label="Tournament"[^>]*>\s*<a[^>]*>(.*?)</a>'))
        date = g(r'<time datetime="(\d{4}-\d\d-\d\d)"')
        venue = g(r'data-label="Pool Hall"[^>]*>\s*(?:<a[^>]*>)?(.*?)(?:</a>)?\s*</td>')
        if not (name and date and venue): continue
        ft_new_rows += 1
        if not weekday_ok(name, date): skipped.append(('weekday', name, date)); continue
        if 'bulldogs billiards bar' in venue.lower() and '9-ball open' in name.lower(): continue
        cands.append(entry('ft-', name, date, venue, g(r'data-label="City"[^>]*>(.*?)</td>'), state_code(g(r'data-label="State"[^>]*>(.*?)</td>')),
                           game=game_of(name, g(r'data-label="Type"[^>]*>(.*?)</td>')), notes='Source: findtourneys.com', source_url=ft_url(row)))
print(f'findtourneys weekly list: {ft_new_rows} rows on {len(ft_pages)} page(s)')

# older findtourneys layout (schema.org Event rows), kept in case it comes back
h = (DL / 'ft.html').read_text(errors='ignore') if (DL / 'ft.html').exists() else ''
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
    e = entry('ft-', name, date, venue, x.get('city') or '', state_code(x.get('state')), game=game_of(name, x.get('game_type') or ''), notes=notes, source_url=ft_url(x.get('detailsUrl')))
    ts = (x.get('table_size') or '').strip()
    if ts: e['table_size'] = ts
    cands.append(e)

def rr_rich(e, t):
    """RackRadar's organizer write-up (the flyer details), flyer picture, end date, player auction and the event's own page."""
    info = tidy_text(t.get('additionalInfo'))
    end = str(t.get('endDate') or '')[:10]
    lines = []
    if re.match(r'\d{4}-\d\d-\d\d$', end) and end > e['date']: lines.append(f"Runs {date_range(e['date'], end)}.")
    if info: lines.append(info)
    if t.get('playerAuction') and 'auction' not in info.lower(): lines.append('Player auction.')
    lines.append(e['notes'])
    e['notes'] = '\n'.join(lines)[:1500]
    for k, val in details(info).items(): e.setdefault(k, val)
    if t.get('id'): e['source_url'] = f"https://rackradar.com/tournament/{t['id']}"
    fl = t.get('flyerUrl') or ''
    if re.match(r'https://[^\s]+\.(?:jpe?g|png|webp)(?:\?|$)', fl, re.I): e['flyer_url'] = fl
    return e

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
        addr = strip_plus_code(v.get('address') or '')
        zm = re.search(r'\b(\d{5})\b(?=[^\d]*$)', addr)
        street = addr.split(',')[0].strip() if addr else ''
        fee = parse_fee(t.get('entryFee'))
        cands.append(rr_rich(entry('rr-', name, date, v['name'], v.get('city') or '', state_code(v.get('state')), street,
                           zm.group(1) if zm else '', game_of(name, (t.get('gameType') or '') + ' ' + (t.get('additionalInfo') or '')), fee, 'Source: rackradar.com'), t))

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
    ('niceandeasy-', 'Sunday Night 8 Ball', 6, None, 'Nice And Easy Oyster Bar', 'Orange City', 'FL', '8-Ball', 10, 'Source: venue flyer'),
]
REC_ADDR = {'Springfield Tavern': ('30 Ave A', '49037'), 'Nice And Easy Oyster Bar': ('2109 N Volusia Ave', '32763')}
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
        cands.append(rr_rich(entry('rr-', name, date, v['name'], v.get('city') or '', state_code(v.get('state')), strip_plus_code(addr).split(',')[0].strip(),
                           zm.group(1) if zm else '', game_of(name, (t.get('gameType') or '') + ' ' + (t.get('additionalInfo') or '')), fee,
                           'Source: rackradar.com. Recurring' + (f' {rec}' if rec and len(rec) < 80 else '')), t))
print(f'rackradar recurring: {len(rr_recurring)} listed, {rr_unparsed_n} unparsed; examples: {rr_unparsed}')

# partner listings (optional; partner-*.json in the download dir): {venues:{key:{name,address,city,state}}, tournaments:[...]}.
# The partner asked not to be named, so these rows carry no source line. One-offs as listed; "weekly"/"biweekly"
# repeats get their next 2 dates (skipping cancelledDates, stopping at repeatUntil). id prefix "pl-".
def pl_rich(e, t, date):
    """Partner listing details as real fields: start time, format, table size, discounts, end date, the organizer's flyer post."""
    if t.get('time'): e['time'] = str(t['time']).strip()
    fmt = ' · '.join(b.strip() for b in str(t.get('format') or '').split('·') if b.strip() and 'digitalpool' not in b.lower() and not b.strip().lower().startswith('from '))
    if fmt: e['format'] = fmt[:300]
    for k, val in details(' '.join(str(t.get(x) or '') for x in ('format', 'name'))).items():
        if k != 'time': e.setdefault(k, val)
    ts = str(t.get('tableSize') or '').strip().lower()
    if ts in ('7ft', '7', 'bar box', 'barbox'): e['table_size'] = '7 ft (bar box)'
    elif ts in ('9ft', '9'): e['table_size'] = '9 ft'
    elif ts == 'mixed': e['table_size'] = '7 ft and 9 ft'
    extra = []
    end = str(t.get('endDate') or '')[:10]
    if re.match(r'\d{4}-\d\d-\d\d$', end) and end > date: extra.append(f"Runs {date_range(date, end)}.")
    if t.get('discounts'): extra.append('Discounts: ' + str(t['discounts']).strip() + '.')
    rep = t.get('repeat')
    if rep in ('weekly', 'biweekly'): extra.append(f'Recurring {rep}.')
    if t.get('warning'): extra.append('Call ahead to confirm.')
    e['notes'] = '\n'.join(extra)   # time, fee and format are their own fields now
    link = t.get('link') or t.get('flyerLink') or ''
    if link.startswith('https://') and 'cueniverse' not in link.lower() and not re.search(r'://[^/]+/(?:tournaments/?)?$', link): e['website'] = link
    e.pop('source_url', None)   # partner rows never carry a source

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
            e = entry('pl-', name, date, v['name'], v.get('city') or '', state_code(v.get('state')), strip_plus_code(addr).split(',')[0].strip(),
                      zm.group(1) if zm else '', game, parse_fee(t.get('fee')), notes[:600],
                      source_url=t.get('link') or t.get('flyerLink') or None)
            pl_rich(e, t, date); cands.append(e); pl_n += 1
print('partner listings:', pl_n)

# dedupe against the feed and within the new list
def dup(e, pool):
    for o in pool:
        if o['id'] == e['id']: return True
        if o.get('date') != e['date']: continue
        va, vb = (' '.join(norm((x or '').replace('&', ' and ')).split()) for x in (o.get('venue'), e['venue']))   # "&" and "and" match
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
    if e['id'].startswith('ft-') and 'tournament.php' not in e.get('source_url', '') and 'Payouts on the flyer' not in e.get('notes', ''):
        url = links.get(series(e), 'https://www.findtourneys.com')
        if url != e.get('source_url'): e['source_url'] = url; linked += 1
print('findtourneys links filled in:', linked)

# Details from a venue's own flyer (sent to us by the owner), put on every listing of that event, new or already listed:
# (venue name pattern, state, weekday 0=Mon, name pattern, fields). Empty fields are filled; the flyer notes replace bare notes.
VENUE_FLYERS = [
    (r'^nice (and|n|&) easy oyster bar', 'FL', 6, r'8.?ball', {
        'address': '2109 N Volusia Ave', 'zip': '32763', 'game': '8-Ball', 'entry': 10, 'time': '7:45 PM',
        'director': 'Kevin', 'director_phone': '386-327-5161',
        'flyer_url': 'https://billiardactiontime.com/img/flyers/nice-and-easy-oyster-bar-sunday-8-ball.jpg',
        'notes': 'Every Sunday. Sign-up 6:45 PM, play starts 7:45 PM.\n'
                 '$10 buy-in, and the bar matches the pot.\n'
                 'Payouts on the flyer: 1st $180 · 2nd $115 · 3rd $65.\n'
                 'Speed break-and-run pot and $10 8-ball break-and-run pot.\n'
                 '2 tables to play on, Red Dot cue ball.\n'
                 'Bar specials: $1 wings, $1.25 oysters, $15 buckets of domestic beer.\n'
                 'For info, contact Kevin at 386-327-5161.'}),
]
def venue_flyer(e):
    for pat, st, wd, npat, f in VENUE_FLYERS:
        if e.get('state') == st and re.search(pat, (e.get('venue') or '').lower()) and re.search(npat, (e.get('name') or '').lower()) \
           and dt.date.fromisoformat(e['date']).weekday() == wd:
            for k, val in f.items():
                if k == 'notes':
                    if 'Payouts on the flyer' not in (e.get('notes') or ''): e['notes'] = val
                elif not e.get(k): e[k] = val
            e.pop('source_url', None)   # the details come from the venue itself now, so no outside listing link
            return True
    return False
for c in cands: venue_flyer(c)

# Details for listings already in the feed: tonight's copy of the same event (same id) fills in empty detail
# fields (time, race, added money, format, flyer, organizer notes...). Name, date, room, city, state and entry never change.
DETAIL_KEYS = ('time', 'added', 'race', 'player_limit', 'table_size', 'format', 'flyer_url', 'website', 'game')
by_id = {}
for c in cands: by_id.setdefault(c['id'], c)
enriched = 0
for e in feed['tournaments']:
    before = json.dumps(e, sort_keys=True)
    if e.get('address'): e['address'] = strip_plus_code(e['address']) or e['address']
    venue_flyer(e)
    c = by_id.get(e['id'])
    if c:
        for k in DETAIL_KEYS:
            if c.get(k) and not e.get(k): e[k] = c[k]
        if c.get('entry') and not e.get('entry'): e['entry'] = c['entry']
        if e['id'].startswith('rr-'):
            if len(c.get('notes', '')) > len(e.get('notes', '')): e['notes'] = c['notes']
            if c.get('source_url') and not e.get('source_url'): e['source_url'] = c['source_url']
        if e['id'].startswith('pl-'):
            e['notes'] = c['notes']
            if c.get('format'): e['format'] = c['format']
    if json.dumps(e, sort_keys=True) != before: enriched += 1
print('details filled in:', enriched)
linked += enriched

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
