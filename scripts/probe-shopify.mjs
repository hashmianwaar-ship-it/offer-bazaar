// Manual helper: checks which candidate stores (scripts/shopify-candidates.json) answer Shopify's public /products.json,
// and how many of their newest products show a reduced price. Prints one JSON line per store; robots.txt is respected.
// Run from Actions → Probe stores. Needs APIFY_TOKEN.
import fs from 'node:fs';
import { robotsRules, robotsAllows } from './parsers.mjs';
const TOKEN = process.env.APIFY_TOKEN, ENDPOINT = 'https://apify--web-fetch.apify.actor/';
const C = JSON.parse(fs.readFileSync(new URL('./shopify-candidates.json', import.meta.url), 'utf8'));
async function get(url) {
  const q = new URLSearchParams({ url, formats: 'text', unwrap: 'true' });
  const r = await fetch(ENDPOINT + '?' + q, { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(90000) });
  return { status: r.status, text: await r.text() };
}
const out = [];
const queue = Object.entries(C);
await Promise.all(Array.from({ length: 5 }, async () => {
  while (queue.length) {
    const [id, c] = queue.shift(); const row = { id, host: c.host };
    try {
      const rb = await get(`https://${c.host}/robots.txt`).catch(() => ({ text: '' }));
      if (!robotsAllows(robotsRules(rb.text), '/products.json')) throw new Error('robots');
      const r = await get(`https://${c.host}/products.json?limit=250`);
      const j = JSON.parse(r.text.replace(/^[^{]*/, ''));
      const ps = j.products || [];
      row.products = ps.length;
      row.sale = ps.filter((p) => (p.variants || []).some((v) => Number(v.compare_at_price) > Number(v.price))).length;
      row.ok = ps.length > 0;
    } catch (e) { row.ok = false; row.err = String(e.message || e).slice(0, 60); }
    out.push(row); console.log('PROBE ' + JSON.stringify(row));
  }
}));
console.log(`${out.filter((r) => r.ok).length} of ${out.length} stores answer.`);
