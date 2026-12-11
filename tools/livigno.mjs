#!/usr/bin/env node
// Builds the bundled Livigno data on GitHub's runners (which can reach Overpass):
//   data/packs/livigno.json   runs and lifts (loads instantly, no Overpass wait)
//   data/livigno-poi.json     huts, food, parks, toilets, first aid, buses, shops
// and adds Livigno to data/resorts.json so the app uses the pack.
import { readFileSync, writeFileSync } from 'node:fs';
import { osmToFeatures } from '../js/pistes.js';
import { toFeatures, LIVIGNO } from '../js/poi.js';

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
const poiJson = await overpass(`[out:json][timeout:120][bbox:${BB}];(nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|ice_cream|biergarten|toilets|first_aid|doctors|clinic|pharmacy|hospital|bus_station)$"];nwr["tourism"~"^(alpine_hut|wilderness_hut)$"];nwr["piste:type"="snow_park"];nwr["emergency"~"^(first_aid|defibrillator|ambulance_station)$"];node["highway"="bus_stop"];nwr["shop"~"^(ski|sports)$"];);out center tags;`);
const poi = toFeatures(poiJson);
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
