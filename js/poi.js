// Livigno add-ons: places on the mountain (huts, food, toilets, first aid,
// buses, parks, ski shops) from OpenStreetMap, a nearest-first list, park notes,
// and a one-tap offline pack for the whole Livigno ski area.
import { haversine } from './terrain.js';

export const LIVIGNO = { bbox: [10.05, 46.45, 10.23, 46.59], center: [10.135, 46.525] };
const KEY = 'lv.poi.v1';
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export const CATS = {
  hut: { emoji: '🏠', color: '#a0522d', label: 'Mountain huts' },
  food: { emoji: '🍽️', color: '#e8590c', label: 'Town food' },
  park: { emoji: '🏂', color: '#7b4fd6', label: 'Snowparks' },
  wc: { emoji: '🚻', color: '#3b5bdb', label: 'Toilets' },
  aid: { emoji: '⛑️', color: '#e03131', label: 'First aid' },
};

// On-slope huts and restaurants listed by skipasslivigno.com/en/food-drink
// (checked 11 Dec 2026). `match` finds the place in OpenStreetMap.
export const EATS = [
  { name: 'Camanel di Planon', match: ['camanel'], ele: 2360, hours: '8:30–16:30', phone: '+39 0342 970025', side: 'Mottolino', note: 'Panorama restaurant, pasta, sandwiches. Reachable without a ski pass.' },
  { name: "M'Eating Point", match: ['meating'], ele: 2402, hours: '8:30–16:30', phone: '+39 0342 970025', side: 'Mottolino, top of gondola 3 / Yepi', note: 'Self-service, pizzeria, outdoor grill.' },
  { name: 'Rifugio Carosello 3000', match: ['carosello 3000'], ele: 2797, hours: '9:00–16:40', phone: '+39 0342 996152', side: 'Carosello, lift 12', note: 'Self-service, Valtellina dishes, pizza, snacks.' },
  { name: 'Rifugio Costaccia', match: ['costaccia'], ele: 2328, hours: '8:00–17:00', phone: '+39 0342 997264', side: 'Carosello, top of lift 27', note: 'Sandwiches downstairs, restaurant upstairs.' },
  { name: 'Ristoro Scialket', match: ['scialket'], ele: 1860, hours: '9:00–17:00', phone: '+39 339 8371686', side: 'Along the Cassana lift', note: 'Traditional food, view over the lake.' },
  { name: 'Tea Berghütte', match: ['berghutte'], ele: 1990, hours: '9:00–17:00', phone: '+39 335 6497019', side: 'Mid-station of lift 25', note: 'Traditional food.' },
  { name: 'Tea da Borch', match: ['borch'], ele: 1900, hours: '9:30–17:00', phone: '+39 348 3937191', side: 'Above the San Rocco base, lift 11', note: 'Valtellina dishes.' },
  { name: 'Tea da Cip e Ciop', match: ['cip e ciop'], ele: 1950, hours: '9:00–17:00', phone: '+39 333 3120775', side: 'Bottom of the Blesaccia slope', note: 'Traditional food, sandwiches.' },
  { name: 'La Tana del Gatto', match: ['tana del gatto'], ele: 1980, hours: '8:30–17:00', phone: '+39 349 7404573', side: '', note: 'Traditional food, pizza.' },
  { name: 'Tea al Planel dal Ghet', match: ['planel'], ele: 1951, hours: '9:00–17:00', phone: '+39 346 3025062', side: 'Mottolino', note: 'Traditional food.' },
];
export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '');

