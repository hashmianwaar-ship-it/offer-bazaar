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
// Pakistan-wide online shops by category (3 result pages each): [cat, type, search]
const NATIONAL = [
  ['fash', 'fashion', 'online clothing store Pakistan cash on delivery'], ['fash', 'fashion', 'women clothing brand online Pakistan sale'], ['fash', 'fashion', 'men clothing online store Pakistan'],
  ['fash', 'fashion', 'shoes online store Pakistan'], ['fash', 'fashion', 'bags online shopping Pakistan'], ['fash', 'fashion', 'artificial jewellery online Pakistan'], ['fash', 'fashion', 'watches online store Pakistan'],
  ['elec', 'elec', 'gadgets online store Pakistan'], ['elec', 'elec', 'mobile accessories online Pakistan'], ['elec', 'elec', 'smart watches earbuds online Pakistan'], ['elec', 'elec', 'electronics online shopping Pakistan cash on delivery'],
  ['appl', 'elec', 'home appliances online store Pakistan'], ['appl', 'elec', 'kitchen appliances online Pakistan'],
  ['home', 'home', 'kitchenware online store Pakistan'], ['home', 'home', 'cookware online Pakistan'], ['home', 'home', 'crockery dinner set online Pakistan'], ['home', 'home', 'home decor online store Pakistan'],
  ['home', 'home', 'bedsheets online Pakistan'], ['home', 'home', 'furniture online store Pakistan'], ['house', 'other', 'household items online store Pakistan'], ['house', 'other', 'cleaning products online Pakistan'],
  ['groc', 'super', 'online grocery Pakistan delivery'], ['groc', 'super', 'dry fruits online Pakistan'], ['groc', 'super', 'honey online store Pakistan'], ['groc', 'super', 'spices masala online Pakistan'],
  ['groc', 'super', 'organic food online Pakistan'], ['groc', 'super', 'snacks online store Pakistan'], ['groc', 'super', 'tea coffee online Pakistan'],
  ['beau', 'pharmacy', 'skincare online store Pakistan'], ['beau', 'pharmacy', 'makeup online store Pakistan'], ['beau', 'pharmacy', 'perfume online Pakistan'],
  ['kids', 'other', 'toys online store Pakistan'], ['baby', 'other', 'baby products online Pakistan'], ['sports', 'other', 'sports goods online Pakistan'], ['sports', 'other', 'gym fitness equipment online Pakistan'],
  ['stat', 'other', 'stationery online store Pakistan'], ['pets', 'other', 'pet food online store Pakistan'], ['mixed', 'other', 'online shopping store Pakistan cash on delivery'], ['mixed', 'other', 'gift items online Pakistan'],
];
// More: subcategories × segments (Pakistan-wide, 2 result pages) and online shops by city (1 page)
const SUBCATS = [
  ['fash', 'fashion', ['lawn suits', 'unstitched fabric', 'bridal wear', 'kurta', 'abaya hijab', 'kids clothing', 'menswear shalwar kameez', 'jeans denim', 'sportswear activewear', 'innerwear lingerie', 'sneakers', 'khussa footwear', 'handbags', 'sunglasses', 'jewellery', 'watches']],
  ['elec', 'elec', ['mobile phones', 'laptops', 'gaming accessories', 'computer accessories', 'cameras', 'smart home devices', 'power banks chargers', 'headphones speakers', 'solar panels inverters', 'led lights']],
  ['appl', 'elec', ['air fryer', 'washing machine', 'refrigerator', 'air conditioner', 'water dispenser', 'geyser heater', 'vacuum cleaner', 'blender juicer']],
  ['home', 'home', ['kitchen tools', 'non stick cookware', 'dinnerware', 'glassware', 'storage containers', 'bedding', 'curtains', 'rugs carpets', 'wall decor', 'lamps lighting', 'bathroom accessories', 'office furniture', 'sofa', 'mattress']],
  ['house', 'other', ['household essentials', 'cleaning supplies', 'laundry detergent', 'tissue paper', 'hardware tools', 'garden plants', 'car accessories']],
  ['groc', 'super', ['desi ghee', 'basmati rice', 'atta flour', 'pickles achar', 'mithai sweets', 'chocolates', 'bakery cakes', 'frozen food', 'meat poultry', 'fruits vegetables', 'dates khajoor', 'herbal products', 'protein supplements']],
  ['beau', 'pharmacy', ['hair care', 'organic skincare', 'korean skincare', 'men grooming', 'attar fragrance', 'nail products', 'beauty tools']],
  ['health', 'pharmacy', ['online pharmacy', 'medical equipment', 'vitamins supplements', 'baby formula']],
  ['kids', 'other', ['educational toys', 'baby gear strollers', 'school supplies', 'kids shoes']],
  ['sports', 'other', ['cricket bats', 'cycling bicycles', 'camping gear', 'swimming gear']],
  ['stat', 'other', ['books online', 'art supplies', 'office supplies']],
  ['pets', 'other', ['cat food', 'aquarium fish supplies']],
  ['mobile', 'elec', ['mobile phones installments', 'used mobile phones', 'mobile covers cases', 'tablets', 'smartphone brand store']],
  ['comp', 'elec', ['laptops price', 'computer parts', 'gaming pc', 'printers toner', 'networking routers', 'monitors']],
  ['solar', 'elec', ['solar panels price', 'solar inverter', 'lithium battery solar', 'ups battery', 'solar system installation', 'tubular battery']],
  ['health', 'pharmacy', ['medicine home delivery', 'surgical items', 'diabetes care products', 'blood pressure monitor', 'adult diapers']],
  ['house', 'other', ['sanitary fittings', 'paint', 'electrical fittings', 'tiles', 'power tools', 'door locks hardware']],
  ['mixed', 'other', ['car spare parts', 'bike parts accessories', 'car care products', 'tyres online', 'engine oil']],
  ['fash', 'fashion', ['gold jewellery', 'silver jewellery', 'watches men', 'watches women']],
  ['mixed', 'other', ['gifts online', 'flowers delivery', 'cakes delivery', 'gift hampers']],
  ['eye', 'optical', ['eyeglasses online', 'contact lenses', 'optical frames']],
  ['stat', 'other', ['urdu books', 'islamic books', 'school books', 'novels']],
];
const SEGMENTS = ['online store Pakistan', 'best price Pakistan sale', 'wholesale Pakistan', 'handmade Pakistan online'];
const CITY_SHOPS = ['online shopping', 'clothing store', 'electronics store', 'kitchenware store', 'home decor shop', 'cosmetics shop', 'toy shop', 'furniture store', 'mobile shop', 'general store online', 'solar shop', 'computer shop', 'pharmacy delivery', 'hardware store', 'auto parts shop', 'optical shop', 'jewellery shop', 'gift shop'];
const SKIP = /(^|\.)(daraz|shopify|wix|facebook\.com\/marketplace|instagram\.com\/explore|mashion|tribune|express|nation|urdupoint|hamariweb|mangobaaz|dailypakistan|brandsynario|parhlo|startuppakistan|techjuice|pakistanpoint|foodpanda|olx|zameen|google|youtube|wikipedia|tripadvisor|yelp|linkedin|twitter|x\.com|pinterest|tiktok|dawn|tribune|propakistani|brecorder|thenews|geo\.tv|arynews|samaa|bolnews|gov\.pk|yellowpages|pakbiz|hamariweb|justdial|cybo|waze|apple|play\.google|wikimapia|mapcarta|grabon|talabat|careem|bykea|indeed|rozee|glassdoor|quora|reddit|medium|amazon|alibaba|aliexpress|wordpress\.com|blogspot|graana|priceoye|whatmobile|pakwheels|wa\.me|linktr|yandex|bing|infoisinfo|karobarlist|mustakbil|cbinsights|craft\.co|ebay|etsy|businesslist|pakbizinfo|findglocal|cylex|brownbook|hotfrog|pk\.kompass)\b/i;
const KEYWORDS = /grocer|kiryana|karyana|mart|super ?market|store|pharma|chemist|medic|bak(e|ery)|sweet|mithai|meat|butcher|dry ?fruit|organic|cash ?& ?carry|bazaar|bazar|shop/i;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const nameOf = (title, host) => { const n = String(title || '').split(/\s[|\-–—:]\s|\s·\s/)[0].replace(/\b(home|official( site| page)?|online shopping|welcome to)\b/gi, '').replace(/\s+/g, ' ').trim(); return n.length >= 3 && n.length <= 50 ? n : host.replace(/^www\./, '').split('.')[0]; };

