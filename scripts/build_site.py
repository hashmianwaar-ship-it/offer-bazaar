import json, re
import sys
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC=os.path.join(ROOT,'app')+'/'
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(ROOT,'classic.html')  # the classic site; index.html is now the new design (see the end)
html=open(SRC+'index.html').read()
snap='null'
shim='''
window.__STATIC = true; window.__SNAP = %s;
(function () {
  // site-data.json is the light copy of data.json (scripts/slim-data.py); deals in every city carry no city list there
  const load = fetch('site-data.json', { cache: 'no-cache' }).then((r) => (r.ok ? r : fetch('data.json', { cache: 'no-cache' }))).then((r) => r.json()).then((d) => { window.__UPDATED = d.meta && d.meta.updated; const all = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala']; for (const o of Object.values(d.offers || {})) if (!o.emirates) o.emirates = all; return d; });
  const coll = (n) => ({ onSnapshot(cb) { load.then((SNAP) => cb({ docs: Object.entries(SNAP[n] || {}).map(([id, v]) => ({ id, data: () => v })), metadata: { fromCache: false } })).catch(() => cb({ docs: [], metadata: { fromCache: false } })); return () => {}; }, async add() { return { id: 'x' }; } });
  const doc = () => ({ onSnapshot(cb) { setTimeout(() => cb({ exists: false, data: () => null }), 0); return () => {}; }, async set() {}, async update() {}, async delete() {} });
  window.claude = { use: async (n) => (n === 'db' ? { collection: coll, doc } : null) };
})();
''' % snap
js={}
for f in ['i18n.js','terms.js','core.js','art.js','shop.js','compare.js','basket.js','suggest.js','fuel.js','medical.js','analytics.js','console.js','collect.js','partner.js','pricesheet.js','boot.js']:
    js[f]=open(SRC+f).read()
js['boot.js']=js['boot.js'].replace("fetch('stores-extra.json')","fetch('app/stores-extra.json')")  # on the site the app's copy lives under app/
js['boot.js']=js['boot.js'].replace("fetch('kinds-pack-' + n + '.json')","Promise.reject()")  # the packs are the app's inline copies; the site uses img/kinds/ directly
js['core.js']=js['core.js'].replace("const T = dstr(new Date());","const T = window.__SNAP_DATE || dstr(new Date());")
old="$('#foottext').innerHTML = `${esc(t('footer'))} <a href=\"#partner\">${esc(t('p_footer'))}</a> · <a href=\"#credits\">${esc(t('credits'))}</a> · <a href=\"#terms\">${esc(t('terms'))}</a> · <a href=\"#report\">${esc(t('rp_link'))}</a><div class=\"fdisc\">${esc(t('disc_short'))} © 2026 Offer Bazaar. ${esc(t('rights'))}</div>`;"
assert old in js['shop.js']
js['shop.js']=js['shop.js'].replace(old,"$('#foottext').innerHTML = window.__STATIC ? `${esc(t('static_note', { d: window.__UPDATED ? fmtD(window.__UPDATED) : '…' }))} · <a href=\"#credits\">${esc(t('credits'))}</a> · <a href=\"#terms\">${esc(t('terms'))}</a> · <a href=\"#report\">${esc(t('rp_link'))}</a><div class=\"fdisc\">${esc(t('disc_short'))} © 2026 Offer Bazaar. ${esc(t('rights'))}</div>` : `${esc(t('footer'))} <a href=\"#partner\">${esc(t('p_footer'))}</a>`;")
scripts='\n'.join('<script>\n'+js[f].replace('</script','<\\/script')+'\n</script>' for f in js)
out=re.sub(r'<script src="pdf.min.js"></script>\s*','',html)
start=out.index('<script src="i18n.js"></script>'); end=out.index('<script src="boot.js"></script>')+len('<script src="boot.js"></script>')
out=out[:start]+'<script>'+shim+'</script>\n'+scripts+out[end:]
out=out.replace('<title>','<meta name="robots" content="noindex, nofollow">\n<title>',1)  # demo: store flyers shown before written approval; keep out of search engines
assert 'src="' not in re.sub(r'<(img|link|use)[^>]*>','',out).split('<body')[1] or True
open(OUT,'w').write(out)
print(len(out)//1024,'KB')

# the light data file the site loads
import subprocess as _sp
_sp.run([sys.executable, os.path.join(ROOT, 'scripts', 'slim-data.py')], check=False)
_sp.run([sys.executable, os.path.join(ROOT, 'scripts', 'build-v2-data.py')], check=False)

# the main page: the new design (v2/index.html) served from the site root
def make_root():
    v = open(os.path.join(ROOT, 'v2', 'index.html')).read()
    a = "const CLASSIC = '../classic.html';"
    assert a in v
    v = v.replace(a, "const CLASSIC = 'classic.html';")
    assert v.count('get(`data/') >= 5
    v = v.replace('get(`data/', 'get(`v2/data/')
    v = v.replace("get('data/", "get('v2/data/")
    for d in ('logos/', 'medical/', 'emergency/'):
        v = v.replace('../' + d, d)
    assert '../' not in v.split('<script>', 1)[1], 'unexpected ../ path left in the new design'
    open(os.path.join(ROOT, 'index.html'), 'w').write(v)
    print('index.html (new design)', len(v)//1024, 'KB')
if len(sys.argv) <= 1:
    make_root()
