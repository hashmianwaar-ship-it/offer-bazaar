// Manual helper: saves pages (markdown + links) through Apify Web Fetch into out/samples/ for writing new readers.
// URLS = comma-separated list. robots.txt is checked first. Run from Actions → Sample pages; download the artifact.
import fs from 'node:fs';
import { robotsRules, robotsAllows } from './parsers.mjs';
const TOKEN = process.env.APIFY_TOKEN, E = 'https://apify--web-fetch.apify.actor/';
fs.mkdirSync('out/samples', { recursive: true });
const get = async (url, f, wait) => { const q = new URLSearchParams({ url, formats: f, unwrap: 'true' }); if (wait) q.set('wait', String(wait)); const r = await fetch(E + '?' + q, { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(120000) }); return `HTTP ${r.status}\n` + (await r.text()); };
for (const u of (process.env.URLS || '').split(',').map((x) => x.trim()).filter(Boolean)) {
  const x = new URL(u), name = (x.host + x.pathname).replace(/[^a-z0-9]+/gi, '_').slice(0, 90);
  try {
    const rules = robotsRules((await get(x.origin + '/robots.txt', 'text')).replace(/^HTTP \d+\n/, ''));
    if (!robotsAllows(rules, x.pathname + x.search)) { fs.writeFileSync(`out/samples/${name}.txt`, 'BLOCKED BY ROBOTS'); continue; }
    fs.writeFileSync(`out/samples/${name}.md`, await get(u, 'markdown', process.env.WAIT));
    fs.writeFileSync(`out/samples/${name}.links`, await get(u, 'links'));
    console.log('saved', u);
  } catch (e) { console.log('fail', u, e.message); }
}
