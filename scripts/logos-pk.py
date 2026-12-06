"""Store logos from each store's own website → logos/<storeId>.png|svg and logos/logos.json (read by the app).
Order of preference: the logo the site declares (JSON-LD "logo"), an <img> marked as the logo in the header, then the
largest app icon (apple-touch-icon, 120 px or more). robots.txt is respected; direct requests only (no Apify).
Stores that already have a logo are skipped unless RELOGO=1. When a site blocks direct requests its home page is read
through Apify (a few cents for all of them); as a last resort the site's icon from Google's favicon service is used.
Logos that are white or very light are marked "light" so the app shows them on a dark tile. scripts/logo-sources.json can pin a URL or skip a store."""
import json, os, re, io, time, urllib.request, urllib.parse, urllib.robotparser, concurrent.futures as cf
from PIL import Image
UA = 'Mozilla/5.0 (compatible; OfferBazaarBot/1.0; +https://hashmianwaar-ship-it.github.io/offer-bazaar/)'
DEADLINE = time.time() + float(os.environ.get('LOGO_MINUTES', '25')) * 60
def get(u, t=15):
    with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA, 'Accept': '*/*'}), timeout=t) as r:
        return r.read(), r.headers.get('Content-Type', ''), r.geturl()
_rp = {}
def allowed(u):
    p = urllib.parse.urlparse(u); b = f'{p.scheme}://{p.netloc}'
    if b not in _rp:
        rp = urllib.robotparser.RobotFileParser()
        try: rp.parse(get(b + '/robots.txt', 10)[0].decode('utf-8', 'replace').splitlines())
        except Exception: rp.parse([])
        _rp[b] = rp
    return _rp[b].can_fetch('*', u)
BAD = re.compile(r'promo|product|watch-|collection|winter|summer|sale|model|footer|payment|visa|mastercard|partner|app-?store|google-?play|whatsapp|banner|slide|hero|loader|placeholder|icon-?(cart|search|user)', re.I)
def candidates(html, base, name=''):
    out = []
    for m in re.finditer(r'"logo"\s*:\s*(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"', html):
        out.append(urllib.parse.urljoin(base, m.group(1).replace('\\/', '/')))
    head = html[:max(html.lower().find('</header>'), 0) or 60000]
    for m in re.finditer(r'<img[^>]+>', head, re.I):
        tag = m.group(0)
        alt = (re.search(r'''alt=["']([^"']*)''', tag, re.I) or [None, ''])[1].lower()
        named = len(name) > 2 and alt and (name.lower()[:12] in alt or alt in name.lower())
        if not (re.search(r'logo|brand', tag, re.I) or named) or BAD.search(tag): continue
        src = re.search(r'''(?:data-src|srcset|src)=["']([^"'\s,]+)''', tag)
        if src and not src.group(1).startswith('data:'): out.append(urllib.parse.urljoin(base, src.group(1).replace('{width}', '400')))
    icons = []
    for m in re.finditer(r'''<link[^>]+rel=["'][^"']*(apple-touch-icon|icon)[^"']*["'][^>]*>''', html, re.I):
        h = re.search(r'''href=["']([^"']+)["']''', m.group(0)); sz = re.search(r'''sizes=["'](\d+)''', m.group(0))
        size = int(sz.group(1)) if sz else (180 if 'apple' in m.group(1).lower() else 32)
        if h and size >= 96: icons.append((size, urllib.parse.urljoin(base, h.group(1))))
    og = re.search(r'''<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)''', html, re.I) or re.search(r'''<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image''', html, re.I)
    ogs = ['OG:' + urllib.parse.urljoin(base, og.group(1))] if og else []
    return out + [u for _, u in sorted(icons, reverse=True)] + ogs
TOKEN = os.environ.get('APIFY_TOKEN', '')
_P = json.load(open('scripts/logo-sources.json')) if os.path.exists('scripts/logo-sources.json') else {}
REJECT = {v.replace('OG:', '') for v in _P.get('reject', {}).values() if v}
def via_apify(url):
    q = urllib.parse.urlencode({'url': url, 'formats': 'html', 'unwrap': 'true'})
    req = urllib.request.Request('https://apify--web-fetch.apify.actor/?' + q, headers={'Authorization': 'Bearer ' + TOKEN})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read().decode('utf-8', 'replace')
