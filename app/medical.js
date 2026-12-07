// Medical care: hospitals, every kind of clinic, labs, pharmacies and medical shops in 11 cities (OpenStreetMap, weekly),
// national chains and online health services, and this week's pharmacy and health deals.
// Files: medical/med-<ISO>.json rows = [name, kind, lat, lng, phone, open24h, area, website, hours, speciality, emergency]
const MED_KINDS = [['all', '🩺'], ['hospital', '🏥'], ['clinic', '👩‍⚕️'], ['lab', '🧪'], ['pharmacy', '💊'], ['supply', '🦽'], ['optician', '👓']];
const MED_SPECS = [['dental', '🦷'], ['eye', '👁️'], ['kids', '🧒'], ['women', '🤰'], ['skin', '✨'], ['heart', '❤️'], ['kidney', '🩸'], ['cancer', '🎗️'], ['physio', '🦵'], ['mental', '🧠'], ['imaging', '🩻'], ['blood', '🅱️'], ['homeo', '🌿']];
const MEDC = {}, MEDCH = { rows: null };
const MED_PAGE = 30;
function medLoad(iso) {
  if (!MEDC[iso]) { MEDC[iso] = 'loading'; fetch(`medical/med-${iso}.json`).then((r) => r.ok ? r.json() : { rows: [] }).catch(() => ({ rows: [] })).then((j) => { MEDC[iso] = j.rows || []; if (S.route.name === 'medical') render(true); }); }
  if (MEDCH.rows === null) { MEDCH.rows = 'loading'; fetch('medical/chains.json').then((r) => r.ok ? r.json() : { rows: [] }).catch(() => ({ rows: [] })).then((j) => { MEDCH.rows = j.rows || []; if (S.route.name === 'medical') render(true); }); }
}
function vMedical() {
  const city = emCity(), iso = EM_CITY[city][0];
  medLoad(iso);
  const kind = S.medKind || 'all', spec = S.medSpec || '', q = (S.medQ || '').trim().toLowerCase(), open24 = !!S.med24;
  const all = Array.isArray(MEDC[iso]) ? MEDC[iso] : [];
  const here = S.loc || { lat: EM_CITY[city][1], lng: EM_CITY[city][2] };
  const count = (k) => k === 'all' ? all.length : all.filter((r) => r[1] === k).length;
  let rows = all.filter((r) => (kind === 'all' || r[1] === kind) && (!spec || r[9] === spec) && (!open24 || r[5]) && (!q || (r[0] + ' ' + r[6]).toLowerCase().includes(q)));
  const list = rows.map((r) => ({ r, km: kmBetween(here, { lat: r[2], lng: r[3] }) })).sort((a, b) => a.km - b.km);
  const shown = list.slice(0, S.medMore || MED_PAGE);
  const specsHere = MED_SPECS.filter(([k]) => all.some((r) => r[9] === k && (kind === 'all' || r[1] === kind)));
  const tel = (n) => String(n || '').split(/[;,/]/)[0].replace(/[^\d+]/g, '');
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hoursOf = (h) => { if (!h || !h.includes(';')) return h; const d = DAYS[new Date().getDay()]; const p = h.split(';').map((x) => x.trim()).find((x) => x.startsWith(d)); return p ? t('md_today') + ' ' + p.slice(4) : ''; };
  const kindLabel = (r) => [t('md_k_' + r[1]), r[9] ? t('md_s_' + r[9]) : ''].filter(Boolean).join(' · ');
  const item = ({ r, km }) => `<li class="emrow"><div class="grow"><b>${esc(r[0])}</b>${r[5] ? ` <span class="badge ok">${esc(t('fu_24h'))}</span>` : ''}${r[10] ? ` <span class="badge">${esc(t('md_er'))}</span>` : ''}${r[13] ? ` <span class="note">★ ${esc(String(r[13]))} (${esc(String(r[14] || 0))})</span>` : ''}
    <div class="note">${esc([kindLabel(r), r[6], kmTxt(km)].filter(Boolean).join(' · '))}</div>${r[8] && !r[5] && hoursOf(r[8]) ? `<div class="note">${esc(t('hours'))}: ${esc(hoursOf(r[8]))}</div>` : ''}</div>
    ${tel(r[4]).length >= 5 ? `<a class="btn small" href="tel:${esc(tel(r[4]))}">${esc(t('call'))}</a>` : ''}${safeUrl(r[7]) ? `<a class="btn small" href="${esc(safeUrl(r[7]))}" target="_blank" rel="noopener nofollow">${esc(t('md_site'))} ↗</a>` : ''}<a class="btn small pri" href="https://www.google.com/maps/dir/?api=1&destination=${r[2]},${r[3]}" target="_blank" rel="noopener">${esc(t('em_dir'))}</a></li>`;
  const GQ = { all: 'hospital', hospital: 'hospital', clinic: 'clinic', lab: 'medical laboratory', pharmacy: 'pharmacy', supply: 'medical store', optician: 'optician' };
  const gq = spec ? `${t('md_s_' + spec)} ${kind === 'hospital' ? 'hospital' : 'clinic'}` : GQ[kind] || 'hospital';
  const gmap = S.loc ? `https://www.google.com/maps/search/${encodeURIComponent(gq)}/@${S.loc.lat},${S.loc.lng},14z` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(gq + ' ' + city)}`;
  const gbtn = `<a class="btn" href="${esc(gmap)}" target="_blank" rel="noopener">🗺️ ${esc(t('md_gmaps', { q: gq }))} ↗</a>`;
  const chains = Array.isArray(MEDCH.rows) ? MEDCH.rows.filter((c) => kind === 'all' || c.kind === kind || (kind === 'clinic' && c.kind === 'online')) : [];
  const deals = filterOffers(liveOffers(), { em: S.pf.em }).filter((o) => catKey(o.cat) === 'health').sort((a, b) => promoPct(b) - promoPct(a));
  const pharmacies = S.stores.filter((s) => !s.hidden && (s.cat === 'health' || ['pharmacy', 'optical'].includes(s.type)) && liveOffers().some((o) => o.storeId === s.id)).slice(0, 16);
  return `<div class="pagehead"><h1>🩺 ${esc(t('md_title'))}</h1><p class="sub">${esc(t('md_sub', { c: city }))}</p></div>
  <section class="medsos"><a class="emcall" href="tel:1122"><b>1122</b><span>${esc(t('em_n_rescue'))}</span></a><a class="emcall" href="tel:115"><b>115</b><span>${esc(t('em_n_edhi'))}</span></a><a class="btn" href="#emergency">🆘 ${esc(t('em_title'))}</a></section>
  <section class="panel" style="margin-top:14px">
    <div class="sech"><h2>${esc(S.loc ? t('md_near_you') : t('md_in', { c: city }))}</h2>${S.loc ? '' : `<button class="pri" data-act="emloc">📍 ${esc(t('em_locate'))}</button>`}</div>
    ${S.emErr ? `<p class="note" style="color:var(--redt)">${esc(S.emErr)}</p>` : ''}
    <div class="chips" role="group" aria-label="${esc(t('md_type'))}">${MED_KINDS.map(([k, ic]) => `<button class="chip${kind === k ? ' on' : ''}" data-act="medkind" data-v="${k}" aria-pressed="${kind === k}">${ic} ${esc(t('md_k_' + k))}${all.length ? ` <small>${count(k)}</small>` : ''}</button>`).join('')}</div>
    ${specsHere.length && ['all', 'clinic', 'hospital', 'lab'].includes(kind) ? `<div class="chips medspec" role="group" aria-label="${esc(t('md_spec'))}"><button class="chip${!spec ? ' on' : ''}" data-act="medspec" data-v="" aria-pressed="${!spec}">${esc(t('md_any'))}</button>${specsHere.map(([k, ic]) => `<button class="chip${spec === k ? ' on' : ''}" data-act="medspec" data-v="${k}" aria-pressed="${spec === k}">${ic} ${esc(t('md_s_' + k))}</button>`).join('')}</div>` : ''}
    <p class="note" style="margin:8px 0">${esc(t('md_gmaps_note'))} ${gbtn}</p>
    <div class="medbar"><input id="medq" type="search" value="${esc(S.medQ || '')}" placeholder="${esc(t('md_search'))}" aria-label="${esc(t('md_search'))}"><label class="note"><input type="checkbox" data-act="med24" ${open24 ? 'checked' : ''}> ${esc(t('md_24'))}</label></div>
    ${MEDC[iso] === 'loading' ? `<p class="note">…</p>` : shown.length ? `<p class="note">${esc(t('md_count', { n: list.length }))}</p><ul class="list emlist">${shown.map(item).join('')}</ul>${list.length > shown.length ? `<p><button data-act="medmore">${esc(t('md_more', { n: list.length - shown.length }))}</button></p>` : ''}` : `<p class="empty">${esc(all.length ? t('md_none') : t('md_soon'))}</p>`}
    <p class="note" style="margin-top:10px">${esc(t('md_note'))} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></p>
  </section>
  ${chains.length ? `<section class="sec"><div class="sech"><h2>${esc(t('md_chains'))}</h2></div><div class="medchains">${chains.map((c) => `<a class="panel medchain" href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener"><b>${esc(c.name)} ↗</b><span class="note">${esc(t('md_k_' + c.kind))} · ${esc(c.cities)}</span><span class="note">${esc(c.note)}</span></a>`).join('')}</div></section>` : ''}
  ${pharmacies.length ? `<section class="sec"><div class="sech"><h2>${esc(t('md_pharm'))}</h2><a href="#stores">${esc(t('see_all'))} ›</a></div><div class="hrow">${pharmacies.map((s) => `<a class="lcard" href="#store-${esc(s.id)}"><span class="mono" style="--k:${CATCOLOR.health}">${mark(s)}</span><b>${esc(s.name)}</b></a>`).join('')}</div></section>` : ''}
  ${rowSection(t('md_deals'), deals, 'category-health')}`;
}
function medAct(a, b) {
  if (a === 'medkind') { S.medKind = b.dataset.v; S.medSpec = ''; S.medMore = 0; render(true); return true; }
  if (a === 'medspec') { S.medSpec = b.dataset.v; S.medMore = 0; render(true); return true; }
  if (a === 'med24') { S.med24 = !S.med24; S.medMore = 0; render(true); return true; }
  if (a === 'medmore') { S.medMore = (S.medMore || MED_PAGE) + MED_PAGE * 2; render(true); return true; }
  return false;
}
let medTimer = 0;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'medq') return;
  clearTimeout(medTimer);
  medTimer = setTimeout(() => {
    S.medQ = e.target.value; S.medMore = 0; render(true);
    const el = document.getElementById('medq'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }, 250);
});
