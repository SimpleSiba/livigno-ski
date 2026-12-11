// Suggested routes on the ski area: a graph of runs (downhill only), lifts (up
// only) and short walks between them, searched with Dijkstra. Three objectives
// (fastest, most fun, fewest lifts); alternatives come from re-running with the
// edges of earlier routes made dearer, as map apps do.

const RANK = { novice: 1, easy: 2, intermediate: 3, advanced: 4, expert: 5, freeride: 6, extreme: 7 };
const LEVELS = [['easy', 'Blue'], ['intermediate', 'Red'], ['advanced', 'Black'], ['freeride', 'Freeride']];
const LIFT_SPEED = { gondola: 5, cable_car: 8, chair_lift: 4, mixed_lift: 4.5, drag_lift: 3, t_bar: 3, j_bar: 3, platter: 3, rope_tow: 2, magic_carpet: 1, funicular: 6 };
const LIFT_WAIT = 150; // seconds of queue + boarding per lift
const WALK = 1; // m/s, on skis between a run and a lift
const K = Math.cos((46.5 * Math.PI) / 180);
const dist = (a, b) => Math.hypot((a[0] - b[0]) * K, a[1] - b[1]) * 111320;
const key = (c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
const esc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

class Heap {
  constructor() { this.a = []; }
  push(x) { const a = this.a; a.push(x); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
  get size() { return this.a.length; }
}

export function createRoutes({ map, terrain, open, getMe, onShow, maplibregl, onPick }) {
  let feats = [];
  let graph = null; // { nodes: Map key -> {c, out: [edge]}, ways }
  let building = null;
  const prefs = { speed: 30, max: 'intermediate', goal: 'fast', from: 'me' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('lv.route')) || {}); } catch {}
  const savePrefs = () => { try { localStorage.setItem('lv.route', JSON.stringify(prefs)); } catch {} };

  function setFeatures(all) {
    const ways = all.filter((f) => f.geometry.type === 'LineString' && (f.properties.kind === 'lift' || (f.properties.kind === 'run' && (f.properties.use || 'downhill') === 'downhill')));
    if (ways.length !== feats.length) { feats = ways; graph = null; building = null; }
  }

  async function build() {
    if (!feats.length) setFeatures(map.getSource('pistes')?.serialize().data.features || []);
    if (graph) return graph;
    if (building) return building;
    building = (async () => {
      // Which way is downhill: OSM draws downhill pistes downhill; the DEM checks it.
      const ends = feats.flatMap((f) => [f.geometry.coordinates[0], f.geometry.coordinates.at(-1)]);
      let h = [];
      try { h = await terrain.heights(ends); } catch {}
      const nodes = new Map();
      const node = (c) => { const k = key(c); let n = nodes.get(k); if (!n) nodes.set(k, (n = { c, k, out: [] })); return n; };
      const ways = [];
      feats.forEach((f, i) => {
        const p = f.properties;
        let cs = f.geometry.coordinates;
        const h0 = h[2 * i], h1 = h[2 * i + 1];
        const lift = p.kind === 'lift';
        let both = false;
        if (!lift && h0 != null && h1 != null) {
          if (h1 - h0 > 15) cs = cs.slice().reverse();
          else if (Math.abs(h1 - h0) <= 15 && !p.oneway) both = true; // flat link: either way, slowly
        }
        const len = cs.slice(1).reduce((s, c, j) => s + dist(cs[j], c), 0);
        if (len < 5) return;
        const drop = h0 != null && h1 != null ? Math.abs(h0 - h1) : 0;
        const w = {
          id: ways.length, lift, name: p.name, ref: p.ref, difficulty: p.difficulty, rank: RANK[p.difficulty] || 0, color: p.color,
          liftType: p.liftType, len, drop, flat: !lift && h0 != null && h1 != null && drop / len < 0.04,
          duration: lift ? (p.duration || len / (LIFT_SPEED[p.liftType] || 4)) : 0, cs,
        };
        ways.push(w);
        const add = (a, b, first, d) => { node(b); node(a).out.push({ to: key(b), w, d, first }); };
        for (let j = 1; j < cs.length; j++) {
          const d = dist(cs[j - 1], cs[j]);
          add(cs[j - 1], cs[j], j === 1, d);
          if (both) add(cs[j], cs[j - 1], j === cs.length - 1, d);
        }
      });
      // Short walks: lift ends and run ends to the nearest point of any other way.
      const verts = [...nodes.values()];
      const grid = new Map();
      const cell = (c) => `${Math.floor(c[0] / 0.0015)},${Math.floor(c[1] / 0.001)}`;
      for (const n of verts) { const g = cell(n.c); if (!grid.has(g)) grid.set(g, []); grid.get(g).push(n); }
      const near = (c, r) => {
        const out = [];
        const [gx, gy] = cell(c).split(',').map(Number);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const n of grid.get(`${gx + dx},${gy + dy}`) || []) { const d = dist(c, n.c); if (d <= r) out.push([d, n]); }
        return out;
      };
      const walkW = { id: -1, walk: true, name: 'Walk / skate', len: 0 };
      for (const w of ways) {
        for (const c of [w.cs[0], w.cs.at(-1)]) {
          const from = nodes.get(key(c));
          const best = new Map(); // nearest vertex of each other way
          for (const [d, n] of near(c, w.lift ? 120 : 50)) {
            for (const e of n.out) if (e.w !== w && (!best.has(e.w.id) || best.get(e.w.id)[0] > d)) best.set(e.w.id, [d, n]);
            if (!n.out.length && !best.has(`end${n.k}`)) best.set(`end${n.k}`, [d, n]);
          }
          for (const [d, n] of best.values()) {
            if (n === from || d < 1) continue;
            from.out.push({ to: n.k, w: walkW, d, first: false });
            n.out.push({ to: from.k, w: walkW, d, first: false });
          }
        }
      }
      graph = { nodes, ways, grid, near };
      return graph;
    })();
    return building;
  }

  function cost(e, goal, max, penal) {
    const w = e.w;
    if (!w.walk && !w.lift && w.rank > RANK[max]) return Infinity;
    let t;
    if (w.walk) t = e.d / WALK + 20;
    else if (w.lift) t = (w.duration * e.d) / w.len + (e.first ? LIFT_WAIT : 0);
    else t = e.d / ((prefs.speed / 3.6) * (w.flat ? 0.5 : 1));
    let c = t;
    if (goal === 'fun') {
      if (w.walk) c = t * 4;
      else if (w.lift) c = t * 1.2;
      else c = t * ({ 0: 0.9, 1: 1.2, 2: 1, 3: 0.65, 4: 0.5, 5: 0.45, 6: 0.5, 7: 0.5 }[w.rank] ?? 1) * (w.flat ? 2 : 1);
    } else if (goal === 'lifts') {
      if (w.lift && e.first) c += 900;
    }
    return penal?.has(w.id) ? c * 1.7 : c;
  }

  function search(g, from, targets, goal, max, penal) {
    const best = new Map([[from.k, 0]]), prev = new Map();
    const heap = new Heap();
    heap.push([0, from.k]);
    while (heap.size) {
      const [c, k] = heap.pop();
      if (c > (best.get(k) ?? Infinity)) continue;
      if (targets.has(k)) {
        const edges = [];
        for (let x = k; prev.has(x); x = prev.get(x).from) edges.unshift({ ...prev.get(x).e, fromC: g.nodes.get(prev.get(x).from).c });
        return edges;
      }
      for (const e of g.nodes.get(k).out) {
        const ec = cost(e, goal, max, penal);
        if (!Number.isFinite(ec)) continue;
        const nc = c + ec;
        if (nc < (best.get(e.to) ?? Infinity)) { best.set(e.to, nc); prev.set(e.to, { from: k, e }); heap.push([nc, e.to]); }
      }
    }
    return null;
  }

  function summarize(edges) {
    const legs = [];
    let time = 0, ski = 0, lifts = 0, drop = 0, hardest = 0;
    for (const e of edges) {
      const w = e.w;
      const t = cost(e, 'fast', 'extreme');
      time += t;
      let leg = legs.at(-1);
      if (!leg || leg.w !== w) { leg = { w, d: 0, t: 0, coords: [] }; legs.push(leg); if (w.lift) lifts++; }
      leg.d += e.d; leg.t += t;
      if (!w.lift && !w.walk) { ski += e.d; hardest = Math.max(hardest, w.rank); }
      if (!w.lift && !w.walk && w.len) drop += (w.drop * e.d) / w.len;
    }
    // Merge consecutive walks, drop tiny ones.
    const out = legs.filter((l) => !(l.w.walk && l.d < 25));
    return { legs: out, time, ski, lifts, drop, hardest, edges };
  }

  async function plan(dest) {
    const g = await build();
    const me = getMe();
    if (prefs.from === 'pin' && !prefs.pin) return { error: 'Tap “📌 Pick on map”, then tap the map where you want to start.' };
    if (prefs.from !== 'pin' && !me) return { error: 'No GPS location yet. Allow location, or use “📌 Pick on map”.' };
    const startC = prefs.from === 'pin' ? prefs.pin : me;
    const startCands = g.near(startC, 300).filter(([, n]) => n.out.length).sort((a, b) => a[0] - b[0]);
    if (!startCands.length) return { error: prefs.from === 'pin' ? 'Your start pin is not near a run or lift. Drag it onto the slopes.' : 'You are not near a run or lift (over 300 m away). Use “📌 Pick on map” instead.' };
    const from = startCands[0][1];
    // Targets: a run's top end, a lift's bottom station, or anything within 150 m of a place.
    const targets = new Set();
    if (dest.match) {
      // A run: the top of its topmost section. A lift: its bottom station.
      const same = g.ways.filter((w) => !w.walk && w.lift === (dest.kind === 'lift') && w.name === dest.match.name && (w.ref || null) === (dest.match.ref || null)
        && Math.min(...w.cs.map((c) => dist(c, dest.point))) < 3000);
      const ends = new Set(same.map((w) => key(w.cs.at(-1))));
      for (const w of same) if (dest.kind === 'lift' || !ends.has(key(w.cs[0]))) targets.add(key(w.cs[0]));
    }
    if (!targets.size) {
      const pt = dest.point;
      for (const [, n] of g.near(pt, 150)) targets.add(n.k);
      if (!targets.size) for (const [, n] of g.near(pt, 400)) targets.add(n.k);
    }
    if (!targets.size) return { error: 'No run or lift near this place.' };
    const routes = [];
    const penal = new Set();
    for (let i = 0; i < 5 && routes.length < 3; i++) {
      const edges = search(g, from, targets, prefs.goal, prefs.max, penal);
      if (!edges) break;
      const ids = new Set(edges.map((e) => e.w.id).filter((x) => x >= 0));
      const same = routes.some((r) => { const o = [...ids].filter((x) => r.ids.has(x)).length; return o / Math.max(ids.size, r.ids.size, 1) > 0.85; });
      if (!same) routes.push({ ...summarize(edges), ids });
      ids.forEach((x) => penal.add(x));
    }
    if (!routes.length) {
      if (search(g, from, targets, 'fast', 'extreme')) return { error: `No route with runs up to ${LEVELS.find((l) => l[0] === prefs.max)?.[1] || prefs.max}. A harder level would work.` };
      return { error: 'Not connected by runs and lifts from here: probably the other side of the valley (Mottolino and Carosello have no lift between them). Take the free ski bus across.' };
    }
    return { routes, start: startC };
  }

  // ---- Drawing ----
  function ensureLayer() {
    if (!map.getSource('route')) map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    if (!map.getLayer('route-casing')) {
      const before = map.getLayer('poi') ? 'poi' : undefined;
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-width': 9, 'line-opacity': 0.55 } }, before);
      map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 5, 'line-dasharray': ['case', ['get', 'dash'], ['literal', [1.5, 1]], ['literal', [1, 0]]] } }, before);
    }
  }
  map.on('styledata', () => { try { ensureLayer(); } catch {} });

  function draw(r) {
    ensureLayer();
    const fs = [];
    const pts = [];
    for (const e of r.edges) {
      const color = e.w.lift ? '#ffffff' : e.w.walk ? '#9aa4b2' : e.w.color || '#8fd6ff';
      const c1 = e.to.split(',').map(Number);
      pts.push(c1, e.fromC);
      fs.push({ type: 'Feature', properties: { color, dash: !!(e.w.lift || e.w.walk) }, geometry: { type: 'LineString', coordinates: [e.fromC, c1] } });
    }
    map.getSource('route').setData({ type: 'FeatureCollection', features: fs });
    const lon = pts.map((c) => c[0]), lat = pts.map((c) => c[1]);
    map.fitBounds([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]], { padding: { top: 80, bottom: Math.round(innerHeight * 0.5), left: 30, right: 90 }, maxZoom: 16, duration: 1000 });
  }
  const clear = () => map.getSource('route')?.setData({ type: 'FeatureCollection', features: [] });

  // ---- Panel ----
  const mins = (s) => (s < 90 ? `${Math.max(1, Math.round(s / 60))} min` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
  const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
  const DIFF = { 1: ['#1f9d4c', 'Green'], 2: ['#1d6ae5', 'Blue'], 3: ['#de2b2b', 'Red'], 4: ['#0d0f12', 'Black'], 5: ['#0d0f12', 'Black'], 6: ['#f08a00', 'Freeride'], 7: ['#f08a00', 'Freeride'] };
  let dest = null, result = null, chosen = 0, optsOpen = false;

  let show = async function (d) {
    dest = d || dest;
    onShow?.();
    open(`<div class="lv lv-route"><div class="lv-kicker">🧭 Routes</div><h2>To ${esc(dest.name)}</h2>${controls()}<p class="muted">Finding routes…</p></div>`);
    bind();
    await new Promise((r) => setTimeout(r, 30));
    result = await plan(dest);
    chosen = 0;
    render();
  };

  function controls() {
    const seg = (label, k, opts) => `<div class="lv-seg"><span>${label}</span>${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(prefs[k]) === String(v)}" data-pref="${k}" data-v="${v}">${l}</button>`).join('')}</div>`;
    const G = { fast: 'Fastest', fun: 'Most fun', lifts: 'Fewest lifts' };
    return seg('Best for', 'goal', [['fast', 'Fastest'], ['fun', 'Most fun'], ['lifts', 'Fewest lifts']])
      + `<details class="lv-more"${optsOpen ? ' open' : ''}><summary>From ${prefs.from === 'pin' ? 'your pin' : 'me'} · up to ${LEVELS.find((l) => l[0] === prefs.max)?.[1]} · ${prefs.speed} km/h</summary>`
      + `<div class="lv-seg"><span>From</span><button type="button" role="radio" aria-checked="${prefs.from !== 'pin'}" data-pref="from" data-v="me">📍 Me</button><button type="button" role="radio" aria-checked="${prefs.from === 'pin'}" id="lv-pick">📌 Pick on map</button></div>`
      + seg('Up to', 'max', LEVELS)
      + `<div class="lv-seg"><span>My speed</span><button type="button" data-speed="-5">−</button><strong class="lv-speed">${prefs.speed} km/h</strong><button type="button" data-speed="5">+</button></div></details>`;
  }

  function render() {
    if (!result) return;
    const head = `<div class="lv lv-route"><div class="lv-kicker">🧭 Routes</div><h2>To ${esc(dest.name)}</h2>${controls()}`;
    if (result.error) {
      clear();
      open(`${head}<p class="lv-warn">${esc(result.error)}</p></div>`);
      return bind();
    }
    const r = result.routes[chosen];
    const cards = result.routes.map((x, i) => `<button type="button" class="lv-rcard${i === chosen ? ' on' : ''}" data-r="${i}">
      <strong>${mins(x.time)}</strong><span>${x.lifts} lift${x.lifts === 1 ? '' : 's'} · ${km(x.ski)} skiing${x.hardest ? ` · <i class="lv-dot" style="background:${DIFF[x.hardest][0]}"></i>${DIFF[x.hardest][1]}` : ''}</span></button>`).join('');
    const legs = r.legs.map((l) => {
      const w = l.w;
      const ic = w.lift ? '🚡' : w.walk ? '🚶' : `<i class="lv-dot" style="background:${DIFF[w.rank]?.[0] || '#8fd6ff'}"></i>`;
      const what = w.lift ? `Take ${esc(w.name || `lift ${w.ref || ''}`)}` : w.walk ? 'Walk / skate across' : `Ski ${esc([w.ref, w.name].filter(Boolean).join(' ') || 'the run')}${DIFF[w.rank] ? ` (${DIFF[w.rank][1].toLowerCase()})` : ''}`;
      return `<li>${ic}<span>${what}<small>${km(l.d)} · ${mins(l.t)}</small></span></li>`;
    }).join('');
    open(`${head}<div class="lv-rcards">${cards}</div>
      <ol class="lv-legs">${legs}</ol>
      <p class="lv-src">Times assume ${prefs.speed} km/h skiing and about ${Math.round(LIFT_WAIT / 60)} min queue per lift. Lift status isn't known: check closures in the Skipassion app. Side hits and off-piste aren't in the map data.</p></div>`);
    bind();
    draw(r);
  }

  function bind() {
    const b = document.querySelector('.lv-route');
    if (!b) return;
    b.querySelector('#lv-pick')?.addEventListener('click', startPick);
    b.querySelector('details')?.addEventListener('toggle', (e) => (optsOpen = e.target.open));
    b.querySelectorAll('[data-pref]').forEach((x) => x.addEventListener('click', () => { prefs[x.dataset.pref] = x.dataset.v; savePrefs(); show(); }));
    b.querySelectorAll('[data-speed]').forEach((x) => x.addEventListener('click', () => { prefs.speed = Math.min(80, Math.max(10, prefs.speed + +x.dataset.speed)); savePrefs(); show(); }));
    b.querySelectorAll('[data-r]').forEach((x) => x.addEventListener('click', () => { chosen = +x.dataset.r; render(); }));
  }

  // ---- Start pin ----
  let picking = false, marker = null;
  function placeMarker() {
    if (!prefs.pin || prefs.from !== 'pin') { marker?.remove(); return; }
    if (!marker) {
      const el = document.createElement('div');
      el.className = 'lv-pin';
      el.textContent = '📌';
      marker = new maplibregl.Marker({ element: el, draggable: true, anchor: 'bottom' });
      marker.on('dragend', () => { prefs.pin = marker.getLngLat().toArray(); savePrefs(); show(); });
    }
    marker.setLngLat(prefs.pin).addTo(map);
  }
  function startPick() {
    picking = true;
    optsOpen = true;
    onPick?.(true);
  }
  function pick(lngLat) {
    picking = false;
    onPick?.(false);
    prefs.pin = [lngLat.lng, lngLat.lat];
    prefs.from = 'pin';
    savePrefs();
    show();
  }
  const origShow = show;
  show = async (d) => { await origShow(d); placeMarker(); };
  const origClear = clear;

  return { setFeatures, show: (d) => show(d), clear: () => { origClear(); marker?.remove(); }, build, isPicking: () => picking, pick };
}
