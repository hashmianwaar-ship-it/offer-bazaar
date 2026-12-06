// Weekly: Pakistan's local businesses and area names from OpenStreetMap (Overpass API), for 11 cities.
//  • services/services-<ISO>.json = { at, emirate, rows: [[name, cat, lat, lng, area, osm]] }  (the app's "around you" lists)
//  • areas.json = { at, ems: { City: [[name, nameUrdu, lat, lng, kind]] } }                (the area picker)
// Categories: salons, laundries, car washes, gyms, clinics, tailors, repair, vets, travel, fun, play (as in the UAE app),
// plus grocery/kiryana shops, bakeries & mithai, pharmacies and restaurants. Data © OpenStreetMap contributors, ODbL 1.0.
import fs from 'node:fs';
const ROOT = new URL('../', import.meta.url);
const UA = 'OfferBazaarDirectory/1.0 (+https://github.com/hashmianwaar-ship-it/offer-bazaar)';
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
// south, west, north, east (same boxes as branches-pk.mjs)
const CITIES = {
  Karachi: ['PK-KHI', [24.75, 66.85, 25.10, 67.40]], Lahore: ['PK-LHE', [31.35, 74.15, 31.70, 74.50]], Islamabad: ['PK-ISB', [33.62, 72.85, 33.80, 73.25]],
  Rawalpindi: ['PK-RWP', [33.50, 72.95, 33.62, 73.15]], Faisalabad: ['PK-FSD', [31.30, 72.95, 31.55, 73.25]], Multan: ['PK-MUX', [30.10, 71.35, 30.30, 71.60]],
  Peshawar: ['PK-PEW', [33.90, 71.40, 34.10, 71.65]], Quetta: ['PK-UET', [30.10, 66.90, 30.30, 67.10]], Hyderabad: ['PK-HDD', [25.30, 68.28, 25.48, 68.45]],
  Sialkot: ['PK-SKT', [32.42, 74.45, 32.56, 74.60]], Gujranwala: ['PK-GRW', [32.10, 74.10, 32.25, 74.27]],
};
const CATS = {
  grocery: ['shop=supermarket', 'shop=convenience', 'shop=general', 'shop=greengrocer', 'shop=butcher', 'shop=dairy', 'shop=frozen_food'],
  bakery: ['shop=bakery', 'shop=confectionery', 'shop=pastry'],
  chemist: ['amenity=pharmacy', 'shop=chemist', 'healthcare=pharmacy'],
  food: ['amenity=restaurant', 'amenity=fast_food', 'amenity=cafe', 'amenity=ice_cream'],
  salon: ['shop=hairdresser', 'shop=beauty', 'leisure=spa', 'amenity=spa', 'shop=massage'], laundry: ['shop=laundry', 'shop=dry_cleaning'], carwash: ['amenity=car_wash'],
  gym: ['leisure=fitness_centre', 'leisure=sports_centre'], clinic: ['amenity=clinic', 'amenity=dentist', 'amenity=doctors', 'healthcare=clinic', 'healthcare=dentist', 'healthcare=laboratory'],
  tailor: ['shop=tailor', 'craft=tailor', 'shop=fabric'], repair: ['shop=mobile_phone', 'craft=electronics_repair', 'shop=electronics_repair', 'shop=computer'],
  vet: ['amenity=veterinary', 'shop=pet'], travel: ['shop=travel_agency', 'office=travel_agent'], fun: ['tourism=theme_park', 'amenity=cinema', 'leisure=water_park'],
  play: ['leisure=amusement_arcade', 'leisure=trampoline_park', 'leisure=indoor_play', 'leisure=bowling_alley', 'leisure=escape_game'],
};
const CAP = 2500; // rows per category per city, to keep each file small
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
const catOf = (t) => { for (const [c, keys] of Object.entries(CATS)) for (const kv of keys) { const [k, v] = kv.split('='); if (t[k] === v) return c; } return ''; };
fs.mkdirSync(new URL('services/', ROOT), { recursive: true });
let AREAS = {}; try { AREAS = JSON.parse(fs.readFileSync(new URL('areas.json', ROOT), 'utf8')).ems || {}; } catch {}
// Local shops whose map entry lists a website or social page (kiryana, marts, bakeries, pharmacies) → scripts/local-shops.json
let LOCAL = []; try { LOCAL = JSON.parse(fs.readFileSync(new URL('scripts/local-shops.json', ROOT), 'utf8')); } catch {}
const LOCAL_CATS = new Set(['grocery', 'bakery', 'chemist']);
const clean = (u) => String(u || '').split(';')[0].trim();
// Emergency places for the SOS page → emergency/em-<ISO>.json = { at, emirate, rows: [[name, type, lat, lng, phone, open24h, area]] }
fs.mkdirSync(new URL('emergency/', ROOT), { recursive: true });
const EM_TYPE = (t) => t.amenity === 'hospital' || t.healthcare === 'hospital' ? 'hospital' : ['clinic', 'doctors'].includes(t.amenity) || ['clinic', 'doctor', 'centre'].includes(t.healthcare) ? 'clinic' : t.amenity === 'pharmacy' || t.healthcare === 'pharmacy' ? 'pharmacy'
  : t.amenity === 'police' ? 'police' : t.amenity === 'fire_station' ? 'fire' : t.emergency === 'ambulance_station' ? 'ambulance' : t.shop === 'tyres' ? 'tyres' : t.shop === 'car_repair' || t.craft === 'car_repair' || t.shop === 'motorcycle_repair' ? 'mechanic' : t.amenity === 'fuel' ? 'fuel' : '';
