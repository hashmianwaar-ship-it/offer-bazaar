"""Tidies store names picked up from social handles and domains (weekly, free):
'familycashandcarrystore' → 'Family Cash And Carry Store', 'sanitaryplace.com' → 'Sanitary Place'. A split is used only when
every piece is a real word of 3+ letters (or and/the/of/n), so Urdu names like 'merokirana' just get a capital letter.
Social-only entries named by a bare Facebook ID number, with no deals, are removed: there is nothing to show for them."""
import json, re
try: import wordninja
except ImportError: wordninja = None
D = json.load(open('data.json')); S = D['stores']
deals = {o['storeId'] for o in D['offers'].values()}
SMALL = {'and', 'the', 'of', 'n', 'a', 'by'}
def tidy(n):
    base = re.sub(r'\.(com\.pk|pk|com|store|shop|online)$', '', n.strip())
    base = re.sub(r'(official|offical)$', '', base) or base
    parts = wordninja.split(base) if wordninja else [base]
    if len(parts) > 1 and all(len(w) >= 3 or w in SMALL for w in parts) and not any(w.isdigit() for w in parts):
        return ' '.join(w if w in SMALL - {'n'} and i else w.capitalize() for i, w in enumerate(parts))
    return base[:1].upper() + base[1:]
fixed = removed = 0
for k in list(S):
    s = S[k]; n = str(s.get('name', '')).strip()
    if re.fullmatch(r'\d{6,}', n) and k not in deals and not s.get('online'):
        del S[k]; removed += 1
        for i in [i for i, x in D['sources'].items() if x.get('storeId') == k]: del D['sources'][i]
        continue
    if re.fullmatch(r'[a-z][a-z0-9]{6,}(\.(pk|com|com\.pk|store|shop|online))?', n) or re.fullmatch(r'[a-z0-9-]+\.(pk|com|com\.pk)', n):
        t = tidy(n)
        if t != n: s['name'] = t; fixed += 1
json.dump(D, open('data.json', 'w'), separators=(',', ':'))
print(f'Names: {fixed} tidied, {removed} Facebook-number entries without deals removed.')
