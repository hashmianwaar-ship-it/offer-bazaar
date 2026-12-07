// Weekly: the Medical care section — hospitals, every kind of clinic, labs, pharmacies and medical shops in 11 cities.
//  • medical/med-<ISO>.json = { at, emirate, rows: [[name, kind, lat, lng, phone, open24h, area, website, hours, speciality, emergency]] }
//  • medical/chains.json    = national chains and online health services (scripts/medical-chains.json), each link checked
// Source: OpenStreetMap (Overpass API), data © OpenStreetMap contributors, ODbL 1.0. Kind comes from the map tags first,
// then from the name ("… Dental Clinic", "… Eye Hospital", "… Diagnostic Centre"). Free; no paid requests.
import fs from 'node:fs';
import { mergeMedical } from './medical-merge.mjs';
const ROOT = new URL('../', import.meta.url);
const UA = 'OfferBazaarDirectory/1.0 (+https://github.com/hashmianwaar-ship-it/offer-bazaar)';
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const CITIES = {
  Karachi: ['PK-KHI', [24.75, 66.85, 25.10, 67.40]], Lahore: ['PK-LHE', [31.35, 74.15, 31.70, 74.50]], Islamabad: ['PK-ISB', [33.62, 72.85, 33.80, 73.25]],
  Rawalpindi: ['PK-RWP', [33.50, 72.95, 33.62, 73.15]], Faisalabad: ['PK-FSD', [31.30, 72.95, 31.55, 73.25]], Multan: ['PK-MUX', [30.10, 71.35, 30.30, 71.60]],
  Peshawar: ['PK-PEW', [33.90, 71.40, 34.10, 71.65]], Quetta: ['PK-UET', [30.10, 66.90, 30.30, 67.10]], Hyderabad: ['PK-HDD', [25.30, 68.28, 25.48, 68.45]],
  Sialkot: ['PK-SKT', [32.42, 74.45, 32.56, 74.60]], Gujranwala: ['PK-GRW', [32.10, 74.10, 32.25, 74.27]],
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function overpass(q) {
  for (let round = 0; round < 3; round++) {
    for (const h of HOSTS) {
      try {
        const r = await fetch(h, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(200000) });
        const t = await r.text(); if (r.ok && t.trim().startsWith('{')) return JSON.parse(t);
      } catch (e) { console.log('overpass', h, String(e).slice(0, 80)); }
      await sleep(4000);
    }
    await sleep(30000);
  }
  return null;
}
const pos = (e) => [e.lat ?? e.center?.lat, e.lon ?? e.center?.lon];
const first = (v) => String(v || '').split(';')[0].trim();

