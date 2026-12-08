"""Data for the new site (v2/): small files, so a visitor downloads only what the screen in front of them needs.
  v2/data/stores.json        every visible store: id -> [name, category, logo file, light logo, website, can open in page]
  v2/data/home-<ISO>.json    one per city: category counts, best deals, nearby store positions, fuel, card-offer and medical counts
  v2/data/cat-<cat>.json     one per category: its live deals, with the cities each is in (0 = every city)
  v2/data/s/<store>.json     one per store: its live deals, branches, contact and social links
  v2/data/cards-<ISO>.json   bank-card offers in that city
A deal is [id, store, title, now, was, unit, url, end, cities]. Run after data.json changes: python3 scripts/build-v2-data.py"""
import json, os, re, glob, datetime, shutil, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'v2', 'data')
CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala']
ISO = {'Karachi': 'PK-KHI', 'Lahore': 'PK-LHE', 'Islamabad': 'PK-ISB', 'Rawalpindi': 'PK-RWP', 'Faisalabad': 'PK-FSD', 'Multan': 'PK-MUX', 'Peshawar': 'PK-PEW', 'Quetta': 'PK-UET', 'Hyderabad': 'PK-HDD', 'Sialkot': 'PK-SKT', 'Gujranwala': 'PK-GRW'}
CIDX = {c: i for i, c in enumerate(CITIES)}
load = lambda p, d=None: json.load(open(os.path.join(ROOT, p))) if os.path.exists(os.path.join(ROOT, p)) else d
D = load('data.json'); L = load('logos/logos.json', {}); F = load('fuel.json', {}); C = load('card-offers.json', {})
today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5)).strftime('%Y-%m-%d')
S, FL = D['stores'], D.get('flyers') or {}
dump = lambda path, obj: open(path, 'w').write(json.dumps(obj, ensure_ascii=False, separators=(',', ':')))
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(os.path.join(OUT, 's'))

# live deals, the same rule as the current site (an online shop's deal runs to its source's end date)
live = []
for k, o in D['offers'].items():
    st, f = S.get(o.get('storeId')), FL.get(o.get('flyerId'))
    if not st or st.get('hidden') or not f or f.get('status') != 'published' or o.get('card'): continue
    end = o.get('end') or ''
    if o.get('auto') and not o.get('gone') and f.get('auto') and (f.get('end') or '') > end: end = f['end']
    if end and end < today: continue
    if not o.get('now') or o['now'] < 20: continue  # a price under Rs 20 is a reading error
    if (o.get('was') or 0) > o['now'] and (o['was'] - o['now']) / o['was'] > 0.8: continue  # over 80% off: almost always a made-up 'was' price
    em = [c for c in (o.get('emirates') or []) if c in CIDX]
    cities = 0 if (not em or len(set(em)) >= len(CITIES)) else sorted(CIDX[c] for c in set(em))
    live.append((k, o, end, cities))

# ---- product names: one tidy format everywhere (Title Case, sizes as "500 ml", "1 kg", "2 L") ----
import html as _html, re as _rt
ACR = set('LED LCD OLED AMOLED IPS USB HD UHD FHD QHD AC DC TV PC UHT RAM SSD HDD BT UV SPF OTG HDMI LPG UPS CCTV DSLR ABS PVC XS XL XXL XXXL BBQ DIY VIP GPS NFC SIM ATM EMI PTA ID RGB CPU GPU MAH IPL HEPA BBA ISO EU UK USA UAE PK II III IV DVD CD MP3 MP4 WIFI 4G 5G LTE PU PVC NM'.split())
SMALL = set('a an and of the for with in on to by or at as from per'.split())
def _word(w, first):
    if not w: return w
    core = _rt.sub(r'[^A-Za-z0-9]', '', w)
    if core.upper() in ACR and core.isalpha(): return w.upper()
    if _rt.search(r'\d', w): return w.upper()              # model numbers, 24X7, 45W
    if core.isalpha() and len(core) <= 4 and not _rt.search(r'[aeiouyAEIOUY]', core): return w.upper()   # FF, DTS, PC
    lw = w.lower()
    if not first and lw in SMALL: return lw
    return _rt.sub(r"[A-Za-z]+('[a-z]+)?", lambda m: m.group(0)[0].upper() + m.group(0)[1:].lower(), lw)
