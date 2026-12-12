#!/usr/bin/env node
// Live lift and run status, scraped from the official pages every 15 minutes
// by .github/workflows/status.yml and written to data/status.json.
//   lifts: livigno.eu Infolive (all 32 lifts, by lift number)
//   runs:  mottolino.com run list (Mottolino side only; the others publish none)
import { writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': UA } }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.text(); };
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const lifts = {};
try {
  const a = await get('https://www.livigno.eu/impianti-di-risalita');
  // Each lift block: "### NAME (state)" heading, then "Numero impianto: N" ... "Stato attuale: X"
  const t = text(a);
  const re = /Numero impianto:\s*([0-9]+[AB]?)\b[\s\S]*?Orario di apertura:\s*([0-9:]+)?[\s\S]*?Orario di chiusura:\s*([0-9:]+)?[\s\S]*?Stato attuale:\s*(Aperto|Chiuso temporaneamente|Chiuso|In apertura|Fuori servizio)/gi;
  let m;
  while ((m = re.exec(t))) {
    const ref = m[1].toLowerCase();
    const st = m[4].toLowerCase();
    lifts[ref] = { open: st === 'aperto', state: m[4], hours: m[2] && m[3] ? `${m[2]}–${m[3]}` : undefined };
  }
} catch (err) { console.error('lifts', err.message); }

const runs = {};
try {
  const m = await get('https://www.mottolino.com/inverno/ski-area/impianti-piste/piste-da-sci/');
  const re = /aria-label="(Aperto|Chiuso)"[\s\S]{0,400}?>\s*(\d+)\s*•\s*([^<]+?)\s*<\/span>/g;
  let x;
  while ((x = re.exec(m))) runs[x[3].trim()] = { open: x[1] === 'Aperto', side: 'Mottolino', no: x[2] };
} catch (err) { console.error('runs', err.message); }

// Which lifts serve which runs (official table), so runs with no published
// status get a status from their lifts. Covers Carosello and the town side.
const runLifts = {};
try {
  const h = await get('https://www.skipasslivigno.com/en/lifts-and-slopes/');
  for (const row of h.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]));
    if (cells.length < 4 || !/^\d+[ab]?$/i.test(cells[0])) continue;
    const name = cells[2];
    (runLifts[name] ||= []).includes(cells[0].toLowerCase()) || runLifts[name].push(cells[0].toLowerCase());
  }
} catch (err) { console.error('runLifts', err.message); }

// Fun areas (The Beach snowpark, Kids Cross) from Carosello 3000's own page.
const areas = {};
try {
  const c = text(await get('https://www.carosello3000.com/it/inverno/my3000-live/impianti-aperti-livigno'));
  const i = c.indexOf('AREE FUN');
  const part = i >= 0 ? c.slice(i, i + 3000) : '';
  for (const m of part.matchAll(/(THE BEACH\s*-\s*(?:Snowpark|Kids Cross)|[A-Z][A-Z' ]{3,30}\s*-\s*[A-Za-z ]+?)\s+(Aperto|Chiuso)\s+(Aperto|Chiuso)/g)) areas[m[1].replace(/\s+/g, ' ').trim()] = { open: m[2] === 'Aperto', season: m[3] === 'Aperto' };
} catch (err) { console.error('areas', err.message); }

const nl = Object.keys(lifts).length, nr = Object.keys(runs).length;
console.log(`lifts ${nl} (${Object.values(lifts).filter((l) => l.open).length} open), runs ${nr} (${Object.values(runs).filter((r) => r.open).length} open)`);
if (nl < 20) { console.error('Too few lifts parsed, keeping the old file'); process.exit(0); }
console.log(`runLifts ${Object.keys(runLifts).length}, areas ${JSON.stringify(areas)}`);
writeFileSync('data/status.json', JSON.stringify({ checked: new Date().toISOString(), lifts, runs, runLifts, areas }));
