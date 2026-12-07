// Joins the two medical sources into what the app reads: medical/med-<ISO>.json
//   medical/osm-<ISO>.json  OpenStreetMap places (free, weekly, scripts/medical-pk.mjs)
//   medical/g-<ISO>.json    reserved for places businesses confirm themselves (not Google Maps data: its terms forbid copying it)
// A map place that is also on Google (same name, within 150 m) is shown once, with Google's richer phone/hours.
import fs from 'node:fs';
const ROOT = new URL('../', import.meta.url);
const read = (f) => { try { return JSON.parse(fs.readFileSync(new URL(f, ROOT), 'utf8')); } catch { return null; } };
const norm = (s) => String(s).toLowerCase().replace(/\b(dr|the|pvt|ltd|hospital|clinic|pharmacy|medical|store|centre|center)\b|[^a-z0-9]/g, '');
const km = (a, b) => { const R = 6371, d = (x) => x * Math.PI / 180, dl = d(b[2] - a[2]), dg = d(b[3] - a[3]); const h = Math.sin(dl / 2) ** 2 + Math.cos(d(a[2])) * Math.cos(d(b[2])) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
export function mergeMedical(iso, city) {
  const osm = read(`medical/osm-${iso}.json`) || read(`medical/med-${iso}.json`) || { rows: [] };
  const g = read(`medical/g-${iso}.json`) || { rows: [] };
  const osmRows = (osm.rows || []).filter((r) => r[11] !== 'g');
  const byName = new Map(); for (const r of g.rows) { const k = norm(r[0]); if (k) (byName.get(k) || byName.set(k, []).get(k)).push(r); }
  const kept = osmRows.filter((r) => !(byName.get(norm(r[0])) || []).some((x) => km(r, x) < 0.15));
  const rows = [...g.rows.map((r) => { const x = r.slice(); x[12] = 0; return x; }), ...kept];  // Google's place id stays in g-<ISO>.json only
  fs.writeFileSync(new URL(`medical/med-${iso}.json`, ROOT), JSON.stringify({ at: new Date().toISOString(), emirate: city, rows }));
  return { osm: osmRows.length, google: g.rows.length, total: rows.length };
}
