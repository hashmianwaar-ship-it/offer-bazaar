// Weekly: store branches and petrol stations in Pakistan's major cities from OpenStreetMap (Overpass API), written into
// data.json stores[*].branches. Petrol stations also get what is next to them (tuck shop, car wash, ATM, tyres…).
// Data © OpenStreetMap contributors, ODbL 1.0. Runs in .github/workflows/branches.yml; needs no token.
import fs from 'node:fs';
const FILE = new URL('../data.json', import.meta.url);
const D = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const UA = 'OfferBazaarBranches/1.0 (+https://github.com/hashmianwaar-ship-it)';
// south, west, north, east (Islamabad and Rawalpindi split at 33.62° N)
const CITIES = {
  Karachi: [24.75, 66.85, 25.10, 67.40], Lahore: [31.35, 74.15, 31.70, 74.50], Islamabad: [33.62, 72.85, 33.80, 73.25], Rawalpindi: [33.50, 72.95, 33.62, 73.15],
  Faisalabad: [31.30, 72.95, 31.55, 73.25], Multan: [30.10, 71.35, 30.30, 71.60], Peshawar: [33.90, 71.40, 34.10, 71.65], Quetta: [30.10, 66.90, 30.30, 67.10],
  Hyderabad: [25.30, 68.28, 25.48, 68.45], Sialkot: [32.42, 74.45, 32.56, 74.60], Gujranwala: [32.10, 74.10, 32.25, 74.27],
};
// storeId → name pattern (matched against name, name:en and brand)
const SHOPS = [['carrefour-pk', /carrefour|hyperstar/i], ['alfatah', /al[- ]?fatah/i], ['imtiaz', /\bimtiaz\b/i], ['naheed', /\bnaheed\b/i], ['metro-pk', /\bmetro\b(?! ?bus)/i],
  ['chaseup', /chase ?up/i], ['jalalsons', /jalal ?sons/i], ['greenvalley', /green ?valley/i]];
const FUEL = [['pso', /\bpso\b|pakistan state oil/i], ['shell-pk', /\bshell\b/i], ['totalparco', /total|parco/i], ['attock', /attock|\bapl\b/i], ['go-pk', /^go\b|gas ?& ?oil/i]];
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function overpass(q) {
  for (let round = 0; round < 3; round++) {
    for (const h of HOSTS) {
      try {
        const r = await fetch(h, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(200000) });
        const t = await r.text(); if (r.ok && t.trim().startsWith('{')) return JSON.parse(t);
      } catch (e) { console.log('overpass', h, String(e).slice(0, 80)); }
    }
    await sleep(30000);
  }
  return null;
}
const pos = (e) => [e.lat ?? e.center?.lat, e.lon ?? e.center?.lon];
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 111000 * Math.cos(a[0] * Math.PI / 180));
const svcOf = (t) => {
  const s = new Set(), a = t.amenity || '', sh = t.shop || '';
  if (a === 'car_wash' || t.car_wash === 'yes') s.add('Car wash');
  if (['car_repair', 'car_parts'].includes(sh) || /lube|oil change/i.test(t.name || '')) s.add('Oil change');
  if (sh === 'tyres') s.add('Tyres');
  if (['convenience', 'supermarket', 'kiosk'].includes(sh) || t.shop === 'yes') s.add('Convenience store');
  if (['cafe'].includes(a)) s.add('Café');
  if (['restaurant', 'fast_food'].includes(a)) s.add('Food');
  if (a === 'atm' || t.atm === 'yes') s.add('ATM');
  if (a === 'pharmacy') s.add('Pharmacy');
  if (a === 'charging_station') s.add('EV charging');
  if (t['fuel:cng'] === 'yes') s.add('CNG');
  if (a === 'compressed_air' || t.compressed_air === 'yes') s.add('Air');
  return s;
};
const found = {}, answered = new Set(); let okCities = 0;
for (const [city, [s, w, n, e]] of Object.entries(CITIES)) {
  const bb = `(${s},${w},${n},${e})`;
  const q = `[out:json][timeout:180];(nwr["shop"~"supermarket|department_store|wholesale|convenience|mall"]${bb};nwr["amenity"="fuel"]${bb};nwr["amenity"~"car_wash|atm|cafe|fast_food|restaurant|pharmacy|charging_station|compressed_air"]${bb};nwr["shop"~"tyres|car_repair|car_parts|convenience"]${bb};);out center tags;`;
  const j = await overpass(q);
  if (!j) { console.log(`✗ ${city}: Overpass busy, branches kept from last run`); continue; }
  okCities++; answered.add(city);
  const els = j.elements || [], extras = els.filter((x) => x.tags && x.tags.amenity !== 'fuel');
  for (const el of els) {
    const t = el.tags || {}, nm = `${t.name || ''} ${t['name:en'] || ''} ${t.brand || ''}`, p = pos(el); if (p[0] == null) continue;
    const isFuel = t.amenity === 'fuel';
    const hit = (isFuel ? FUEL : SHOPS).find(([, re]) => re.test(nm)); if (!hit) continue;
    if (!isFuel && !/supermarket|department_store|wholesale|mall|convenience/.test(t.shop || '')) continue;
    const addr = [t['addr:street'], t['addr:suburb'] || t['addr:district']].filter(Boolean).join(', ');
    const b = { id: `${el.type[0]}${el.id}`, name: (t['name:en'] || t.name || t.brand || '').slice(0, 80), emirate: city, address: addr.slice(0, 120), hours: t.opening_hours || '', phone: t.phone || t['contact:phone'] || '', lat: Math.round(p[0] * 1e5) / 1e5, lng: Math.round(p[1] * 1e5) / 1e5, osm: `${el.type}/${el.id}` };
    if (isFuel) {
      const sv = svcOf(t), shops = [];
      for (const x of extras) { const q2 = pos(x); if (q2[0] != null && dist(p, q2) < 70) { for (const v of svcOf(x.tags)) sv.add(v); if (x.tags.name && /cafe|fast_food|restaurant|convenience/.test(x.tags.amenity || x.tags.shop || '')) shops.push(x.tags.name); } }
      Object.assign(b, { services: [...sv].sort(), shops: [...new Set(shops)].slice(0, 5), h24: t.opening_hours === '24/7' });
    }
    (found[hit[0]] = found[hit[0]] || {})[city] = (found[hit[0]][city] || []).concat(b);
  }
  console.log(`✓ ${city}: ${Object.values(found).reduce((a, c) => a + (c[city] || []).length, 0)} branches`);
  await sleep(5000);
}
for (const [id, st] of Object.entries(D.stores)) {
  const byCity = found[id] || {};
  // keep a store's earlier branches only in cities whose query failed this time
  const kept = (st.branches || []).filter((b) => !answered.has(b.emirate));
  st.branches = Object.values(byCity).flat().concat(kept);
  for (const c of Object.keys(byCity)) if (!st.emirates.includes(c)) st.emirates.push(c);
}
fs.writeFileSync(FILE, JSON.stringify(D, null, 1));
console.log(`${okCities} of ${Object.keys(CITIES).length} cities read.`);