const SET = process.env.DISCOVER_SET || 'all'; // all | local | national | more
const queries = [];
if (SET === 'all' || SET === 'local') for (const c of CITIES) for (const [cat, type, q] of KINDS) queries.push({ q: `${q} ${c}`, city: c, cat, type });
if (SET === 'all' || SET === 'national') for (const [cat, type, q] of NATIONAL) queries.push({ q, city: 'All', cat, type, pages: 3 });
if (SET === 'all' || SET === 'more') {
  for (const [cat, type, subs] of SUBCATS) subs.forEach((sub, i) => queries.push({ q: `${sub} ${SEGMENTS[i % SEGMENTS.length]}`, city: 'All', cat, type, pages: 2 }));
  for (const c of CITIES) for (const k of CITY_SHOPS) queries.push({ q: `${k} ${c}`, city: c, cat: 'mixed', type: 'other', shops: true });
}
const API = 'https://api.apify.com/v2', ACT = 'apify~google-search-scraper';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, opts = {}) { const r = await fetch(API + path + (path.includes('?') ? '&' : '?') + 'token=' + TOKEN, { ...opts, headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 160)}`); return r.json(); }
// A search run that finished in the last 12 hours with the same searches is reused instead of paying for it again.
async function reuse(qs) {
  try {
    const runs = (await api(`/acts/${ACT}/runs?desc=true&limit=5`)).data.items || [];
    for (const run of runs) {
      if (run.status !== 'SUCCEEDED' || Date.now() - Date.parse(run.finishedAt) > 12 * 3600e3) continue;
      const items = await api(`/datasets/${run.defaultDatasetId}/items?clean=true&format=json`);
      const terms = new Set(items.map((it) => it.searchQuery?.term));
      if (qs.every((q) => terms.has(q.q))) { console.log(`Reusing search run ${run.id} from ${run.finishedAt}`); return items; }
    }
  } catch (e) { console.log('reuse check failed: ' + e.message); }
  return null;
}
async function search(qs, pages) {
  if (!qs.length) return [];
  const old = await reuse(qs); if (old) return old;
  try {
    const run = (await api(`/acts/${ACT}/runs?timeout=3000`, { method: 'POST', body: JSON.stringify({ queries: qs.map((x) => x.q).join('\n'), countryCode: 'pk', languageCode: 'en', resultsPerPage: 10, maxPagesPerQuery: pages, mobileResults: false }) })).data;
    for (let i = 0; i < 100; i++) { // wait up to ~50 minutes
      await sleep(30000);
      const st = (await api(`/actor-runs/${run.id}`)).data;
      if (st.status === 'SUCCEEDED') return api(`/datasets/${st.defaultDatasetId}/items?clean=true&format=json`);
      if (['FAILED', 'ABORTED', 'TIMED-OUT'].includes(st.status)) { console.log('✗ search run ' + st.status); return []; }
    }
    console.log('✗ search still running after 50 minutes; next run will reuse it'); return [];
  } catch (e) { console.log('✗ search failed: ' + e.message); return []; }
}
const items = [...(await search(queries.filter((x) => !x.pages), 1)), ...(await search(queries.filter((x) => x.pages === 2), 2)), ...(await search(queries.filter((x) => x.pages === 3), 3))];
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
    if (qq.city !== 'All' && !KEYWORDS.test(text)) continue;
    if (/(^|\.)(facebook|instagram)\.com$/.test(host)) {
      const handle = u.pathname.split('/').filter(Boolean)[0] || ''; if (!handle || /^(groups|pages|events|watch|reel|p|explore|marketplace|people|profile\.php|share|hashtag|stories|search)$/i.test(handle)) continue;
      const k = host.startsWith('facebook') ? 'fb' : 'ig', key = k + ':' + handle.toLowerCase(); if (knownSoc.has(handle.toLowerCase()) || found.has(key)) continue;
      found.set(key, { key, name: nameOf(o.title, handle), city: qq.city, cat: qq.cat, type: qq.type, social: { [k]: handle }, at: new Date().toISOString().slice(0, 10) }); soc++;
    } else {
      if (SKIP.test(host) || /\.(in|ae|uk|sg|us|au|ca|bd|lk|my|sa|co\.in|co\.uk)$|(^|\.)trip\.com$/i.test(host) || known.has(host) || found.has('web:' + host)) continue;
      found.set('web:' + host, { key: 'web:' + host, name: nameOf(o.title, host), city: qq.city, cat: qq.cat, type: qq.type, online: u.origin, at: new Date().toISOString().slice(0, 10) }); web++;
    }
  }
}
// add to data.json as local stores
let added = 0;
for (const x of found.values()) {
  const id = 'web-' + slug(x.key.replace(/^(web|fb|ig):/, ''));
  const st = D.stores[id] || (added++, D.stores[id] = { name: x.name, cat: x.cat, type: x.type, emirates: [], perm: 'not-asked', online: x.online || '', notes: 'Found through search results.', channels: [], branches: [], local: true, social: {} });
  for (const c of x.city === 'All' ? CITIES : [x.city]) if (!st.emirates.includes(c)) st.emirates.push(c);
  if (x.city === 'All') st.local = false;
  if (x.social) st.social = Object.assign({}, x.social, st.social || {});
}
fs.writeFileSync(OUT, JSON.stringify([...found.values()], null, 0));
fs.writeFileSync(FILE, JSON.stringify(D));
console.log(`${queries.length} searches: ${web} new shop websites, ${soc} new Facebook/Instagram pages; ${added} stores added (${found.size} found so far).`);
