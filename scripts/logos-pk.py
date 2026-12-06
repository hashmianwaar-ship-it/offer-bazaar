"""Store logos from each store's own website → logos/<storeId>.png|svg and logos/logos.json (read by the app).
Order of preference: the logo the site declares (JSON-LD "logo"), an <img> marked as the logo in the header, then the
largest app icon (apple-touch-icon, 120 px or more). robots.txt is respected; direct requests only (no Apify).
Stores that already have a logo are skipped unless RELOGO=1. scripts/logo-sources.json can pin a URL or skip a store."""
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
BAD = re.compile(r'footer|payment|visa|mastercard|partner|app-?store|google-?play|whatsapp|banner|slide|hero|loader|placeholder|icon-?(cart|search|user)', re.I)
def candidates(html, base):
    out = []
    for m in re.finditer(r'"logo"\s*:\s*(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"', html):
        out.append(urllib.parse.urljoin(base, m.group(1).replace('\\/', '/')))
    head = html[:max(html.lower().find('</header>'), 0) or 60000]
    for m in re.finditer(r'<img[^>]+>', head, re.I):
        tag = m.group(0)
        if not re.search(r'logo', tag, re.I) or BAD.search(tag): continue
        src = re.search(r'''(?:data-src|srcset|src)=["']([^"'\s,]+)''', tag)
        if src and not src.group(1).startswith('data:'): out.append(urllib.parse.urljoin(base, src.group(1).replace('{width}', '400')))
    icons = []
    for m in re.finditer(r'''<link[^>]+rel=["'][^"']*(apple-touch-icon|icon)[^"']*["'][^>]*>''', html, re.I):
        h = re.search(r'''href=["']([^"']+)["']''', m.group(0)); sz = re.search(r'''sizes=["'](\d+)''', m.group(0))
        size = int(sz.group(1)) if sz else (180 if 'apple' in m.group(1).lower() else 32)
        if h and size >= 120: icons.append((size, urllib.parse.urljoin(base, h.group(1))))
    return out + [u for _, u in sorted(icons, reverse=True)]
def save(sid, url):
    data, ct, _ = get(url)
    if len(data) < 200: raise Exception('image too small')
    if 'svg' in ct or url.lower().split('?')[0].endswith('.svg'):
        if b'<svg' not in data[:2000].lower(): raise Exception('not an svg')
        dst = f'logos/{sid}.svg'; open(dst, 'wb').write(data); return dst
    im = Image.open(io.BytesIO(data)); im.load(); im = im.convert('RGBA')
    if im.width < 24 or im.height < 12: raise Exception('image too small')
    bb = im.getbbox();  im = im.crop(bb) if bb else im
    im.thumbnail((320, 160)); dst = f'logos/{sid}.png'; im.save(dst, optimize=True); return dst
def one(sid, site, pin):
    if time.time() > DEADLINE: return sid, None, 'time budget used'
    try:
        urls = [pin] if pin else []
        if not urls:
            if not allowed(site): return sid, None, 'robots.txt'
            body, _, final = get(site); urls = candidates(body.decode('utf-8', 'replace'), final)
        for u in urls[:4]:
            try:
                if not allowed(u): continue
                return sid, {'file': save(sid, u), 'from': u}, 'ok'
            except Exception: continue
        return sid, None, 'no logo found'
    except Exception as e: return sid, None, str(e)[:60]
def main():
    D = json.load(open('data.json')); os.makedirs('logos', exist_ok=True)
    pins = json.load(open('scripts/logo-sources.json')) if os.path.exists('scripts/logo-sources.json') else {}
    old = json.load(open('logos/logos.json')) if os.path.exists('logos/logos.json') else {}
    relogo = os.environ.get('RELOGO') in ('1', 'yes', 'true')
    jobs = []
    for sid, s in D['stores'].items():
        site = (s.get('online') or '').strip()
        if sid in pins.get('skip', []) or (not site and sid not in pins.get('logos', {})): continue
        if sid in old and os.path.exists(old[sid]['file']) and not relogo: continue
        jobs.append((sid, site, pins.get('logos', {}).get(sid)))
    ok = fail = 0
    with cf.ThreadPoolExecutor(12) as ex:
        for sid, res, why in ex.map(lambda j: one(*j), jobs):
            if res: old[sid] = res; ok += 1
            else: fail += 1
    for k in pins.get('skip', []): old.pop(k, None)
    old = {k: v for k, v in old.items() if k in D['stores'] and os.path.exists(v['file'])}
    json.dump(old, open('logos/logos.json', 'w'), indent=1)
    print(f'Logos: {ok} new, {fail} not found; {len(old)} stores have a logo.')
main()
