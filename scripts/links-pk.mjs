// Checks every store's website link and records the result on the store, so the app never sends shoppers to a dead page.
//   ok        the site answered (a 401/403/429 "no robots" answer also counts: the site is up, it just blocks bots)
//   moved     the site now lives on another address: the store's link is updated to it
//   dead      no such domain, connection refused, a 404/5xx home page, or a parked "domain for sale" page
// A store found dead on two checks in a row loses its website link (kept in s.deadOnline) and the app shows its
// social pages instead; one bad answer only marks it (s.linkBad) in case the site was briefly down.
// Direct requests only (free). Run: node scripts/links-pk.mjs  (LINKS_MINUTES, default 25)
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync('data.json', 'utf8'));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PARKED = /domain (is |may be )?for sale|buy this domain|this domain (has expired|is parked)|parked free|sedoparking|hugedomains|afternic|dan\.com|godaddy\.com\/domainsearch|domain has been suspended|account has been suspended|website is (currently )?(unavailable|not available)|coming soon|under construction|default web site page|index of \//i;
const DEADLINE = Date.now() + Number(process.env.LINKS_MINUTES || 25) * 60000;
const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

async function probe(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*', 'Accept-Language': 'en' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const text = (await r.text()).slice(0, 20000);
    return { status: r.status, url: r.url, text };
  } catch (e) { return { status: 0, url, err: String(e.cause?.code || e.name || e.message) }; }
}
function verdict(p) {
  if (p.status === 0) return /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|CERT|SSL|ERR_TLS|UNABLE_TO_VERIFY|DEPTH_ZERO/i.test(p.err || '') ? 'dead' : 'unsure';
  if ([401, 403, 406, 429, 503].includes(p.status)) return 'ok';  // up, but blocks bots / busy
  if (p.status >= 400) return 'dead';
  const title = (/<title[^>]*>([^<]*)/i.exec(p.text) || [])[1] || '';
  if (PARKED.test(title) || (p.text.length < 3000 && PARKED.test(p.text))) return 'dead';
  return 'ok';
}
const origin = (u) => { try { const x = new URL(u); return x.protocol + '//' + x.host; } catch { return ''; } };
const bare = (h) => h.replace(/^www\./, '');
const base = (h) => h.split('.').slice(-3).join('.').replace(/^[a-z0-9-]+\.(?=[a-z0-9-]+\.(com|net|org|edu)\.pk$)/, '').replace(/^(www|int|us|usa|uk|ae|ca|au|global|intl|en)\./, '');

const jobs = Object.entries(D.stores).filter(([, s]) => s.online || s.deadOnline);
const tally = { ok: 0, moved: 0, bad: 0, removed: 0, back: 0, skipped: 0 }, dead = [];
let i = 0;
async function worker() {
  while (i < jobs.length) {
    const [id, s] = jobs[i++];
    if (Date.now() > DEADLINE) { tally.skipped++; continue; }
    const url = s.online || s.deadOnline;
    let p = await probe(url), v = verdict(p);
    if (v !== 'ok' && /^https:/.test(url)) {  // try the other spelling (www / no www, then http)
      const u = new URL(url); u.host = u.host.startsWith('www.') ? u.host.slice(4) : 'www.' + u.host;
      const p2 = await probe(u.href); if (verdict(p2) === 'ok') { p = p2; v = 'ok'; }
    }
    if (v === 'unsure') { tally.skipped++; continue; }
    if (v === 'ok') {
      const was = new URL(url).host, now = p.url ? new URL(p.url).host : was;
      if (s.deadOnline) { s.online = s.deadOnline; delete s.deadOnline; tally.back++; }
      if (base(now) !== base(was) && bare(now) !== bare(was) && !/login|accounts\.|sso\.|passport|facebook|instagram|linktr/i.test(now)) { s.online = origin(p.url); s.linkMoved = was; tally.moved++; }
      else if (now !== was && bare(now) === bare(was)) s.online = origin(p.url);  // www / no www only; a country-site redirect (US servers) is not a move
      delete s.linkBad; s.linkOk = today; tally.ok++;
    } else {
      dead.push(`${id}  ${url}  (${p.status || p.err})`);
      if (s.linkBad && s.linkBad !== today && s.online) { s.deadOnline = s.online; delete s.online; s.embed = false; tally.removed++; }
      else if (s.online) { s.linkBad = s.linkBad || today; tally.bad++; }
    }
  }
}
await Promise.all(Array.from({ length: 16 }, worker));
// sources of stores whose site is gone are paused until it comes back
for (const src of Object.values(D.sources)) {
  const s = D.stores[src.storeId]; if (!s) continue;
  if (s.deadOnline && src.on !== false) { src.on = false; src.offDead = true; }
  else if (!s.deadOnline && src.offDead) { delete src.on; delete src.offDead; }
}
D.meta = D.meta || {}; D.meta.linkCheck = { date: today, ...tally };
fs.writeFileSync('data.json', JSON.stringify(D));
fs.writeFileSync('scripts/dead-links.txt', dead.join('\n') + '\n');
console.log(`Links checked ${today}: ${tally.ok} working (${tally.moved} moved to a new address, ${tally.back} back up), ${tally.bad} not answering (marked, re-checked next time), ${tally.removed} dead twice so link removed, ${tally.skipped} not checked.`);
console.log(dead.slice(0, 60).join('\n'));
