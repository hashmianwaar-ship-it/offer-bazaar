# Rewrites app/i18n.js for Pakistan: English + Urdu only, with the Pakistan wording from i18n_pk_en.py / i18n_pk_ur.py.
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from i18n_pk_en import EN
from i18n_pk_ur import UR
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'app', 'i18n.js')
src = open(P, encoding='utf8').read()
dump = subprocess.run(['node', '-e', src + ';process.stdout.write(JSON.stringify({STR,CAT_NAMES}))'], capture_output=True, text=True, check=True).stdout
d = json.loads(dump)
en, ur = d['STR']['en'], d['STR'].get('ur', {})
en.update(EN); ur.update(UR)
for k in list(en):
    if isinstance(en[k], str): en[k] = en[k].replace('Offer Souq', 'Offer Bazaar')
for k in list(ur):
    if isinstance(ur[k], str): ur[k] = ur[k].replace('Offer Souq', 'آفر بازار')
missing = [k for k in en if k not in ur]
cn = {'en': dict(d['CAT_NAMES']['en'], solar='Solar & energy', comp='Computers & gaming'), 'ur': dict(d['CAT_NAMES']['ur'], fuel='پیٹرول پمپ', solar='سولر اور توانائی', comp='کمپیوٹر اور گیمنگ')}
out = ('// Shopper-facing text in English and Urdu. Product names stay as printed by the store.\n'
       "const LANGS = [['en', 'English'], ['ur', 'اردو']];\nconst RTL = ['ur'];\n"
       'const STR = ' + json.dumps({'en': en, 'ur': ur}, ensure_ascii=False, indent=1) + ';\n'
       'const CAT_NAMES = ' + json.dumps(cn, ensure_ascii=False, indent=1) + ';\n')
open(P, 'w', encoding='utf8').write(out)
print('en', len(en), 'ur', len(ur), 'missing in ur:', missing)
