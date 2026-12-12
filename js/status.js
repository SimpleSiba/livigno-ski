// Live lift and run status (data/status.json, refreshed every 15 min by a
// GitHub Action from livigno.eu and mottolino.com). Closed lifts and runs are
// drawn grey and dashed over the map; cards show open/closed and the time.

const STALE = 60 * 60 * 1000; // older than this: "last known"
const n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const liftRef = (p) => (p.ref || (p.name || '').match(/\(([\w]+)\)\s*$/)?.[1] || '').toLowerCase();
const MOTTOLINO_LON = 10.145; // Mottolino is the east side of the valley; only it publishes run status

export function createStatus({ map }) {
  let data = null;
  const runIndex = () => Object.keys(data?.runs || {}).map((k) => [n(k), data.runs[k]]);

  function forFeature(p) {
    if (!data) return null;
    if (p.kind === 'lift') {
      const r = liftRef(p);
      return r && data.lifts[r] ? { ...data.lifts[r], kind: 'lift' } : null;
    }
    if (p.kind === 'run' && p.name) {
      const name = n(p.name);
      const runs = runIndex();
      const hit = runs.find(([k]) => k === name) || runs.find(([k]) => name.startsWith(`${k} `)) || runs.find(([k]) => k.length >= 6 && k.startsWith(name));
      return hit ? { ...hit[1], kind: 'run' } : null;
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
      if (p.kind === 'run') {
        const c = f.geometry.type === 'LineString' ? f.geometry.coordinates[0] : f.geometry.coordinates?.[0]?.[0];
        if (!c || c[0] < MOTTOLINO_LON) continue;
      }
      const s = forFeature(p);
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
      if (!s) return 'Live status: only lifts and Mottolino-side runs are published. Check this run on the piste board.';
      return `${s.open ? '🟢 Open' : '🔴 Closed'}${fresh() ? ` · as of ${time()}` : ` · last known ${time()}, may be out of date`}`;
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

  return { line, summary, apply, load };
}