def tidy_title(t):
    t = _html.unescape(str(t or ''))
    t = _rt.sub(r'[\U0001F000-\U0001FFFF☀-➿️]', '', t)          # emoji
    t = _rt.sub(r'^\s*[A-Z]\s*\|\s*', '', t)                                    # "C | " store prefixes
    t = _rt.sub(r'\s+', ' ', t).strip(' -–|,.;:')
    letters = [c for c in t if c.isalpha() and c.isascii()]
    if letters and (sum(c.isupper() for c in letters) / len(letters) > .75 or sum(c.islower() for c in letters) == len(letters)):
        parts = t.split(' '); t = ' '.join(_word(w, i == 0) for i, w in enumerate(parts))
    else: t = ' '.join(_word(w, i == 0) if _rt.fullmatch(r"[a-z]+('[a-z]+)?[,.:;!?)]?|\([a-z]+", w) else w for i, w in enumerate(t.split(' ')))
    # sizes
    t = _rt.sub(r'(\d)\s*(ml|mls|millilitres?)\b', r'\1 ml', t, flags=_rt.I)
    t = _rt.sub(r'(\d)\s*(ltrs?|litres?|liters?|lt|l)\b', r'\1 L', t, flags=_rt.I)
    t = _rt.sub(r'(\d)\s*(kgs?|kilograms?)\b', r'\1 kg', t, flags=_rt.I)
    t = _rt.sub(r'(\d)\s*(gms?|grams?|gr|g)\b', r'\1 g', t, flags=_rt.I)
    t = _rt.sub(r'(\d)\s*(pcs|pieces?|pc)\b', r'\1 pcs', t, flags=_rt.I)
    t = _rt.sub(r'\b(pack of)\b', 'Pack of', t, flags=_rt.I)
    # long shop codes at the end, e.g. "(AWMTSDRB001)", "- WWTS-01"
    t2 = _rt.sub(r'\s*[-–(]*\s*\(?\b(?=[A-Z0-9/-]*\d)(?=[A-Z0-9/-]*[A-Z])[A-Z0-9/-]{6,}\)?\s*$', '', t).strip(' -–(,.')
    if len(t2.split()) >= 2: t = t2
    t = _rt.sub(r'([!?.])\s+[A-Za-z]$', r'\1', t)
    t = _rt.sub(r'\s+([,.)])', r'\1', t)
    if t and t.split(' ')[0].islower(): t = t[0].upper() + t[1:]
    t = _rt.sub(r'(\d) (ml|L|kg|g|pcs)\b', '\\1\u00a0\\2', t)   # keep "1 kg" on one line
    return t or str(t)
deal = lambda k, o, end, cities: [k, o['storeId'], tidy_title(o['title']), o.get('now'), o.get('was') if (o.get('was') or 0) > (o.get('now') or 0) else None, o.get('unit') or '', o.get('url') or '', end, cities]
pct = lambda o: round(100 * (o['was'] - o['now']) / o['was']) if (o.get('was') or 0) > (o.get('now') or 0) > 0 else 0
inCity = lambda cities, i: cities == 0 or i in cities

# stores
has_deals = {o['storeId'] for _, o, _, _ in live}
stores = {}
for sid, s in S.items():
    if s.get('hidden') or sid.startswith('svc-') or s.get('cardOffer'): continue
    lg = L.get(sid) or {}
    stores[sid] = [s.get('name', sid), s.get('cat', ''), os.path.basename(lg.get('file', '')) if lg.get('file') else '', 1 if lg.get('light') else 0, s.get('online') or '', 0 if s.get('embed') is False else 1]
dump(os.path.join(OUT, 'stores.json'), stores)

# per category
bycat = {}
for k, o, end, cities in live:
    if o['storeId'] in stores: bycat.setdefault(o.get('cat') or 'mixed', []).append(deal(k, o, end, cities))
for cat, rows in bycat.items():
    rows.sort(key=lambda r: -(100 * (r[4] - r[3]) / r[4] if r[4] else 0))
    dump(os.path.join(OUT, f'cat-{cat}.json'), rows)

# per store
bystore = {}
for k, o, end, cities in live: bystore.setdefault(o['storeId'], []).append(deal(k, o, end, cities) + [o.get('flyerId') or ''])  # store files also carry the flyer id
for sid, s in S.items():
    if sid not in stores: continue
    br = [[b.get('name') or '', b.get('emirate') or '', round(b['lat'], 5), round(b['lng'], 5), b.get('address') or '', b.get('phone') or '', b.get('hours') or ''] for b in (s.get('branches') or []) if b.get('lat') is not None]
    if not br and sid not in bystore and not s.get('online') and not s.get('social'): continue
    dump(os.path.join(OUT, 's', f'{sid}.json'), {'deals': sorted(bystore.get(sid, []), key=lambda r: -(r[4] - r[3]) / r[4] if r[4] else 0), 'branches': br,
         'contact': s.get('contact') or {}, 'social': s.get('social') or {}, 'notes': s.get('notes') or '', 'cities': s.get('emirates') or []})

# card offers per city
cards = {c: [] for c in CITIES}
for k, o in (C.get('offers') or {}).items():
    if o.get('end') and o['end'] < today: continue
    st = (C.get('stores') or {}).get(o.get('storeId')) or S.get(o.get('storeId')) or {}
    row = [o.get('bank') or '', o.get('card') or '', tidy_title(o.get('title')) or '', st.get('name') or '', o.get('svc') or o.get('cat') or '', o.get('end') or '', o.get('url') or '']
    for c in (o.get('emirates') or CITIES):
        if c in cards: cards[c].append(row)
for c, rows in cards.items(): dump(os.path.join(OUT, f'cards-{ISO[c]}.json'), rows)

