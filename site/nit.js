// Camadas, indicadores e abas específicas de Niterói (visão de Defesa Civil).
// Encaixa-se no painel estadual (index.html): usa regLayer, LY, map, openDetail etc.
// Dados em D.nit, gerados por collector/collect.py.
const NESC = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nbr = (x, k = 1) => x == null ? '—' : Number(x).toLocaleString('pt-BR', {minimumFractionDigits: 0, maximumFractionDigits: k});
const NPER = [{l:'1 h', i:1, t:[1,5,25,50]}, {l:'4 h', i:2, t:[2,15,40,70]}, {l:'24 h', i:3, t:[5,30,60,90]}, {l:'96 h', i:4, t:[10,60,100,140]}, {l:'30 d', i:5, t:[50,150,250,400]}];
const NCOL = ['#b9c3cb', '#7fb8e0', '#2a73ad', '#e0701f', '#c92a2a'];
let nPer = 2; try { const v = localStorage.getItem('nit_npl_per'); if (v != null && +v >= 0 && +v < NPER.length) nPer = +v; } catch(e) {}
const nCol = (v, P) => v == null ? '#a6a39b' : NCOL[P.t.reduce((a, t, k) => v >= t ? k + 1 : a, 0)];
const nSirOn = s => s.st && !/desmob/i.test(s.st);
function nEstCol(n){ n = (n || '').toUpperCase();
  if (/M[ÁA]X|CRISE|EMERG/.test(n)) return '#c92a2a'; if (/ALERTA/.test(n)) return '#e0701f';
  if (/ATEN|OBSERV|MOBILIZ/.test(n)) return '#d9a514'; if (/NORMAL|VIGIL/.test(n)) return '#2b8a57'; return '#6b7f8e'; }
const WZC = {'alagamento':'#1971c2', 'via fechada':'#c92a2a', 'obstáculo':'#e0701f', 'acidente':'#7048e8'};


