// Weekly: finds local shops' own websites and social pages through Google search results (Apify Google Search Scraper),
// for 11 cities × kinds of shop (grocery, kiryana, marts, pharmacies, bakeries and mithai, meat, dry fruits, organic).
//  • A shop's own website becomes a store (local: true) with its website; sites-pk.mjs then checks it for an online shop
//    (Shopify or WooCommerce) and reads its offers daily, and picks up its social links.
//  • A Facebook or Instagram page in the results becomes a store with that social link, so shoppers can open its posts.
// Only the search results are read here; Facebook and Instagram are never fetched. Found shops: scripts/discovered.json.
// Needs APIFY_TOKEN. Costs about USD 0.5 a run.
import fs from 'node:fs';
const ROOT = new URL('../', import.meta.url), FILE = new URL('data.json', ROOT), OUT = new URL('discovered.json', import.meta.url);
const TOKEN = process.env.APIFY_TOKEN;
if (!TOKEN || !/^(1|yes|true)$/i.test(process.env.DISCOVER || '')) { console.log('Search discovery is off (set the repository variable DISCOVER to yes to switch it on; about USD 0.5 a run).'); process.exit(0); }
const D = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala'];
const KINDS = [
  ['groc', 'super', 'online grocery store'], ['groc', 'super', 'supermarket online order home delivery'], ['groc', 'super', 'kiryana store home delivery'],
  ['groc', 'super', 'mart online shopping'], ['health', 'pharmacy', 'pharmacy online order'], ['groc', 'super', 'bakery sweets online order'],
  ['fresh', 'super', 'meat shop online delivery'], ['groc', 'super', 'dry fruits shop online'], ['groc', 'super', 'organic food store'],
  ['groc', 'super', 'grocery offers this week facebook'],
];
const SKIP = /(^|\.)(daraz|foodpanda|olx|zameen|google|youtube|wikipedia|tripadvisor|yelp|linkedin|twitter|x\.com|pinterest|tiktok|dawn|tribune|propakistani|brecorder|thenews|geo\.tv|arynews|samaa|bolnews|gov\.pk|yellowpages|pakbiz|hamariweb|justdial|cybo|waze|apple|play\.google|wikimapia|mapcarta|grabon|talabat|careem|bykea|indeed|rozee|glassdoor|quora|reddit|medium|amazon|alibaba|aliexpress|wordpress\.com|blogspot|graana|priceoye|whatmobile|pakwheels|wa\.me|linktr)\b/i;
const KEYWORDS = /grocer|kiryana|karyana|mart|super ?market|store|pharma|chemist|medic|bak(e|ery)|sweet|mithai|meat|butcher|dry ?fruit|organic|cash ?& ?carry|bazaar|bazar|shop/i;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const nameOf = (title, host) => { const n = String(title || '').split(/\s[|\-–—:]\s|\s·\s/)[0].replace(/\b(home|official( site| page)?|online shopping|welcome to)\b/gi, '').replace(/\s+/g, ' ').trim(); return n.length >= 3 && n.length <= 50 ? n : host.replace(/^www\./, '').split('.')[0]; };

const queries = []; for (const c of CITIES) for (const [cat, type, q] of KINDS) queries.push({ q: `${q} ${c}`, city: c, cat, type });
const r = await fetch(`https://api.apify.com/v2/acts/apify~google-search-scraper/run-sync-get-dataset-items?token=${TOKEN}&timeout=1500`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(1600000),
  body: JSON.stringify({ queries: queries.map((x) => x.q).join('\n'), countryCode: 'pk', languageCode: 'en', resultsPerPage: 10, maxPagesPerQuery: 1, mobileResults: false }),
});
if (!r.ok) { console.log('✗ search failed: HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200)); process.exit(0); }
const items = await r.json();
const known = new Set(Object.values(D.stores).map((s) => { try { return new URL(s.online).host.replace(/^www\./, ''); } catch { return ''; } }).filter(Boolean));
const knownSoc = new Set(Object.values(D.stores).flatMap((s) => Object.values(s.social || {}).map((v) => String(v).toLowerCase())));
let prev = []; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
const found = new Map(prev.map((x) => [x.key, x]));
let web = 0, soc = 0;
for (const it of items) {
  const term = it.searchQuery?.term || ''; const qq = queries.find((x) => x.q === term); if (!qq) continue;
  for (const o of it.organicResults || []) {
    let u; try { u = new URL(o.url); } catch { continue; }
    const host = u.host.replace(/^www\.|^m\./, ''), text = `${o.title || ''} ${o.description || ''}`;
    if (!KEYWORDS.test(text)) continue;
    if (/^(facebook|instagram)\.com$/.test(host)) {
      const handle = u.pathname.split('/').filter(Boolean)[0] || ''; if (!handle || /^(groups|pages|events|watch|reel|p|explore|marketplace|people|profile\.php|share|hashtag|stories|search)$/i.test(handle)) continue;
      const k = host.startsWith('facebook') ? 'fb' : 'ig', key = k + ':' + handle.toLowerCase(); if (knownSoc.has(handle.toLowerCase()) || found.has(key)) continue;
      found.set(key, { key, name: nameOf(o.title, handle), city: qq.city, cat: qq.cat, type: qq.type, social: { [k]: handle }, at: new Date().toISOString().slice(0, 10) }); soc++;
    } else {
      if (SKIP.test(host) || known.has(host) || found.has('web:' + host)) continue;
      found.set('web:' + host, { key: 'web:' + host, name: nameOf(o.title, host), city: qq.city, cat: qq.cat, type: qq.type, online: u.origin, at: new Date().toISOString().slice(0, 10) }); web++;
    }
  }
}
// add to data.json as local stores
let added = 0;
for (const x of found.values()) {
  const id = 'web-' + slug(x.key.replace(/^(web|fb|ig):/, ''));
  const st = D.stores[id] || (added++, D.stores[id] = { name: x.name, cat: x.cat, type: x.type, emirates: [], perm: 'not-asked', online: x.online || '', notes: 'Found through search results.', channels: [], branches: [], local: true, social: {} });
  if (!st.emirates.includes(x.city)) st.emirates.push(x.city);
  if (x.social) st.social = Object.assign({}, x.social, st.social || {});
}
fs.writeFileSync(OUT, JSON.stringify([...found.values()], null, 0));
fs.writeFileSync(FILE, JSON.stringify(D, null, 1));
console.log(`${queries.length} searches: ${web} new shop websites, ${soc} new Facebook/Instagram pages; ${added} stores added (${found.size} found so far).`);