# flyers per city: each store's current offer set (one per source), with its deal count and best discount
for c in CITIES:
    i = CIDX[c]; fl = {}
    for k, o, end, cities in live:
        if not inCity(cities, i) or o['storeId'] not in stores: continue
        fid = o.get('flyerId') or ''; f = FL.get(fid) or {}
        x = fl.setdefault(fid, [fid, o['storeId'], tidy_title(f.get('title')) or stores[o['storeId']][0], 0, end, 0])
        x[3] += 1; x[4] = max(x[4], end or ''); x[5] = max(x[5], pct(o))
    rows = sorted(fl.values(), key=lambda r: (-r[3]))
    dump(os.path.join(OUT, f'flyers-{ISO[c]}.json'), rows)

# per city home
fuel = {'petrol': (F.get('prices') or {}).get('petrol'), 'hsd': (F.get('prices') or {}).get('hsd'), 'date': F.get('date')}
for c in CITIES:
    i, iso = CIDX[c], ISO[c]
    here = [(k, o, end, cities) for k, o, end, cities in live if inCity(cities, i) and o['storeId'] in stores]
    counts = {}
    for _, o, _, _ in here: counts[o.get('cat') or 'mixed'] = counts.get(o.get('cat') or 'mixed', 0) + 1
    near = []
    for sid, s in S.items():
        if sid not in stores: continue
        pts = [[round(b['lat'], 4), round(b['lng'], 4)] for b in (s.get('branches') or []) if b.get('emirate') == c and b.get('lat') is not None][:40]
        if pts: near.append([sid, pts])
    local_ids = {n[0] for n in near}
    # best deals: real discounts, stores that are here first, at most 3 per store
    cand = sorted(here, key=lambda x: (x[1]['storeId'] not in local_ids, -pct(x[1])))
    top, per = [], {}
    for k, o, end, cities in cand:
        if pct(o) < 10 or pct(o) > 85 or per.get(o['storeId'], 0) >= 3: continue
        per[o['storeId']] = per.get(o['storeId'], 0) + 1; top.append(deal(k, o, end, cities))
        if len(top) >= 60: break
    # search suggestions: common words and two-word phrases in this city's deal titles
    import re as _re2
    STOP = set('the and for with from pack pcs piece pieces new free off sale size inch inches gram grams ltr litre liter set box per one two buy get best quality original only all men women kids baby'.split())
    cnt = {}
    for _, o, _, _ in here:
        w = [x for x in _re2.findall(r"[a-z][a-z'&-]+[a-z]", (o.get('title') or '').lower()) if len(x) >= 3 and x not in STOP and not _re2.fullmatch(r"(ml|kg|gm|gms|ltr|mah|pcs)", x)]
        for t in set(w + [w[j] + ' ' + w[j + 1] for j in range(len(w) - 1)]): cnt[t] = cnt.get(t, 0) + 1
    terms = sorted(((t, n) for t, n in cnt.items() if n >= (2 if ' ' in t else 3)), key=lambda x: -x[1])[:2500]
    dump(os.path.join(OUT, f'terms-{iso}.json'), [[t, n] for t, n in terms])
    med = load(f'medical/med-{iso}.json', {'rows': []})
    dump(os.path.join(OUT, f'home-{iso}.json'), {'city': c, 'at': today, 'total': len(here), 'counts': counts, 'top': top, 'near': near,
         'fuel': fuel, 'cards': len(cards[c]), 'med': len(med.get('rows') or [])})
total = sum(os.path.getsize(p) for p in glob.glob(os.path.join(OUT, '**', '*.json'), recursive=True))
home = os.path.getsize(os.path.join(OUT, 'home-PK-KHI.json'))
print(f'v2 data: {len(stores)} stores, {len(live)} live deals, {len(bycat)} categories, {len(os.listdir(os.path.join(OUT, "s")))} store files; '
      f'Karachi home file {home / 1024:.0f} KB, stores list {os.path.getsize(os.path.join(OUT, "stores.json")) / 1024:.0f} KB, all files {total / 1e6:.1f} MB')

# area names per city for the location screen's suggestions (OpenStreetMap, from areas.json)
try:
    import re as _re
    _ar = json.load(open(os.path.join(ROOT, 'areas.json'))).get('ems', {})
    for c, rows in _ar.items():
        if c not in ISO: continue
        seen, out = set(), []
        for r in rows:
            n = _re.sub(r'\s+', ' ', str(r[0])).strip(' :,-')
            if len(n) < 3 or not _re.search(r'[A-Za-z]{2}', n) or _re.fullmatch(r'[\d\s,/-]+', n): continue
            k = n.lower()
            if k in seen: continue
            seen.add(k); out.append([n, r[1] or '', round(r[2], 4), round(r[3], 4)])
        out.sort(key=lambda x: x[0].lower())
        dump(os.path.join(OUT, f'areas-{ISO[c]}.json'), out)
    print('areas:', {c: len(v) for c, v in _ar.items()})
except Exception as _e:
    print('areas skipped:', _e)
