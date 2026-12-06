// Page fetching for all collectors: direct from GitHub Actions first (free), Apify Web Fetch only when a site blocks direct
// requests or the format needs a renderer (markdown, PDF, script-rendered pages). Keeps Apify usage near zero.
const TOKEN = process.env.APIFY_TOKEN;
const ENDPOINT = process.env.APIFY_FETCH_URL || 'https://apify--web-fetch.apify.actor/';
const UA = 'Mozilla/5.0 (compatible; OfferBazaarBot/1.0; +https://hashmianwaar-ship-it.github.io/offer-bazaar/)';
export const stats = { direct: 0, apify: 0 };
const BLOCKED = /cf-chl|challenge-platform|captcha|Just a moment\.\.\.|Attention Required|Access denied|<title>403/i;

export function htmlToText(h) {
  return String(h).replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr|section|article|span|a|td)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#039;|&#8217;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
export function htmlLinks(h, base) {
  const out = new Set(); for (const m of String(h).matchAll(/href=["']([^"'#]+)["']/gi)) { try { out.add(new URL(m[1].replace(/&amp;/g, '&'), base).href); } catch {} }
  return [...out].join('\n');
}
async function direct(url, ms = 45000) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json,text/html;q=0.9,*/*;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
  const t = await r.text();
  return { ok: r.ok && !BLOCKED.test(t.slice(0, 4000)), status: r.status, text: t, type: r.headers.get('content-type') || '' };
}
async function apify(url, format, wait) {
  if (!TOKEN) throw new Error('the site blocks direct requests and APIFY_TOKEN is not set');
  const q = new URLSearchParams({ url, formats: format, unwrap: 'true' }); if (wait) q.set('wait', String(wait));
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await fetch(ENDPOINT + '?' + q, { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(150000) });
    if (r.ok) { stats.apify++; return await r.text(); }
    if (attempt === 2 || r.status < 500) throw new Error(`Apify answered HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`);
    await new Promise((res) => setTimeout(res, 3000));
  }
}
// format: 'text' (JSON, plain text, or HTML turned into text), 'html', 'links', 'markdown' (always Apify), 'pdf' (always Apify, as markdown)
// opts.directOnly: never use Apify (free checks); opts.ms: timeout for the direct request
export async function fetchPage(url, format = 'text', wait, opts = {}) {
  if (format === 'markdown' || format === 'pdf' || wait) return apify(url, format === 'pdf' ? 'markdown' : format, wait);
  let d = null; try { d = await direct(url, opts.ms); } catch {}
  if (d && d.ok) {
    stats.direct++;
    const isHtml = /html/i.test(d.type) || /^\s*<!doctype html|^\s*<html/i.test(d.text);
    if (format === 'links') return isHtml ? htmlLinks(d.text, url) : d.text;
    if (format === 'text' && isHtml) return htmlToText(d.text);
    return d.text;
  }
  if (d && (d.status === 404 || d.status === 410)) throw new Error('HTTP ' + d.status);
  if (opts.directOnly) throw new Error(d ? 'HTTP ' + d.status : 'no answer');
  return apify(url, format === 'text' ? 'text' : format, wait);
}
export async function fetchRobots(origin, directOnly) {
  try { const d = await direct(origin + '/robots.txt', directOnly ? 15000 : 45000); if (d.ok && !/<html/i.test(d.text.slice(0, 500))) return d.text; if (d.status === 404) return ''; } catch {}
  if (directOnly) return '';
  try { return await apify(origin + '/robots.txt', 'text'); } catch { return ''; }
}

// A direct request with its response headers (for checking whether a site may be shown in a frame). Never uses Apify.
export async function directPage(url, ms = 15000) {
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(ms) }); const text = await r.text(); return { ok: r.ok && !BLOCKED.test(text.slice(0, 4000)), status: r.status, headers: r.headers, text, url: r.url }; }
  catch { return { ok: false, status: 0, headers: new Headers(), text: '', url }; }
}
// May this page be shown inside another site's frame? (X-Frame-Options and CSP frame-ancestors)
export function framable(headers) {
  const xfo = (headers.get('x-frame-options') || '').toLowerCase(); if (/deny|sameorigin/.test(xfo)) return false;
  const csp = (headers.get('content-security-policy') || '').toLowerCase(); const fa = /frame-ancestors([^;]*)/.exec(csp);
  if (fa && !/\*|github\.io/.test(fa[1])) return false;
  return true;
}