// ---------------------------------------------------------------- recorte: camadas só dentro de Niterói
// Pontos fora do município não são desenhados; linhas e polígonos só se tocam Niterói
// (o que passa da divisa fica sob o véu cinza). Limites, nomes e preenchimento base não entram no recorte.
const NKEEP = new Set(['nitmar', 'nitveil', 'nitedge', 'munfill', 'munland', 'munline', 'mun', 'rh', 'rhline', 'munlbl', 'rhlbl', 'lbl', 'osm']);
let NPOLY = null, NBND = null;
function nPoly(){
  if (NPOLY || typeof D === 'undefined' || !D) return NPOLY;
  const f = D.mun.features.find(x => x.properties.n === 'Niterói'); if (!f) return null;
  NPOLY = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates; NBND = L.geoJSON(f).getBounds().pad(.002); return NPOLY;
}
function nRing(r, x, y){ let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function inNit(la, lo){ const P = nPoly(); if (!P) return true; return P.some(poly => nRing(poly[0], lo, la) && !poly.slice(1).some(h => nRing(h, lo, la))); }
function nOut(l){
  if (window.NIT_ONLY === false || !nPoly()) return false;
  const pane = l.options && l.options.pane; if (pane && NKEEP.has(pane)) return false;
  if (l instanceof L.Marker || l instanceof L.CircleMarker) { const p = l.getLatLng(); return !inNit(p.lat, p.lng); }
  if (l instanceof L.Polyline) { try { const b = l.getBounds(); return b.isValid() && !NBND.intersects(b); } catch(e) { return false; } }
  return false;
}
{ const ma = L.Map.prototype.addLayer; L.Map.prototype.addLayer = function(l){ return nOut(l) ? this : ma.call(this, l); }; }
// camadas de risco por setor e favelas (desenhadas em canvas): recorta cada ladrilho no contorno de Niterói
function nClip(ctx, coords, size){
  const P = nPoly(); if (!P || window.NIT_ONLY === false) return;
  const o = L.point(coords.x * size.x, coords.y * size.y); ctx.beginPath();
  for (const poly of P) for (const ring of poly) ring.forEach(([lo, la], i) => { const q = map.project([la, lo], coords.z).subtract(o); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
  ctx.clip('evenodd');
}

// natureza do hospital: CNES (natureza jurídica, coletada pelo coletor) e, na falta, pelo nome
function hospNat(h){
  const N = (D.nit && D.nit.hosp_nat) || {}; if (N[h[0]]) return N[h[0]];
  if (h[2] === 73) return 'pub';
  if (/munic|estadual|federal|universit|^ses |sms |pol[ií]cia|militar|ex[eé]rcito|marinha|aeron|naval|fiocruz|inca\b|upa\b|seap|orencio|getulio vargas filho|psiqui[aá]trico de jurujuba|pol[ií]cl[ií]nica|funda[cç][aã]o municipal/i.test(h[1])) return 'pub';
  if (/santa casa|benefic|miseric|filantr|associa[cç][aã]o|irmandade|sociedade/i.test(h[1])) return 'fil';
  return 'priv';
}
window.NSW = {

  osm:'<i class="sq" style="background:#e8e3d8;border:1px solid #b9b3a6"></i>',
  npl:'<i class="dt" style="background:#2a73ad"></i>', nsr:'<span style="color:#6b7f8e;font-size:12px;line-height:1">▲</span>',
  nap:'<i class="sq" style="background:#2b8a57">+</i>', nnd:'<i class="dt" style="background:#7048e8;width:8px;height:8px"></i>',
  nar:'<i class="dt" style="background:rgba(25,113,194,.35);border:1.5px solid #0b3d91"></i>', nqr:'<i class="sq" style="background:#2b8a57"></i>', nwz:'<i class="dt" style="background:#1971c2"></i>', nbp:'<i class="sq" style="background:#2a73ad"></i>', nbc:'<i class="sq" style="background:#fd7e14"></i>', nbd:'<i class="sq" style="background:#e03131"></i>', nbf:'<i class="sq" style="background:#ffd43b"></i>', ntr:'<i class="ln" style="border-top:3px solid #e0701f"></i>',
  nrv:'<i class="sq" style="background:#a6a39b"></i>', nmr:'<i class="sq" style="background:#0b7285">~</i>', npv:'<i class="sq" style="background:#0d2233">P</i>'
};

function nitGo(la, lo, z){ if (la == null || la === 'null') return; map.flyTo([+la, +lo], z || 16, {duration: .6}); }
function nPin(la, lo, html, s, pane){ return L.marker([la, lo], {pane: pane || 'nit', icon: L.divIcon({className: '', html, iconSize: s || [18, 18], iconAnchor: [(s || [18, 18])[0] / 2, (s || [18, 18])[1] / 2]})}); }

function nitInit(){
  const N = D.nit; if (!N) return;
  map.createPane('nit').style.zIndex = 470; map.createPane('nitmar').style.zIndex = 595; map.createPane('nitl').style.zIndex = 445; map.createPane('osm').style.zIndex = 315;
  regLayer('osm', L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {pane: 'osm', maxZoom: 19, opacity: .85, attribution: '© colaboradores do OpenStreetMap'}));
  L.control.attribution({prefix: false, position: 'bottomright'}).addTo(map);
  // área de trabalho: Niterói e vizinhos de apoio; o resto fica fora do alcance do zoom
  const AREA = ['Niterói', 'São Gonçalo', 'Maricá', 'Itaboraí', 'Rio de Janeiro'];
  const B = L.geoJSON(D.mun.features.filter(f => AREA.includes(f.properties.n))).getBounds();
  map.setMaxBounds(B.pad(.04)); map.options.maxBoundsViscosity = 1;
  const fitMin = () => { const z = map.getBoundsZoom(B, false); map.setMinZoom(Math.floor(z * 4) / 4); };
  fitMin(); map.on('resize', fitMin);
  // vizinhos (e o restante do estado) em cinza; Niterói sem véu e com contorno forte
  map.createPane('nitveil').style.zIndex = 590; map.createPane('nitedge').style.zIndex = 408;
  L.geoJSON(D.mun.features.filter(f => f.properties.n !== 'Niterói'), {pane: 'nitveil', interactive: false,
    style: f => ({stroke: false, fillColor: AREA.includes(f.properties.n) ? '#8a8f94' : '#5f6368', fillOpacity: AREA.includes(f.properties.n) ? .42 : .6})}).addTo(map);
  L.geoJSON(D.mun.features.filter(f => f.properties.n === 'Niterói'), {pane: 'nitedge', interactive: false,
    style: {color: '#0d2233', weight: 3, opacity: .9, fill: false}}).addTo(map);
  window.nPluL = L.layerGroup(); nDrawPlu(); regLayer('npl', nPluL);
  const gs = L.layerGroup();
  (N.sir || []).forEach(s => { if (s.la) nPin(s.la, s.lo, `<svg width="18" height="18" viewBox="0 0 18 18"><path d="M9 2 16 15H2Z" fill="${nSirOn(s) ? '#c92a2a' : '#6b7f8e'}" stroke="#fff" stroke-width="1.5"/></svg>`)
    .bindTooltip(`<b>Sirene ${NESC(s.n)}</b> · Defesa Civil Niterói<br>${NESC(s.st || '?')}`, {className: 'tt', direction: 'top'}).addTo(gs); });
  regLayer('nsr', gs);
  const ga = L.layerGroup();
  (N.apoio || []).forEach(a => nPin(a.la, a.lo, `<svg width="16" height="16"><rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="#2b8a57" stroke="#fff" stroke-width="1.5"/><path d="M8 4.5v7M4.5 8h7" stroke="#fff" stroke-width="2"/></svg>`, [16, 16])
    .bindTooltip(`<b>Ponto de apoio</b><br>${NESC(a.n)}${a.e ? '<br>' + NESC(a.e) : ''}`, {className: 'tt', direction: 'top'}).addTo(ga));
  regLayer('nap', ga);
  const gn = L.layerGroup();
  (N.nudec || []).forEach(n => L.circleMarker([n.la, n.lo], {pane: 'nit', radius: 4, color: '#fff', weight: 1, fillColor: '#7048e8', fillOpacity: .85})
    .bindTooltip(`<b>NUDEC</b><br>${NESC(n.n)}`, {className: 'tt'}).addTo(gn));
  regLayer('nnd', gn);
  const gw = L.layerGroup();
  (N.waze?.a || []).forEach(a => L.circleMarker([a.la, a.lo], {pane: 'nit', radius: (a.tp === 'alagamento' ? 8 : 5) - (a.rec ? 0 : 2), color: '#fff', weight: 1.5, fillColor: WZC[a.tp] || '#868e96', fillOpacity: a.rec ? .95 : .4})
    .bindTooltip(`<b>Waze: ${NESC(a.tp)}</b>${a.rec ? '' : ' (relato antigo)'}<br>${NESC(a.rua || 'via sem nome')}${a.nit ? '' : ' · fora de Niterói'}<br>${NESC(a.sub || '')} · desde ${NESC(a.t || '?')}<br><span class="sub">relato de usuário, sem confirmação</span>`, {className: 'tt', direction: 'top'}).addTo(gw));
  regLayer('nwz', gw);
  const gq = L.layerGroup(), AR = N.alagrec || {};
  (AR.p || []).forEach(([la, lo, n, dias, ult, rua]) => L.circleMarker([la, lo], {pane: 'nit', radius: Math.min(16, 5 + dias * 1.6), color: '#0b3d91', weight: 1.5, fillColor: '#1971c2', fillOpacity: .35})
    .bindTooltip(`<b>Ponto de alagamento recorrente</b><br>${NESC(rua || 'via sem nome')}<br>${n} relatos em ${dias} dias diferentes · último em ${NESC(ult.slice(8, 10) + '/' + ult.slice(5, 7) + ' ' + ult.slice(11))}<span class="sub">Relatos do Waze acumulados pelo painel desde ${NESC((AR.ini || '').split('-').reverse().join('/'))}. Cada ponto reúne uma área de cerca de 150 m.</span>`, {className: 'tt', direction: 'top'}).addTo(gq));
  regLayer('nar', gq);
  const gA = L.layerGroup();
  (N.ar?.e || []).forEach(e => { if (e.la == null) return; const c = e.ok ? (IQC[e.cl] || '#868e96') : '#a6a39b';
    nPin(e.la, e.lo, `<svg width="20" height="20" viewBox="0 0 20 20"><rect x="2" y="2" width="16" height="16" rx="4" fill="${c}" stroke="#fff" stroke-width="2"/><text x="10" y="14" font-size="9" text-anchor="middle" fill="#fff" font-weight="700">ar</text></svg>`, [20, 20])
      .bindTooltip(nArTip(e), {className: 'tt', direction: 'top'}).addTo(gA); });
  regLayer('nqr', gA);
  const gt = L.layerGroup();
  (N.waze?.t || []).forEach(t => { if (t.c) L.polyline(t.c, {pane: 'nitl', color: (t.lvl || 0) >= 4 ? '#c92a2a' : '#e0701f', weight: 4, opacity: .85})
    .bindTooltip(`<b>${NESC(t.rua || 'Trecho')}</b><br>${t.vel != null ? 'Velocidade ' + nbr(t.vel, 0) + ' km/h' : ''}${t.atr != null ? ' · atraso ' + nbr(t.atr / 60, 0) + ' min' : ''}`, {className: 'tt', sticky: true}).addTo(gt); });
  regLayer('ntr', gt);
  const gr = L.layerGroup();
  (N.pluv?.rios || []).forEach(r => { if (r.la) nPin(r.la, r.lo, `<svg width="14" height="14"><rect x="1" y="1" width="12" height="12" fill="${r.age > 180 ? '#a6a39b' : '#2a73ad'}" stroke="#fff"/></svg>`, [14, 14])
    .bindTooltip(`<b>${NESC(r.n)}</b> · estação de nível SMDCG<br>${r.age > 180 ? 'Sem dado recente. Última leitura ' + NESC(r.t) : 'Leitura ' + NESC(r.t)}`, {className: 'tt', direction: 'top'}).addTo(gr); });
  regLayer('nrv', gr);
  const gm = L.layerGroup(), C = N.cfg || {};
  (N.mar?.pts || []).forEach(m => nPin(m.la, m.lo, `<div style="background:${(m.ondmax || 0) >= (C.onda_ressaca || 2.5) ? '#c92a2a' : '#0b7285'};color:#fff;border-radius:4px;padding:2px 6px;font:700 11px Inter,sans-serif;white-space:nowrap">${nbr(m.ond)} → ${nbr(m.ondmax)} m</div>`, [80, 20], 'nitmar')
    .bindTooltip(`<b>${NESC(m.n)}</b> (previsão)<br>Ondas agora ${nbr(m.ond)} m · máx. ${nbr(m.ondmax)} m em ${NESC(m.ondt)}<br>Nível do mar com maré: agora ${nbr(m.nm_agora, 2)} m · máx. ${nbr(m.nm_max, 2)} m em ${NESC(m.nm_t)}`, {className: 'tt', direction: 'top'}).addTo(gm));
  regLayer('nmr', gm);
  const gp = L.layerGroup();
  (N.prev?.pts || []).forEach(p => nPin(p.la, p.lo, `<div style="background:#0d2233;color:#fff;border-radius:4px;padding:2px 6px;font:600 11px Inter,sans-serif;white-space:nowrap">${nbr(p.p24, 0)} mm · ${p.gust} km/h</div>`, [96, 20])
    .bindTooltip(`<b>${NESC(p.n)}</b> (previsão Open-Meteo)<br>Pico ${nbr(p.p4)} mm em 4 h a partir de ${NESC(p.p4t)}<br>24 h ${nbr(p.p24)} mm · 48 h ${nbr(p.p48)} mm<br>Rajada ${p.gust} km/h (${NESC(p.gt)}) · sensação ${nbr(p.hi, 0)} °C`, {className: 'tt', direction: 'top'}).addTo(gp));
  regLayer('npv', gp);
  nitBairros();
}
function nDrawPlu(){
  const N = D.nit, P = NPER[nPer]; nPluL.clearLayers();
  (N.pluv?.st || []).forEach(s => { if (!s.la) return;
    const v = s.age > 60 ? null : s.v[P.i];
    L.circleMarker([s.la, s.lo], {pane: 'nit', radius: 8, color: '#fff', weight: 1.5, fillColor: nCol(v, P), fillOpacity: .95})
      .bindTooltip(`<b>${NESC(s.n)}</b> · Defesa Civil Niterói<br>Leitura ${NESC(s.t)}${s.age > 60 ? ' <b>(sem dado recente)</b>' : ''}<table class="ptt"><tr><td>1 h</td><td>4 h</td><td>24 h</td><td>96 h</td><td>30 d</td></tr><tr>${[1,2,3,4,5].map(i => `<td><b>${nbr(s.v[i])}</b></td>`).join('')}</tr></table><span class="sub">mm</span>`, {className: 'tt', direction: 'top'})
      .addTo(nPluL);
    if (v) L.marker([s.la, s.lo], {pane: 'nit', interactive: false, icon: L.divIcon({className: 'nvl', iconSize: [0, 0], html: `<span>${nbr(v)}</span>`})}).addTo(nPluL);
  });
}
function nSetPer(k){ nPer = k; try { localStorage.setItem('nit_npl_per', k); } catch(e) {} nDrawPlu(); nPerScale(); renderNit(); document.querySelectorAll('[data-np]').forEach(x => x.classList.toggle('on', +x.dataset.np === k)); }
function nPerScale(){ const el = document.getElementById('nscale'); if (!el) return; const P = NPER[nPer];
  el.innerHTML = NCOL.map((c, k) => `<span><i style="background:${c}"></i>${k === 0 ? '< ' + P.t[0] : k === 4 ? '≥ ' + P.t[3] : P.t[k - 1] + '–' + P.t[k]}</span>`).join('') + '<span class="u">mm</span>'; }
function nitLayerPanel(){
  const lab = document.querySelector('.lyr input[data-id=npl]')?.closest('label'); if (!lab) return;
  lab.insertAdjacentHTML('afterend', `<div class="pper">${NPER.map((x, i) => `<button data-np="${i}" class="${i === nPer ? 'on' : ''}">${x.l}</button>`).join('')}</div><div class="pscale" id="nscale"></div>`);
  document.querySelectorAll('[data-np]').forEach(b => b.onclick = () => nSetPer(+b.dataset.np)); nPerScale();
  const lb = document.querySelector('.lyr input[data-id=nbp]')?.closest('label');
  if (lb) { lb.insertAdjacentHTML('afterend', `<div class="pper">${NBP.L.map((x, i) => `<button data-nbp="${i}" class="${i === NBP.i ? 'on' : ''}">${x}</button>`).join('')}</div><div class="pscale" id="nbpscale"></div>`);
    document.querySelectorAll('[data-nbp]').forEach(b => b.onclick = () => nbpSet(+b.dataset.nbp)); nbpScale(); }
  nitLayerHelp();
}

function nitKpis(){
  const N = D.nit; if (!N) return;
  const k = N.kpi || {}, e = N.tempo?.estagio || {}, C = N.cfg || {};
  const it = [[`<span style="background:${nEstCol(e.n)};color:#fff;padding:0 7px;border-radius:3px">${NESC(e.n || '?')}</span>`, 'Estágio'],
    [k.h1 ? nbr(k.h1[1]) : '—', 'mm em 1 h'], [k.h24 ? nbr(k.h24[1]) : '—', 'mm em 24 h'], [k.h96 ? nbr(k.h96[1]) : '—', 'mm em 96 h'],
    [k.sir ?? '—', 'Sirenes tocando'], [k.alag ?? '—', `Alagam. Waze ${C.waze_recente_h || 3} h`],
    [k.onda != null ? nbr(k.onda) + ' m' : '—', 'Onda máx.'], ['<span id="nExp">…</span>', '<span id="nExpL">expostos em alerta</span>']];
  if (window.NIT_ONLY !== false) $('kpis').innerHTML = '';
  $('kpis').insertAdjacentHTML('afterbegin', `<div class="kgrp" style="margin-left:auto"><div class="kh">Niterói · Defesa Civil</div><div class="kr">${it.map(([v, l]) =>
    `<div class="kpi"><div class="v num">${v}</div><div class="l">${l}</div></div>`).join('')}</div></div>`);
  const g = document.querySelectorAll('#kpis > .kgrp'); if (g[1]) g[1].style.marginLeft = '0';
  if (window.NIT_ONLY !== false) { const hide = ['v-bo', 'v-rv']; if (!D.stations.length) hide.push('v-st');
    hide.forEach(v => { const tb = document.querySelector(`.tab[data-v="${v}"]`); if (tb) tb.style.display = 'none'; }); }
}

// ---------------------------------------------------------------- abas
function nRowGo(sel){ document.querySelectorAll(sel).forEach(r => r.onclick = () => nitGo(r.dataset.la, r.dataset.lo, +r.dataset.z || 16)); }
// Qualidade do ar oficial (SMDCG e INEA): classificação como publicada pelo órgão.
const IQC = {'Boa': '#2b8a57', 'Moderada': '#d4a514', 'Ruim': '#e8590c', 'Muito Ruim': '#c92a2a', 'Péssima': '#7048e8'};
function nArTip(e){
  const P = e.p ? Object.entries({MP10: e.p.mp10, 'MP2,5': e.p.mp25, 'O₃': e.p.o3, CO: e.p.co, 'NO₂': e.p.no2, 'SO₂': e.p.so2}).filter(([, v]) => v != null).map(([k, v]) => k + ' ' + nbr(v, 1)).join(' · ') : '';
  return `<b>Qualidade do ar · ${NESC(e.n)}</b> (${e.org === 'INEA' ? 'INEA, rede estadual' : 'Defesa Civil de Niterói'})${e.loc ? '<br>' + NESC(e.loc) : ''}<br>` +
    (e.ok ? `IQAr <b>${NESC(e.cl)}</b>${e.v != null ? ' (' + nbr(e.v, 0) + ')' : ''}${e.pol ? ' · poluente ' + NESC(e.pol) : ''}` : `<b>Leitura desconsiderada</b>: ${NESC(e.obs)}${e.cl ? ' (publicado: ' + NESC(e.cl) + ')' : ''}`) +
    `<br>${e.t ? 'Leitura ' + NESC(e.t) : ''}${P ? `<span class="sub">${P} (µg/m³; CO em ppm)</span>` : ''}`;
}
function nArHtml(){
  const A = D.nit.ar; if (!A || !A.e?.length) return '';
  return `<div class="blk"><h3>Qualidade do ar · estações oficiais</h3>` + A.e.map(e => `<div class="rcard" style="border-left-color:${e.ok ? IQC[e.cl] || '#868e96' : '#a6a39b'}"${e.la != null ? ` data-la="${e.la}" data-lo="${e.lo}"` : ''}><div class="h"><span>${NESC(e.n)} <span class="note">${e.org}</span></span><span class="rb" style="background:${e.ok ? IQC[e.cl] || '#868e96' : '#a6a39b'}">${e.ok ? NESC(e.cl) : 'desconsiderada'}</span></div>
    <div class="note">${e.ok ? `IQAr ${e.v != null ? nbr(e.v, 0) : ''}${e.pol ? ', poluente ' + NESC(e.pol) : ''}` : NESC(e.obs)}${e.t ? ' · leitura ' + NESC(e.t) : ''}${e.loc ? ' · ' + NESC(e.loc) : ''}</div></div>`).join('') +
    `<p class="note">${NESC(A.fonte)} Leitura da SMDCG com mais de 3 h, ou com valor impossível no ar ambiente, fica de fora e aparece em cinza. A página da SMDCG avisa que algumas estações estão em teste e calibração.</p></div>`;
}
function renderNit(){
  const N = D.nit; if (!N) return;
  const t = N.tempo || {}, e = t.estagio || {}, P = NPER[nPer];
  const av = (t.avisos || []).filter(a => a.tit || a.desc);
  const st = [...(N.pluv?.st || [])].sort((a, b) => (b.age > 60 ? -1 : b.v[P.i] ?? -1) - (a.age > 60 ? -1 : a.v[P.i] ?? -1));
  $('v-nit').innerHTML = `<div class="blk"><div class="rcard" style="border-left-color:${nEstCol(e.n)}"><div class="h"><span>Estágio operacional de Niterói</span><span class="rb" style="background:${nEstCol(e.n)}">${NESC(e.n || '?')}</span></div><div class="note">Definido pela Secretaria Municipal de Defesa Civil e Geotecnia (${NESC(e.t || '')}).</div></div></div>
    <div class="blk"><h3>Leitura da situação · ${NESC(N.gerado_txt || '')}</h3><ul style="margin:0;padding-left:18px">${(N.leitura || []).map(([a, b]) => `<li style="margin:3px 0"><b>${NESC(a)}</b> ${NESC(b)}</li>`).join('')}</ul>
      <div style="margin-top:8px"><button class="btn2" id="nCp">Copiar boletim de Niterói (WhatsApp)</button> <span class="note" id="nCpm"></span></div></div>
    <div class="blk"><h3>Avisos da Defesa Civil de Niterói</h3>${av.length ? av.map(a => `<p style="margin:4px 0"><b>${NESC(a.tit)}</b>${a.nivel ? ` · ${NESC(a.tit2 || '')}: ${NESC(a.nivel)}` : ''}<br><span class="note">${NESC(a.desc)}</span></p>`).join('') : '<p class="note">Sem aviso publicado.</p>'}</div>
    ${nArHtml()}
    <div class="blk"><h3>Previsão da meteorologia da SMDCG</h3><p><b>Hoje.</b> ${NESC(t.hoje || '—').replace(/\n+/g, ' ')}</p><p style="margin-top:4px"><b>Próximos dias.</b> ${NESC(t.amanha || '—').replace(/(pulalinha|\n)+/g, '<br>')}</p></div>
    <div class="blk"><h3>Estações acima das referências</h3>${(N.crit || []).length ? N.crit.map(c => `<p><b>${NESC(c.n)}</b>: ${NESC(c.c.join(', '))}</p>`).join('') : '<p class="note">Nenhuma.</p>'}
      <p class="note" style="margin-top:4px">Referências provisórias: ${N.cfg?.h1_alto} mm/1 h, ${N.cfg?.h24_alto} mm/24 h, ${N.cfg?.h96_alto} mm/96 h. Ajustar ao protocolo de sirenes da SMDCG.</p></div>
    <div class="secth">Pluviômetros da Defesa Civil de Niterói · leitura ${NESC(N.pluv?.ts || '')} · ordenado por ${P.l}</div>
    <table><thead><tr><th>Estação</th>${NPER.map((x, i) => `<th class="r" style="cursor:pointer" data-np="${i}">${x.l}${i === nPer ? ' ▾' : ''}</th>`).join('')}</tr></thead><tbody>
    ${st.map(s => `<tr class="row" data-la="${s.la}" data-lo="${s.lo}" data-z="15"${s.age > 60 ? ' style="opacity:.5"' : ''}><td><span class="sd" style="background:${s.age > 60 ? '#a6a39b' : nCol(s.v[P.i], P)}"></span><span class="sn">${NESC(s.n)}</span>${s.age > 60 ? `<div class="sr">sem dado desde ${NESC(s.t)}</div>` : ''}</td>${NPER.map(x => `<td class="r num">${nbr(s.v[x.i])}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <div class="blk"><h3>Estações de nível de rio e canal (SMDCG)</h3>${(N.pluv?.rios || []).map(r => `<p>${NESC(r.n)} <span class="note">${r.age > 180 ? 'sem dado recente, última leitura ' + NESC(r.t) : 'leitura ' + NESC(r.t)}</span></p>`).join('') || '<p class="note">Nenhuma.</p>'}</div>`;
  $('nCp').onclick = () => navigator.clipboard.writeText(N.wpp || '').then(() => $('nCpm').textContent = 'Copiado.', () => $('nCpm').textContent = 'Não foi possível copiar.');
  $('v-nit').querySelectorAll('th[data-np]').forEach(th => th.onclick = () => nSetPer(+th.dataset.np));
  nRowGo('#v-nit tr.row'); nRowGo('#v-nit .rcard[data-la]');
}
function renderNitSir(){
  const N = D.nit, S = N.sir || [], on = S.filter(nSirOn), A = N.apoio || [];
  $('v-nsa').innerHTML = `<div class="blk"><h3>Sirenes de Niterói · ${S.length}</h3>${on.length ? `<p><b style="color:#c92a2a">${on.length} fora de "desmobilizada":</b> ${on.map(s => NESC(s.n) + ' (' + NESC(s.st) + ')').join(', ')}</p>` : '<p>Todas desmobilizadas.</p>'}</div>
    <table><thead><tr><th>Sirene</th><th>Situação</th></tr></thead><tbody>${S.map(s => `<tr class="row" data-la="${s.la}" data-lo="${s.lo}"><td><span class="sn">${NESC(s.n)}</span></td><td><span class="rb" style="background:${nSirOn(s) ? '#c92a2a' : '#6b7f8e'}">${NESC(s.st || '?')}</span></td></tr>`).join('')}</tbody></table>
    <div class="secth">Pontos de apoio · ${A.length}</div><div class="search"><input type="search" id="nqa" placeholder="Buscar ponto de apoio ou rua" autocomplete="off"></div><div id="nla"></div>
    <div class="blk"><h3>NUDECs · ${(N.nudec || []).length}</h3><p class="note">Núcleos Comunitários de Defesa Civil (camada pública da SMDCG). Ligue "NUDECs" nas camadas.</p></div>`;
  const list = q => { const n = x => String(x || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase(); q = n(q);
    $('nla').innerHTML = A.filter(a => !q || n(a.n + ' ' + (a.e || '')).includes(q)).map(a => `<div class="mini" data-la="${a.la}" data-lo="${a.lo}"><span class="sd" style="background:#2b8a57"></span><div><b>${NESC(a.n)}</b><div class="sr">${NESC(a.e || '')}</div></div></div>`).join('') || '<p class="note" style="padding:0 16px">Nada encontrado.</p>';
    nRowGo('#nla .mini'); };
  list(''); $('nqa').oninput = e => list(e.target.value);
  nRowGo('#v-nsa tr.row');
  document.querySelector('#v-nsa').addEventListener('click', () => { if (!LY.nap.on) setLayer('nap', true); }, {once: true});
}
function renderNitTra(){
  const N = D.nit, A = N.waze?.a || [], T = N.waze?.t || [], RH = N.cfg?.waze_recente_h || 3;
  const ord = ['alagamento', 'via fechada', 'obstáculo', 'acidente'];
  const item = a => `<div class="mini" data-la="${a.la}" data-lo="${a.lo}"${a.rec ? '' : ' style="opacity:.6"'}><span class="sd" style="background:${WZC[a.tp]}"></span><div><b>${NESC(a.rua || 'Via sem nome')}</b>${a.nit ? '' : ' <span class="rb" style="background:#6b7f8e">fora de Niterói</span>'}<div class="sr">${NESC(a.sub || '')} · desde ${NESC(a.t || '?')}</div></div></div>`;
  const grp = (X, tit) => `<div class="blk"><h3>${tit}</h3>` + (X.length ? ord.map(k => { const x = X.filter(a => a.tp === k); return x.length ? `<p style="margin:8px 0 2px"><b>${k}</b> · ${x.length}</p>` + x.map(item).join('') : ''; }).join('') : '<p class="note">Nenhum.</p>') + '</div>';
  $('v-ntr').innerHTML = grp(A.filter(a => a.rec), `Alertas do Waze · últimas ${RH} h`) + grp(A.filter(a => !a.rec), `Ainda abertos no Waze · de ${RH} a 24 h atrás`) +
    (() => { const AR = N.alagrec || {}, P = AR.p || []; return `<div class="blk"><h3>Pontos de alagamento recorrentes · ${P.length}</h3>` +
      (P.length ? P.slice(0, 20).map(([la, lo, n, dias, ult, rua]) => `<div class="mini" data-la="${la}" data-lo="${lo}"><span class="sd" style="background:#1971c2"></span><div><b>${NESC(rua || 'via sem nome')}</b><div class="sr">${n} relatos em ${dias} dias · último ${NESC(ult.slice(8, 10) + '/' + ult.slice(5, 7))}</div></div></div>`).join('') : '<p class="note">Ainda sem ponto repetido em dias diferentes.</p>') +
      `<p class="note">${NESC(AR.fonte || '')}. ${AR.n || 0} relatos acumulados. Ligue "Alagamentos recorrentes" nas camadas.</p></div>`; })() +
    `<div class="blk"><h3>Trânsito lento ou parado · ${T.length} trecho(s)</h3><p class="note">Ligue "Trânsito lento (Waze)" nas camadas. Relatos de usuários do Waze, publicados pela Prefeitura, sem confirmação; um alerta antigo pode continuar aberto depois que a água baixou. Buracos e perigos genéricos são omitidos.</p></div>`;
  nRowGo('#v-ntr .mini');
}
// Maré oficial (DHN, Ilha Fiscal): curva das próximas 48 h interpolada entre preamares e baixa-mares, e a tabela.
function nitMareHtml(){
  const M = D.nit.mare; if (!M || !M.ev?.length) return '';
  const E = M.ev.map(e => ({...e, d: new Date(e.iso)})), now = new Date();
  const t0 = now.getTime() - 2 * 36e5, t1 = now.getTime() + 46 * 36e5;
  const W = 640, H = 120, px = t => (t - t0) / (t1 - t0) * W, lo = -0.3, hi = 1.6, py = h => H - (h - lo) / (hi - lo) * H;
  let pts = [];
  for (let i = 0; i < E.length - 1; i++) { const a = E[i], b = E[i + 1];
    for (let k = 0; k <= 12; k++) { const f = k / 12, t = a.d.getTime() + f * (b.d - a.d); if (t < t0 || t > t1) continue;
      pts.push(px(t).toFixed(1) + ',' + py(a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * f)) / 2).toFixed(1)); } }
  const hr = h => `<line x1="0" x2="${W}" y1="${py(h)}" y2="${py(h)}" stroke="#adb5bd" stroke-dasharray="3 3"/><text x="2" y="${py(h) - 2}" font-size="10" fill="#868e96">${nbr(h, 1)} m</text>`;
  const mk = E.filter(e => e.d >= t0 && e.d <= t1).map(e => { const c = e.tp === 'P' && e.h >= M.alta ? '#e8590c' : '#0b7285';
    return `<circle cx="${px(e.d)}" cy="${py(e.h)}" r="3.5" fill="${c}"/><text x="${px(e.d)}" y="${e.tp === 'P' ? py(e.h) - 6 : py(e.h) + 14}" font-size="10" text-anchor="middle" fill="${c}">${e.t.slice(6)}</text>`; }).join('');
  const dias = []; for (let d = new Date(t0); d.getTime() < t1; d = new Date(d.getTime() + 36e5)) if (d.getHours() === 0) dias.push(`<line x1="${px(d)}" x2="${px(d)}" y1="0" y2="${H}" stroke="#dee2e6"/><text x="${px(d) + 3}" y="${H - 3}" font-size="10" fill="#868e96">${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}</text>`);
  const svg = `<svg viewBox="0 -14 ${W} ${H + 22}" style="width:100%;height:auto;display:block">${dias.join('')}${hr(0)}${hr(M.alta)}<polyline points="${pts.join(' ')}" fill="none" stroke="#1c7ed6" stroke-width="2"/>${mk}<line x1="${px(now.getTime())}" x2="${px(now.getTime())}" y1="-10" y2="${H}" stroke="#c92a2a"/><text x="${px(now.getTime()) + 3}" y="-3" font-size="10" fill="#c92a2a">agora</text></svg>`;
  const linhas = E.filter(e => e.d >= now - 36e5).map(e => { const alta = e.tp === 'P' && e.h >= M.alta, co = (M.coin || []).some(c => c.iso === e.iso);
    return `<tr${co ? ' style="background:#fff0f0"' : ''}><td>${NESC(e.t)}</td><td>${e.tp === 'P' ? 'Preamar' : 'Baixa-mar'}</td><td class="r num"${alta ? ' style="color:#e8590c;font-weight:700"' : ''}>${nbr(e.h, 2)} m</td><td class="r num"${co ? ' style="color:#c92a2a;font-weight:700"' : ''}>${e.tp === 'P' && e.mm != null ? nbr(e.mm) + ' mm' : ''}</td></tr>`; }).join('');
  const co = (M.coin || []).map(c => `<div class="rcard" style="border-left-color:#c92a2a"><div class="h"><span>Preamar alta com chuva</span><span class="num">${nbr(c.h, 2)} m · ${nbr(c.mm)} mm</span></div><div class="note">Preamar às ${NESC(c.t)} com cerca de ${nbr(c.mm)} mm de chuva prevista entre 2 h antes e 2 h depois. Com a maré alta, galerias e canais que desaguam na baía escoam devagar: mais chance de alagamento nas áreas baixas junto à baía.</div></div>`).join('');
  return `<div class="blk"><h3>Maré oficial · próximas 48 h</h3>${co}${svg}
    <table><thead><tr><th>Horário</th><th>Maré</th><th class="r">Altura</th><th class="r">Chuva ±2 h</th></tr></thead><tbody>${linhas}</tbody></table>
    <p class="note">${NESC(M.fonte)} Curva entre os extremos por interpolação, só ilustrativa. Destaque laranja: preamar a partir de ${nbr(M.alta, 1)} m; vermelho: preamar alta com ${nbr(M.mmref, 0)} mm ou mais de chuva prevista na janela (critérios provisórios, a ajustar com a SMDCG). Tábua válida até ${NESC(M.ate)}.</p></div>`;
}
function renderNitMar(){
  const N = D.nit, M = N.mar?.pts || [], P = N.prev?.pts || [], C = N.cfg || {};
  const dir = g => ['N','NE','L','SE','S','SO','O','NO'][Math.round((g || 0) / 45) % 8];
  $('v-nmr').innerHTML = nitMareHtml() + `<div class="blk"><h3>Mar e ressaca · próximas 48 h</h3>` + M.map(m => `<div class="rcard" style="border-left-color:${(m.ondmax || 0) >= C.onda_ressaca ? '#c92a2a' : '#0b7285'}"><div class="h"><span>${NESC(m.n)}</span><span class="num">${nbr(m.ondmax)} m</span></div>
      <div class="note">Ondas agora ${nbr(m.ond)} m de ${dir(m.dir)}, período ${nbr(m.per, 0)} s; máximo ${nbr(m.ondmax)} m em ${NESC(m.ondt)}. Nível do mar com maré: agora ${nbr(m.nm_agora, 2)} m, máximo ${nbr(m.nm_max, 2)} m em ${NESC(m.nm_t)}.</div></div>`).join('') +
    `<p class="note">${NESC(N.mar?.fonte || '')}. Referência de ressaca: ondas a partir de ${nbr(C.onda_ressaca)} m.</p></div>
    <div class="secth">Chuva, vento e calor previstos por região de Niterói · 48 h</div>
    <table><thead><tr><th>Região</th><th class="r">Pico 4 h</th><th class="r">24 h</th><th class="r">Rajada</th><th class="r">Sensação</th></tr></thead><tbody>` +
    P.map(p => `<tr class="row" data-la="${p.la}" data-lo="${p.lo}" data-z="13"><td><span class="sn">${NESC(p.n)}</span><div class="sr">pico ${NESC(p.p4t)} · rajada ${NESC(p.gt)}</div></td><td class="r num">${nbr(p.p4)}</td><td class="r num">${nbr(p.p24)}</td>
      <td class="r num"${p.gust >= 60 ? ' style="color:#c92a2a;font-weight:700"' : ''}>${p.gust}</td><td class="r num"${p.hi >= 41 ? ' style="color:#c92a2a;font-weight:700"' : ''}>${nbr(p.hi, 0)} °C</td></tr>`).join('') + '</tbody></table>' +
    `<div class="note" style="padding:10px 16px">mm de chuva; rajada em km/h (60 a 100 km/h é a faixa laranja do INMET); sensação térmica pelo índice de calor NOAA. ${NESC(N.prev?.fonte || '')}. As abas Calor e Vento trazem a visão estadual.</div>`;
  nRowGo('#v-nmr tr.row');
}
function renderNitViz(){
  const N = D.nit, O = N.viz?.obm || [];
  const hm = m => m == null ? '—' : m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m + ' min';
  $('v-nvz').innerHTML = `<div class="secth">Quartéis do CBMERJ que podem apoiar Niterói · tempo por estrada até o 3º GBM</div><table><thead><tr><th>Unidade</th><th>Situação</th><th class="r">até 3º GBM</th></tr></thead><tbody>` +
    [...O].sort((a, b) => (a.m !== 'Niterói') - (b.m !== 'Niterói') || (a.t3 ?? 999) - (b.t3 ?? 999)).map(u => `<tr class="row"${u.m === 'Niterói' ? ` data-c="${NESC(u.c)}"` : ''}><td><span class="sn">${NESC(u.d)}</span><div class="sr">${NESC(u.m)} · ${NESC(u.cba)}${u.grd ? ' · GRD' : ''}${u.esp ? ' · especializada' : ''}</div></td>
      <td>${u.nv ? `<span class="rb" style="background:${u.nv > 1 ? '#c92a2a' : '#e0701f'}">alerta ${u.nv}</span>` : u.w ? '<span class="rb" style="background:#d4a514">observar</span>' : '<span class="rb" style="background:#2b8a57">sem alerta</span>'}</td><td class="r num">${u.m === 'Niterói' && u.t3 == null ? 'em Niterói' : hm(u.t3)}</td></tr>`).join('') + '</tbody></table>' +
    `<div class="note" style="padding:10px 16px">Lista de apoio: quartéis de Niterói, São Gonçalo, Maricá, Itaboraí e os do Rio mais próximos, com a situação de cada um no monitor estadual. O tempo de deslocamento vem da matriz de rotas do monitor estadual (só unidades com GRD). Clique num quartel de Niterói para ver o detalhe. Unidades especializadas só com ordem superior.</div>`;
  $('v-nvz').querySelectorAll('tr.row[data-c]').forEach(r => r.onclick = () => showObm(r.dataset.c));
}
function nitRender(){ if (!D.nit) return; renderNitBai(); renderNit(); renderNitSir(); renderNitTra(); renderNitMar(); renderNitViz(); }

// ---------------------------------------------------------------- foco: alertas e monitoramento só de Niterói
// Filtra os dados estaduais antes de montar o painel; as abas estaduais passam a mostrar só Niterói.
function nitFilter(){
  if (window.NIT_ONLY === false) return;
  const NM = 'Niterói', inN = (la, lo) => inNit(la, lo);
  if (D.plu) D.plu.st = D.plu.st.filter(s => s[2] === NM && s[6] !== 'N');   // os da SMDCG ficam na camada própria de Niterói
  D.stations = (D.stations || []).filter(s => (s.mun || '').startsWith(NM) || (s.down || []).includes(NM));
  if (D.obm) { D.obm.u = D.obm.u.filter(u => u.m === NM); const C = new Set(D.obm.u.map(u => u.c));
    if (D.obm.cells) D.obm.cells.features = D.obm.cells.features.filter(f => C.has(f.properties.c)); }
  if (D.sirenes) D.sirenes.s = D.sirenes.s.filter(s => s[4] === NM && s[12] !== 'Defesa Civil de Niterói');   // idem
  if (D.forecast) D.forecast.pts = D.forecast.pts.filter(p => inN(p.lat, p.lon));
  if (D.calor) D.calor.m = D.calor.m.filter(x => x[0] === NM);
  if (D.focos) D.focos.f = D.focos.f.filter(f => inN(f[0], f[1]));
  const pt = x => Array.isArray(x) ? (typeof x[0] === 'number' ? [x[0], x[1]] : [x[2], x[3]]) : [x.la ?? x.lat, x.lo ?? x.lon];
  if (D.focos10 && Array.isArray(D.focos10.f)) D.focos10.f = D.focos10.f.filter(f => { const [a, b] = pt(f); return a == null || inN(a, b); });
  if (D.abrigos && Array.isArray(D.abrigos.e)) D.abrigos.e = D.abrigos.e.filter(x => { const [a, b] = pt(x); return a == null || inN(a, b); });
  if (D.ondas && Array.isArray(D.ondas.p)) D.ondas.p = D.ondas.p.filter(x => x[1] > -23.12 && x[1] < -22.80 && x[2] > -43.25 && x[2] < -42.85);
  if (D.riscofogo && D.riscofogo.m) D.riscofogo.m = {[NM]: D.riscofogo.m[NM]};
  if (D.hosp && Array.isArray(D.hosp.h)) D.hosp.h = D.hosp.h.filter(h => h[5] === NM);
  ['inmet_calor', 'inmet_vento'].forEach(k => { if (D[k]) D[k] = D[k].filter(a => (a.ms || []).includes(NM)); });
  if (D.impacto) { const I = D.impacto; I.chuva = (I.chuva || []).filter(z => z.mun === NM); I.rings = (I.rings || []).filter(r => r[3] === NM);
    I.hid = (I.hid || []).filter(h => h.mun === NM); I.geo = (I.geo || []).filter(h => h.mun === NM);
    I.tot = {expP: I.chuva.reduce((a, z) => a + (z.expP || 0), 0), ridP: I.chuva.reduce((a, z) => a + (z.ridP || 0), 0), rinP: I.chuva.reduce((a, z) => a + (z.rinP || 0), 0),
             nfcu: I.chuva.reduce((a, z) => a + (z.nfcu || 0), 0), hidRin: I.hid.reduce((a, h) => a + (h.rinP || 0), 0)}; }
}

// ---------------------------------------------------------------- risco por bairro (chuva/alagamento, deslizamento e fogo)
// Base: população dos setores do CEPEDEC em risco alto e muito alto, somada por bairro (nit/bairros.json).
// Agora: base cruzada com a chuva medida no pluviômetro da SMDCG mais próximo (deslizamento e alagamento)
// ou com o risco de fogo do INPE, a chuva recente e a umidade prevista (fogo). Estimativa do painel, não nível oficial.
const NB = {B: null, mode: 'agora'};
const NBK = [{t:'Normal', c:'#8ce99a'}, {t:'Atenção', c:'#ffd43b'}, {t:'Alerta', c:'#fd7e14'}, {t:'Alerta máximo', c:'#e03131'}];
const NBB = [{t:'Baixo', c:'#e9ecef'}, {t:'Médio', c:'#ffe066'}, {t:'Alto', c:'#ff922b'}, {t:'Muito alto', c:'#c92a2a'}];
const NBH = {nbp: {t:'Chuva prevista'}, nbd: {t:'Deslizamento', a:'d4', b:'d5'}, nbc: {t:'Chuva e alagamento', a:'n4', b:'n5'}, nbf: {t:'Incêndio em vegetação', a:'f2', b:'f3'}};
function nbBase(b, k){ const h = NBH[k], e = (b[h.a] || 0) + (b[h.b] || 0), s = b.pes ? e / b.pes : 0;
  return {e, s, k: e === 0 ? 0 : s < .05 ? 0 : s < .2 ? 1 : s < .4 ? 2 : 3}; }
function nbPlu(b){
  const S = (D.nit.pluv?.st || []).filter(s => s.age <= 60 && s.la);
  if (!S.length) return null;
  const d = s => Math.hypot(s.la - b.la, (s.lo - b.lo) * .92);
  const s = S.reduce((a, x) => d(x) < d(a) ? x : a); return {s, km: d(s) * 111};
}
function nbNow(b, k){
  const base = nbBase(b, k), p = nbPlu(b); let g = 0, why = '';
  if (k !== 'nbf') {
    if (!p) return {base, n: null, why: 'sem leitura recente dos pluviômetros'};
    const [, h1, h4, h24, h96] = p.s.v.map(x => x || 0);
    const T = k === 'nbd' ? [[15, 30, 80], [25, 60, 120], [40, 90, 140]] : [[15, 30, 50], [25, 50, 80], [40, 70, 110]];
    const v = k === 'nbd' ? [h1, h24, h96] : [h1, h4, h24];
    T.forEach((t, i) => { if (v.some((x, j) => x >= t[j])) g = i + 1; });
    why = `${p.s.n} (${nbr(p.km, 1)} km): ${nbr(h1)} mm em 1 h, ${nbr(h4)} em 4 h, ${nbr(h24)} em 24 h, ${nbr(h96)} em 96 h`;
  } else {
    const R = D.riscofogo?.m?.['Niterói']?.[0], rk = R ? (R[0] < 40 ? 0 : R[0] < 70 ? 1 : R[0] < 95 ? 2 : 3) : 0;
    const h96 = p ? (p.s.v[4] || 0) : 0, h24 = p ? (p.s.v[3] || 0) : 0;
    const P = D.nit.prev?.pts || [], pv = P.length ? P.reduce((a, x) => Math.hypot(x.la - b.la, x.lo - b.lo) < Math.hypot(a.la - b.la, a.lo - b.lo) ? x : a) : null;
    g = rk; if (h96 < 2 && pv && pv.rhmin < 40) g = Math.min(3, g + 1); if (h24 >= 10) g = 0;
    const fo = [...(D.focos?.f || []), ...(D.focos10?.f || [])].some(f => { const la = typeof f[0] === 'number' ? f[0] : f[2], lo = typeof f[0] === 'number' ? f[1] : f[3]; return Math.hypot(la - b.la, (lo - b.lo) * .92) * 111 < 1.5; });
    if (fo) g = 3;
    why = `risco de fogo INPE hoje: ${R ? (R[0] / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2}) : 'sem valor (área urbana)'}; chuva ${nbr(h24)} mm em 24 h e ${nbr(h96)} em 96 h${pv ? `; umidade mínima prevista ${pv.rhmin}%` : ''}${fo ? '; <b>foco de calor detectado a menos de 1,5 km</b>' : ''}`;
  }
  return {base, n: 0, g, why};
}
function nbLevel(b, k){ const r = nbNow(b, k); if (r.n == null) return r; r.n = Math.max(0, Math.min(3, r.g - (base => base >= 2 ? 0 : base === 1 ? 1 : 2)(r.base.k))); return r; }
function nbTip(b, k){
  const r = nbLevel(b, k), B = r.base, H = NBH[k];
  return `<b>${NESC(b.n)}</b> · ${H.t}` + (NB.mode === 'agora' && r.n != null ? `<br>Agora: <b style="color:${NBK[r.n].c === '#ffd43b' ? '#9a7200' : NBK[r.n].c}">${NBK[r.n].t}</b> <span class="sub">estimativa do painel, não é nível oficial</span>` : '') +
    `<br>Risco de base: <b>${NBB[B.k].t}</b> · ${nbr(B.e, 0)} de ${nbr(b.pes, 0)} moradores (${nbr(B.s * 100, 0)}%) em setor de risco alto ou muito alto` +
    `<span class="sub">${r.why || ''}</span>` + (b.com?.length && k !== 'nbf' ? `<span class="sub">Comunidades em setor de risco: ${b.com.map(([n, p]) => NESC(n) + ' (' + nbr(p, 0) + ')').join('; ')}</span>` : '') +
    `<span class="sub">${nbr(b.c9, 0)} crianças até 9 anos · ${nbr(b.i70, 0)} idosos 70+ · ${nbr(b.pcd, 0)} com deficiência no bairro (Censo 2022)</span>`;
}
const NBP = {i: 2, L: ['6 h', '12 h', '24 h', '48 h'], T: [[1, 5, 15, 30], [2, 10, 25, 45], [5, 15, 40, 70], [10, 30, 60, 100]]};
try { const v = localStorage.getItem('nit_nbp'); if (v != null && +v >= 0 && +v < 4) NBP.i = +v; } catch(e) {}
function nbpOf(b){ return D.nit.prevb?.b?.[b.n] || null; }
function nbpCol(v){ const t = NBP.T[NBP.i]; return v == null ? '#dee2e6' : NCOL[t.reduce((a, x, k) => v >= x ? k + 1 : a, 0)]; }
function nbpTip(b){ const x = nbpOf(b);
  if (!x) return `<b>${NESC(b.n)}</b><br>Previsão por bairro ainda não coletada.`;
  return `<b>${NESC(b.n)}</b> · chuva prevista<table class="ptt"><tr><td>6 h</td><td>12 h</td><td>24 h</td><td>48 h</td></tr><tr>${x.slice(0, 4).map(v => `<td><b>${nbr(v)}</b></td>`).join('')}</tr></table>` +
    `<span class="sub">mm · pico de ${nbr(x[6])} mm/h em ${NESC(x[5])}${x[4] != null ? ` · chance de chuva até ${x[4]}% nas próximas 24 h` : ''}</span><span class="sub">Open-Meteo, previsão do modelo para o ponto (${NESC(D.nit.prevb.ts)}). Não é previsão oficial; bairros vizinhos costumam cair na mesma célula do modelo.</span>`; }
function nbpSet(i){ NBP.i = i; try { localStorage.setItem('nit_nbp', i); } catch(e) {} nbDraw(); nbpScale(); document.querySelectorAll('[data-nbp]').forEach(x => x.classList.toggle('on', +x.dataset.nbp === i)); }
function nbpScale(){ const el = document.getElementById('nbpscale'); if (!el) return; const t = NBP.T[NBP.i];
  el.innerHTML = NCOL.map((c, k) => `<span><i style="background:${c}"></i>${k === 0 ? '< ' + t[0] : k === 4 ? '≥ ' + t[3] : t[k - 1] + '–' + t[k]}</span>`).join('') + '<span class="u">mm</span>'; }
function nbStyle(b, k){
  if (k === 'nbp') { const x = nbpOf(b); return {pane: 'nitb', color: '#495057', weight: .8, fillColor: nbpCol(x ? x[NBP.i] : null), fillOpacity: .6}; }
  const r = nbLevel(b, k);
  const c = NB.mode === 'agora' ? (r.n == null ? '#adb5bd' : NBK[r.n].c) : NBB[r.base.k].c;
  return {pane: 'nitb', color: '#495057', weight: .8, fillColor: c, fillOpacity: NB.mode === 'agora' && r.n === 0 ? .25 : .55}; }
function nbDraw(){
  if (!NB.B) return;
  nbExp();
  Object.keys(NBH).forEach(k => { const g = NB[k]; g.clearLayers();
    NB.B.b.forEach(b => L.geoJSON(b.g, {style: () => nbStyle(b, k)}).bindTooltip(() => k === 'nbp' ? nbpTip(b) : nbTip(b, k), {className: 'tt', sticky: true}).addTo(g)); });
  renderNitBai();
}
function nitBairros(){
  map.createPane('nitb').style.zIndex = 345;
  Object.keys(NBH).forEach(k => { NB[k] = L.layerGroup(); regLayer(k, NB[k]); });
  fetch('nit/bairros.json?v=1').then(r => r.json()).then(j => { NB.B = j; nbDraw(); }).catch(e => { const el = document.getElementById('v-nba'); if (el) el.innerHTML = '<div class="note" style="padding:16px">Não foi possível carregar os bairros.</div>'; });
  // camadas de bairro são exclusivas entre si
  const prev = window.setLayer;
  window.setLayer = function(id, on){ if (on && NBH[id]) Object.keys(NBH).forEach(k => { if (k !== id && LY[k] && LY[k].on) prev(k, false); }); return prev.apply(this, arguments); };
}
// pessoas expostas agora: moradores de setores de risco alto ou muito alto (deslizamento ou inundação)
// nos bairros em alerta ou alerta máximo; idosos e crianças proporcionais à população exposta
function nbExp(){
  const el = document.getElementById('nExp'); if (!el || !NB.B) return;
  let p = 0, c9 = 0, i70 = 0; const bs = [];
  NB.B.b.forEach(b => {
    const d = nbLevel(b, 'nbd'), c = nbLevel(b, 'nbc'); let e = 0;
    if ((d.n ?? 0) >= 2) e = Math.max(e, (b.d4 || 0) + (b.d5 || 0));
    if ((c.n ?? 0) >= 2) e = Math.max(e, (b.n4 || 0) + (b.n5 || 0));
    if (e > 0) { p += e; const f = b.pes ? e / b.pes : 0; c9 += b.c9 * f; i70 += b.i70 * f; bs.push([b.n, e]); }
  });
  bs.sort((a, b) => b[1] - a[1]);
  el.textContent = p ? nbr(p, 0) : '0';
  const k = el.closest('.kpi');
  if (k) k.title = p ? `Moradores em setor de risco alto ou muito alto (CEPEDEC) nos ${bs.length} bairros em alerta pela estimativa do painel: cerca de ${nbr(i70, 0)} idosos 70+ e ${nbr(c9, 0)} crianças até 9 anos. Maiores: ${bs.slice(0, 5).map(([n, e]) => n + ' ' + nbr(e, 0)).join(', ')}. Estimativa, não é nível oficial.` : 'Nenhum bairro em alerta pela estimativa do painel.';
  NB.exp = {p, c9, i70, bs};
}
function nbSetMode(m){ NB.mode = m; document.querySelectorAll('[data-nbm]').forEach(x => x.classList.toggle('on', x.dataset.nbm === m)); nbDraw(); }
function renderNitBai(){
  const el = document.getElementById('v-nba'); if (!el || !NB.B) return;
  const rows = NB.B.b.map(b => ({b, d: nbLevel(b, 'nbd'), c: nbLevel(b, 'nbc'), f: nbLevel(b, 'nbf'), p: nbpOf(b)}));
  const key = x => NB.mode === 'agora' ? Math.max(x.d.n ?? 0, x.c.n ?? 0, x.f.n ?? 0) * 10 + Math.max(x.d.base.k, x.c.base.k, x.f.base.k) : Math.max(x.d.base.k, x.c.base.k, x.f.base.k) * 1e7 + x.d.base.e + x.c.base.e;
  rows.sort((a, b) => key(b) - key(a));
  const cell = (r) => NB.mode === 'agora' ? (r.n == null ? '—' : `<span class="rb" style="background:${NBK[r.n].c};color:${r.n === 1 ? '#3d3000' : r.n === 0 ? '#1b4d2b' : '#fff'}">${NBK[r.n].t}</span>`)
    : `<span class="rb" style="background:${NBB[r.base.k].c};color:${r.base.k <= 1 ? '#333' : '#fff'}">${NBB[r.base.k].t}</span>`;
  const alerta = rows.filter(x => NB.mode === 'agora' && Math.max(x.d.n ?? 0, x.c.n ?? 0, x.f.n ?? 0) >= 2).map(x => x.b.n);
  el.innerHTML = `<div class="blk"><h3>Risco por bairro · Niterói</h3>
      <div class="cday" style="margin:6px 0"><button type="button" data-nbm="agora" class="${NB.mode === 'agora' ? 'on' : ''}">Agora (chuva e fogo)</button><button type="button" data-nbm="base" class="${NB.mode === 'base' ? 'on' : ''}">Risco de base</button></div>
      <p class="note">${NB.mode === 'agora' ? 'Estimativa do painel, não é nível oficial: cruza o risco de base do bairro com a chuva medida no pluviômetro da SMDCG mais próximo e, no fogo, com o risco de fogo do INPE, a chuva recente e a umidade prevista. O nível oficial é o estágio da SMDCG.' : 'Parte dos moradores em setores de risco alto ou muito alto do CEPEDEC: baixo (menos de 5%), médio (5 a 20%), alto (20 a 40%), muito alto (40% ou mais).'}</p>
      ${alerta.length ? `<p><b style="color:#c92a2a">Em alerta agora:</b> ${alerta.map(NESC).join(', ')}.</p>` : ''}
      <p class="note">Ligue no mapa: <a class="lnk" href="#" data-nbl="nbc">chuva e alagamento</a> · <a class="lnk" href="#" data-nbl="nbd">deslizamento</a> · <a class="lnk" href="#" data-nbl="nbf">fogo</a> · <a class="lnk" href="#" data-nbl="nbp">chuva prevista</a> (um por vez).</p>${D.nit.prevb ? `<p class="note">Chuva prevista por bairro: Open-Meteo, ${NESC(D.nit.prevb.ts)}. Não é previsão oficial.</p>` : ''}</div>
    <div style="overflow-x:auto"><table style="font-size:12px"><thead><tr><th>Bairro</th><th>Alaga- mento</th><th>Desliza- mento</th><th>Fogo</th><th class="r">Prev. 24 h (mm)</th></tr></thead><tbody>` +
    rows.map(x => `<tr class="row" data-la="${x.b.la}" data-lo="${x.b.lo}" data-z="14"><td><span class="sn">${NESC(x.b.n)}</span><div class="sr">${nbr(x.b.pes, 0)} moradores</div></td><td>${cell(x.c)}</td><td>${cell(x.d)}</td><td>${cell(x.f)}</td><td class="r num">${x.p ? nbr(x.p[2]) : '—'}</td></tr>`).join('') +
    `</tbody></table></div><div class="note" style="padding:10px 16px">${NESC(NB.B.fonte)}. Gatilhos de chuva provisórios (deslizamento: 15/25/40 mm em 1 h, 30/60/90 mm em 24 h ou 80/120/140 mm em 96 h; alagamento: 15/25/40 mm em 1 h, 30/50/70 mm em 4 h ou 50/80/110 mm em 24 h para atenção/alerta/alerta máximo), a calibrar com o protocolo da SMDCG. Bairro de risco de base baixo desce dois níveis; médio, um.</div>`;
  el.querySelectorAll('[data-nbm]').forEach(b => b.onclick = () => nbSetMode(b.dataset.nbm));
  el.querySelectorAll('[data-nbl]').forEach(a => a.onclick = e => { e.preventDefault(); setLayer(a.dataset.nbl, true); });
  nRowGo('#v-nba tr.row');
}

// ---------------------------------------------------------------- explicação breve de cada camada (ao parar o mouse)
const LDESC = {
  nbp: 'Chuva prevista para o centro de cada bairro (Open-Meteo), nas próximas 6, 12, 24 ou 48 h. Previsão do modelo, não oficial; bairros vizinhos costumam ter o mesmo valor.',
  nbc: 'Estimativa do painel por bairro: risco de inundação do CEPEDEC cruzado com a chuva de 1 h, 4 h e 24 h do pluviômetro da SMDCG mais próximo. Não é nível oficial.',
  nbd: 'Estimativa do painel por bairro: risco de deslizamento do CEPEDEC cruzado com a chuva de 1 h, 24 h e 96 h do pluviômetro da SMDCG mais próximo. Não é nível oficial.',
  nbf: 'Estimativa do painel por bairro: risco de incêndio em vegetação do CEPEDEC cruzado com o risco de fogo do INPE, a chuva recente, a umidade prevista e focos de calor próximos.',
  npl: 'Pluviômetros da Defesa Civil de Niterói (SMDCG), leitura a cada 5 min. O número é a chuva acumulada na janela escolhida abaixo.',
  nsr: 'As 37 sirenes da Defesa Civil de Niterói. Vermelho: fora de "desmobilizada" (acionada).',
  nap: 'Pontos de apoio da Defesa Civil de Niterói, para onde os moradores vão quando a sirene toca.',
  nnd: 'Núcleos Comunitários de Defesa Civil (NUDECs) cadastrados pela SMDCG.',
  nqr: 'Estações oficiais de qualidade do ar em Niterói: Defesa Civil de Niterói (Cafubá, São João e Horto do Fonseca, quando publicadas) e INEA (Caio Martins). Cor pela classificação do IQAr publicada pelo órgão; cinza quando a leitura está desatualizada ou com valor impossível.',
  nar: 'Pontos onde o Waze registrou alagamento em pelo menos 2 dias diferentes, desde 03/12/2026. O tamanho cresce com o número de dias.',
  nwz: 'Relatos de motoristas no Waze (alagamento, via fechada, obstáculo, acidente), publicados pela Prefeitura. Sem confirmação; os antigos ficam apagados.',
  ntr: 'Trechos com trânsito lento ou parado segundo o Waze.',
  nrv: 'Estações de nível de rio e canal da SMDCG. Cinza: sem leitura recente.',
  nmr: 'Previsão de ondas e nível do mar com maré (Open-Meteo Marine) em frente a Icaraí e a Itacoatiara. Vermelho a partir de 2,5 m, faixa de aviso de ressaca.',
  npv: 'Previsão do Open-Meteo para 6 regiões de Niterói: chuva em 24 h e rajada máxima. Não é previsão oficial.',
  osm: 'Mapa de ruas do OpenStreetMap, para localizar endereços.',
  base: 'Fundo do mapa: continente, estados vizinhos e oceano.',
  topo: 'Relevo e curvas de nível (OpenTopoMap). Ajuda a ver encostas e fundos de vale.',
  munl: 'Divisas dos municípios (IBGE).', munn: 'Nomes dos municípios.', rhl: 'Divisas das regiões hidrográficas do estado (CERHI-RJ).', rhn: 'Nomes das regiões hidrográficas.',
  rvm: 'Rios principais, traçado modelado.', rvc: 'Rios costeiros, traçado esquemático.', rvb: 'Afluentes sem nome.', rvn: 'Nomes dos rios.',
  obm: 'Quartéis do CBMERJ (cadastro do Sisgeo). A cor indica alerta do quartel por chuva, rio ou sirene na área.',
  obmn: 'Nomes dos quartéis.', obma: 'Área de atuação aproximada de cada quartel (ponto mais próximo).', obme: 'Unidades especializadas (CBA VIII e X). Emprego só com ordem superior.',
  esc: 'Escolas públicas do OpenStreetMap, possíveis abrigos temporários. Não são abrigos oficiais.',
  std: 'Estádios e ginásios do OpenStreetMap, possíveis abrigos temporários. Não são abrigos oficiais.',
  hosp: 'Hospitais públicos do CNES, com leitos e UTI.', hpri: 'Hospitais privados e filantrópicos do CNES.', upa: 'UPAs e pronto atendimentos 24 h (CNES).',
  sat: 'Nuvens por satélite (GOES-19, NASA), animação das últimas horas.',
  wind: 'Vento previsto animado (Open-Meteo).', vq: 'Quartéis com alerta de vento forte previsto na área.',
  waves: 'Altura de onda prevista no litoral (Open-Meteo Marine).',
  heat: 'Sensação térmica prevista pelo índice de calor (temperatura e umidade).',
  fire: 'Focos de calor detectados por satélite (INPE), últimas 48 h.', cq: 'Quartéis com alerta de calor extremo ou foco de incêndio na área.',
  fire10: 'Focos preliminares do INPE, arquivos a cada 10 min (últimas 3 h). Podem ter falso positivo.',
  imp: 'Área de 5 km em torno de pluviômetros com chuva forte, onde se espera mais ocorrências.',
  fcu: 'Favelas e comunidades urbanas do IBGE (Censo 2022).',
  st: 'Estações de nível de rio da ANA/SGB.', stse: 'Réguas a jusante de usinas (setor elétrico).', stn: 'Nomes das estações.',
  plu: 'Pluviômetros do CEMADEN em Niterói (os da SMDCG ficam na camada própria).',
  sir: 'Sirenes do sistema estadual em Niterói.', rain: 'Chuva prevista pelo Open-Meteo. Não é previsão oficial.', wg: 'Previsão do Windguru para a capital.',
  // preenchimento dos municípios
  hid: 'Risco hidrológico do CEMADEN-RJ para o município (nível oficial da Defesa Civil RJ).',
  geo: 'Risco de deslizamento do CEMADEN-RJ para o município (nível oficial da Defesa Civil RJ).',
  vin: 'Chuva medida nas últimas 6 h, pelo pluviômetro de maior valor no município.',
  cal: 'Sensação térmica máxima prevista no município.', gust: 'Rajada de vento máxima prevista no município.',
  rh: 'Região hidrográfica a que o município pertence.',
  srid: 'Risco de deslizamento de cada setor censitário (CEPEDEC).', srin: 'Risco de inundação de cada setor censitário (CEPEDEC).',
  sriv: 'Risco de incêndio em vegetação de cada setor censitário (CEPEDEC).', rf: 'Risco de fogo previsto pelo INPE para hoje e os próximos 3 dias.',
  none: 'Sem preenchimento, para ver melhor as ruas e as outras camadas.'
};
function nitLayerHelp(){
  document.querySelectorAll('.lyr input[data-id]').forEach(i => { const t = LDESC[i.dataset.id]; if (t) i.closest('label').title = t; });
  document.querySelectorAll('.lyr input[name=fill]').forEach(i => { const t = LDESC[i.value]; if (t) i.closest('label').title = t; });
}
