import { TRICKS, BY_ID, CATS, LEVELS } from './data.js';

const STATUS = ['Not yet', 'Trying', 'Landed', 'Clean'];
const KEY = 'tricktree.v1';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- state (localStorage) ----------
let state = load();
function load() {
  try { return { tricks: {}, stance: 'regular', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { tricks: {}, stance: 'regular' }; }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} }
const my = (id) => state.tricks[id] || {};
function set(id, patch) {
  const next = { ...my(id), ...patch };
  for (const k of Object.keys(next)) if (next[k] === '' || next[k] === false || next[k] == null || next[k] === 0) delete next[k];
  if (Object.keys(next).length) state.tricks[id] = next; else delete state.tricks[id];
  save();
}
const status = (id) => my(id).s || 0;
const unlocked = (t) => t.pre.every((p) => status(p) >= 2);
const missing = (t) => t.pre.filter((p) => status(p) < 2);
const unlocks = (id) => TRICKS.filter((t) => t.pre.includes(id));

// ---------- clips (IndexedDB, stays on this phone) ----------
const db = new Promise((res, rej) => {
  const r = indexedDB.open('tricktree-clips', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id', autoIncrement: true }).createIndex('trick', 'trick');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function tx(mode, fn) {
  const d = await db;
  return new Promise((res, rej) => {
    const t = d.transaction('clips', mode);
    const out = fn(t.objectStore('clips'));
    t.oncomplete = () => res(out.result);
    t.onerror = () => rej(t.error);
  });
}
const clipsFor = (trick) => tx('readonly', (s) => s.index('trick').getAll(trick));
const addClip = (trick, blob) => tx('readwrite', (s) => s.add({ trick, blob, date: Date.now() }));
const delClip = (id) => tx('readwrite', (s) => s.delete(id));

// ---------- helpers ----------
function ytId(url) {
  const m = String(url).match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}
const embed = (id) => `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`;
const searchUrl = (t, who) => 'https://www.youtube.com/results?search_query=' +
  encodeURIComponent(`${who} how to ${t.name} snowboard ${state.stance === 'goofy' ? 'goofy' : ''}`.trim());
const dot = (id) => `<i class="dot s${status(id)}"></i>`;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
}
function row(t, sub) {
  const lock = !unlocked(t) && status(t.id) < 2;
  return `<a class="row ${lock ? 'locked' : ''}" href="#/t/${t.id}">
    ${lock ? '<span class="lock">🔒</span>' : dot(t.id)}
    <div class="main"><div class="name">${esc(t.name)} ${my(t.id).goal ? '<span class="star">★</span>' : ''}</div>
    <div class="sub">${sub ?? (lock ? 'Needs ' + missing(t).map((p) => BY_ID[p].name).join(', ') : CATS[t.cat] + ' · ' + LEVELS[t.level])}</div></div>
    <span class="chev">›</span></a>`;
}
const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function daysLeft(d) {
  const n = Math.round((new Date(d + 'T00:00') - new Date(new Date().toDateString())) / 864e5);
  return n < 0 ? `${-n}d late` : n === 0 ? 'today' : `${n}d left`;
}

// ---------- views ----------
let filter = 'all';
const views = {
  goals() {
    const goals = TRICKS.filter((t) => my(t.id).goal)
      .sort((a, b) => (my(a.id).due || '9').localeCompare(my(b.id).due || '9'));
    const ready = TRICKS.filter((t) => unlocked(t) && status(t.id) === 0 && !my(t.id).goal).slice(0, 8);
    const trying = TRICKS.filter((t) => status(t.id) === 1 && !my(t.id).goal);
    const landed = TRICKS.filter((t) => status(t.id) >= 2).length;
    return `
      <div class="card">
        <div style="display:flex;justify-content:space-between;margin-bottom:8px"><b>Season progress</b><span class="muted">${landed}/${TRICKS.length} landed</span></div>
        <div class="bar"><i style="width:${(100 * landed) / TRICKS.length}%"></i></div>
        <div class="stats">
          <div><b>${goals.length}</b><span>Goals</span></div>
          <div><b>${TRICKS.filter((t) => status(t.id) === 1).length}</b><span>Trying</span></div>
          <div><b>${TRICKS.filter((t) => status(t.id) === 3).length}</b><span>Clean</span></div>
        </div>
      </div>
      <h2>Goals</h2>
      ${goals.length ? `<div class="list">${goals.map((t) => row(t, `${STATUS[status(t.id)]}${my(t.id).due ? ' · by ' + fmtDate(my(t.id).due) + ' (' + daysLeft(my(t.id).due) + ')' : ''}`)).join('')}</div>`
        : '<p class="muted">No goals yet. Open a trick and tap ★ Set as goal.</p>'}
      ${trying.length ? `<h2>Working on</h2><div class="list">${trying.map((t) => row(t)).join('')}</div>` : ''}
      <h2>Ready to learn</h2>
      ${ready.length ? `<div class="list">${ready.map((t) => row(t)).join('')}</div>` : '<p class="muted">Nothing new unlocked. Land your current tricks to open more.</p>'}`;
  },

  tree() {
    const cats = ['all', ...Object.keys(CATS)];
    const list = TRICKS.filter((t) => filter === 'all' || t.cat === filter);
    let html = `<div class="chips">${cats.map((c) => `<button class="chip ${filter === c ? 'on' : ''}" data-filter="${c}">${c === 'all' ? 'All' : CATS[c]}</button>`).join('')}</div>`;
    for (let lv = 1; lv <= 4; lv++) {
      const ts = list.filter((t) => t.level === lv);
      if (!ts.length) continue;
      const done = ts.filter((t) => status(t.id) >= 2).length;
      html += `<h2>${LEVELS[lv]} · ${done}/${ts.length}</h2><div class="list">${ts.map((t) => row(t)).join('')}</div>`;
    }
    return html;
  },

  me() {
    const per = Object.entries(CATS).map(([c, name]) => {
      const ts = TRICKS.filter((t) => t.cat === c), d = ts.filter((t) => status(t.id) >= 2).length;
      return `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${name}</span><span class="muted">${d}/${ts.length}</span></div><div class="bar"><i style="width:${(100 * d) / ts.length}%"></i></div></div>`;
    }).join('');
    return `
      <h2>Progress</h2><div class="card">${per}</div>
      <h2>Stance</h2>
      <div class="card"><div class="seg" style="grid-template-columns:1fr 1fr">
        ${['regular', 'goofy'].map((s) => `<button data-stance="${s}" class="${state.stance === s ? 'on' : ''}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}
      </div><p class="muted" style="margin:8px 0 0">Lesson search adds "goofy" so you get mirrored videos.</p></div>
      <h2>Share</h2>
      <div class="card"><div class="btns"><button class="btn primary" id="share">Send app to friends</button></div>
      <p class="muted" style="margin:8px 0 0">Free. Everyone's progress stays on their own phone. Install: Chrome menu ⋮ → Add to Home screen.</p></div>
      <h2>Backup</h2>
      <div class="card"><div class="btns">
        <button class="btn" id="export">Save backup</button>
        <label class="btn">Load backup<input type="file" id="import" accept="application/json" hidden></label>
      </div><p class="muted" style="margin:8px 0 0">Progress, goals and lesson links. Video clips aren't included.</p></div>
      <div class="btns" style="margin-top:18px"><button class="btn danger" id="reset">Reset all progress</button></div>`;
  },

  async trick(id) {
    const t = BY_ID[id];
    if (!t) return '<p>Trick not found.</p>';
    const m = my(id), vid = m.video && ytId(m.video), lock = !unlocked(t);
    const clips = await clipsFor(id).catch(() => []);
    return `
      <div class="muted" style="margin:0 4px 10px">${CATS[t.cat]} · ${LEVELS[t.level]}</div>
      <div class="seg">${STATUS.map((s, i) => `<button data-s="${i}" class="${(m.s || 0) === i ? 'on' : ''}">${s}</button>`).join('')}</div>
      <div class="btns" style="margin-top:10px"><button class="btn goal ${m.goal ? 'on' : ''}" id="goal">★ ${m.goal ? 'Goal' : 'Set as goal'}</button></div>
      ${m.goal ? `<label class="field">Target date</label><input type="date" id="due" value="${esc(m.due || '')}">` : ''}

      ${t.pre.length ? `<h2>Learn first</h2><div class="chips">${t.pre.map((p) => `<a class="chip ${status(p) >= 2 ? 'ok' : 'no'}" href="#/t/${p}">${status(p) >= 2 ? '✓' : '✗'} ${esc(BY_ID[p].name)}</a>`).join('')}</div>
        ${lock ? '<p class="muted" style="margin:2px 4px">Land the red ones first.</p>' : ''}` : ''}

      <h2>Lesson</h2>
      ${vid ? `<div class="video"><iframe src="${embed(vid)}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>` : ''}
      <div class="btns">
        <a class="btn ${vid ? '' : 'primary'}" href="${searchUrl(t, 'Snowboard Pro Camp')}" target="_blank" rel="noopener">▶ Pro Camp</a>
        <a class="btn" href="${searchUrl(t, 'Snowboard Addiction')}" target="_blank" rel="noopener">▶ SBA</a>
        <button class="btn" id="pin">${vid ? 'Change video' : '📌 Pin a video'}</button>
      </div>
      ${vid ? '' : '<p class="muted" style="margin:8px 4px 0">Found a good one? In YouTube tap Share → Copy link, then Pin a video. It plays here from then on.</p>'}

      <h2>How to</h2>
      <div class="card">${esc(t.about)}<ol class="steps">${t.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <div class="warn"><b>Common mistake:</b> ${esc(t.mistake)}</div></div>

      <h2>Your attempts</h2>
      <div class="btns" style="margin-bottom:10px">
        <label class="btn primary">🎥 Film attempt<input type="file" id="rec" accept="video/*" capture="environment" hidden></label>
        <label class="btn">Add from gallery<input type="file" id="pick" accept="video/*" hidden></label>
      </div>
      ${clips.length ? clips.reverse().map((c) => `<div class="clip">
          <div class="video"><video src="${URL.createObjectURL(c.blob)}" controls playsinline preload="metadata"></video></div>
          <div class="meta"><span>${new Date(c.date).toLocaleDateString()}</span><span class="btns" style="flex:none">
            ${vid ? `<button class="btn" data-compare="${c.id}">Compare with lesson</button>` : ''}
            <button class="btn danger" data-del="${c.id}">Delete</button></span></div></div>`).join('')
        : '<p class="muted" style="margin:0 4px">Film yourself and check it against the lesson. Clips stay on this phone.</p>'}

      ${unlocks(id).length ? `<h2>Unlocks</h2><div class="chips">${unlocks(id).map((u) => `<a class="chip" href="#/t/${u.id}">${esc(u.name)}</a>`).join('')}</div>` : ''}

      <h2>Notes</h2>
      <textarea id="note" placeholder="What worked, what to fix next time…">${esc(m.note || '')}</textarea>`;
  },
};

// ---------- router ----------
async function render() {
  const [, page = 'goals', id] = location.hash.split('/');
  const isTrick = page === 't';
  $('#title').textContent = isTrick ? BY_ID[id]?.name || 'Trick' : { goals: 'Trick Tree', tree: 'All tricks', me: 'Me' }[page] || 'Trick Tree';
  $('#back').hidden = !isTrick;
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === page));
  const html = isTrick ? await views.trick(id) : (views[page] || views.goals)();
  $('#view').innerHTML = html;
  if (!isTrick || render.last !== location.hash) scrollTo(0, 0);
  render.last = location.hash;
}
addEventListener('hashchange', render);
$('#back').onclick = () => (history.length > 1 ? history.back() : (location.hash = '#/goals'));

// ---------- events ----------
const curId = () => location.hash.split('/')[2];
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const id = curId();
  if (b.dataset.filter) { filter = b.dataset.filter; render(); }
  else if (b.dataset.s != null) {
    const s = +b.dataset.s; set(id, { s });
    const opened = s >= 2 ? unlocks(id).filter((u) => unlocked(u) && status(u.id) === 0) : [];
    toast(opened.length ? `Unlocked: ${opened.map((u) => u.name).join(', ')}` : STATUS[s]);
    render();
  }
  else if (b.id === 'goal') { set(id, { goal: !my(id).goal, due: my(id).goal ? '' : my(id).due }); render(); }
  else if (b.id === 'pin') {
    const url = prompt('Paste a YouTube link (leave empty to remove):', my(id).video || '');
    if (url == null) return;
    if (url && !ytId(url)) return toast("That isn't a YouTube link");
    set(id, { video: url.trim() }); render();
  }
  else if (b.dataset.del) { if (confirm('Delete this clip?')) { await delClip(+b.dataset.del); render(); } }
  else if (b.dataset.compare) compare(id, +b.dataset.compare);
  else if (b.dataset.stance) { state.stance = b.dataset.stance; save(); render(); }
  else if (b.id === 'share') {
    const data = { title: 'Trick Tree', text: 'Free snowboard trick tree with lessons and goals:', url: location.href.split('#')[0] };
    if (navigator.share) navigator.share(data).catch(() => {});
    else { await navigator.clipboard?.writeText(data.url); toast('Link copied'); }
  }
  else if (b.id === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
    a.download = `trick-tree-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  }
  else if (b.id === 'reset') {
    if (confirm('Reset all progress, goals and notes? Clips stay.')) { state = { tricks: {}, stance: state.stance }; save(); render(); }
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target, id = curId();
  if (el.id === 'due') set(id, { due: el.value });
  else if (el.id === 'note') set(id, { note: el.value });
  else if ((el.id === 'rec' || el.id === 'pick') && el.files[0]) {
    try { await addClip(id, el.files[0]); toast('Clip saved'); if (status(id) === 0) set(id, { s: 1 }); render(); }
    catch { toast('Could not save clip (storage full?)'); }
  }
  else if (el.id === 'import' && el.files[0]) {
    try {
      const d = JSON.parse(await el.files[0].text());
      if (typeof d.tricks !== 'object') throw 0;
      state = { tricks: {}, stance: 'regular', ...d }; save(); toast('Backup loaded'); render();
    } catch { toast('Not a Trick Tree backup'); }
  }
});
document.addEventListener('input', (e) => { if (e.target.id === 'note') set(curId(), { note: e.target.value }); });

async function compare(id, clipId) {
  const clip = (await clipsFor(id)).find((c) => c.id === clipId);
  const o = $('#overlay');
  o.innerHTML = `<button class="close" aria-label="Close">✕</button>
    <div class="half"><iframe src="${embed(ytId(my(id).video))}" allow="encrypted-media; fullscreen" allowfullscreen></iframe></div>
    <div class="half"><video src="${URL.createObjectURL(clip.blob)}" controls playsinline loop></video></div>`;
  o.hidden = false;
  history.pushState(null, '', location.hash + '/compare');
  const close = () => { o.hidden = true; o.innerHTML = ''; };
  $('.close', o).onclick = () => history.back();
  addEventListener('popstate', close, { once: true });
}

if (!location.hash) history.replaceState(null, '', '#/goals');
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