// Livigno's parks, from skipasslivigno.com and mottolino.com (checked 11 Dec 2026).
// `lifts` ties each to the OpenStreetMap park next to those lifts (tools/livigno.mjs).
export const PARKS = [
  { id: 'flow', name: 'Oakley Flow Park', side: 'Mottolino', lifts: ['2'], hours: '9:30–15:30', level: 'All levels', phone: '+39 0342 970025',
    about: 'One continuous run that mixes a boardercross-style flow line with freestyle features: kickers, rails and boxes, 4 quarter hips and 2 wall rides.', food: 'Camanel di Planon',
    links: [['Photos (Oakley, Feb 2026)', 'https://oakley-media-hub.prezly.com/oakley-flowpark--outpost-lands-in-livigno'], ['Mottolino Flow Park page', 'https://www.mottolino.com/inverno/snow-fun/flow-park/']] },
  { id: 'amerikan', name: 'Snowpark Amerikan', side: 'Carosello side', lifts: ['10'], hours: '9:00–17:00', level: 'Beginners', phone: '+39 328 5631593',
    about: 'A park for beginners: more than 15 small jumps, rails and boxes to try first tricks safely.',
    links: [['Official page (text only)', 'https://www.skipasslivigno.com/en/snowpark/snowpark-amerikan/']] },
  { id: 'beach', name: 'Snowpark The Beach', side: 'Carosello 3000, ~3000 m', lifts: ['13', '12'], hours: '9:00–17:00', level: 'Kids, Easy and Medium lines', phone: '+39 0342 996152',
    about: 'About 300 m long, straight off the top of the Carosello 3000 gondola. Kids line (tunnel, easy features), Easy line (kickers, small jumps) and Medium line (harder rails, bigger jumps). Lap it on lift 13 Baby Lac Salin. Helmet required: free to borrow at the entrance.', food: 'Carosello 3000',
    links: [['Photos and live status', 'https://www.carosello3000.com/en/winter/pistes-and-fun-parks/snowpark']] },
  { id: 'yepi', name: 'Yepi area', side: 'Mottolino', lifts: ['7'], level: 'Kids', about: "Mottolino's fun area for kids, on the Yepi lift." },
  { id: 'twenty', name: 'Snowpark Twenty', side: 'Ski school area', lifts: ['20'], level: 'Beginners to intermediate',
    about: 'About 200 m long with around 20 features in S, M and L lines, run by the Funny Twenty area. Short, fast laps: good for repeating tricks.',
    links: [['Video (2022, scroll to Snowpark Twenty)', 'https://www.skipasslivigno.com/en/news/the-best-snowparks-in-italy-are-in-livigno/'], ['Riders\' write-up (Feb 2026)', 'https://snowfreefam.com/en/blogs/academy-journal/camp-2025-livigno']] },
  { id: 'old', name: 'Olympic Livigno Snowpark', side: 'Mottolino, Trepalle', lifts: ['8', '26'], status: 'Not open yet: expected around Christmas 2026',
    about: 'The former Mottolino Snowpark, rebuilt as the Olympic park. Sky TG24 (11 Dec 2026) says it should open to the public by Christmas. No airbag has been announced for it.',
    links: [['Sky TG24 (11 Dec 2026)', 'https://tg24.sky.it/cronaca/video/2026/12/11/livigno-lo-snowpark-olimpico-verso-lapertura-entro-natale-1146809'], ['Mottolino snowpark page', 'https://www.mottolino.com/en/snowpark/']] },
];

const esc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

function catOf(tg) {
  if (tg['piste:type'] === 'snow_park') return 'park';
  if (/^(alpine_hut|wilderness_hut)$/.test(tg.tourism || '')) return 'hut';
  if (/^(restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten)$/.test(tg.amenity || '')) return 'food';
  if (tg.amenity === 'toilets') return 'wc';
  if (/^(first_aid|doctors|clinic|pharmacy|hospital)$/.test(tg.amenity || '') || /^(first_aid|defibrillator|ambulance_station)$/.test(tg.emergency || '')) return 'aid';
  return null;
}

export function toFeatures(json) {
  const out = [];
  for (const e of json.elements || []) {
    const tg = e.tags || {};
    const cat = catOf(tg);
    const lon = e.lon ?? e.center?.lon, lat = e.lat ?? e.center?.lat;
    if (!cat || lon == null) continue;
    const name = tg.name || tg['piste:name'] || CATS[cat].label.replace(/s$/, '');
    out.push({
      type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        cat, name, id: `${e.type}/${e.id}`, kind: tg.amenity || tg.tourism || tg.shop || tg.emergency || tg.highway || 'snow park',
        hours: tg.opening_hours, phone: tg.phone || tg['contact:phone'], web: tg.website || tg['contact:website'],
        cuisine: tg.cuisine, ele: tg.ele, desc: tg.description, beds: tg.beds,
        unnamed: !(tg.name || tg['piste:name']) || undefined,
      },
    });
  }
  return out;
}

