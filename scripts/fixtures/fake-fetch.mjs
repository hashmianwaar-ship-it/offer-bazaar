// Test helper: node --import ./scripts/fixtures/fake-fetch.mjs <script> answers Apify Web Fetch calls from recorded pages.
import fs from 'node:fs';
const MAP = { 'habibmetro.com/offer-city/islamabad': 'habibmetro-islamabad.txt', 'carrefour.pk/mafpak/en/c/deals': 'carrefour-pk.md' };
globalThis.fetch = async (u) => {
  const uu = new URL(String(u)); const target = uu.host.endsWith('apify.actor') ? uu.searchParams.get('url') || '' : uu.href;
  const hit = Object.entries(MAP).find(([k]) => target.includes(k));
  if (hit) return new Response(fs.readFileSync(new URL(hit[1], import.meta.url), 'utf8'), { status: 200 });
  if (target.endsWith('/robots.txt')) return new Response('', { status: 200 });
  return new Response('not recorded', { status: 404 });
};
