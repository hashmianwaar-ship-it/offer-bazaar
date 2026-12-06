// Pakistan petrol and diesel prices → fuel.json. Since 2026 OGRA sets prices daily; the BOL News site shows the current
// notified rates in a "FUEL PRICE" box (date, petrol, diesel), which is read here through Apify Web Fetch every morning.
// If the box cannot be read, fuel.json is left as it is (the page then shows the last known prices with their date).
import fs from 'node:fs';
const FILE = new URL('../fuel.json', import.meta.url);
const TOKEN = process.env.APIFY_TOKEN;
const ENDPOINT = process.env.APIFY_FETCH_URL || 'https://apify--web-fetch.apify.actor/';
const SRC = 'https://www.bolnews.com/';
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

export function parseFuelBox(txt) {
  const m = /FUEL PRICE\s+(\d{2})-([A-Z]{3})-(\d{4})\s+PETROL[\s\S]{0,60}?Rs\.\s*([\d,]+(?:\.\d+)?)\s*\/\s*ltr\s+DIESEL[\s\S]{0,60}?Rs\.\s*([\d,]+(?:\.\d+)?)\s*\/\s*ltr/i.exec(String(txt));
  if (!m || !MON[m[2].toUpperCase()]) return null;
  const date = `${m[3]}-${String(MON[m[2].toUpperCase()]).padStart(2, '0')}-${m[1]}`;
  const petrol = Number(m[4].replace(/,/g, '')), hsd = Number(m[5].replace(/,/g, ''));
  if (!(petrol > 100 && petrol < 1000 && hsd > 100 && hsd < 1000)) return null; // sanity check
  return { date, petrol, hsd };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!TOKEN) { console.log('APIFY_TOKEN not set; fuel.json unchanged'); process.exit(0); }
  const F = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const q = new URLSearchParams({ url: SRC, formats: 'text', unwrap: 'true' });
  const r = await fetch(ENDPOINT + '?' + q, { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(120000) });
  const got = r.ok ? parseFuelBox(await r.text()) : null;
  if (!got) { console.log('✗ fuel box not found; fuel.json unchanged'); process.exit(0); }
  if (got.date < (F.date || '')) { console.log(`… source shows ${got.date}, older than ${F.date}; unchanged`); process.exit(0); }
  if (got.date !== F.date && (got.petrol !== F.prices.petrol || got.hsd !== F.prices.hsd)) F.prev = { petrol: F.prices.petrol, hsd: F.prices.hsd };
  F.date = got.date; F.prices = { petrol: got.petrol, hsd: got.hsd };
  F.sources = [{ name: 'OGRA press releases', url: 'https://www.ogra.org.pk/press-releases-2' }, { name: 'BOL News', url: SRC }];
  fs.writeFileSync(FILE, JSON.stringify(F, null, 1));
  console.log(`✓ fuel ${F.date}: petrol Rs ${F.prices.petrol}, diesel Rs ${F.prices.hsd}`);
}