async function overpass(bbox) {
  const [w, s, e, n] = bbox.map((v) => v.toFixed(4));
  const q = `[out:json][timeout:60][bbox:${s},${w},${n},${e}];(nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten|toilets|first_aid|doctors|clinic|pharmacy|hospital)$"];nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];nwr["piste:type"="snow_park"];nwr["emergency"~"^(first_aid|defibrillator|ambulance_station)$"];);out center tags;`;
  let last;
  for (const ep of OVERPASS) {
    try {
      const res = await fetch(`${ep}?data=${encodeURIComponent(q)}`);
      if (res.ok) return await res.json();
      last = new Error(`HTTP ${res.status}`);
    } catch (err) { last = err; }
  }
  throw last;
}

function iconImage(cat) {
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 4, 0, Math.PI * 2);
  g.fillStyle = CATS[cat].color; g.fill();
  g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
  g.font = '30px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(CATS[cat].emoji, s / 2, s / 2 + 2);
  return g.getImageData(0, 0, s, s);
}

export function createPoi({ map, sheet, body, onShow, onStatus }) {
  let features = [];
  let localAt = 0;
  let me = null; // [lon, lat] from the locate control
  let acc = null; // GPS accuracy, metres
  let generated = '';
  // Ski mode: big buttons for gloves, solid high-contrast panels for sun on snow.
  let ski = true;
  try { ski = localStorage.getItem('lv.ski') !== '0'; } catch {}
  document.body.classList.toggle('ski-mode', ski);
  try { const d = JSON.parse(localStorage.getItem(KEY)); features = d?.features || []; localAt = d?.at || 0; } catch {}
  const offline = () => document.body.classList.contains('offline-mode');
  // Bundled copy, rebuilt daily on GitHub: instant and works with no signal.
  const bundled = fetch('data/livigno-poi.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
    // Always prefer it: it carries park names and nearest lifts, which a raw
    // OpenStreetMap download doesn't.
    if (d?.features?.length) {
      features = d.features;
      generated = d.generated || '';
      try { localStorage.removeItem(KEY); } catch {}
      refresh();
    }
    return d;
  });
  // Town restaurants (unchecked) stay off the map unless their chip is picked.
  const ALL = Object.keys(CATS).filter((c) => c !== 'food');
  const shown = new Set(ALL);
  let filter = 'all';
  // Map icons: off, near (zoomed in) or far (from the whole valley).
  const ZOOM = { near: 13, far: 10 };
  let mode = 'near';
  try { mode = localStorage.getItem('lv.poiShow') || 'near'; } catch {}
  function applyMode() {
    if (!map.getLayer('poi')) return;
    map.setLayoutProperty('poi', 'visibility', mode === 'off' ? 'none' : 'visible');
    if (mode !== 'off') map.setLayerZoomRange('poi', ZOOM[mode], 24);
  }
  function setMode(m) {
    mode = m;
    try { localStorage.setItem('lv.poiShow', m); } catch {}
    applyMode();
  }

  function ensureLayers() {
    for (const cat of Object.keys(CATS)) if (!map.hasImage(`poi-${cat}`)) map.addImage(`poi-${cat}`, iconImage(cat), { pixelRatio: 2 });
    if (!map.getSource('poi')) map.addSource('poi', { type: 'geojson', data: data() });
    if (!map.getSource('poi-hl')) map.addSource('poi-hl', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    if (!map.getLayer('poi-hl-fill')) {
      map.addLayer({ id: 'poi-hl-fill', type: 'fill', source: 'poi-hl', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#ffd43b', 'fill-opacity': 0.3 } });
      map.addLayer({ id: 'poi-hl-line', type: 'line', source: 'poi-hl', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'k'], 'lift', '#ffffff', '#ffd43b'], 'line-width': ['match', ['get', 'k'], 'lift', 3, 4], 'line-dasharray': ['match', ['get', 'k'], 'lift', ['literal', [2, 1]], ['literal', [1, 0]]] } });
    }
    if (!map.getLayer('poi')) {
      map.addLayer({
        id: 'poi', type: 'symbol', source: 'poi', minzoom: ZOOM[mode] || 13,
        layout: {
          'icon-image': ['concat', 'poi-', ['get', 'cat']], 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.45, 13, 0.75, 16, 1.1],
          'symbol-sort-key': ['match', ['get', 'cat'], 'aid', 0, 'hut', 1, 'park', 2, 'food', 3, 'wc', 4, 5], visibility: mode === 'off' ? 'none' : 'visible',
          'text-field': ['step', ['zoom'], '', 15, ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': 11,
          'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9,
        },
        paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,.75)', 'text-halo-width': 1.4 },
      });
    }
  }
  const data = () => ({ type: 'FeatureCollection', features: features.filter((f) => shown.has(f.properties.cat)) });
  const refresh = () => map.getSource('poi')?.setData(data());
  // The list's category filter also filters the map icons.
  function setFilter(f) {
    filter = f;
    shown.clear();
    (f === 'all' ? ALL : [f]).forEach((c) => shown.add(c));
    refresh();
  }
  map.on('styledata', () => { try { ensureLayers(); } catch {} });
  if (map.isStyleLoaded()) ensureLayers();

  async function fetchLivigno() {
    if (offline()) return features.length;
    // Fresh copy of the bundled file first (the service worker keeps it offline).
    try {
      const res = await fetch('data/livigno-poi.json', { cache: 'reload' });
      const d = res.ok ? await res.json() : null;
      if (d?.features?.length) {
        features = d.features;
        try { localStorage.removeItem(KEY); } catch {}
        refresh();
        return features.length;
      }
    } catch {}
    try {
      const json = await overpass(LIVIGNO.bbox);
      const fresh = toFeatures(json);
      if (fresh.length) {
        features = fresh;
        localAt = Date.now();
        try { localStorage.setItem(KEY, JSON.stringify({ at: localAt, features })); } catch {}
        refresh();
      }
    } catch (err) {
      await bundled;
      if (!features.length) throw err;
    }
    return features.length;
  }
  // First visit with no bundled copy yet: ask OpenStreetMap directly.
  bundled.then((d) => { if (!d && !features.length && navigator.onLine && !offline()) fetchLivigno().catch(() => {}); });

  const dist = (f) => (me ? haversine(me, f.geometry.coordinates) : null);
  const fmtD = (m) => (m == null ? '' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

  function open(html) {
    onShow?.();
    body.innerHTML = html;
    sheet.hidden = false;
  }

  // Highlight a park's outline and its lift, then frame them in 3D.
  function highlight(p) {
    const fs = [];
    if (p.shape) fs.push({ type: 'Feature', properties: { k: 'park' }, geometry: p.shape });
    if (p.liftLine) fs.push({ type: 'Feature', properties: { k: 'lift' }, geometry: { type: 'LineString', coordinates: p.liftLine } });
    map.getSource('poi-hl')?.setData({ type: 'FeatureCollection', features: fs });
    return fs;
  }
  function frame(p, coords) {
    const pts = [coords];
    const walk = (c) => (typeof c[0] === 'number' ? pts.push(c) : c.forEach(walk));
    if (p.shape) walk(p.shape.coordinates);
    if (p.liftLine) walk(p.liftLine);
    const lon = pts.map((c) => c[0]), lat = pts.map((c) => c[1]);
    map.fitBounds([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]],
      { padding: { top: 90, bottom: Math.round(innerHeight * 0.45), left: 40, right: 80 }, pitch: 55, maxZoom: 17, duration: 1400 });
  }
  function titleOf(p) {
    const k = p.cat === 'park' ? PARKS.find((x) => x.id === p.park) : null;
    if (k) return k.name;
    if (p.cat === 'park' && /^(snowpark|snow park)$/i.test(p.name || '') && p.lift) return `Snowpark by ${p.lift}`;
    return p.name;
  }
  const full = (p) => features.find((f) => f.properties.id === p.id);

  function show(p0, coords) {
    const f = full(p0);
    const p = f ? f.properties : p0;
    coords = f ? f.geometry.coordinates : coords;
    const c = CATS[p.cat];
    const k = p.cat === 'park' ? PARKS.find((x) => x.id === p.park) : null;
    const e = p.eat ? EATS.find((x) => x.name === p.eat) : null;
    const title = titleOf(p);
    const d = me && coords ? fmtD(haversine(me, coords)) : '';
    const rows = [
      ['Status', k?.closed ? 'Closed this season' : k?.id === 'beach' && areaOf('The Beach - Snowpark') ? (areaOf('The Beach - Snowpark').season ? (areaOf('The Beach - Snowpark').open ? 'Open now (live)' : 'Closed right now (live)') : 'Not open yet this season (live)') : k?.status || ''], ['Hours', k?.hours || e?.hours],
      ['Level', k?.level], ['Where', k?.side || e?.side], ['Food', k?.food], ['Altitude', e && `${e.ele} m`],
      ['Type', p.cat === 'park' ? '' : String(p.kind).replace(/_/g, ' ')], ['Distance', d],
      ['Nearest lift', p.lift && (p.liftM > 15 ? `${p.lift} · ${fmtD(p.liftM)}` : p.lift)],
      ['Hours', k || e ? '' : p.hours], ['Cuisine', p.cuisine && p.cuisine.replace(/;/g, ', ')],
      ['Altitude', p.ele && `${p.ele} m`], ['Beds', p.beds], ['Info', p.desc],
    ].filter((r) => r[1]);
    const phone = k?.phone || e?.phone || p.phone;
    const note = p.cat !== 'park' ? '' : k?.closed ? '' : k ? (p.approx ? `<p class="muted">Not outlined in OpenStreetMap: the pin sits beside lift ${esc(p.liftRef)}.</p>` : '')
      : '<p class="lv-warn">Not one of the parks Livigno lists this season (Flow Park, Amerikan, The Beach). It may be a small area or old map data, so check before heading there.</p>';
    open(`<div class="lv">
      <div class="lv-kicker" style="color:${c.color}">${c.emoji} ${esc(c.label.replace(/s$/, ''))}${k?.closed ? ' · <span class="lv-closed">Closed</span>' : ''}</div>
      <h2>${esc(title)}</h2>
      ${k?.about ? `<p>${esc(k.about)}</p>` : ''}
      ${k?.links ? `<div class="lv-links lv-media">${k.links.map(([l, u]) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">▶ ${esc(l)}</a>`).join('')}</div>` : ''}${e ? `<p>${esc(e.note)}</p><p class="lv-ok">✓ On Skipass Livigno's list of places to eat on the slopes</p>` : ''}${note}
      ${p.cat === 'food' ? '<p class="muted">In town. From OpenStreetMap and not checked, so it may have closed or changed.</p>' : ''}
      ${p.cat === 'wc' || p.cat === 'aid' ? '<p class="muted">From OpenStreetMap, not checked.</p>' : ''}
      <dl class="lv-dl">${rows.map(([a, v]) => `<dt>${a}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div class="lv-links">${p.cat === 'park' && (p.shape || p.liftLine) ? '<button type="button" class="btn primary" id="lv-frame">Show park on map</button>' : ''}
      ${phone ? `<a class="btn" href="tel:${esc(String(phone).replace(/\s/g, ''))}">Call ${esc(phone)}</a>` : ''}
      ${p.web ? `<a class="btn" href="${esc(p.web)}" target="_blank" rel="noopener">Website</a>` : ''}
      ${coords ? `<button type="button" class="btn" id="lv-fav">${isFav(p.id) ? '★ Saved' : '☆ Favourite'}</button>` : ''}
      ${coords ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${coords[1]},${coords[0]}" target="_blank" rel="noopener">Google Maps</a>` : ''}</div>
      ${p.cat === 'park' ? `<details class="lv-more"><summary>All Livigno parks</summary>${parksHtml()}</details>` : ''}
      <p class="lv-src">${e ? 'Details: skipasslivigno.com, checked 11 Dec 2026. ' : ''}${k ? 'Park details: skipasslivigno.com / mottolino.com, checked 11 Dec 2026. ' : ''}Map data: OpenStreetMap contributors. Hours may be out of date.</p></div>`);
    highlight(p);
    body.querySelector('#lv-frame')?.addEventListener('click', () => frame(p, coords));
    body.querySelector('#lv-fav')?.addEventListener('click', (ev) => {
      toggleFav({ id: p.id, name: title, c: coords, cat: p.cat });
      ev.currentTarget.textContent = isFav(p.id) ? '★ Saved' : '☆ Favourite';
    });
    bindParks();
  }

  function parksHtml() {
    return PARKS.map((k) => `<button type="button" class="lv-park" data-park="${k.id}"><strong>${esc(k.name)}${k.closed ? ' <span class="lv-closed">Closed</span>' : ''}</strong><span class="muted">${esc([k.side, `lift ${k.lifts.join(' / ')}`, k.hours].filter(Boolean).join(' · '))}</span></button>`).join('')
      + '<p class="lv-src">From skipasslivigno.com / mottolino.com, checked 11 Dec 2026. Check park status in the Skipassion app on the day.</p>';
  }
  function bindParks() {
    body.querySelectorAll('[data-park]').forEach((b) => b.addEventListener('click', () => {
      const f = features.find((x) => x.properties.park === b.dataset.park);
      if (!f) return;
      show(f.properties, f.geometry.coordinates);
      frame(f.properties, f.geometry.coordinates);
    }));
  }

  // Ask the phone for a fix when the list opens (GPS works with no signal).
  function locate() {
    navigator.geolocation?.getCurrentPosition((p) => {
      const first = !me;
      me = [p.coords.longitude, p.coords.latitude];
      acc = p.coords.accuracy;
      if (first && body.querySelector('.lv-near')) showNear();
    }, () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  let settingsOpen = false;
  function showNear() {
    locate();
    highlight({});
    const list = features.filter((f) => filter === 'all' || f.properties.cat === filter)
      .map((f) => ({ f, d: dist(f) }))
      .sort((a, b) => (a.d ?? 1e12) - (b.d ?? 1e12) || a.f.properties.name.localeCompare(b.f.properties.name))
      .slice(0, 60);
    const chips = [['all', '✦', 'All'], ...Object.entries(CATS).map(([k, v]) => [k, v.emoji, v.label])];
    open(`<div class="lv lv-near">
      <h2>${me ? 'Near me' : 'Places'}</h2>
      <p class="muted lv-state">${me ? `GPS ±${Math.round(acc || 0)} m` : 'Finding your location…'} · ${navigator.onLine && !offline() ? 'Online' : 'Offline'}${generated ? ` · data from ${generated}` : ''}${summary() ? `<br>${esc(summary())}` : ''}</p>
      <div class="lv-links"><button type="button" class="btn" id="lv-cmap-btn">Carosello live piste map</button></div>
      <details class="lv-more lv-set"${settingsOpen ? ' open' : ''}><summary>Settings</summary>
      <div class="lv-seg" role="radiogroup" aria-label="Ski mode"><span>Ski mode</span>${[['1', 'On'], ['0', 'Off']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${String(ski) === String(k === '1')}" data-ski="${k}">${l}</button>`).join('')}</div>
      <div class="lv-seg" role="radiogroup" aria-label="Icons on the map"><span>Icons on map</span>${[['off', 'Hide'], ['near', 'Close up'], ['far', 'Also far']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${mode === k}" data-m="${k}">${l}</button>`).join('')}</div></details>
      <div class="lv-chips">${chips.map(([k, e, l]) => `<button type="button" class="lv-chip${filter === k ? ' on' : ''}" data-f="${k}">${e} ${esc(l)}</button>`).join('')}</div>
      ${filter === 'park' ? `<h3>Official parks</h3>${parksHtml()}` : ''}
      ${list.length ? `<ul class="lv-list">${list.map(({ f, d }, i) => `<li><button type="button" data-i="${i}"><span class="lv-ic" style="background:${CATS[f.properties.cat].color}">${CATS[f.properties.cat].emoji}</span><span class="lv-name">${esc(titleOf(f.properties))}<small>${esc(String(f.properties.kind).replace(/_/g, ' '))}${f.properties.hours ? ` · ${esc(f.properties.hours)}` : ''}</small></span><span class="lv-d">${fmtD(d)}</span></button></li>`).join('')}</ul>`
        : `<p class="muted">${features.length ? 'Nothing in this category.' : 'No places yet. Connect to the internet and tap “Get Livigno offline”.'}</p>`}
      <div class="lv-links"><button type="button" class="btn primary" id="lv-pack">⬇ Get Livigno offline</button></div>
      <p id="lv-pack-msg" class="muted"></p>
      <p class="lv-src">Places: OpenStreetMap contributors · ${features.length} saved on this phone.</p></div>`);
    body.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { setFilter(b.dataset.f); showNear(); }));
    bindParks();
    body.querySelector('.lv-set')?.addEventListener('toggle', (e) => (settingsOpen = e.target.open));
    body.querySelector('#lv-cmap-btn')?.addEventListener('click', () => mapOpener?.());
    body.querySelectorAll('[data-ski]').forEach((b) => b.addEventListener('click', () => {
      ski = b.dataset.ski === '1';
      try { localStorage.setItem('lv.ski', ski ? '1' : '0'); } catch {}
      document.body.classList.toggle('ski-mode', ski);
      showNear();
    }));
    body.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { setMode(b.dataset.m); showNear(); }));
    body.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
      const f = list[+b.dataset.i].f;
      map.flyTo({ center: f.geometry.coordinates, zoom: 16, duration: 1200 });
      show(f.properties, f.geometry.coordinates);
    }));
    body.querySelector('#lv-pack').addEventListener('click', () => packHandler?.(body.querySelector('#lv-pack-msg')));
  }

  // ---- Favourites ----
  const FKEY = 'lv.favs';
  const favList = () => { try { return JSON.parse(localStorage.getItem(FKEY)) || []; } catch { return []; } };
  const favSave = (l) => { try { localStorage.setItem(FKEY, JSON.stringify(l)); } catch {} };
  const isFav = (id) => favList().some((f) => f.id === id);
  function toggleFav(item) {
    const l = favList();
    const i = l.findIndex((f) => f.id === item.id);
    if (i >= 0) l.splice(i, 1); else l.unshift(item);
    favSave(l);
  }
  function goTo(item) {
    map.flyTo({ center: item.c, zoom: Math.max(map.getZoom(), 16), duration: 1200 });
    const f = features.find((x) => x.properties.id === item.id);
    if (f) show(f.properties, f.geometry.coordinates);
  }
  const search = (q) => {
    const n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const w = n(q);
    return features.filter((f) => n(titleOf(f.properties)).includes(w)).slice(0, 12)
      .map((f) => ({ id: f.properties.id, name: titleOf(f.properties), c: f.geometry.coordinates, cat: f.properties.cat }));
  };

  let packHandler = null;
  let summary = () => '';
  let areaOf = () => null;
  let mapOpener = null;
  return {
    setMapOpener: (fn) => (mapOpener = fn),
    setArea: (fn) => (areaOf = fn),
    setSummary: (fn) => (summary = fn),
    favList, toggleFav, goTo, search, isFav,
    showNear, show, fetchLivigno, parksHtml,
    setPosition: (lngLat) => (me = lngLat),
    onPack: (fn) => (packHandler = fn),
    filterCats: (cats) => { shown.clear(); cats.forEach((c) => shown.add(c)); refresh(); },
    count: () => features.length,
  };
}
