// Weekly: turns local shops and store websites into readable offer sources.
//  1. Local shops from OpenStreetMap (scripts/local-shops.json: kiryana stores, marts, bakeries and pharmacies whose map entry
//     lists a website, Facebook or Instagram) become store pages (local: true) with their location and links. Shops with the
//     same name are grouped as one chain with several branches.
//  2. Each store's own website is checked (robots.txt respected): if it runs Shopify (/products.json) or WooCommerce
//     (Store API), it is added to data.json sources and its offers are read every morning by collect.mjs.
//  3. The website's home page is read for the store's Facebook, Instagram and TikTok links, shown on its store page.
// Social sites themselves are never fetched: their terms do not allow automated collection. Needs APIFY_TOKEN.
import fs from 'node:fs';
import { robotsRules, robotsAllows, shopCategory, TYPE_OF_CAT } from './parsers.mjs';
import { fetchPage, fetchRobots, stats, directPage, framable } from './fetch-pk.mjs';
const ROOT = new URL('../', import.meta.url), FILE = new URL('data.json', ROOT);
const D = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const TOKEN = process.env.APIFY_TOKEN, ENDPOINT = process.env.APIFY_FETCH_URL || 'https://apify--web-fetch.apify.actor/';
const MAX = Number(process.env.MAX_SITES || 150);
const pad = (n) => String(n).padStart(2, '0'), now = new Date(Date.now() + 5 * 3600e3);
const T = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
const daysSince = (d) => (d ? (Date.parse(T) - Date.parse(d)) / 864e5 : 1e9);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const norm = (s) => String(s).toLowerCase().replace(/\b(the|pvt|ltd|private|limited|store|stores|mart|super ?market|supermarket|general|karyana|kiryana|pharmacy|bakers?|bakery|sweets?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const siteOf = (u) => { try { const x = new URL(/^https?:/i.test(u) ? u : 'https://' + u); return /facebook|instagram|tiktok|wa\.me|whatsapp|google|daraz|foodpanda|linktr/i.test(x.host) ? '' : x.origin; } catch { return ''; } };
const socialOf = (v, k) => { if (!v) return ''; const m = { fb: /facebook\.com\/([^/?#\s]+(?:\/[^/?#\s]+)?)/i, ig: /instagram\.com\/([^/?#\s]+)/i, tt: /tiktok\.com\/@([^/?#\s]+)/i }[k].exec(v); return m ? m[1].replace(/\/$/, '') : /^https?:/i.test(v) ? '' : v.replace(/^@/, ''); };
const BAD_SOC = /^(sharer|share|tr|plugins|dialog|login|groups\/?$|pages\/?$|p|explore|reel|watch|hashtag|intent|profile\.php)$/i;

// 1. local shops → store pages
let L = []; try { L = JSON.parse(fs.readFileSync(new URL('local-shops.json', import.meta.url), 'utf8')); } catch {}
const groups = new Map();
const CANDIDATES = []; // other shops with a website: checked below, kept only if they sell online
for (const x of L) { if (x.cat === 'shop') { CANDIDATES.push(x); continue; } const k = norm(x.name) || slug(x.name); if (!k) continue; (groups.get(k) || groups.set(k, []).get(k)).push(x); }
let addedLocal = 0;
for (const [k, xs] of groups) {
  const name = xs.map((x) => x.name).sort((a, b) => xs.filter((y) => y.name === b).length - xs.filter((y) => y.name === a).length)[0];
  const id = 'local-' + slug(k);
  const cat = xs[0].cat === 'chemist' ? 'health' : 'groc', type = xs[0].cat === 'chemist' ? 'pharmacy' : 'super';
  const web = xs.map((x) => siteOf(x.website)).find(Boolean) || '';
  const soc = {}; for (const kk of ['fb', 'ig']) { const v = xs.map((x) => socialOf(x[kk], kk)).find((v) => v && !BAD_SOC.test(v)); if (v) soc[kk] = v; }
  const st = D.stores[id] || (addedLocal++, D.stores[id] = { name, cat, type, emirates: [], perm: 'not-asked', online: '', notes: 'Local store found on OpenStreetMap.', channels: [], branches: [], local: true });
  if (web && !st.online) st.online = web;
  st.social = Object.assign({}, soc, st.social || {});
  st.branches = xs.map((x) => ({ id: 'osm-' + x.osm.replace('/', '-'), name: x.name, emirate: x.city, address: x.area || '', hours: x.hours || '', phone: x.phone || '', lat: x.lat, lng: x.lng, osm: x.osm }));
  st.emirates = [...new Set(xs.map((x) => x.city))];
}
console.log(`${groups.size} local stores from OpenStreetMap (${addedLocal} new).`);

// other shops: a temporary store record each, removed again below unless an online shop is found
const SHOPTYPE = (t) => /clothes|fashion|boutique|shoes|bag|jewel|watch|tailor|fabric/.test(t) ? ['fashion', 'fash'] : /electronics|mobile|computer|hifi|appliance/.test(t) ? ['elec', 'elec'] : /furniture|interior|houseware|kitchen|bed|carpet|lighting/.test(t) ? ['home', 'home'] : /cosmetics|beauty|perfume|chemist/.test(t) ? ['pharmacy', 'beau'] : /toys|baby|kids/.test(t) ? ['other', 'kids'] : /sports|bicycle|outdoor/.test(t) ? ['other', 'sports'] : /books|stationery/.test(t) ? ['other', 'stat'] : ['other', 'groc'];
const tempIds = new Set(); D.meta = D.meta || {}; const CHK = (D.meta.checkedSites = D.meta.checkedSites || {}); // origin → date checked, for shops without an online shop
const knownHosts = new Set(Object.values(D.stores).map((s) => { try { return new URL(s.online).host.replace(/^www\./, ''); } catch { return ''; } }).filter(Boolean));
for (const x of CANDIDATES) {
  if (/^(car|motorcycle|car_parts|car_repair|tyres|fuel|estate_agent|funeral|money_lender|pawnbroker|weapons|tobacco|e-cigarette|lottery|travel_agency)$/.test(x.shop)) continue; // not shop offers we list
  const origin = siteOf(x.website); if (!origin) continue;
  if (knownHosts.has(new URL(origin).host.replace(/^www\./, '')) && !D.stores['shop-' + slug(new URL(origin).host.replace(/^www\./, ''))]) continue; // a store we already read
  const id = 'shop-' + slug(new URL(origin).host.replace(/^www\./, ''));
  if (D.stores[id]) { if (!D.stores[id].emirates.includes(x.city)) D.stores[id].emirates.push(x.city); continue; }
  if (daysSince(CHK[origin]) < 90) continue; // checked recently: no online shop
  const [type, cat] = SHOPTYPE(x.shop);
  D.stores[id] = { name: x.name, cat, type, emirates: [x.city], perm: 'not-asked', online: origin, notes: 'Shop found on OpenStreetMap.', channels: [], local: true, social: {}, branches: [{ id: 'osm-' + x.osm.replace('/', '-'), name: x.name, emirate: x.city, address: x.area || '', hours: x.hours || '', phone: x.phone || '', lat: x.lat, lng: x.lng, osm: x.osm }] };
  tempIds.add(id);
}

// brands list (scripts/brands-pk.json, from the "Top stores in Pakistan by category" sheet): one store each, merged by website
let BR = []; try { BR = JSON.parse(fs.readFileSync(new URL('brands-pk.json', import.meta.url), 'utf8')); } catch {}
const CITIES_ALL = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot', 'Gujranwala'];
const byHost = new Map(Object.entries(D.stores).map(([id, s]) => { try { return [new URL(s.online).host.replace(/^www\.|^pk\./, ''), id]; } catch { return ['', id]; } }));
let brNew = 0, brMerged = 0;
for (const b of BR) {
  const origin = siteOf(b.website); if (!origin) continue;
  const host = new URL(origin).host.replace(/^www\.|^pk\./, '');
  let id = byHost.get(host);
  if (!id) { id = 'b-' + slug(host); brNew += D.stores[id] ? 0 : 1; D.stores[id] = D.stores[id] || { name: b.name, cat: b.cat, type: b.type, emirates: CITIES_ALL.slice(), perm: 'not-asked', online: origin, notes: b.segment || '', channels: [], branches: [] }; byHost.set(host, id); }
  else brMerged++;
  const st = D.stores[id];
  const soc = {}; for (const k of ['fb', 'ig', 'tt']) { const v = socialOf(b[k], k); if (v && !BAD_SOC.test(v.split('/')[0])) soc[k] = v; }
  st.social = Object.assign({}, soc, st.social || {});
  st.contact = Object.assign({}, st.contact || {}, Object.fromEntries(['phone', 'whatsapp', 'email', 'address'].filter((k) => b[k]).map((k) => [k, b[k]])));
  if (b.city && CITIES_ALL.includes(b.city) && !st.emirates.includes(b.city)) st.emirates.push(b.city);
}
console.log(`Brands list: ${BR.length} stores (${brNew} new, ${brMerged} already listed).`);

// 2 + 3. website checks
// website checks are free: direct requests only, 15 s each; sites that block them are skipped
const get = async (url, format) => { try { return { ok: true, text: await fetchPage(url, format, null, { directOnly: true, ms: 15000 }) }; } catch { return { ok: false, text: '' }; } };
const DEADLINE = Date.now() + Number(process.env.SITES_MINUTES || 25) * 60e3;
const hasSource = new Set(Object.values(D.sources).map((s) => s.storeId));
const RECHECK = /^(1|yes|true)$/i.test(process.env.RECHECK || ''); // re-check every store once for frame permission, category and links
const todo = Object.entries(D.stores).filter(([id, s]) => s.online && !s.hidden && s.cat !== 'fuel' && (daysSince(s.siteChecked) > 28 || (RECHECK && s.checkV !== 3))).sort((a, b) => (b[1].platform ? 1 : 0) - (a[1].platform ? 1 : 0)).slice(0, MAX);
const log = { shopify: [], woo: [], social: 0, none: 0, fail: 0, recat: 0, frame: { yes: 0, no: 0 } };
await Promise.all(Array.from({ length: 6 }, async () => {
  while (todo.length && Date.now() < DEADLINE) {
    const [id, s] = todo.shift(); const origin = siteOf(s.online); s.siteChecked = T; if (!origin) continue;
    try {
      const rules = robotsRules(await fetchRobots(origin, true));
      if (!hasSource.has(id)) {
        if (robotsAllows(rules, '/products.json')) {
          const r = await get(origin + '/products.json?limit=250', 'text');
          let ps = []; try { ps = JSON.parse(r.text.replace(/^[^{]*/, '')).products || []; } catch {}
          if (ps.length) {
            s.platform = 'shopify';
            const sale = ps.filter((p) => (p.variants || []).some((v) => Number(v.compare_at_price) > Number(v.price))).length;
            D.sources['site-' + slug(id)] = { storeId: id, title: s.name + ' online', url: origin + '/products.json?limit=250', cat: s.cat === 'health' ? 'health' : 'mixed', auto: true, max: 20, minPct: 15 };
            log.shopify.push(`${s.name} (${ps.length} products, ${sale} on offer)`);
          }
        }
        if (!s.platform && robotsAllows(rules, '/wp-json/wc/store/v1/products')) {
          const r = await get(origin + '/wp-json/wc/store/v1/products?on_sale=true&per_page=100', 'text');
          let ps = null; try { ps = JSON.parse(r.text.replace(/^[^[{]*/, '')); } catch {}
          if (Array.isArray(ps)) {
            s.platform = 'woocommerce';
            D.sources['site-' + slug(id)] = { storeId: id, title: s.name + ' online', url: origin + '/wp-json/wc/store/v1/products?on_sale=true&per_page=100', cat: s.cat === 'health' ? 'health' : 'mixed', auto: true, max: 20, minPct: 15 };
            log.woo.push(`${s.name} (${ps.length} on offer)`);
          }
        }
      }
      // product titles for the shop's category (online shops), else its home page words
      let titles = [];
      if (s.platform === 'shopify' && robotsAllows(rules, '/products.json')) { try { titles = (JSON.parse((await get(origin + '/products.json?limit=250', 'text')).text.replace(/^[^{]*/, '')).products || []).map((p) => `${p.title} ${p.product_type || ''}`); } catch {} }
      if (s.platform === 'woocommerce' && robotsAllows(rules, '/wp-json/wc/store/v1/products')) { try { titles = (JSON.parse((await get(origin + '/wp-json/wc/store/v1/products?per_page=100', 'text')).text.replace(/^[^[{]*/, '')) || []).map((p) => `${p.name} ${(p.categories || []).map((c) => c.name).join(' ')}`); } catch {} }
      if (robotsAllows(rules, '/')) {
        const h = await directPage(origin + '/');
        if (h.status) { s.embed = framable(h.headers); log.frame[s.embed ? 'yes' : 'no']++; }
        if (!titles.length && h.ok) { const t = h.text; titles = [/<title[^>]*>([^<]{3,200})/i.exec(t)?.[1] || '', /name=["']description["'][^>]*content=["']([^"']{3,300})/i.exec(t)?.[1] || '', ...[...t.matchAll(/<a[^>]*>([^<]{3,40})<\/a>/gi)].slice(0, 150).map((m) => m[1])]; }
        const soc = {}; for (const k of ['fb', 'ig', 'tt']) { const re = { fb: /https?:\/\/(?:www\.|m\.)?facebook\.com\/[^"'\s<>]+/gi, ig: /https?:\/\/(?:www\.)?instagram\.com\/[^"'\s<>]+/gi, tt: /https?:\/\/(?:www\.)?tiktok\.com\/@[^"'\s<>]+/gi }[k]; for (const m of h.text.match(re) || []) { const v = socialOf(m, k); if (v && !BAD_SOC.test(v.split('/')[0])) { soc[k] = v; break; } } }
        if (Object.keys(soc).length) { s.social = Object.assign({}, s.social || {}, soc); log.social++; }
      }
      const cat = shopCategory(titles);
      if (cat && !s.catLocked && !['fuel', 'food'].includes(s.type)) { if (cat !== s.cat) log.recat++; s.cat = cat; if (!s.local || s.type === 'other') s.type = TYPE_OF_CAT[cat] || s.type; }
      // the shop's real name (search titles are often a page heading such as "Cookware" or "Your Shopping Cart")
      const GENERIC = /^(untitled|home|products?|shop|store|online store|your shopping cart|cart|collections?|mobiles?|cookware|geyser|kitchen appliances|hand bags|camping\/hunting|a to z item|welcome)$|best .* in pakistan|buy .* online|^(buy|shop) |pakistan|\bonline\b|\bbest\b|\bprice\b|largest|no\.? ?1|^.{29,}$/i;
      if (!s.nameFixed && (id.startsWith('web-') || id.startsWith('shop-') || GENERIC.test(s.name || ''))) {
        let nm = '';
        if (s.platform === 'shopify') { try { nm = JSON.parse((await get(origin + '/meta.json', 'text')).text.replace(/^[^{]*/, '')).name || ''; } catch {} }
        if (!nm && s.platform === 'woocommerce') { try { nm = JSON.parse((await get(origin + '/wp-json', 'text')).text.replace(/^[^{]*/, '')).name || ''; } catch {} }
        if (!nm && titles.length) { const og = /property=["']og:site_name["'][^>]*content=["']([^"']{2,60})/i.exec(titles.join(' ')); if (og) nm = og[1]; }
        nm = String(nm).replace(/&amp;/g, '&').replace(/&#0?39;|&#8217;/g, "'").replace(/\s*[|\-–:].*$/, '').trim();
        if (!nm || GENERIC.test(nm) || nm.length > 40) { const h = new URL(origin).host.replace(/^www\.|^shop\.|^pk\./, '').split('.')[0]; nm = h.charAt(0).toUpperCase() + h.slice(1); }
        if (nm && nm !== s.name) { s.name = nm; log.renamed = (log.renamed || 0) + 1; }
        s.nameFixed = true;
      }
      s.checkV = 3;
      if (s.cat === 'mixed') s.cat = 'house'; // general stores: listed under Household
      if (!s.platform) log.none++;
    } catch { log.fail++; }
  }
}));
// shops found through Pakistan-wide search that turned out not to be online shops (blogs, lists, brand pages) are removed
let removedSearch = 0;
for (const [id, st] of Object.entries(D.stores)) if (id.startsWith('web-') && st.local === false && st.siteChecked && !st.platform && !Object.values(D.offers).some((o) => o.storeId === id)) { delete D.stores[id]; removedSearch++; }
if (removedSearch) console.log(`${removedSearch} search results without an online shop removed.`);
let kept = 0; for (const id of tempIds) { const st = D.stores[id]; if (st.platform) { kept++; continue; } if (st.siteChecked) CHK[st.online] = T; delete D.stores[id]; }
console.log(`${CANDIDATES.length} other shops with a website on OpenStreetMap; ${kept} sell online and were kept.`);
fs.writeFileSync(FILE, JSON.stringify(D));
console.log(`Shopify stores added: ${log.shopify.length}\n  ${log.shopify.join('\n  ')}\nWooCommerce stores added: ${log.woo.length}\n  ${log.woo.join('\n  ')}\nSocial links found: ${log.social}; no online shop: ${log.none}; unreachable: ${log.fail}; pages read directly ${stats.direct}, through Apify ${stats.apify}\nRenamed to their real shop name: ${log.renamed || 0}; re-categorised from what they sell: ${log.recat}; can be shown in our page: ${log.frame.yes}, open separately: ${log.frame.no}`);
