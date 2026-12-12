// Live lift and run status (data/status.json, refreshed every 15 min by a
// GitHub Action from livigno.eu and mottolino.com). Closed lifts and runs are
// drawn grey and dashed over the map; cards show open/closed and the time.

const STALE = 60 * 60 * 1000; // older than this: "last known"
const n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const liftRef = (p) => (p.ref || (p.name || '').match(/\(([\w]+)\)\s*$/)?.[1] || '').toLowerCase();
const MOTTOLINO_LON = 10.145; // Mottolino is the east side of the valley; only it publishes run status

export function createStatus({ map }) {
  let data = null;
  const east = (p) => (p._lon ?? 0) >= MOTTOLINO_LON;
  const runIndex = () => Object.keys(data?.runs || {}).map((k) => [n(k), data.runs[k]]);

  function forFeature(p) {
    if (!data) return null;
    if (p.kind === 'lift') {
      const r = liftRef(p);
      return r && data.lifts[r] ? { ...data.lifts[r], kind: 'lift' } : null;
    }
    if (p.kind === 'run' && p.name) {
      const name = n(p.name);
      const match = (keys) => keys.find(([k]) => k === name) || keys.find(([k]) => name.startsWith(`${k} `)) || keys.find(([k]) => k.length >= 6 && k.startsWith(name));
      if (east(p)) {
        const hit = match(runIndex());
        return hit ? { ...hit[1], kind: 'run' } : null;
      }
      return null; // west side: no named run status published; see the official map
    }
    return null;
  }

  const fresh = () => data && Date.now() - Date.parse(data.checked) < STALE;
  const time = () => (data ? new Date(data.checked).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

  function ensureLayer() {
    if (!map.getSource('status')) map.addSource('status', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    if (!map.getLayer('status-closed')) {
      map.addLayer({ id: 'status-closed', type: 'line', source: 'status', layout: { 'line-cap': 'round' },
        paint: { 'line-color': '#5f6670', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6], 'line-dasharray': [1, 1.2], 'line-opacity': ['case', ['get', 'stale'], 0.5, 0.95] } },
      map.getLayer('poi-hl-fill') ? 'poi-hl-fill' : map.getLayer('poi') ? 'poi' : undefined);
    }
  }

  function apply() {
    if (!data || !map.isStyleLoaded()) return;
    try { ensureLayer(); } catch { return; }
    const all = map.getSource('pistes')?.serialize().data.features || [];
    const stale = !fresh();
    const closed = [];
    for (const f of all) {
      const p = f.properties;
      if (!f.geometry || f.geometry.type === 'Point') continue;
      const c = f.geometry.type === 'LineString' ? f.geometry.coordinates[0] : f.geometry.coordinates?.[0]?.[0];
      const s = forFeature({ ...p, _lon: c?.[0] });
      if (s && !s.open) closed.push({ type: 'Feature', properties: { stale }, geometry: f.geometry.type === 'Polygon' ? { type: 'LineString', coordinates: f.geometry.coordinates[0] } : f.geometry });
    }
    map.getSource('status').setData({ type: 'FeatureCollection', features: closed });
  }

  async function load() {
    try {
      const r = await fetch('data/status.json', { cache: 'no-store' });
      if (r.ok) { data = await r.json(); apply(); }
    } catch {}
  }

  // Text for a tapped lift or run.
  function line(p) {
    if (!data) return '';
    if (p.kind === 'run') {
      const s = forFeature(p);
      if (!s) return east(p) ? 'No official status for this run.' : 'MAP';
      const when = fresh() ? ` · as of ${time()}` : ` · last known ${time()}, may be out of date`;
      return `${s.open ? '🟢 Open' : '🔴 Closed'}${when}`;
    }
    const s = forFeature(p);
    if (!s) return '';
    const txt = s.open ? '🟢 Open' : s.state === 'Chiuso' ? '🔴 Closed (season)' : '🔴 Closed now';
    return `${txt}${s.hours ? ` · ${s.hours}` : ''}${fresh() ? ` · as of ${time()}` : ` · last known ${time()}, may be out of date`}`;
  }

  function summary() {
    if (!data) return '';
    const l = Object.values(data.lifts);
    return `Lifts ${l.filter((x) => x.open).length}/${l.length} open · ${fresh() ? time() : `last known ${time()}`}`;
  }

  map.on('styledata', () => { try { ensureLayer(); } catch {} });
  map.on('sourcedata', (e) => { if (e.sourceId === 'pistes' && e.isSourceLoaded) apply(); });
  load();
  setInterval(() => { if (!document.hidden && navigator.onLine) load(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  window.addEventListener('online', load);

  const area = (k) => data?.areas?.[k] || null;

  // Carosello 3000's own live piste map (west side): the resort colours each
  // run shape open or closed; the shapes have no names, so show the map itself.
  async function openMap() {
    let el = document.getElementById('lv-cmap');
    if (!el) {
      el = document.createElement('div');
      el.id = 'lv-cmap';
      el.innerHTML = `<div class="lv-cmap-bar"><strong>Carosello live map</strong><span class="lv-cmap-btns"><button type="button" class="lv-split" aria-label="Show next to our map">⬒ Split</button><button type="button" class="lv-close" aria-label="Close">✕</button></span></div>
        <div class="lv-cmap-scroll"><div class="lv-cmap-img"><img src="data/carosello-map.png" alt=""><img src="data/carosello-icons.png" alt=""><div class="lv-cmap-svg"></div></div></div>
        <p class="lv-cmap-note"></p>`;
      document.body.appendChild(el);
      el.querySelector('.lv-close').addEventListener('click', () => { el.hidden = true; setSplit(false, false); });
      el.querySelector('.lv-split').addEventListener('click', () => setSplit(!document.body.classList.contains('lv-split'), true));
    }
    el.hidden = false;
    let pref = true;
    try { pref = localStorage.getItem('lv.split') !== '0'; } catch {}
    setSplit(pref, false);
    // Free our map: close the places / run card that opened the viewer.
    const sheet = document.getElementById('sheet-info');
    if (sheet) { sheet.hidden = true; document.body.classList.remove('has-info'); }
    const sc = el.querySelector('.lv-cmap-scroll');
    requestAnimationFrame(() => { sc.scrollTop = 170; sc.scrollLeft = 300; });
    const note = el.querySelector('.lv-cmap-note');
    try {
      const svg = await (await fetch('data/carosello-map.svg', { cache: 'no-store' })).text();
      el.querySelector('.lv-cmap-svg').innerHTML = svg;
      const m = data?.caroselloMap;
      note.innerHTML = `<span class="o"></span> open <span class="c"></span> closed · ${m ? `${m.open}/${m.shapes} run areas open · ` : ''}${fresh() ? `as of ${time()}` : `last known ${time()}, may be out of date`} · carosello3000.com<span class="lv-long"> · covers Carosello 3000, Costaccia, Valandrea and Fontane · pinch to zoom</span>`;
    } catch {
      note.textContent = 'Map not saved on this phone yet. Open it once with internet.';
    }
  }
  // Split screen: the official map on top (portrait) or on the left (landscape),
  // our map with your location in the other half.
  function setSplit(on, remember) {
    document.body.classList.toggle('lv-split', on);
    const b = document.querySelector('#lv-cmap .lv-split');
    if (b) b.textContent = on ? '⛶ Full' : '⬒ Split';
    if (remember) { try { localStorage.setItem('lv.split', on ? '1' : '0'); } catch {} }
    requestAnimationFrame(() => map.resize());
  }
  window.addEventListener('orientationchange', () => setTimeout(() => map.resize(), 300));

  return { line, summary, apply, load, area, time, fresh, openMap };
}