// Speciality words, from the map's healthcare:speciality tag or the place's name → our kinds
const BY_NAME = [
  ['dental', /dent(al|ist)|orthodont|teeth|tooth/i], ['eye', /\beye\b|ophthalm|optometr|vision|retina|lasik/i],
  ['lab', /\blab(s|oratory|oratories)?\b|diagnos|patholog|collection (centre|center|point)|blood test/i], ['imaging', /radiolog|imaging|x-?ray|\bmri\b|\bct scan|ultrasound/i],
  ['women', /maternity|gyn(a)?ecolog|obstetric|women'?s|mother (and|&) child|birth/i], ['kids', /child(ren)?'?s|paediatric|pediatric|\bkids\b|neonat/i],
  ['skin', /\bskin\b|dermatolog|aesthetic|cosmetic|laser|hair transplant/i], ['physio', /physio|rehab(ilitation)?|chiropract/i],
  ['mental', /psychiatr|psycholog|mental|rehab centre|addiction|counsel/i], ['heart', /cardi(ac|o)|\bheart\b/i],
  ['kidney', /dialysis|kidney|renal|urolog|nephro/i], ['cancer', /cancer|oncolog|tumou?r/i],
  ['homeo', /homeo(path)?|herbal|hikmat|dawakhana|unani|tibb|matab|hijama/i], ['blood', /blood bank|thalass(a|e)mia|blood donation/i],
];
const SPEC = { dentist: 'dental', dental: 'dental', ophthalmology: 'eye', optometry: 'eye', gynaecology: 'women', obstetrics: 'women', paediatrics: 'kids', dermatology: 'skin', physiotherapy: 'physio', psychiatry: 'mental', cardiology: 'heart', nephrology: 'kidney', urology: 'kidney', oncology: 'cancer', radiology: 'imaging', diagnostic_radiology: 'imaging', homeopathy: 'homeo', herbalism: 'homeo', unani: 'homeo' };
function kindOf(t) {
  const name = `${t['name:en'] || ''} ${t.name || ''}`, sp = String(t['healthcare:speciality'] || '').split(/[;,]/).map((s) => s.trim());
  if (t.amenity === 'hospital' || t.healthcare === 'hospital') return ['hospital', specOf(sp, name)];
  if (t.amenity === 'pharmacy' || t.healthcare === 'pharmacy' || (t.shop === 'chemist' && /medic|pharm|chemist|drug|dawa/i.test(name))) return ['pharmacy', ''];
  if (t.shop === 'medical_supply' || t.shop === 'mobility' || t.shop === 'hearing_aids' || t.shop === 'orthopaedic') return ['supply', ''];
  if (t.shop === 'optician') return ['optician', ''];
  if (t.shop === 'herbalist' || t.healthcare === 'alternative') return ['clinic', 'homeo'];
  if (t.amenity === 'dentist' || t.healthcare === 'dentist') return ['clinic', 'dental'];
  if (t.healthcare === 'laboratory' || t.healthcare === 'sample_collection') return ['lab', ''];
  if (t.healthcare === 'blood_donation' || t.healthcare === 'blood_bank') return ['clinic', 'blood'];
  if (t.healthcare === 'physiotherapist') return ['clinic', 'physio'];
  if (t.healthcare === 'optometrist') return ['clinic', 'eye'];
  if (t.healthcare === 'psychotherapist') return ['clinic', 'mental'];
  if (t.healthcare === 'birthing_centre' || t.healthcare === 'midwife') return ['clinic', 'women'];
  if (t.healthcare === 'dialysis') return ['clinic', 'kidney'];
  if (['clinic', 'doctors'].includes(t.amenity) || ['clinic', 'doctor', 'centre', 'rehabilitation'].includes(t.healthcare)) {
    const s = specOf(sp, name); return s === 'lab' || s === 'imaging' ? ['lab', s === 'imaging' ? 'imaging' : ''] : ['clinic', s];
  }
  return ['', ''];
}
function specOf(sp, name) {
  for (const s of sp) if (SPEC[s]) return SPEC[s];
  for (const [k, re] of BY_NAME) if (re.test(name)) return k;
  return '';
}
const LABEL = { hospital: 'Hospital', clinic: 'Clinic', lab: 'Laboratory', pharmacy: 'Pharmacy', supply: 'Medical store', optician: 'Optician' };
const site = (t) => { const u = first(t.website || t['contact:website'] || t.url); return /^https?:\/\//i.test(u) ? u : u && /\.\w{2,}/.test(u) ? 'https://' + u : ''; };

fs.mkdirSync(new URL('medical/', ROOT), { recursive: true });
const total = {};
for (const [city, [iso, [s, w, n, e]]] of Object.entries(CITIES)) {
  const bb = `(${s},${w},${n},${e})`;
  const j = await overpass(`[out:json][timeout:180];(
    nwr["amenity"~"^(hospital|clinic|doctors|dentist|pharmacy)$"]${bb};
    nwr["healthcare"]${bb};
    nwr["shop"~"^(chemist|medical_supply|mobility|hearing_aids|optician|herbalist|orthopaedic)$"]${bb};
  );out center tags;`);
  if (!j) { console.log(`✗ ${city}: Overpass busy; last week's file kept`); await sleep(10000); continue; }
  const rows = [], seen = new Set();
  for (const el of j.elements || []) {
    const t = el.tags || {}, [kind, spec] = kindOf(t), p = pos(el); if (!kind || p[0] == null) continue;
    const name = (t['name:en'] || t.name || t.brand || (t.operator ? `${t.operator} ${LABEL[kind].toLowerCase()}` : '')).trim().slice(0, 90);
    if (!name) continue;  // unnamed map points are not useful in a list
    const lat = Math.round(p[0] * 1e5) / 1e5, lng = Math.round(p[1] * 1e5) / 1e5, key = name.toLowerCase() + '|' + lat.toFixed(3) + lng.toFixed(3);
    if (seen.has(key)) continue; seen.add(key);
    const area = [t['addr:suburb'] || t['addr:neighbourhood'] || '', t['addr:street'] || ''].filter(Boolean).join(', ').slice(0, 70);
    rows.push([name, kind, lat, lng, first(t.phone || t['contact:phone'] || t['contact:mobile'] || t['emergency:phone']), t.opening_hours === '24/7' ? 1 : 0, area, site(t), first(t.opening_hours).slice(0, 60), spec, t.emergency === 'yes' ? 1 : 0]);
  }
  fs.writeFileSync(new URL(`medical/osm-${iso}.json`, ROOT), JSON.stringify({ at: new Date().toISOString(), emirate: city, rows }));
  mergeMedical(iso, city);  // adds the Google Maps places, if any
  const c = {}; for (const r of rows) { const k = r[9] ? r[1] + ':' + r[9] : r[1]; c[k] = (c[k] || 0) + 1; total[r[1]] = (total[r[1]] || 0) + 1; }
  console.log(`✓ ${city}: ${rows.length} places — ${Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  await sleep(8000);
}
console.log('All cities:', JSON.stringify(total));

// National chains and online services: keep only those whose website answers
const UAB = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const chains = JSON.parse(fs.readFileSync(new URL('scripts/medical-chains.json', ROOT), 'utf8'));
const out = [];
await Promise.all(chains.map(async (c) => {
  const alt = c.url.includes('://www.') ? c.url.replace('://www.', '://') : c.url.replace('://', '://www.');
  for (const u of [c.url, alt]) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UAB, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (r.ok || [401, 403, 429, 503].includes(r.status)) { const f = new URL(r.url); out.push({ ...c, url: r.ok && !/^(us|int|usa|uk)\./.test(f.host) ? f.origin : new URL(u).origin }); return; }
    } catch {}
  }
  if (c.keep) { out.push(c); console.log('… kept (known site that blocks automated checks):', c.name); return; }
  console.log('✗ chain link not answering:', c.name, c.url);
}));
out.sort((a, b) => chains.findIndex((c) => c.name === a.name) - chains.findIndex((c) => c.name === b.name));
fs.writeFileSync(new URL('medical/chains.json', ROOT), JSON.stringify({ at: new Date().toISOString(), rows: out }));
console.log(`Chains and online services: ${out.length} of ${chains.length} links working.`);