const EM_LABEL = { hospital: 'Hospital', clinic: 'Clinic', pharmacy: 'Pharmacy', police: 'Police station', fire: 'Fire station', ambulance: 'Ambulance point', tyres: 'Tyre shop', mechanic: 'Mechanic', fuel: 'Petrol pump' };
async function emergencyFor(city, iso, bb) {
  const j = await overpass(`[out:json][timeout:150];(nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|police|fire_station|fuel)$"]${bb};nwr["healthcare"~"^(hospital|clinic|pharmacy)$"]${bb};nwr["emergency"="ambulance_station"]${bb};nwr["shop"~"^(tyres|car_repair|motorcycle_repair)$"]${bb};nwr["craft"="car_repair"]${bb};);out center tags;`);
  if (!j) { console.log(`✗ ${city}: emergency places not read (Overpass busy)`); return; }
  const rows = [];
  for (const el of j.elements || []) {
    const t = el.tags || {}, ty = EM_TYPE(t), p = pos(el); if (!ty || p[0] == null) continue;
    const name = (t['name:en'] || t.name || t.brand || (t.operator ? `${t.operator} ${EM_LABEL[ty].toLowerCase()}` : EM_LABEL[ty])).trim().slice(0, 80);
    rows.push([name, ty, Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5, clean(t.phone || t['contact:phone'] || t['emergency:phone'] || ''), t.opening_hours === '24/7' || t.emergency === 'yes' ? 1 : 0, (t['addr:suburb'] || t['addr:street'] || '').slice(0, 50)]);
  }
  fs.writeFileSync(new URL(`emergency/em-${iso}.json`, ROOT), JSON.stringify({ at: new Date().toISOString(), emirate: city, rows }));
  const c = {}; for (const r of rows) c[r[1]] = (c[r[1]] || 0) + 1;
  console.log(`✓ ${city} emergency: ${Object.entries(c).map(([k, v]) => `${k} ${v}`).join(', ')}`);
}
let ok = 0;
for (const [city, [iso, [s, w, n, e]]] of Object.entries(CITIES)) {
  const bb = `(${s},${w},${n},${e})`;
  await emergencyFor(city, iso, bb);
  if (process.env.EMERGENCY_ONLY) { await sleep(5000); continue; }
  const sel = Object.values(CATS).flat().map((kv) => { const [k, v] = kv.split('='); return `nwr["${k}"="${v}"]["name"]${bb};`; }).join('');
  const j = process.env.AREAS_ONLY ? { elements: null } : await overpass(`[out:json][timeout:180];(${sel});out center tags;`);
  const wj = process.env.AREAS_ONLY ? null : await overpass(`[out:json][timeout:120];(nwr["shop"]["website"]${bb};nwr["shop"]["contact:website"]${bb};nwr["craft"]["website"]${bb};);out center tags;`);
  const pj = await overpass(`[out:json][timeout:90];(nwr["place"~"^(suburb|neighbourhood|quarter)$"]["name"]${bb};);out center tags;`);
  if (!j) { console.log(`✗ ${city}: Overpass busy; last week's file kept`); continue; }
  ok++;
  const count = {}, rows = [];
  if (j.elements) {
  LOCAL = LOCAL.filter((x) => x.city !== city);
  for (const el of j.elements || []) {
    const t = el.tags || {}, c = catOf(t), p = pos(el); if (!c || p[0] == null) continue;
    if ((count[c] = (count[c] || 0) + 1) > CAP) continue;
    const name = (t['name:en'] || t.name || '').trim().slice(0, 70); if (!name) continue;
    const web = clean(t.website || t['contact:website']), fb = clean(t['contact:facebook'] || t.facebook), ig = clean(t['contact:instagram'] || t.instagram);
    if (LOCAL_CATS.has(c) && (web || fb || ig)) LOCAL.push({ name, city, cat: c, lat: Math.round(p[0] * 1e5) / 1e5, lng: Math.round(p[1] * 1e5) / 1e5, area: t['addr:suburb'] || t['addr:street'] || '', osm: `${el.type}/${el.id}`, website: web, fb, ig, phone: clean(t.phone || t['contact:phone']), hours: t.opening_hours || '' });
    rows.push([name, c, Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5, (t['addr:suburb'] || t['addr:district'] || t['addr:neighbourhood'] || t['addr:street'] || '').slice(0, 50), el.type[0] + el.id]);
  }
  fs.writeFileSync(new URL(`services/services-${iso}.json`, ROOT), JSON.stringify({ at: new Date().toISOString(), emirate: city, rows }));
  }
  if (pj) {
    const seen = new Set(); AREAS[city] = [];
    for (const el of pj.elements || []) { const t = el.tags || {}, nm = (t['name:en'] || t.name || '').trim(), p = pos(el); if (!nm || seen.has(nm.toLowerCase()) || p[0] == null) continue; seen.add(nm.toLowerCase()); AREAS[city].push([nm, t['name:ur'] || '', Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4, t.place]); }
    AREAS[city].sort((a, b) => a[0].localeCompare(b[0]));
  }
  for (const el of (wj && wj.elements) || []) {
    const t = el.tags || {}, p2 = pos(el), web = clean(t.website || t['contact:website']); if (!web || p2[0] == null || catOf(t)) continue; // grocery/bakery/pharmacy rows are already listed
    const nm = (t['name:en'] || t.name || t.brand || '').trim(); if (!nm) continue;
    LOCAL.push({ name: nm.slice(0, 70), city, cat: 'shop', shop: t.shop || t.craft || '', lat: Math.round(p2[0] * 1e5) / 1e5, lng: Math.round(p2[1] * 1e5) / 1e5, area: t['addr:suburb'] || t['addr:street'] || '', osm: `${el.type}/${el.id}`, website: web, fb: clean(t['contact:facebook'] || t.facebook), ig: clean(t['contact:instagram'] || t.instagram), phone: clean(t.phone || t['contact:phone']), hours: t.opening_hours || '' });
  }
  console.log(`✓ ${city}: ${rows.length} places (${Object.entries(count).map(([k, v]) => `${k} ${Math.min(v, CAP)}`).join(', ')}), ${(AREAS[city] || []).length} areas`);
  // save after every city, so a timeout never loses finished cities
  fs.writeFileSync(new URL('scripts/local-shops.json', ROOT), JSON.stringify(LOCAL, null, 0));
  fs.writeFileSync(new URL('areas.json', ROOT), JSON.stringify({ at: new Date().toISOString(), ems: AREAS }));
  await sleep(8000);
}
if (process.env.EMERGENCY_ONLY) process.exit(0);
fs.writeFileSync(new URL('scripts/local-shops.json', ROOT), JSON.stringify(LOCAL, null, 0));
console.log(`${LOCAL.length} local shops list a website or social page.`);
fs.writeFileSync(new URL('areas.json', ROOT), JSON.stringify({ at: new Date().toISOString(), ems: AREAS }));
console.log(`${ok} of ${Object.keys(CITIES).length} cities read.`);
