// Bank card discounts for Pakistan → card-offers.json (read by the app as card offers).
// 1. HabibMetro publishes its debit card discounts per city as plain text pages; these are read daily through Apify Web Fetch.
// 2. Other banks (Bank AL Habib, Meezan, HBL, Alfalah, UBL…) mostly publish PDFs or app-only lists; add their offers by hand
//    to scripts/card-offers-manual.tsv (one row per venue, with the bank's own offer page as the source).
// Offers past their end date are dropped. Runs in .github/workflows/refresh.yml; needs APIFY_TOKEN for step 1.
import fs from 'node:fs';
import { parseHabibMetro, robotsRules, robotsAllows } from './parsers.mjs';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('card-offers.json', ROOT);
const TOKEN = process.env.APIFY_TOKEN;
const ENDPOINT = process.env.APIFY_FETCH_URL || 'https://apify--web-fetch.apify.actor/';
const pad = (n) => String(n).padStart(2, '0');
const now = new Date(Date.now() + 5 * 3600e3);
const T = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala'];

const BANKS = {
  habibmetro: { name: 'HabibMetro', url: 'https://www.habibmetro.com/offers/' },
  bahl: { name: 'Bank AL Habib', url: 'https://www.bankalhabib.com/' },
  hbl: { name: 'HBL', url: 'https://www.hbl.com/personal/cards/hbl-deals-and-discounts' },
  meezan: { name: 'Meezan Bank', url: 'https://www.meezanbank.com/' },
  alfalah: { name: 'Bank Alfalah', url: 'https://www.bankalfalah.com/' },
  ubl: { name: 'UBL', url: 'https://www.ubldigital.com/' },
  mcb: { name: 'MCB', url: 'https://www.mcb.com.pk/' },
};
const HM_PAGES = [
  ['Karachi', 'https://www.habibmetro.com/offer-city/karachi/'],
  ['Lahore', 'https://www.habibmetro.com/offer-city/lahore/'],
  ['Islamabad|Rawalpindi', 'https://www.habibmetro.com/offer-city/islamabad/rawalpindi/'],
];
// Venue type from its name (restaurants are by far the most common card discount in Pakistan).
const kindOf = (n) => (/salon|spa\b|beauty|parlou?r/i.test(n) ? 'salon' : /gym|fitness/i.test(n) ? 'gym' : /clinic|hospital|dental|lab\b/i.test(n) ? 'clinic' : /optic|eyewear/i.test(n) ? 'optical' : /hotel|resort/i.test(n) ? 'hotel' : /cinema|cinepax|nueplex|fun|play/i.test(n) ? 'fun' : /mart|store|outlet|fashion|apparel|shoes/i.test(n) ? 'shop' : 'food');

async function fetchText(url) {
  const q = new URLSearchParams({ url, formats: 'text', unwrap: 'true' });
  const r = await fetch(ENDPOINT + '?' + q, { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

const prev = (() => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return { stores: {}, flyers: {}, offers: {} }; } })();
const J = { note: "Bank card discounts read from each bank's own offer pages. Pay with that bank's card; the bank's terms apply.", banks: {}, stores: {}, flyers: {}, offers: {} };
const add = (bankId, venue, city, o) => {
  const B = BANKS[bankId]; J.banks[bankId] = B;
  const sid = 'card-' + slug(venue);
  const st = J.stores[sid] || (J.stores[sid] = { name: venue, type: kindOf(venue), cat: kindOf(venue), emirates: [], branches: [], online: '', perm: 'not-asked', cardOffer: B.name });
  const cities = city === 'All' ? CITIES.slice() : city.split('|');
  for (const c of cities) if (!st.emirates.includes(c)) st.emirates.push(c);
  const fid = 'card-' + bankId;
  J.flyers[fid] = { storeId: sid, storeName: B.name, title: B.name + ' card offers', sourceUrl: B.url, status: 'published', start: T, end: addDays(T, 365), emirates: CITIES.slice(), pages: [], count: 0, card: true };
  const id = `card-${bankId}-${slug(venue)}-${slug(city)}`;
  J.offers[id] = Object.assign({ flyerId: fid, storeId: sid, cat: 'food', was: null, now: null, start: T, emirates: cities, card: B.name, bank: bankId, auto: true, svc: kindOf(venue) }, o);
};

// 1. HabibMetro, read live
const runs = [];
if (TOKEN) {
  const robots = robotsRules(await fetchText('https://www.habibmetro.com/robots.txt').catch(() => ''));
  for (const [city, url] of HM_PAGES) {
    try {
      if (!robotsAllows(robots, new URL(url).pathname)) throw new Error('robots.txt does not allow this page');
      const rows = parseHabibMetro(await fetchText(url));
      if (!rows.length) throw new Error('no offers found (layout may have changed)');
      for (const r of rows) {
        const best = r.tiers[0];
        add('habibmetro', r.venue, city, {
          title: `${best.pct}% off with HabibMetro ${best.card} cards`,
          promo: `${best.pct}% OFF · HabibMetro card`,
          unit: r.tiers.map((x) => `${x.card} cards: ${x.pct}% off ${x.rest}`.replace(/\s+/g, ' ').trim()).join('; '),
          end: addDays(T, 7), url,
        });
      }
      runs.push(`✓ HabibMetro ${city}: ${rows.length} venues`);
    } catch (e) {
      runs.push(`✗ HabibMetro ${city}: ${e.message}`);
      for (const [k, o] of Object.entries(prev.offers || {})) if (o.bank === 'habibmetro' && (o.emirates || [])[0] === city.split('|')[0] && o.end >= T) { add('habibmetro', prev.stores[o.storeId]?.name || o.storeId, city, o); }
    }
  }
} else runs.push('… APIFY_TOKEN not set: HabibMetro pages skipped, last offers kept');

// 2. Hand-maintained rows: bank<TAB>venue<TAB>city (or All)<TAB>discount %<TAB>cap (Rs)<TAB>conditions<TAB>valid until (YYYY-MM-DD)<TAB>source URL
const tsv = new URL('card-offers-manual.tsv', import.meta.url);
let manual = 0;
for (const line of fs.readFileSync(tsv, 'utf8').split('\n').slice(1)) {
  const [bank, venue, city, pct, cap, cond, until, url] = line.split('\t').map((x) => (x || '').trim());
  if (!bank || !BANKS[bank] || !venue || !(Number(pct) > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || until < T) continue;
  add(bank, venue, city || 'All', {
    title: `${pct}% off with ${BANKS[bank].name} cards`,
    promo: `${pct}% OFF · ${BANKS[bank].name} card`,
    unit: [cap ? `Up to Rs ${Number(cap).toLocaleString('en-PK')} off` : '', cond].filter(Boolean).join('; '),
    end: until, url: url || BANKS[bank].url,
  });
  manual++;
}
runs.push(`✓ manual list: ${manual} offers`);
for (const f of Object.values(J.flyers)) f.count = Object.values(J.offers).filter((o) => J.flyers[o.flyerId] === f).length;
fs.writeFileSync(OUT, JSON.stringify(J, null, 1));
console.log(runs.join('\n') + `\n${Object.keys(J.offers).length} card offers from ${Object.keys(J.banks).length} banks.`);
