# One-time conversion of the Offer Souq (UAE) app source into Offer Bazaar (Pakistan).
# Run from the repo root: python3 scripts/localize_pk.py. It edits app/*.js and app/index.html in place
# and fails loudly if an expected piece of the source is not found.
import os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'app')
files = {f: open(os.path.join(A, f), encoding='utf8').read() for f in os.listdir(A) if f.endswith('.js') and not f.startswith('pdf') or f == 'index.html'}

def rep(f, old, new, count=None, regex=False):
    s = files[f]
    n = len(re.findall(old, s)) if regex else s.count(old)
    if n == 0: sys.exit(f'not found in {f}: {old[:80]}')
    if count is not None and n != count: sys.exit(f'{f}: expected {count} of {old[:60]}, found {n}')
    files[f] = re.sub(old, new, s) if regex else s.replace(old, new)

CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala']

# --- every file: brand, currency, locale ---
for f in list(files):
    if f in ('i18n.js', 'terms.js'): continue
    s = files[f]
    s = s.replace('Offer Souq', 'Offer Bazaar')
    s = s.replace('<small>AED</small>', '<small>Rs</small>').replace('<small>AED </small>', '<small>Rs </small>')
    s = re.sub(r"(?<![A-Za-z])AED (?=\$\{|')", 'Rs ', s)          # `AED ${…}` and 'AED ' + …
    s = s.replace("'AED ' +", "'Rs ' +").replace("p: 'AED ' + money", "p: 'Rs ' + money").replace("' · AED ' +", "' · Rs ' +")
    s = s.replace('Now (AED)', 'Now (Rs)').replace('minimum AED ', 'minimum Rs ')
    s = s.replace("'en-AE'", "'en-PK'").replace("'ar-AE'", "'ur-PK'").replace("LANG === 'ar'", "LANG === 'ur'")
    files[f] = s

# --- core.js: cities, campaigns ---
rep('core.js', "const EM = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];",
    '// Cities covered (offers, flyers and branches carry a list of these in their "emirates" field, kept from the UAE app).\nconst EM = ' + repr(CITIES).replace('"', "'") + ';', 1)
rep('core.js', "const CAMPAIGNS = { ramadan: 'Ramadan', eid: 'Eid', 'national-day': 'National Day', dsf: 'Dubai Shopping Festival', 'white-friday': 'White Friday', 'back-to-school': 'Back to school', summer: 'Summer sale', 'new-year': 'New Year' };",
    "const CAMPAIGNS = { ramadan: 'Ramazan', eid: 'Eid', 'independence-day': 'Independence Day', 'white-friday': 'White Friday', '11-11': '11.11 sale', '12-12': '12.12 sale', 'back-to-school': 'Back to school', winter: 'Winter sale', summer: 'Summer sale', 'new-year': 'New Year' };", 1)
rep('core.js', "LANG === 'en' || LANG === 'fil' ? 'en-GB' : LANG", "LANG === 'ur' ? 'ur-PK' : 'en-GB'")

# --- shop.js: "all cities" checks and nearby cities for service listings ---
rep('shop.js', "(o.emirates || []).length >= 7", "(o.emirates || []).length >= EM.length")
rep('shop.js', "const em = best ? best.em : 'Dubai'; const nb = { Dubai: ['Sharjah'], Sharjah: ['Dubai', 'Ajman'], Ajman: ['Sharjah', 'Umm Al Quwain'], 'Umm Al Quwain': ['Ajman', 'Ras Al Khaimah'] };",
    "const em = best ? best.em : 'Karachi'; const nb = { Islamabad: ['Rawalpindi'], Rawalpindi: ['Islamabad'], Lahore: ['Gujranwala'], Gujranwala: ['Lahore', 'Sialkot'], Sialkot: ['Gujranwala'], Karachi: ['Hyderabad'], Hyderabad: ['Karachi'] };", 1)
rep('shop.js', "t('hero').replace(/UAE|الإمارات/, S.pf.em)", "t('hero').replace(/Pakistan|پاکستان/, S.pf.em)", 1)

# --- console.js: default branch city ---
rep('console.js', "emirate: 'Dubai', address", "emirate: 'Karachi', address", 1)
rep('console.js', 'Branch name, e.g. Al Barsha', 'Branch name, e.g. Gulberg')

# --- price parsing: rupees instead of dirhams ---
rep('pricesheet.js', r"aed|dhs?|د\.إ", r"pkr|rs\.?|روپے")
rep('suggest.js', "'aed',", "'rs', 'pkr',")
rep('collect.js', r"(?:AED\s*)?", r"(?:(?:AED|PKR|Rs\.?)\s*)?")

# --- compare.js: Urdu staple names and Pakistani staples ---
UR = {"'أرز'": "'چاول'", "'زيت طبخ'": "'کوکنگ آئل'", "'سكر'": "'چینی'", "'حليب'": "'دودھ'", "'بيض'": "'انڈے'", "'دجاج'": "'چکن'", "'طحين'": "'آٹا'", "'شاي'": "'چائے'",
      "'قهوة'": "'کافی'", "'مياه شرب'": "'پینے کا پانی'", "'تمور'": "'کھجور'", "'منظف غسيل'": "'واشنگ پاؤڈر'", "'حفاضات'": "'ڈائپر'", "'مناديل'": "'ٹشو'"}
for a, b in UR.items(): rep('compare.js', a, b, 1)
rep('compare.js', "  ['sugar', 'Sugar',",
    "  ['ghee', 'Ghee & banaspati', 'گھی', /\\b(ghee|banaspati)\\b/, /rice|biscuit|cookie|halwa|karahi|nimko|soap/],\n"
    "  ['daal', 'Daal & pulses', 'دال', /\\b(daal|dal|lentils?|chana|moong|masoor|mash|chickpeas)\\b/, /chips|nimko|snack|soup|mix|namkeen|chaat/],\n"
    "  ['sugar', 'Sugar',", 1)

# --- index.html: name, colours (Pakistan green masthead), Urdu font fallback, logo ---
rep('index.html', 'family=Readex+Pro:wght@300..700&display=swap', 'family=Readex+Pro:wght@300..700&family=Noto+Naskh+Arabic:wght@400..700&display=swap', 1)
rep('index.html', 'font:15px/1.55 "Readex Pro",system-ui,sans-serif', 'font:15px/1.55 "Readex Pro","Noto Naskh Arabic",system-ui,sans-serif', 1)
rep('index.html', '--red:#d7141a;--redt:light-dark(#b30f14,#ff5a5f)', '--red:#0b6b3a;--redt:light-dark(#08592f,#4fd18b)', 1)
rep('index.html', '<circle cx="11" cy="20" r="3" fill="#d7141a"/>', '<circle cx="11" cy="20" r="3" fill="#0b6b3a"/>', 1)
files['index.html'] = files['index.html'].replace('#d7141a', '#0b6b3a').replace('flyer red', 'bazaar green')

for f, s in files.items(): open(os.path.join(A, f), 'w', encoding='utf8').write(s)
left = {f: len(re.findall(r'\bAED\b|Dubai|Abu Dhabi|Sharjah|United Arab Emirates', s)) for f, s in files.items() if f not in ('i18n.js', 'terms.js')}
print('done; remaining UAE words per file:', {k: v for k, v in left.items() if v})
