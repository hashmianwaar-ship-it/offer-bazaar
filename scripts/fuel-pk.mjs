// Pakistan petrol and diesel prices → fuel.json, from OGRA's own press releases. Since 2026 OGRA notifies prices daily;
// each release is a PDF ("Petrol (MS) 311.00 313.00 2.00" under "Existing (4-Dec-26)  New (5-Dec-26)"). The press release
// page lists the newest first, so the first few PDFs are read through Apify Web Fetch (which turns a PDF into text) and the
// newest fuel release wins. If none can be read, fuel.json is left as it is and the page shows the last prices with their date.
import fs from 'node:fs';
const FILE = new URL('../fuel.json', import.meta.url);
const TOKEN = process.env.APIFY_TOKEN;
const ENDPOINT = process.env.APIFY_FETCH_URL || 'https://apify--web-fetch.apify.actor/';
const LIST = 'https://www.ogra.org.pk/press-releases-2';
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

export function parseRelease(txt) {
  const s = String(txt);
  const d = /New\s*\((\d{1,2})-([A-Za-z]{3})-(\d{2})\)/.exec(s);
  const p = /Petrol\s*\(MS\)\s+([\d,.]+)\s+([\d,.]+)/i.exec(s), h = /Diesel\s*\(HSD\)\s+([\d,.]+)\s+([\d,.]+)/i.exec(s);
  if (!d || !p || !h || !MON[d[2].toUpperCase()]) return null;
  const n = (x) => Number(x.replace(/,/g, ''));
  const r = { date: `20${d[3]}-${String(MON[d[2].toUpperCase()]).padStart(2, '0')}-${d[1].padStart(2, '0')}`, prev: { petrol: n(p[1]), hsd: n(h[1]) }, prices: { petrol: n(p[2]), hsd: n(h[2]) } };
  return r.prices.petrol > 100 && r.prices.petrol < 1000 && r.prices.hsd > 100 && r.prices.hsd < 1000 ? r : null; // sanity check
}
async function get(url, format) {
  const q = new URLSearchParams({ url, formats: format, unwrap: 'true' });
  const r = await fetch(ENDPOINT + '?' + q, { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r.text();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!TOKEN) { console.log('APIFY_TOKEN not set; fuel.json unchanged'); process.exit(0); }
  const F = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const links = [...new Set((await get(LIST, 'links')).split('\n').map((x) => x.trim()).filter((x) => /ogra\.org\.pk\/download\/\d+\?lang=en$/.test(x)))].slice(0, 4);
  let best = null, url = '';
  for (const l of links) { try { const r = parseRelease(await get(l, 'markdown')); if (r && (!best || r.date > best.date)) { best = r; url = l; } } catch {} }
  if (!best) { console.log('✗ no fuel price release found in the newest OGRA press releases; fuel.json unchanged'); process.exit(0); }
  if (best.date < (F.date || '')) { console.log(`… newest release is for ${best.date}, older than ${F.date}; unchanged`); process.exit(0); }
  Object.assign(F, best, { sources: [{ name: `OGRA press release for ${best.date}`, url }, { name: 'All OGRA press releases', url: LIST }] });
  fs.writeFileSync(FILE, JSON.stringify(F, null, 1));
  console.log(`✓ fuel ${F.date}: petrol Rs ${F.prices.petrol}, diesel Rs ${F.prices.hsd}`);
}
