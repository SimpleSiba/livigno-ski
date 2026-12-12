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

const nl = Object.keys(lifts).length, nr = Object.keys(runs).length;
console.log(`lifts ${nl} (${Object.values(lifts).filter((l) => l.open).length} open), runs ${nr} (${Object.values(runs).filter((r) => r.open).length} open)`);
if (nl < 20) { console.error('Too few lifts parsed, keeping the old file'); process.exit(0); }
writeFileSync('data/status.json', JSON.stringify({ checked: new Date().toISOString(), lifts, runs }));