def is_light(im):  # a light logo on a transparent background (invisible on a white tile)
    allpx = list(im.convert('RGBA').resize((48, 24)).getdata())
    px = [p for p in allpx if p[3] > 40]
    if len(px) < 20 or len(px) > 0.85 * len(allpx): return False
    lum = sum((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 for r, g, b, a in px) / len(px)
    return lum > 0.86
def get_raw_apify(url):
    q = urllib.parse.urlencode({'url': url, 'formats': 'raw', 'unwrap': 'true'})
    req = urllib.request.Request('https://apify--web-fetch.apify.actor/?' + q, headers={'Authorization': 'Bearer ' + TOKEN})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read(), r.headers.get('Content-Type', ''), url
def save(sid, url, favicon=False, pinned=False):
    og = url.startswith('OG:'); url = url[3:] if og else url
    try: data, ct, _ = get(url)
    except Exception:
        if not (pinned and TOKEN): raise
        data, ct, _ = get_raw_apify(url)  # pinned logo on a site that blocks direct downloads
    if len(data) < 200: raise Exception('image too small')
    if 'svg' in ct or url.lower().split('?')[0].endswith('.svg'):
        if b'<svg' not in data[:2000].lower(): raise Exception('not an svg')
        dst = f'logos/{sid}.svg'; open(dst, 'wb').write(data); return dst, False
    im = Image.open(io.BytesIO(data)); im.load(); im = im.convert('RGBA')
    if im.width < (64 if favicon else 24) or im.height < (64 if favicon else 12): raise Exception('image too small')
    if og:  # a sharing picture is a logo only if it is small-ish, not photo-like, and not a 1200x630 banner
        colours = len(set(im.convert('RGB').resize((64, 64)).getdata()))
        transparent = any(a < 200 for *_, a in im.resize((64, 64)).getdata())
        if im.width >= 1000 or not (0.7 <= im.width / im.height <= 4) or (colours > 250 and not transparent): raise Exception('looks like a banner')
    bb = im.getbbox();  im = im.crop(bb) if bb else im
    im.thumbnail((320, 160)); dst = f'logos/{sid}.png'; im.save(dst, optimize=True); return dst, is_light(im)
APIFY_LEFT = [int(os.environ.get('LOGO_APIFY_MAX', '80'))]
def one(sid, site, pin, name='', paid=False):
    if time.time() > DEADLINE: return sid, None, 'time budget used'
    try:
        urls = [pin] if pin else []
        if not urls:
            if not allowed(site): return sid, None, 'robots.txt'
            try: body, _, final = get(site); html = body.decode('utf-8', 'replace')
            except Exception:
                html, final = (via_apify(site), site) if TOKEN else ('', site)
            urls = candidates(html, final, name)
            if not urls and paid and TOKEN and APIFY_LEFT[0] > 0:  # blocked or script-built page: read it once through Apify
                APIFY_LEFT[0] -= 1
                try: html = via_apify(site); urls = candidates(html, site, name)
                except Exception: pass
        for u in urls[:4]:
            if u.replace('OG:', '') in REJECT: continue
            try:
                if not pin and not allowed(u): continue
                f, light = save(sid, u, pinned=bool(pin))
                return sid, {'file': f, 'from': u, **({'light': True} if light else {})}, 'ok'
            except Exception: continue
        host = urllib.parse.urlparse(site).netloc
        if host:
            try:
                f, light = save(sid, f'https://www.google.com/s2/favicons?domain={host}&sz=128', favicon=True)
                return sid, {'file': f, 'from': 'site icon', **({'light': True} if light else {})}, 'ok'
            except Exception: pass
            try:
                f, light = save(sid, f'https://icons.duckduckgo.com/ip3/{host}.ico', favicon=True)
                return sid, {'file': f, 'from': 'site icon', **({'light': True} if light else {})}, 'ok'
            except Exception: pass
        return sid, None, 'no logo found'
    except Exception as e: return sid, None, str(e)[:60]
def main():
    D = json.load(open('data.json')); os.makedirs('logos', exist_ok=True)
    pins = json.load(open('scripts/logo-sources.json')) if os.path.exists('scripts/logo-sources.json') else {}
    old = json.load(open('logos/logos.json')) if os.path.exists('logos/logos.json') else {}
    relogo = os.environ.get('RELOGO') in ('1', 'yes', 'true')
    small = os.environ.get('RELOGO_SMALL') in ('1', 'yes', 'true')
    offers = D['offers'].values() if isinstance(D['offers'], dict) else D['offers']
    dealers = {o.get('storeId') for o in offers}
    jobs = []
    for sid, s in D['stores'].items():
        site = (s.get('online') or '').strip()
        if sid in pins.get('skip', []) or (not site and sid not in pins.get('logos', {})): continue
        have = sid in old and os.path.exists(old[sid]['file'])
        if have and old[sid].get('from') == 'supplied': continue  # supplied logos are never replaced
        if have and not relogo and not (small and old[sid].get('from') == 'site icon'): continue
        jobs.append((sid, site, pins.get('logos', {}).get(sid), s.get('name', ''), sid in dealers))
    jobs.sort(key=lambda j: not j[4])  # stores with live deals first
    ok = fail = 0
    with cf.ThreadPoolExecutor(12) as ex:
        for sid, res, why in ex.map(lambda j: one(*j), jobs):
            if res and not (sid in old and res.get('from') == 'site icon' and old[sid].get('from') != 'site icon'): old[sid] = res; ok += 1
            else: fail += 1
    for k, v in old.items():  # light (white) logos already saved
        if v['file'].endswith('.png') and 'light' not in v and os.path.exists(v['file']):
            try:
                if is_light(Image.open(v['file'])): v['light'] = True
            except Exception: pass
    for k in pins.get('skip', []): old.pop(k, None)
    old = {k: v for k, v in old.items() if k in D['stores'] and os.path.exists(v['file'])}
    json.dump(old, open('logos/logos.json', 'w'), indent=1)
    print(f'Logos: {ok} new, {fail} not found; {len(old)} stores have a logo.')
main()
