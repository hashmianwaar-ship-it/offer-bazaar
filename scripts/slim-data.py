"""site-data.json: the lighter copy of data.json that the public site loads (data.json stays the full working file).
  • only deals that can still show: not ended (an online shop's deal runs to its source's end date, as the app does),
    from a published flyer of a visible store
  • empty fields are left out, and the city list when a deal is in all 11 cities (the site fills it back in)
  • fields only the collectors use are left out (source settings, check dates, internal flags)
Run after anything that changes data.json: python3 scripts/slim-data.py"""
import json, os, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = json.load(open(os.path.join(ROOT, 'data.json')))
today = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=5)).strftime('%Y-%m-%d')
ALL = {'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala'}
STORE_DROP = {'siteChecked', 'perm', 'linkOk', 'platform', 'nameFixed', 'checkV', 'linkBad', 'linkMoved', 'deadOnline', 'channels', 'embedChecked'}
OFFER_DROP = {'createdAt'}
import re
def small(u):  # Shopify and WordPress images: ask the CDN for a 480 px copy instead of the full-size original
    if 'cdn.shopify.com/' in u or '/cdn/shop/' in u: return re.sub(r'\?.*$', '', u) + '?width=480'
    if 'i0.wp.com/' in u or 'i1.wp.com/' in u or 'i2.wp.com/' in u: return re.sub(r'\?.*$', '', u) + '?w=480'
    return u
def lean(d, drop):
    return {k: v for k, v in d.items() if k not in drop and v not in ('', None, False, [], {})}
stores = {k: lean(s, STORE_DROP) for k, s in D['stores'].items()}
flyers = D.get('flyers') or {}
offers = {}
for k, o in D['offers'].items():
    st, f = D['stores'].get(o.get('storeId')), flyers.get(o.get('flyerId'))
    if not st or st.get('hidden') or not f or f.get('status') != 'published': continue
    end = o.get('end') or ''
    if o.get('auto') and not o.get('gone') and f.get('auto') and (f.get('end') or '') > end: end = f['end']
    if end and end < today: continue
    x = lean(o, OFFER_DROP)
    if set(o.get('emirates') or []) >= ALL: x.pop('emirates', None)
    if x.get('img'): x['img'] = small(x['img'])
    offers[k] = x
out = {'stores': stores, 'flyers': flyers, 'offers': offers, 'coupons': D.get('coupons') or {}, 'events': D.get('events') or {}, 'meta': {'updated': (D.get('meta') or {}).get('updated')}}
raw = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
open(os.path.join(ROOT, 'site-data.json'), 'w').write(raw)
print(f'site-data.json: {len(offers)} of {len(D["offers"])} deals, {len(raw) / 1e6:.1f} MB (data.json {os.path.getsize(os.path.join(ROOT, "data.json")) / 1e6:.1f} MB)')
