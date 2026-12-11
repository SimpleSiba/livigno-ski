#!/usr/bin/env node
// Builds the bundled Livigno data on GitHub's runners (which can reach Overpass):
//   data/packs/livigno.json   runs and lifts (loads instantly, no Overpass wait)
//   data/livigno-poi.json     huts, food, parks, toilets, first aid, buses, shops
// and adds Livigno to data/resorts.json so the app uses the pack.
import { readFileSync, writeFileSync } from 'node:fs';
import { osmToFeatures } from '../js/pistes.js';
import { toFeatures, LIVIGNO, PARKS, EATS, norm } from '../js/poi.js';

const EPS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const [w, s, e, n] = LIVIGNO.bbox;
const BB = `${s},${w},${n},${e}`;

async function overpass(q) {
  for (let round = 0; round < 3; round++) {
    for (const ep of EPS) {
      try {
        const res = await fetch(ep, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'livigno-ski/1.0 (github.com/SimpleSiba/livigno-ski)' } });
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch {}
        if (res.ok && Array.isArray(json?.elements) && json.elements.length) return json;
        console.error(ep, res.status, (json?.remark || text).slice(0, 200));
      } catch (err) { console.error(ep, err.message); }
    }
    await new Promise((r) => setTimeout(r, 20000));
  }
  throw new Error('Overpass unavailable');
}

const round5 = (f) => {
  const r = (c) => (typeof c[0] === 'number' ? [+c[0].toFixed(5), +c[1].toFixed(5)] : c.map(r));
  f.geometry.coordinates = r(f.geometry.coordinates);
  return f;
};

const piste = await overpass(`[out:json][timeout:120][bbox:${BB}];(way["piste:type"];way["aerialway"];way["railway"="funicular"];relation["piste:type"];);out body geom;`);
const runs = osmToFeatures(piste, () => 'europe').map(round5);
const poiJson = await overpass(`[out:json][timeout:120][bbox:${BB}];(nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten|toilets|first_aid|doctors|clinic|pharmacy|hospital)$"];nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];nwr["piste:type"="snow_park"];nwr["emergency"~"^(first_aid|defibrillator|ambulance_station)$"];);out center tags;`);
// Unnamed places to eat can't be checked or found; toilets, first aid and parks keep their generic names.
let poi = toFeatures(poiJson).filter((f) => !(f.properties.unnamed && (f.properties.cat === 'food' || f.properties.cat === 'hut')));
// On-slope places from the resort's own list become 'hut' and carry its details;
// everything else to eat is 'food' (town, unchecked).
for (const f of poi) {
  const p = f.properties;
  if (p.cat !== 'food' && p.cat !== 'hut') continue;
  const e = EATS.find((x) => x.match.some((m) => norm(p.name).includes(m)));
  if (e) Object.assign(p, { cat: 'hut', name: e.name, eat: e.name, verified: true });
  else p.cat = 'food';
}
// One pin per place: drop same-name duplicates within 200 m (OSM often has a point and a building).
{
  const kept = [];
  for (const f of poi) {
    const dup = kept.find((g) => norm(g.properties.name) === norm(f.properties.name)
      && Math.hypot((g.geometry.coordinates[0] - f.geometry.coordinates[0]) * 76000, (g.geometry.coordinates[1] - f.geometry.coordinates[1]) * 111000) < 200);
    if (!dup) kept.push(f);
  }
  poi = kept;
}
// Nearest lift for every place; parks also get their outline and are tied to
// Livigno's official park list by the lift they sit next to.
const K = Math.cos((46.5 * Math.PI) / 180);
function segDist(p, a, b) {
  const [ax, ay, bx, by, px, py] = [a[0] * K, a[1], b[0] * K, b[1], p[0] * K, p[1]];
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy) * 111320;
}
const lineDist = (p, cs) => Math.min(...cs.slice(1).map((c, i) => segDist(p, cs[i], c)));
const lifts = runs.filter((f) => f.properties.kind === 'lift' && f.geometry.type === 'LineString' && (f.properties.name || f.properties.ref)).map((f) => ({
  f, name: f.properties.name, ref: f.properties.ref || (f.properties.name || '').match(/\(([\w]+)\)\s*$/)?.[1],
}));
for (const f of poi) {
  const p = f.properties;
  let best = null;
  for (const l of lifts) {
    const d = lineDist(f.geometry.coordinates, l.f.geometry.coordinates);
    if (!best || d < best.d) best = { d, l };
  }
  if (best && best.d < 700) Object.assign(p, { lift: best.l.name || `Lift ${best.l.ref}`, liftRef: best.l.ref, liftM: Math.round(best.d) });
  if (p.cat !== 'park') continue;
  const shape = runs.find((r) => r.properties.osm === p.id);
  if (shape) p.shape = shape.geometry;
  if (best && best.d < 400) {
    p.liftLine = best.l.f.geometry.coordinates;
    const k = PARKS.find((x) => x.lifts.includes(best.l.ref));
    if (k) p.park = k.id;
  }
}
// Official parks with no outline in OpenStreetMap: pin them beside their lift.
for (const k of PARKS) {
  if (poi.some((f) => f.properties.park === k.id)) continue;
  const l = lifts.find((x) => k.lifts.includes(x.ref));
  if (!l) continue;
  const cs = l.f.geometry.coordinates, a = cs[0], b = cs[cs.length - 1];
  poi.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [+((a[0] + b[0]) / 2).toFixed(5), +((a[1] + b[1]) / 2).toFixed(5)] },
    properties: { cat: 'park', name: k.name, id: `park/${k.id}`, kind: 'snow park', park: k.id, approx: true, lift: l.name, liftRef: l.ref, liftM: 0, liftLine: cs } });
}

if (runs.length < 50) throw new Error(`only ${runs.length} runs/lifts, refusing to write`);

const generated = new Date().toISOString().slice(0, 10);
writeFileSync('data/packs/livigno.json', JSON.stringify({ type: 'FeatureCollection', slug: 'livigno', generated, features: runs }));
writeFileSync('data/livigno-poi.json', JSON.stringify({ generated, features: poi }));

const resorts = JSON.parse(readFileSync('data/resorts.json', 'utf8')).filter((r) => r.slug !== 'livigno');
resorts.push({
  slug: 'livigno', group: 'alps', name: { en: 'Livigno', zh: 'Livigno' }, bbox: LIVIGNO.bbox, center: LIVIGNO.center, bearing: 0,
  convention: 'europe', runs: runs.filter((f) => f.properties.kind === 'run').length, lifts: runs.filter((f) => f.properties.kind === 'lift').length,
});
writeFileSync('data/resorts.json', JSON.stringify(resorts));
console.log(`livigno: ${runs.length} runs/lifts, ${poi.length} places`);
