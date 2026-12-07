// Weekly clean-up of stores and deals (free, no web requests). Run after the store checks: node scripts/quality-pk.mjs
//  1. Stores that are the same shop (same website) are merged into one: deals, sources, branches and social links move over.
//  2. Every deal's category is worked out again from its title, with the shop's own category for unrecognised items.
//  3. A shop whose deals are clearly mostly another category (60%+ of 5 or more recognised deals) gets that category;
//     supermarkets, hypermarkets and department stores keep theirs.
//  4. Deals that look like price errors (more than 85% off) and repeated deals (same shop, title and price) are removed.
// A summary goes to D.meta.quality and the log.
import fs from 'node:fs';
import { catFor, TYPE_OF_CAT } from './parsers.mjs';
const D = JSON.parse(fs.readFileSync('data.json', 'utf8'));
const L = fs.existsSync('logos/logos.json') ? JSON.parse(fs.readFileSync('logos/logos.json', 'utf8')) : {};
const S = D.stores, O = D.offers, SRC = D.sources;
const host = (u) => { try { return new URL(u).host.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const q = { merged: [], recatStores: [], recatDeals: 0, priceErrors: 0, repeats: 0 };
const offersOf = new Map(); for (const [id, o] of Object.entries(O)) (offersOf.get(o.storeId) || offersOf.set(o.storeId, []).get(o.storeId)).push(id);
const n = (id) => (offersOf.get(id) || []).length;

// 1. same website → one store
const byHost = new Map();
for (const [id, s] of Object.entries(S)) { const h = host(s.online); if (h && !/^svc-/.test(id)) (byHost.get(h) || byHost.set(h, []).get(h)).push(id); }
const rank = (id) => [n(id), Object.values(SRC).some((x) => x.storeId === id) ? 1 : 0, id.startsWith('local-') ? 0 : 1, -id.length];
const better = (a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
for (const ids of byHost.values()) {
  if (ids.length < 2) continue;
  const keep = ids.reduce((a, b) => (better(b, a) ? b : a)), k = S[keep];
  for (const id of ids) {
    if (id === keep) continue; const d = S[id];
    k.branches = [...(k.branches || []), ...(d.branches || []).filter((b) => !(k.branches || []).some((x) => x.lat === b.lat && x.lng === b.lng))];
    k.social = { ...(d.social || {}), ...(k.social || {}) }; k.contact = { ...(d.contact || {}), ...(k.contact || {}) };
    k.emirates = [...new Set([...(k.emirates || []), ...(d.emirates || [])])];
    for (const oid of offersOf.get(id) || []) O[oid].storeId = keep;
    for (const src of Object.values(SRC)) if (src.storeId === id) src.storeId = keep;
    for (const f of Object.values(D.flyers || {})) if (f.storeId === id) f.storeId = keep;
    if (!L[keep] && L[id]) L[keep] = L[id]; delete L[id];
    q.merged.push(`${d.name} (${id}) → ${k.name} (${keep})`); delete S[id];
  }
}

// 2–3. categories
const PROTECT = new Set(['super', 'hyper', 'wholesale', 'fuel']);
// Which moves are trusted: shops filed under a broad category can move anywhere except fresh/drinks; specialist shops
// (pets, sports, stationery, eyewear, fashion) keep their category except these known slips.
const GENERIC = new Set(['groc', 'home', 'house', 'appl', 'elec', 'mobile']);
const OK_MOVE = new Set(['beau>health', 'baby>kids', 'kids>baby', 'fash>kids', 'elec>health', 'appl>elec', 'elec>appl', 'elec>solar', 'elec>comp', 'elec>mobile', 'appl>solar']);
const canMove = (from, to) => OK_MOVE.has(from + '>' + to) || (GENERIC.has(from) && !['fresh', 'bev'].includes(to) && !(from === 'groc' && ['house', 'home'].includes(to)));
const srcCat = (o) => (SRC[o.flyerId] || {}).cat || 'mixed';
const ids = new Map(); for (const [id, o] of Object.entries(O)) (ids.get(o.storeId) || ids.set(o.storeId, []).get(o.storeId)).push(id);
for (const [sid, list] of ids) {
  const s = S[sid]; if (!s || /^svc-/.test(sid) || s.cardOffer || PROTECT.has(s.type) || s.cat === 'mixed') continue;
  const rec = list.map((id) => catFor(O[id].title, srcCat(O[id]) === 'mixed' ? 'mixed' : srcCat(O[id]), '')).filter(Boolean);
  if (rec.length < 5) continue;
  const top = Object.entries(rec.reduce((m, c) => (m[c] = (m[c] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1])[0];
  if (top[0] !== s.cat && top[1] / rec.length >= 0.6 && canMove(s.cat, top[0])) { q.recatStores.push(`${s.name}: ${s.cat} → ${top[0]} (${top[1]} of ${rec.length} deals)`); s.cat = top[0]; if (TYPE_OF_CAT[top[0]]) s.type = TYPE_OF_CAT[top[0]]; }
}
for (const o of Object.values(O)) {
  const s = S[o.storeId]; if (!s || o.card || /^svc-/.test(o.storeId)) continue;
  const c = catFor(o.title, srcCat(o), s.cat); if (c && c !== o.cat) { o.cat = c; q.recatDeals++; }
}

// 4. price errors and repeats
const seen = new Set();
for (const [id, o] of Object.entries(O)) {
  if (o.was > 0 && o.now > 0 && (o.was - o.now) / o.was > 0.85) { delete O[id]; q.priceErrors++; continue; }
  const key = `${o.storeId}|${String(o.title).toLowerCase().trim()}|${o.now}`;
  if (seen.has(key)) { delete O[id]; q.repeats++; continue; } seen.add(key);
}
D.meta = D.meta || {}; D.meta.quality = { date: new Date().toISOString().slice(0, 10), merged: q.merged.length, recatStores: q.recatStores.length, recatDeals: q.recatDeals, priceErrors: q.priceErrors, repeats: q.repeats };
fs.writeFileSync('data.json', JSON.stringify(D)); fs.writeFileSync('logos/logos.json', JSON.stringify(L, null, 1));
console.log(`Quality: ${q.merged.length} duplicate stores merged, ${q.recatStores.length} stores re-categorised, ${q.recatDeals} deals re-categorised, ${q.priceErrors} price errors and ${q.repeats} repeated deals removed.`);
console.log(q.merged.join('\n')); console.log(q.recatStores.join('\n'));
