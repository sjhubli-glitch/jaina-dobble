'use strict';
/* ---------- settings ---------- */
// after a round: GLOW = matching picture highlighted on both cards, HOLD = its reverse stays open, then the next round
const WAIT = 90000, MAXP = 6, READY = 4000, GLOW = 1500, HOLD = 5000, GRACE = 1500, FINISH = 30 * 60000;
const DEF = { c: 10, s: 10, w: 3, limit: 20 };           // correct, speed bonus (max), wrong tap (minus), seconds
// the three games. 57 cards with 2 new cards a round: 28 rounds is the whole pack. 500 = the first player to reach 500 points ends the game
const ROUNDS = [[14, '14 राउंड'], [28, '28 राउंड'], [500, '500 अंक']];
const ABOUT = { 14: 'छोटा गेम। 14 राउंड, फिर रिज़ल्ट।', 28: 'पूरा गेम। 28 राउंड, कोई कार्ड दोबारा नहीं।', 500: 'जो खिलाड़ी सबसे पहले 500 अंक बनाए, वही जीते और गेम वहीं खत्म।' };
const size = (id, md) => id === 500 ? { rounds: md === 'classic' ? 100 : 60, goal: 500 } : { rounds: id };   // a 500 game also stops after this many rounds
const kind = m => m.goal || m.rounds;
const lastOf = R => R.s?.end || R.meta.rounds;             // s.end = the round in which somebody reached the goal
const slot = n => ({ 14: 20, 28: 40, 500: 56 })[n] || n;    // the database rules know the boards 20, 40 and 56
const onBoard = (x, n) => n === 500 ? x?.g === 500 : x?.n === n && !x.g;
const MODES = { classic: ['Classic Battle', 'जो सबसे पहले सही चित्र दबाए, राउंड उसी का। समय की सीमा नहीं।'], speed: ['Speed Challenge', 'घड़ी चलेगी। हर सही जवाब पर अंक, जितना जल्दी उतना ज़्यादा।'] };
const CLASSIC_CAP = 120;                                 // a classic round closes by itself after this many seconds
const TWINS = [[51, 52], [47, 48], [28, 29, 30]];        // pictures that look almost the same in print
const BAD_TEXT = [46];                                   // PDF prints card 1's text on this card
const BOT = 'bot';

/* ---------- helpers ---------- */
// the game must open even if sound.js did not load
const sfx = typeof snd === 'undefined' || !snd.mood ? { scene() {}, mood() {}, play() {} } : snd;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), dlg = $('#dlg');
const vals = o => Object.entries(o || {});
const pad = n => String(n).padStart(2, '0');
const dt = t => new Date(t).toLocaleString('hi-IN-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const tm = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const isMob = m => /^[6-9]\d{9}$/.test(m);
const cleanMob = m => m.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
const mem = { get: k => { try { return JSON.parse(box().getItem(k)); } catch (e) { return mem[k]; } }, set: (k, v) => { mem[k] = v; try { box().setItem(k, JSON.stringify(v)); } catch (e) {} } };
const box = () => window.FIREBASE_CONFIG ? localStorage : sessionStorage;
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const pic = p => window.PICS?.[p] || p;                    // the preview build carries pictures in PICS
let S, me, events = {}, room = null, tick = null, off = [], page = '';
let unRooms = null;
const go = (name, html) => { page = name; unRooms?.(); unRooms = null; $('#demo').hidden = !S?.demo || name === 'game'; app.innerHTML = html; soundBtn(); sfx.scene(name); scrollTo(0, 0); };
const soundBtn = () => { const t = $('.gt', app) || $('.hero .top', app) || $('.hero .in', app); if (t && sfx.button) t.insertBefore(sfx.button(), t.matches('.top,.gt') ? t.lastElementChild : null); };
const on = (sel, fn, r) => $$(sel, r).forEach(b => b.onclick = () => fn(b));
const openDlg = html => { dlg.innerHTML = html; dlg.showModal(); on('[data-x]', () => dlg.close(), dlg); };
const ask = (q, yes, fn) => { openDlg(`<div class="stack"><h2>${q}</h2><div class="row"><button class="b g" data-x>नहीं</button><button class="b r" id="yes">${yes}</button></div></div>`); $('#yes').onclick = () => { dlg.close(); fn(); }; };
const tell = q => openDlg(`<div class="stack"><p style="margin:0;font-weight:600">${q}</p><button class="b" data-x>ठीक है</button></div>`);

/* ---------- deck ---------- */
const ids = c => DECK[c - 1].map(x => x[0]);
const common = (a, b) => ids(a).find(x => ids(b).includes(x));
const confusing = (a, b) => TWINS.some(g => ids(a).some(x => g.includes(x) && ids(b).some(y => y !== x && g.includes(y))));
function deckOrder(seed) {
  const r = rng(seed);
  let best = null, bad = 99;
  for (let k = 0; k < 40 && bad; k++) {
    const left = DECK.map((_, i) => i + 1), out = [];
    for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
    let n = 0;
    while (left.length) {
      let i = out.length ? left.findIndex(c => !confusing(out.at(-1), c)) : 0;
      if (i < 0) { n++; i = 0; }
      out.push(left.splice(i, 1)[0]);
    }
    if (n < bad) { bad = n; best = out; }
  }
  return best;
}
/* Two fresh cards for every round, the same on every phone. In a 28 or 20 round game no card comes twice (57 cards = 28 pairs).
   In longer games (old events of 40 or 56 rounds) a card may come once more, but only after all others and never close by. An answer does not repeat while another is possible. */
function deckPairs(seed, R) {
  const r = rng(seed), mix = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  let best = null, low = 1e9;
  for (let k = 0; k < (R > 28 ? 12 : 200) && low; k++) {
    const used = Array(58).fill(0), last = Array(58).fill(-99), ans = {}, at = {}, out = [];
    let bad = 0;
    for (let n = 0; n < R; n++) {
      const l = mix(DECK.map((_, i) => i + 1)).sort((x, y) => used[x] - used[y] || (used[x] ? last[x] - last[y] : 0)), a = l[0];
      let pick = 0, cost = 1e9;
      for (const b of l.slice(1)) {
        const s = common(a, b), c = used[b] * 40 + (n - last[b] < 6 ? 60 : 0) + (ans[s] ? 25 + (n - at[s] < 8 ? 50 : 0) : 0) + (confusing(a, b) ? 8 : 0);
        if (c < cost) { cost = c; pick = b; if (!c) break; }
      }
      const s = common(a, pick);
      if (n < 28 && used[a] + used[pick]) bad += 100; if (ans[s]) bad += 25; if (n - last[pick] < 6 || n - last[a] < 6) bad += 60; if (confusing(a, pick)) bad += 8;
      ans[s] = 1; at[s] = n; for (const c of [a, pick]) { used[c]++; last[c] = n; }
      out.push([a, pick]);
    }
    if (bad < low) { low = bad; best = out; }
  }
  return best;
}
// rooms made before this change keep the old way: one card stays for the next round
// a long game goes through the pack again and again; the end of one pass and the start of the next share no card
function deckLaps(seed, R) {
  const out = [];
  for (let lap = 0; out.length < R; lap++) {
    const tail = out.slice(-4).flat();
    let p; for (let k = 0; k < 40; k++) { p = deckPairs(seed + lap * 1009 + k * 9973, 28); if (!p.slice(0, 4).flat().some(c => tail.includes(c))) break; }
    out.push(...p);
  }
  return out.slice(0, R);
}
const roomPairs = m => m.goal ? deckLaps(m.seed, m.rounds) : m.v >= 2 ? deckPairs(m.seed, m.rounds) : (o => Array.from({ length: m.rounds }, (_, i) => [o[i], o[i + 1]]))(deckOrder(m.seed));
const botPlay = (seed, n, limit) => { const r = rng(seed + n * 7919); r(); return r() < .82 ? { w: r() < .2 ? 1 : 0, t: Math.round(limit * 1000 * (.28 + r() * .55)) } : { w: 1, t: -1 }; };

/* ---------- marks ---------- */
const speed = (t, m) => m.mode === 'classic' ? 0 : Math.max(0, Math.ceil(m.s * (1 - t / (m.limit * 1000))));
const mark = (a, m) => !a ? 0 : (a.t >= 0 ? m.c + speed(a.t, m) : 0) - a.w * m.w;
const botFor = (m, n) => { const b = botPlay(m.seed, n, m.mode === 'classic' ? 20 : m.limit); return m.mode === 'classic' && b.t < 0 ? { w: 1, t: 17000 } : b; };  // in classic the computer always answers in the end
/* who answered first in a round (classic: only this player gets the marks) */
function firstIn(R, n) {
  const l = vals(R.answers?.['r' + n]).map(([id, a]) => ({ id, ...a }));
  if (R.s?.bot) { const b = botFor(R.meta, n); l.push({ id: BOT, ...b }); }
  return l.filter(a => a.t >= 0).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1))[0] || null;
}
function tally(R, upto, till = upto === R.s?.end ? R.s.et : undefined) {   // till: how far the round has run (the computer's later answer does not count)
  const m = R.meta, people = vals(R.players).map(([id, p]) => ({ id, ...p }));
  if (R.s?.bot) people.push({ id: BOT, name: 'कंप्यूटर', j: 9e15 });
  for (const p of people) {
    Object.assign(p, { m: 0, r: 0, w: 0, ms: 0, last: null, hit: 1e12 });
    for (let n = 1; n <= upto; n++) {
      let a = p.id === BOT ? botFor(m, n) : R.answers?.['r' + n]?.[p.id];
      if (a && p.id === BOT && n === upto && till != null && !(a.t >= 0 && a.t <= till)) a = null;
      if (a && m.mode === 'classic') { const f = firstIn(R, n); if (p.id === BOT) a = f?.id === BOT ? a : null; else if (f?.id !== p.id) a = { w: a.w, t: -1 }; }
      if (n === upto) p.last = a ? mark(a, m) : 0;
      if (!a) continue;
      p.m += mark(a, m); p.w += a.w;
      if (a.t >= 0) { p.r++; p.ms += a.t; }
      if (m.goal && p.m >= m.goal && p.hit === 1e12) p.hit = n * 1e6 + Math.max(0, a.t);
    }
    p.m = Math.max(0, p.m);
  }
  return people.sort((a, b) => a.hit - b.hit || byRank(a, b));
}
// saved scores of a 500 game (g): whoever got there in fewer rounds is ahead
const goalKey = x => !x.g ? 0 : x.m >= x.g ? x.n : 1e6;
const byRank = (a, b) => goalKey(a) - goalKey(b) || b.m - a.m || a.w - b.w || a.ms - b.ms;

/* ---------- events ---------- */
const evList = () => vals(events).filter(([, e]) => !e.of).map(([id, e]) => ({ id, ...e })).sort((a, b) => b.start - a.start);
const phase = e => { const t = S.now(); return t < e.start ? 'soon' : t < e.end ? 'live' : 'over'; };
function currentEvent() {
  const l = evList().filter(e => !e.closed);
  return l.find(e => phase(e) === 'live') || l.filter(e => phase(e) === 'soon').at(-1) || l[0] || null;
}
const when = e => `${dt(e.start)}, ${tm(e.start)} से ${dt(e.end) === dt(e.start) ? '' : dt(e.end) + ', '}${tm(e.end)}`;
const roundName = n => (ROUNDS.find(r => r[0] === n) || [n, n + ' राउंड'])[1];

/* ---------- home ---------- */
let pick = 14, mode = 'speed';
const modeSeg = m => `<div class="seg">${vals(MODES).map(([k, x]) => `<button type="button" data-m="${k}" aria-pressed="${k === m}">${x[0]}</button>`).join('')}</div>`;
const modeName = m => MODES[m || 'speed'][0];
async function home() {
  leave(false);
  const e = currentEvent(), ph = e && phase(e);
  const reg = e && ph !== 'over' ? await S.get(`regu/${e.id}/${S.uid}`) : null;
  const done = ph === 'live' && isExam(e) ? await examDone(e, reg) : reg?.room && ph === 'live' ? await S.get(`results/${e.id}/${S.uid}`) : null;
  const x = ph === 'live' && done && after(e), xreg = x ? await S.get(`regu/${x.id}/${S.uid}`) : null, xdone = x ? await examDone(x, xreg) : null;
  let main;
  if (ph === 'live') {
    main = `<div class="box stack"><h2>${esc(e.name)} अभी चालू है</h2><p class="mu">${when(e)}. ${what(e)}.</p>
      ${x ? (xdone ? '' : `<p style="margin:0;font-weight:700;color:var(--ok)">गेम पूरा हुआ ✓ अब परीक्षा दीजिए।</p>`) + examBox(x, xreg || {}, xdone) : isExam(e) ? examBox(e, reg, done) : done ? `<p class="big num" style="margin:0">आपके अंक: ${done.m}</p><p class="mu">आप खेल चुके हैं। रिज़ल्ट ${tm(e.end)} के बाद खुलेगा।</p>`
        : reg?.room ? `<button class="b" id="resume">गेम जारी रखें</button>`
        : reg ? `<button class="b" id="evplay">इवेंट खेलें</button><p class="mu">एक ही मौका मिलेगा। शुरू करने से पहले इंटरनेट जाँच लें।</p>`
        : `<button class="b" id="evreg">रजिस्टर करके खेलें</button>`}</div>
      <p class="mu">इवेंट के समय ओपन गेम बंद रहता है।</p>`;
  } else {
    main = (ph === 'soon' ? `<div class="box stack"><h2>${esc(e.name)}</h2><p class="mu">${when(e)}. ${what(e)}.</p>
      ${reg ? `<p style="margin:0;font-weight:700;color:var(--ok)">आपका रजिस्ट्रेशन हो गया है। समय पर इसी फोन से आइए।</p>` : `<button class="b" id="evreg">${isExam(e) ? 'परीक्षा' : 'इवेंट'} में रजिस्टर करें</button>`}</div>` : '')
      + `<div class="stack"><h2>${ph === 'soon' ? 'तब तक प्रैक्टिस' : 'ओपन गेम'}</h2>
      ${modeSeg(mode)}<p class="mu" id="mt">${MODES[mode][1]}</p>
      <div class="seg">${ROUNDS.map(([n, t]) => `<button data-r="${n}" aria-pressed="${n === pick}">${t}</button>`).join('')}</div><p class="mu" id="rt">${ABOUT[pick]}</p>
      <button class="b" id="quick">खेलें</button>
      <div class="row"><button class="b g" id="mk">दोस्तों का रूम बनाएँ</button><button class="b g" id="jn">रूम कोड डालें</button></div>
      <p class="mu">2 से 6 खिलाड़ी। 90 सेकंड में कोई न आए तो कंप्यूटर खेलेगा।</p></div>`;
  }
  go('home', `<header class="hero"><div class="in"><div class="top"><h1>Jaina Dobble</h1><button class="link" id="who">${me ? esc(me.name) : 'नाम लिखें'}</button></div>
    <p>दो कार्ड में सिर्फ एक चित्र समान है। सबसे पहले ढूँढिए।</p>
    <div class="fan"><img src="${pic(`cards/1.webp`)}" alt="नवकार मंत्र वाला कार्ड"><img src="${pic(`cards/2.webp`)}" alt="तीर्थंकर वाला कार्ड"></div></div></header>
    <section class="sheet"><div class="in stack" style="gap:22px">${main}
    <div class="box"><h3 style="margin-bottom:6px">अंक कैसे मिलते हैं</h3><p style="margin:0">सही चित्र <b>+${DEF.c}</b>, Speed Challenge में जल्दी का बोनस <b>+${DEF.s} तक</b>, हर गलत टैप <b>−${DEF.w}</b>। 3 गलत टैप पर वह राउंड बंद। अंक बराबर हों तो कम गलती वाला आगे, फिर कम समय वाला।</p></div>
    <div class="row"><button class="b g" id="res">रिज़ल्ट और लीडरबोर्ड</button><button class="b g" id="learn">57 चित्र सीखें</button></div>
    <button class="link" id="adm" style="color:var(--mute);justify-self:center">एडमिन</button></div></section>`);
  on('[data-m]', b => { mode = b.dataset.m; $('#mt').textContent = MODES[mode][1]; $$('[data-m]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  on('[data-r]', b => { pick = +b.dataset.r; $('#rt').textContent = ABOUT[pick]; $$('[data-r]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  const bind = (id, fn) => { const b = $('#' + id); if (b) b.onclick = fn; };
  bind('who', () => signup(null, home)); bind('res', () => results()); bind('learn', () => learn()); bind('adm', admin);
  bind('quick', () => need(() => match(null, pick, mode)));
  bind('mk', () => need(() => makeRoom(pick, mode)));
  bind('jn', () => need(joinCode));
  bind('evreg', () => signup(e, home)); bind('evplay', () => match(e, kind(e))); bind('resume', () => enter(reg.room, e)); bind('exgo', () => x ? examStart(x, xreg) : examStart(e, reg));
}
const need = fn => me ? fn() : signup(null, fn);

/* name + mobile; for an event it also books the mobile number once */
function signup(e, next) {
  openDlg(`<form class="stack" id="sf"><h2>${e ? esc(e.name) + ' रजिस्ट्रेशन' : 'आपका नाम'}</h2>
    <label>नाम<input id="sn" maxlength="30" autocomplete="name" required value="${esc(me?.name)}"></label>
    <label>मोबाइल नंबर<input id="sm" inputmode="numeric" autocomplete="tel-national" maxlength="15" required value="${esc(me?.mob)}"></label>
    <p class="mu">${e ? 'एक मोबाइल से एक ही रजिस्ट्रेशन। ' : ''}नंबर सिर्फ एडमिन को दिखेगा।</p><p class="err" id="se"></p>
    <div class="row"><button type="button" class="b g" data-x>बंद करें</button><button class="b" id="sb">${e ? 'रजिस्टर करें' : 'आगे बढ़ें'}</button></div></form>`);
  $('#sf').onsubmit = async ev => {
    ev.preventDefault();
    const name = $('#sn').value.trim().replace(/\s+/g, ' '), mob = cleanMob($('#sm').value), err = t => { $('#se').textContent = t; $('#sb').disabled = false; };
    if (name.length < 2) return err('पूरा नाम लिखें।');
    if (!isMob(mob)) return err('10 अंकों का सही मोबाइल नंबर लिखें।');
    $('#sb').disabled = true;
    try {
      if (e) {
        let old; try { old = await S.get(`regs/${e.id}/${mob}`); } catch (x) { old = { uid: '?' }; }
        if (old && old.uid !== S.uid) return err('यह मोबाइल नंबर इस इवेंट में पहले से रजिस्टर है। फोन बदला हो तो एडमिन से रीसेट करवाएँ।');
        const mine = await S.get(`regu/${e.id}/${S.uid}`);
        if (mine && mine.mob !== mob) return err('इस फोन से एक रजिस्ट्रेशन हो चुका है।');
        if (!old) await S.set(`regs/${e.id}/${mob}`, { name, uid: S.uid, at: S.now() });
        if (!mine) await S.set(`regu/${e.id}/${S.uid}`, { mob });
      }
      me = { name, mob }; mem.set('jd-me', me);
      await S.set('players/' + S.uid, { name, mob, at: S.now() });
      dlg.close(); next();
    } catch (x) { console.warn(x); err('सेव नहीं हुआ। इंटरनेट जाँचकर फिर कोशिश करें।'); }
  };
}

/* ---------- rooms ---------- */
const newCode = () => String(1000 + Math.floor(Math.random() * 9000));
async function create(rounds, e, id, at, priv, md) {
  md = e ? e.mode || 'speed' : md;
  const old = await S.get('rooms/' + id);
  if (old) return false;
  await S.set(`rooms/${id}/meta`, { v: 2, ...size(rounds, md), seed: Math.floor(Math.random() * 1e9), at, priv: !!priv, host: S.uid, ev: e?.id || '', mode: md, limit: md === 'classic' ? CLASSIC_CAP : e?.limit || DEF.limit, c: e?.c ?? DEF.c, s: e?.s ?? DEF.s, w: e?.w ?? DEF.w });
  await S.set(`rooms/${id}/s`, { n: 0, at });
  return true;
}
/* Gives the next free place: joins the open room, or starts a new one when it is full (6) or about to begin. */
async function seat(e, rounds, md) {
  const key = 'lobby/' + (e ? e.id : (md === 'classic' ? 'c' : 'o') + rounds), mine = Date.now().toString(36) + newCode();
  const r = await S.tx(key, c => c && c.n < MAXP && c.at - S.now() > 2500 ? { ...c, n: c.n + 1 } : { id: mine, n: 1, at: S.now() + WAIT });
  if (r.v.id === mine) await create(rounds, e, mine, r.v.at, false, md);
  return { id: r.v.id, key };
}
async function match(e, rounds, md) {
  waiting('रूम ढूँढ रहे हैं…');
  try {
    const { id, key } = await seat(e, rounds, md);
    await enter(id, e, key);
  } catch (x) { console.warn(x); fail(); }
}
async function makeRoom(rounds, md) {
  waiting('रूम बना रहे हैं…');
  try { let id; do id = newCode(); while (!await create(rounds, null, id, S.now() + WAIT, true, md)); await enter(id); } catch (x) { console.warn(x); fail(); }
}
function joinCode() {
  openDlg(`<form class="stack" id="jf"><h2>रूम कोड</h2><input id="jc" inputmode="numeric" maxlength="4" aria-label="4 अंकों का कोड" style="font-size:28px;text-align:center"><p class="err" id="je"></p><div class="row"><button type="button" class="b g" data-x>बंद करें</button><button class="b">जुड़ें</button></div></form>`);
  $('#jf').onsubmit = async ev => {
    ev.preventDefault();
    const id = $('#jc').value.trim(), R = /^\d{4}$/.test(id) && await S.get('rooms/' + id).catch(() => null), err = t => $('#je').textContent = t;
    if (!R?.meta) return err('यह कोड नहीं मिला।');
    if (R.s.n > 0) return err('यह गेम शुरू हो चुका है।');
    if (S.now() > R.meta.at + 15000) return err('यह कोड पुराना हो गया है। नया रूम बनाएँ।');
    if (vals(R.players).filter(p => !p[1].off).length >= MAXP) return err('रूम भर गया है (6 खिलाड़ी)।');
    dlg.close(); enter(id);
  };
}
const fail = () => { home().then(() => tell('कनेक्शन नहीं हुआ। इंटरनेट जाँचकर फिर कोशिश करें।')); };
const waiting = t => go('wait', `<section class="hero" style="min-height:60vh;display:grid;place-items:center"><h2>${t}</h2></section>`);

async function enter(id, e, key) {
  leave(false);
  room = { id, e, key, R: null, wrong: 0, lockUntil: 0, sent: 0, drawn: '', saved: false };
  if (page === 'home') waiting('रूम खुल रहा है…');
  setTimeout(() => { if (room?.id === id && !room.R?.meta) { if (key) S.tx(key, c => !c ? null : c.id === id ? null : undefined).catch(() => {}); leave(false); fail(); } }, 9000);
  const my = room, R = await S.get('rooms/' + id), old = R?.players?.[S.uid];
  if (room !== my) return;
  if (!old) await S.set(`rooms/${id}/players/${S.uid}`, { name: me.name, j: S.now() });
  else if (old.off) await S.set(`rooms/${id}/players/${S.uid}/off`, null);
  if (room !== my) return;
  const nb = S.bye(`rooms/${id}/players/${S.uid}/off`, true); if (nb) off.push(nb);
  off.push(S.on('rooms/' + id, v => { if (room === my) { my.R = v; frame(); } }));
  tick = setInterval(frame, 150);
}
function leave(tellRoom) {
  clearInterval(tick); off.forEach(f => f()); off = [];
  const r = room; room = null;
  if (r && tellRoom) {
    if (r.R?.s?.n === 0) {
      S.set(`rooms/${r.id}/players/${S.uid}`, null).catch(() => {});
      if (r.key) S.tx(r.key, c => !c ? null : c.id === r.id ? (c.n > 1 ? { ...c, n: c.n - 1 } : null) : undefined).catch(() => {});
    } else S.set(`rooms/${r.id}/players/${S.uid}/off`, true).catch(() => {});
  }
}
const step = (from, next, id = room.id) => S.tx(`rooms/${id}/s`, c => !c ? c : c.n === from ? next(c) : undefined).catch(e => console.warn(e));

/* Cards load in playing order, three at a time, so the first round is ready first even on slow internet. */
function preload(l) {
  const q = [...l], one = () => { if (!q.length) return; const im = new Image(); im.onload = im.onerror = one; im.src = pic(`cards/${q.shift()}.webp`); };
  one(); one(); one();
}
/* One loop drives everything from the shared state s = {n: round, at: when it opens}. Any phone may move it on. */
function frame() {
  const g = room, R = g?.R;
  if (!R?.meta || !R.s) return;
  const now = S.now(), { n, at } = R.s, m = R.meta, live = vals(R.players).filter(p => !p[1].off);
  if (R.players?.[S.uid]?.off && !g.back) { g.back = 1; S.set(`rooms/${g.id}/players/${S.uid}/off`, null).finally(() => g.back = 0); }  // back after a dropped connection
  g.pairs ||= (o => { preload([...new Set(o.flat())]); return o; })(roomPairs(m));
  if (n === 0) {
    drawWait(R, live, now);
    if ((live.length >= MAXP || now >= m.at) && !g.busy) { g.busy = 1; start(live.length < 2).finally(() => g.busy = 0); }
    return;
  }
  if (g.e && !g.claimed) { g.claimed = 1; S.tx(`regu/${g.e.id}/${S.uid}`, c => c && !c.room ? { ...c, room: g.id } : c === null ? null : undefined).catch(() => {}); }
  const last = lastOf(R);
  if (n > last && now >= at) return final(R);
  const playing = now >= at && n <= last;
  if (S.demo) simulate(R, n, playing, now);
  drawGame(R, playing ? n : n - 1, playing, now);
  // an answer can arrive just after the round was closed: the goal is checked again while the card is being read
  if (m.goal && !R.s.end && !playing && n > 1 && g.ending !== n && tally(R, n - 1).some(p => p.m >= m.goal)) { g.ending = n; step(n, c => c.end ? undefined : { ...c, end: n - 1 }).finally(() => setTimeout(() => { if (g.ending === n) g.ending = 0; }, 1000)); }
  if (!playing) return;
  const won = m.goal && tally(R, n, now - at).some(p => p.m >= m.goal);
  const sec = Math.ceil((at + m.limit * 1000 - now) / 1000);
  const open = g.sent !== n && !R.answers?.['r' + n]?.[S.uid];
  sfx.mood(m.mode === 'classic' ? (now - at > 10000 ? 'rise' : 'round') : open && sec <= 5 ? 'thrill' : 'round');
  if (m.mode !== 'classic' && sec <= 5 && sec > 0 && open && g.tk !== n + '/' + sec) { g.tk = n + '/' + sec; sfx.play('tick'); }
  const ans = R.answers?.['r' + n] || {}, up = now > at + m.limit * 1000;
  if (up && !ans[S.uid] && g.sent !== n) send(n, -1);
  const first = m.mode === 'classic' && firstIn(R, n);
  // the round ends as soon as every player (the computer too) has finished, or when the clock runs out. classic: the first right answer ends it
  const all = live.length && live.every(p => ans[p[0]]) && (m.mode === 'classic' || up || botDone(R, n, now));
  if (won || all || (first && now - at >= first.t) || now > at + m.limit * 1000 + GRACE) {
    if (g.moving !== n) { g.moving = n; step(n, c => ({ ...c, n: n + 1, at: S.now() + GLOW + HOLD, ...(won ? { end: n, et: now - at } : {}) })).finally(() => setTimeout(() => { if (g.moving === n) g.moving = 0; }, 1500)); }
  }
}
const start = bot => step(0, c => ({ ...c, n: 1, at: S.now() + READY, bot: bot ? 1 : 0 }));
const send = (n, t) => { const g = room; g.sent = n; return S.set(`rooms/${g.id}/answers/r${n}/${S.uid}`, { w: g.wn === n ? g.wrong : 0, t }).catch(() => {}); };

function drawWait(R, live, now) {
  const m = R.meta, left = Math.max(0, Math.ceil((m.at - now) / 1000));
  if (page !== 'lobby') {
    go('lobby', `<header class="hero"><div class="in top"><h1 style="font-size:32px">खिलाड़ियों का इंतज़ार</h1><button class="link" id="ex">बाहर</button></div></header>
      <section class="sheet" style="margin-top:16px"><div class="in stack">
      ${m.priv ? `<div class="box stack"><p class="mu">दोस्तों को यह कोड भेजें</p><div class="code">${room.id}</div><a class="b g" style="text-align:center;text-decoration:none;line-height:32px" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Jaina Dobble खेलें! रूम कोड: ' + room.id)}">WhatsApp पर भेजें</a></div>` : ''}
      <div style="text-align:center"><div class="num" id="lf" style="font-size:88px;font-weight:800;color:var(--red);line-height:1"></div><p class="mu">सेकंड बाकी. ${modeName(m.mode)}, ${roundName(kind(m))}</p></div>
      <ol class="rank" id="pl"></ol><div class="stack" id="wb"></div></div></section>`);
    $('#ex').onclick = () => { leave(true); home(); };
  }
  $('#lf').textContent = left;
  sfx.mood(left <= 10 ? 'lobbyEnd' : 'lobby');
  if (left <= 5 && left > 0 && room.tk !== left) { room.tk = left; sfx.play('tick'); }
  const key = live.map(p => p[0]).join();
  if (room.pk === key && $('#pl').children.length) return;
  room.pk = key;
  if (room.lc && live.length > room.lc) sfx.play('join');
  room.lc = live.length;
  live.sort((a, b) => a[1].j - b[1].j);
  $('#pl').innerHTML = Array.from({ length: MAXP }, (_, i) => live[i] ? `<li class="${live[i][0] === S.uid ? 'me' : ''}"><span class="num">${i + 1}</span><b>${esc(live[i][1].name)}</b><span></span></li>` : `<li><span class="num" style="opacity:.3">${i + 1}</span><span class="mu">खाली जगह</span><span></span></li>`).join('');
  $('#wb').innerHTML = live.length > 1 && (S.demo || (m.priv && m.host === S.uid)) ? '<button class="b" id="st">अभी शुरू करें</button>' : live.length < 2 && !m.ev ? '<button class="b" id="st">अभी कंप्यूटर से खेलें</button>' : `<p class="mu">${live.length < 2 ? 'कोई न आया तो कंप्यूटर आपके साथ खेलेगा।' : 'समय पूरा होते ही या 6 खिलाड़ी होते ही गेम शुरू होगा।'}</p>`;
  if (S.demo && live.length < MAXP) {
    $('#wb').insertAdjacentHTML('beforeend', '<button class="b g" id="sim">टेस्ट खिलाड़ी जोड़ें</button><p class="mu">यह बटन सिर्फ ऑफलाइन टेस्ट में दिखता है।</p>');
    $('#sim').onclick = () => { const k = live.filter(p => p[1].sim).length + 1; S.set(`rooms/${room.id}/players/${S.uid}t${k}`, { name: 'टेस्ट-' + k, j: S.now(), sim: S.uid }); if (room.key) S.tx(room.key, c => c?.id === room.id ? { ...c, n: c.n + 1 } : undefined); };
  }
  if ($('#st')) $('#st').onclick = async () => { $('#st').disabled = true; const bot = live.length < 2; if (room.key) await S.tx(room.key, c => !c ? null : c.id === room.id ? null : undefined).catch(() => {}); if (room) start(bot); };
}

/* has the computer finished this round? when it cannot find the picture it gives up near the end */
const botDone = (R, n, now) => { if (!R.s?.bot) return true; const b = botFor(R.meta, n); return now - R.s.at >= (b.t >= 0 ? b.t : R.meta.limit * 850); };
const cardHtml = c => `<img src="${pic(`cards/${c}.webp`)}" alt="" draggable="false">` + DECK[c - 1].map(([id, x, y, w, h], i) => `<button data-s="${id}" aria-label="चित्र ${i + 1}" style="left:${x - 1}%;top:${y - 1}%;width:${w + 2}%;height:${h + 2}%"></button>`).join('');
/* The two round cards are made as big as the space allows: side by side, one above the other, or a little diagonal so that empty corners are used. */
function fitCards(bd) {
  const fit = () => {
    const W = bd.clientWidth - 4, H = bd.clientHeight - 4, gap = 7, [p, q] = $$('.cd', bd);
    bd.classList.toggle('wide', W > H);
    if (!q || W < 40 || H < 40) return;
    let D = Math.min(W, H); while (D > 40 && Math.hypot(W - D, H - D) < D + gap) D -= .5;
    let x = W - D, y = H - D;
    if (W > H) x = Math.min(x, Math.sqrt(Math.max(0, (D + gap) ** 2 - y * y))); else y = Math.min(y, Math.sqrt(Math.max(0, (D + gap) ** 2 - x * x)));
    const l = 2 + (W - D - x) / 2, t = 2 + (H - D - y) / 2;
    [[p, l, t], [q, l + x, t + y]].forEach(([c, X, Y]) => { c.style.position = 'absolute'; c.style.width = c.style.height = D + 'px'; c.style.left = X + 'px'; c.style.top = Y + 'px'; });
  };
  const ro = new ResizeObserver(fit); ro.observe(bd); fit(); return ro;
}
function drawGame(R, n, playing, now) {
  const g = room, m = R.meta, ready = n === 0, r = Math.max(1, n), [a, b] = g.pairs[r - 1], key = common(a, b);
  if (page !== 'game') {
    go('game', `<div id="game"><div class="gt"><span id="rn"></span><div class="bar"><i id="tb"></i></div><button class="link" id="ex">बाहर</button></div><div class="ps" id="ps"></div><div class="say" id="say" aria-live="polite"></div><div class="bd"><div class="cd" id="ca"></div><div class="cd" id="cb"></div><div id="rv" hidden></div></div></div>`);
    $('#ex').onclick = () => ask(g.e ? 'इवेंट से बाहर जाएँ? समय चलता रहेगा।' : 'गेम छोड़ दें?', 'बाहर जाएँ', () => { leave(true); home(); });
    const bd = $('.bd'); g.ro = fitCards(bd);
    g.drawn = '';
  }
  if (playing && g.wn !== n) { g.wn = n; g.wrong = 0; g.lockUntil = 0; }
  $('.bar').style.visibility = m.mode === 'classic' ? 'hidden' : '';
  $('#tb').style.width = playing ? Math.max(0, 100 - (now - R.s.at) / m.limit / 10) + '%' : '100%';
  const glow = !playing && !ready && R.s.at - now > HOLD;
  if ($('#nc')) $('#nc').textContent = Math.max(1, Math.ceil((R.s.at - now) / 1000));
  const ans = R.answers?.['r' + r] || {}, mine = ans[S.uid] || (g.sent === r ? {} : null);
  const bd = playing && m.mode !== 'classic' && !!R.s.bot && botDone(R, r, now);
  const sig = [r, playing, bd, ready ? Math.ceil((R.s.at - now) / 1000) : '', Object.keys(ans).join(), g.wrong, !!mine, glow, R.s.end, vals(R.players).map(p => p[0] + p[1].off).join()].join('|');
  const part = ready ? 'c' + Math.max(1, Math.ceil((R.s.at - now) / 1000)) : (playing ? 'p' : 'x') + r;
  if (part !== g.part) { g.part = part; sfx.play(ready ? 'count' : playing ? 'go' : 'open', +part.slice(1)); }
  if (!playing) sfx.mood(ready ? 'count' : 'read');   // calm music while the meaning is read
  if (sig === g.drawn) return;
  const newRound = g.cards !== r + (ready ? 'c' : '');
  g.drawn = sig;
  $('#rn').textContent = m.goal ? `राउंड ${r}` : `${r}/${m.rounds}`;
  const t = tally(R, playing ? r - 1 : n);
  $('#ps').innerHTML = [...t].sort((a, b) => (b.id === S.uid) - (a.id === S.uid)).map(p => `<span class="${p.id === S.uid ? 'me' : ''} ${playing && (p.id === BOT ? bd : ans[p.id]) ? 'ok' : ''}" ${p.off ? 'style="opacity:.5"' : ''}>${esc(p.name.split(' ')[0])} <b>${p.m}</b>${!playing && !ready ? ` (${p.last > 0 ? '+' : ''}${p.last})` : ''}</span>`).join('');
  if (newRound) {
    g.cards = r + (ready ? 'c' : '');
    [['#ca', a], ['#cb', b]].forEach(([s, c]) => {
      $(s).innerHTML = ready ? '<div class="cnt"></div>' : cardHtml(c);
      $$('button', $(s)).forEach(el => el.onpointerdown = ev => { ev.preventDefault(); tap(el, +el.dataset.s, key); });
      $$('button', $(s)).forEach(el => el.onclick = ev => { if (ev.detail === 0) tap(el, +el.dataset.s, key); });
    });
  }
  const say = $('#say'); say.className = 'say';
  drawReverse(R, r, playing || ready || glow, key);
  if (!playing && !ready) $$(`#game [data-s="${key}"]`).forEach(x => x.className = 'y');
  if (ready) { const c = Math.max(1, Math.ceil((R.s.at - now) / 1000)); $$('.cnt').forEach(x => x.textContent = c); say.textContent = m.goal ? `जो पहले ${m.goal} अंक बनाए, वही जीतेगा!` : R.s.bot ? 'कंप्यूटर के साथ मुकाबला। तैयार?' : 'सब तैयार? दोनों कार्ड में एक जैसा चित्र दबाएँ।'; return; }
  if (playing) {
    if (mine) { say.textContent = g.hit === r ? 'सही! सबके खेलते ही उत्तर और अर्थ दिखेगा।' : '3 गलत टैप। सबके खेलते ही उत्तर दिखेगा।'; say.classList.add(g.hit === r ? 'good' : 'bad'); }
    else if (g.wrong) { say.textContent = `गलत चित्र (−${m.w})। ${3 - g.wrong} मौके बाकी।`; say.classList.add('bad'); }
    else say.textContent = 'दोनों कार्ड में एक जैसा चित्र दबाएँ';
    return;
  }
  const my = t.find(p => p.id === S.uid), got = m.mode === 'classic' ? firstIn(R, r)?.id === S.uid : ans[S.uid]?.t >= 0;
  const f = firstIn(R, r), fn = f && t.find(p => p.id === f.id)?.name;
  say.innerHTML = `<img src="${pic(`sym/${key}.webp`)}" alt=""><span>${NAMES[key - 1]}<br><small>${got ? `आपको +${my.last}` : m.mode === 'classic' && fn ? 'राउंड ' + esc(fn) + ' का' : 'आपसे छूट गया'}${fn && m.mode !== 'classic' ? `. सबसे तेज़: ${esc(fn)}` : ''}</small></span>`;
  say.classList.add(got ? 'good' : 'bad');
  if (R.s.end === r) { say.textContent = `${t[0].name} ने ${m.goal} अंक पूरे कर लिए!`; say.className = 'say good'; }
}
/* The back of the matching card. It opens only after the round is over and the picture was highlighted. */
function drawReverse(R, r, hide, id) {
  const rv = $('#rv');
  rv.hidden = hide;
  if (hide) return;
  if (room.said !== r) { room.said = r; sfx.say?.(NAMES[id - 1]); }          // only the name is spoken, once
  rv.innerHTML = `<div class="rh"><img src="${pic(`sym/${id}.webp`)}" alt=""><div><b>${NAMES[id - 1]}</b><small>सही चित्र</small></div></div>
    <div class="rt">${BAD_TEXT.includes(id) ? '<p>इस कार्ड का सही विवरण अभी आना बाकी है।</p>' : `<img src="${pic(`text/${id}.webp`)}" alt="${NAMES[id - 1]} का विवरण">`}</div>
    <div class="row"><p class="nx">${r === lastOf(R) ? 'रिज़ल्ट' : 'अगला राउंड'} <b id="nc">${HOLD / 1000}</b> सेकंड में</p></div>`;
}
/* Offline test only: this browser also plays for the test players it added. */
function simulate(R, n, playing, now, id0 = room.id) {
  vals(R.players).filter(p => p[1].sim === S.uid).forEach(([id], i) => {
    const m = R.meta, r = playing ? n : n - 1;
    if (r < 1) return;
    if (playing) { const b = botPlay(m.seed + (i + 1) * 101, n, m.mode === 'classic' ? 24 : m.limit); if (!R.answers?.['r' + n]?.[id] && now - R.s.at >= (b.t < 0 ? 5000 : b.t)) S.set(`rooms/${id0}/answers/r${n}/${id}`, b); }
  });
}
async function saveTest(id, R, t) {   // test players also fill the student list and result
  const ev = R.meta.ev;
  for (const p of t.filter(p => p.sim === S.uid)) {
    const u = id + p.id;
    if (await S.get(`results/${ev}/${u}`)) continue;
    const mob = '9000' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
    await S.set(`regs/${ev}/${mob}`, { name: p.name, uid: u, at: S.now() });
    await S.set(`results/${ev}/${u}`, { name: p.name, d: mob.slice(-2), m: p.m, r: p.r, w: p.w, ms: p.ms, at: S.now(), n: lastOf(R), ...(R.meta.goal ? { g: R.meta.goal } : {}) });
  }
}
/* Offline test only: many students arrive one after another through the same seating as real ones. */
const crowd = new Set();
let crowdTick = 0, crowdNo = 0;
async function sendCrowd(count) {
  const cur = currentEvent(), e = cur && phase(cur) === 'live' && !isExam(cur) ? cur : null;
  crowdTick ||= setInterval(driveCrowd, 500);
  for (let i = 0; i < count; i++) {
    const { id } = await seat(e, e ? kind(e) : 14, 'speed');
    await S.set(`rooms/${id}/players/${S.uid}c${++crowdNo}`, { name: 'छात्र-' + crowdNo, j: S.now(), sim: S.uid });
    crowd.add(id);
    await new Promise(ok => setTimeout(ok, 60));
  }
}
async function driveCrowd() {
  for (const id of [...crowd]) {
    if (room?.id === id) continue;                       // the player's own screen runs that room
    const R = await S.get('rooms/' + id);
    if (!R?.meta) { crowd.delete(id); continue; }
    const m = R.meta, { n, at } = R.s, now = S.now(), live = vals(R.players).filter(p => !p[1].off);
    if (n === 0) { if (live.length >= MAXP || now >= m.at) await step(0, c => ({ ...c, n: 1, at: S.now() + READY, bot: live.length < 2 ? 1 : 0 }), id); continue; }
    if (n > lastOf(R)) { if (now >= at) { crowd.delete(id); if (m.ev) await saveTest(id, R, tally(R, lastOf(R))); } continue; }
    if (now < at) continue;
    simulate(R, n, true, now, id);
    const ans = R.answers?.['r' + n] || {}, all = live.length && live.every(p => ans[p[0]]) && botDone(R, n, now);
    if (all || now > at + m.limit * 1000 + 600) await step(n, c => ({ ...c, n: n + 1, at: S.now() + GLOW + HOLD, ...(m.goal && tally(R, n).some(p => p.m >= m.goal) ? { end: n } : {}) }), id);
  }
}
function tap(el, id, key) {
  const g = room, R = g?.R; if (!R) return;
  const now = S.now(), { n, at } = R.s;
  if (n > lastOf(R) || now < at || now > at + R.meta.limit * 1000 || g.sent === n || R.answers?.['r' + n]?.[S.uid] || now < g.lockUntil || g.cards != n) return;
  if (id === key) { g.hit = n; sfx.play('right'); el.className = 'z'; send(n, now - at); }
  else { g.wrong++; sfx.play('wrong'); g.lockUntil = now + 600; el.className = 'x'; setTimeout(() => { if (el.className === 'x') el.className = ''; }, 600); if (g.wrong >= 3) send(n, -1); }
  g.drawn = ''; frame();
}

async function final(R) {
  const g = room; if (g.saved) return; g.saved = true;
  const m = R.meta, last = lastOf(R), extra = m.goal ? { n: last, g: m.goal } : { n: last }, t = tally(R, last), my = t.find(p => p.id === S.uid), e = g.e, pos = t.indexOf(my) + 1;
  leave(false);
  const rec = { name: me.name, d: me.mob.slice(-2), m: my.m, r: my.r, w: my.w, ms: my.ms, at: S.now(), ...extra };
  let note = '';
  if (m.ev && S.demo) await saveTest(g.id, R, t);
  try {
    if (m.ev) { if (!await S.get(`results/${m.ev}/${S.uid}`)) await S.set(`results/${m.ev}/${S.uid}`, rec); note = `इवेंट का रिज़ल्ट ${tm(e?.end || events[m.ev].end)} के बाद खुलेगा।`; }
    else if (m.goal && my.m < m.goal) note = `लीडरबोर्ड में ${m.goal} अंक पूरे करने वाले ही आते हैं।`;
    else {
      const k = `board/${m.mode === 'classic' ? 'c' : ''}${slot(kind(m))}/${S.uid}`, o = await S.get(k);
      if (m.goal) rec.m = 1120 - last;                     // on this board fewer rounds is better, and the database keeps the higher number
      if (!o || rec.m > o.m) { await S.set(k, rec); note = 'लीडरबोर्ड में यह आपका सबसे अच्छा स्कोर है।'; }
      else note = !onBoard(o, kind(m)) ? 'यह स्कोर लीडरबोर्ड में नहीं गया।' : m.goal ? `आपका सबसे अच्छा: ${o.n} राउंड में ${m.goal} अंक।` : `आपका सबसे अच्छा स्कोर ${o.m} है।`;
    }
  } catch (x) { console.warn(x); note = 'अंक सेव नहीं हुए। इस स्क्रीन का फोटो लेकर एडमिन को भेजें।'; }
  const seen = [...new Set(g.pairs.slice(0, last).map(([a, b]) => common(a, b)))];
  go('final', `<header class="hero"><div class="in"><h1>${pos === 1 ? 'आप जीत गए!' : `आप ${pos} नंबर पर रहे`}</h1><p>${my.m} अंक. ${last} राउंड में से ${my.r} सही.</p></div></header>
    <section class="sheet" style="margin-top:18px"><div class="in stack">${rankList(t, true)}<p class="mu">${note}</p>
    <div class="row">${m.ev ? '' : '<button class="b" id="ag">फिर खेलें</button>'}<button class="b ${m.ev && after({ id: m.ev }) ? '' : 'g'}" id="hm">${m.ev && after({ id: m.ev }) ? 'अब परीक्षा दें' : 'होम'}</button></div>
    <h2 style="margin-top:10px">इस गेम के चित्र</h2><p class="mu">चित्र दबाकर अर्थ पढ़ें।</p>${gallery(seen)}</div></section>`);
  sfx.play(pos === 1 ? 'win' : 'end');
  if ($('#ag')) $('#ag').onclick = () => match(null, kind(m), m.mode);
  $('#hm').onclick = home; bindGal();
}
const rankList = (t, noMob) => t.length ? `<ol class="rank">${t.map((p, i) => `<li class="${p.id === S.uid ? 'me' : ''}"><span class="num">${i + 1}</span><span><b>${esc(p.name)}</b>${!noMob && p.d ? ` <span class="mu">(••${esc(p.d)})</span>` : ''}<small>${'quiz' in p ? `गेम ${p.game ?? '–'}, परीक्षा ${p.quiz ?? '–'}` : p.exam ? `${p.r} सही, ${p.w} गलत, समय ${clock(p.ms)}` : `${p.r} सही, ${p.w} गलत टैप${p.r ? `, औसत ${(p.ms / p.r / 1000).toFixed(1)} सेकंड` : ''}`}</small></span><span class="num">${p.show ?? p.m}</span></li>`).join('')}</ol>` : '<p class="mu">अभी कोई स्कोर नहीं है।</p>';

/* ---------- exam: every student alone, one clock for the whole paper, result after the event ---------- */
// solo = Dobble with the same cards for all. quiz = the admin's own questions; right answers stay locked in the database until the event is over
const EXAMS = { solo: ['Dobble परीक्षा', 'हर स्टूडेंट अकेला खेलेगा। सबको एक जैसे कार्ड मिलेंगे।'], quiz: ['प्रश्न परीक्षा', 'आपके अपने प्रश्न, हर प्रश्न के 2 से 5 विकल्प।'] };
const isExam = e => !!e && e.mode in EXAMS;
// the exam that follows a game in the same event. It is kept as a hidden second event (id + x), so it has its own clock, questions and answers
const after = e => e && events[e.id + 'x'] ? { id: e.id + 'x', ...events[e.id + 'x'] } : null;
const LATE = 60000, SHOW = 90000;                        // answers are accepted 1 minute late (slow internet); marks open after 1.5 minutes
const LET = ['अ', 'ब', 'स', 'द', 'इ'];
const asList = p => Object.values(p?.q || {}).map(q => ({ t: q.t, o: Object.values(q.o || {}) }));   // a list can come back as an object
const num = x => +(+x || 0).toFixed(2);
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
const hash = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
const what = e => what1(e) + (after(e) ? `. इसके बाद ${what1(after(e))}` : '');
const what1 = e => e.mode === 'quiz' ? `${EXAMS.quiz[0]}, ${e.rounds || 0} प्रश्न, ${e.mins} मिनट` : e.mode === 'solo' ? `${EXAMS.solo[0]}, ${e.rounds} राउंड, ${e.mins} मिनट` : `${modeName(e.mode)}, ${roundName(kind(e))}`;
const marksText = e => `सही पर +${num(e.c)}, ${+e.w ? `गलत पर −${num(e.w)}` : 'गलत पर अंक नहीं कटेंगे'}।`;
const endFor = (e, at) => Math.min(at + e.mins * 60000, (events[e.id] || e).end);
const readyAt = e => e.end + (e.mode === 'quiz' || after(e) ? SHOW : 0);
function grade(a, key, e) {
  let r = 0, w = 0;
  [...key].forEach((k, i) => { const x = a?.[i]; if (x === k) r++; else if (x && x !== '-') w++; });
  return { r, w, m: num(Math.max(0, r * e.c - w * e.w)) };
}
async function scores(db, e) {                           // {uid: result} for every kind of event
  if (e.mode !== 'quiz') { const l = await db.get('results/' + e.id) || {}; if (isExam(e)) for (const u in l) l[u].exam = 1; return l; }
  const [l, key] = await Promise.all([db.get('exans/' + e.id), db.get('examkey/' + e.id)]);
  return Object.fromEntries(vals(l).map(([u, x]) => [u, { name: x.name, d: x.d, ms: x.t, a: x.a, fin: x.fin, exam: 1, ...grade(x.a, key || '', e) }]));
}

// both parts of an event together: {uid: {m: total, game, quiz}}
async function bothScores(db, e) {
  const [g, q] = await Promise.all([scores(db, e), scores(db, after(e))]), all = {};
  for (const u of new Set([...Object.keys(g), ...Object.keys(q)])) { const x = g[u], y = q[u]; all[u] = { name: (x || y).name, d: (x || y).d, m: num((x?.m || 0) + (y?.m || 0)), r: (x?.r || 0) + (y?.r || 0), w: (x?.w || 0) + (y?.w || 0), ms: (x?.ms || 0) + (y?.ms || 0), game: x ? x.m : null, quiz: y ? y.m : null }; }
  return { g, q, all };
}
function examBox(e, reg, done) {
  const head = `<p class="mu">${marksText(e)} रिज़ल्ट ${tm(e.end)} के बाद खुलेगा।</p>`;
  if (e.mode === 'quiz' && !e.rounds) return '<p class="err">प्रश्न अभी तैयार नहीं हैं। थोड़ी देर बाद आइए।</p>';
  if (done) return `<p class="big num" style="margin:0">परीक्षा जमा हो गई है</p><p class="mu">रिज़ल्ट ${tm(e.end)} के बाद खुलेगा।</p>`;
  if (reg?.room) return head + '<button class="b" id="exgo">परीक्षा जारी रखें</button>';
  return head + (reg ? '<button class="b" id="exgo">परीक्षा शुरू करें</button>' : '<button class="b" id="evreg">रजिस्टर करके परीक्षा दें</button>');
}
const examDone = async (e, reg) => !reg?.room ? null : e.mode === 'solo' ? await S.get(`results/${e.id}/${S.uid}`) : (await S.get(`exans/${e.id}/${S.uid}`))?.fin || S.now() > endFor(e, reg.at) + LATE;

function examStart(e, reg) {
  if (reg?.room) return examOpen(e);
  openDlg(`<div class="stack"><h2>${esc(e.name)}</h2><p style="margin:0"><b>${what(e)}</b><br>${marksText(e)}</p><ul style="margin:0;padding-left:20px"><li>परीक्षा एक ही बार दे सकते हैं।</li><li>शुरू करते ही समय चलने लगेगा और रुकेगा नहीं।</li><li>${tm(e.end)} बजे परीक्षा सबके लिए बंद हो जाएगी।</li><li>पेज बंद हो जाए तो इसी फोन से दोबारा खोलकर जारी रखें।</li></ul><div class="row"><button class="b g" data-x>अभी नहीं</button><button class="b" id="exy">शुरू करें</button></div></div>`);
  $('#exy').onclick = () => { dlg.close(); examOpen(e); };
}
async function examOpen(e) {
  waiting('परीक्षा खुल रही है…');
  try {
    if (e.of && !await S.get(`regu/${e.id}/${S.uid}`)) {     // the registration of the game counts for the exam too
      const { mob } = await S.get(`regu/${e.of}/${S.uid}`);
      if (!await S.get(`regs/${e.id}/${mob}`)) await S.set(`regs/${e.id}/${mob}`, { name: me?.name || 'स्टूडेंट', uid: S.uid, at: S.now() });
      await S.set(`regu/${e.id}/${S.uid}`, { mob });
    }
    // the starting time is written once by the server, so a refresh never gives extra time
    await S.tx(`regu/${e.id}/${S.uid}`, c => c && !c.room ? { ...c, room: 'exam', at: S.stamp() } : c === null ? null : undefined);
    const reg = await S.get(`regu/${e.id}/${S.uid}`);
    if (!reg?.at) throw new Error('no start time');
    if (e.mode === 'solo') soloRun(e, reg.at); else {
      const [p, old] = await Promise.all([S.get('exam/' + e.id), S.get(`exans/${e.id}/${S.uid}`)]);
      const qs = asList(p); if (!qs.length) throw new Error('no questions');
      if (old?.fin) return home();
      quizRun(e, reg.at, qs, old);
    }
  } catch (x) { console.warn(x); await home(); tell('परीक्षा नहीं खुली। इंटरनेट जाँचकर फिर कोशिश करें। समय शुरू हो चुका हो तो जल्दी करें।'); }
}
// the clock of both papers. calls done() once when the time is over
function examClock(e, at, done) {
  const total = Math.max(1, endFor(e, at) - at); let tk = 0, over = false;
  const run = () => {
    if (over) return;
    const left = endFor(e, at) - S.now(), s = Math.ceil(left / 1000), el = $('#xt');
    if (el) { el.textContent = clock(left); el.classList.toggle('low', s <= 60); $('#tb').style.width = Math.max(0, Math.min(100, left / total * 100)) + '%'; }
    if (s <= 10 && s > 0 && s !== tk) { tk = s; sfx.play('tick'); }
    if (left <= 0) { over = true; done(); }
  };
  const t = setInterval(run, 250); unRooms = () => clearInterval(t); run();
}
function examSent(e, ok) {
  go('sent', `<header class="hero"><div class="in"><h1>${after(e) ? 'गेम पूरा हुआ' : ok ? 'परीक्षा जमा हो गई' : 'परीक्षा पूरी'}</h1><p>${esc(e.name)}</p></div></header><section class="sheet" style="margin-top:18px"><div class="in stack">
    <p style="margin:0">${ok ? 'आपके जवाब सुरक्षित पहुँच गए हैं।' : 'आखिरी जवाब नहीं पहुँच पाए। जो जवाब पहले सेव हो चुके थे, वे गिने जाएँगे।'}</p><p class="big num" style="margin:0">रिज़ल्ट ${tm((events[e.id] || e).end)} के बाद</p><button class="b" id="hm">${after(e) ? 'अब परीक्षा दें' : 'होम'}</button></div></section>`);
  $('#hm').onclick = home; sfx.mood('home'); if (ok) sfx.play('right');
}
const sending = () => waiting('जमा हो रहा है… पेज बंद न करें।');

/* the admin's questions */
function quizRun(e, at, qs, old) {
  const N = qs.length, key = 'jd-ex-' + e.id, r = rng(hash(S.uid + e.id)), order = qs.map((_, i) => i);
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }   // each student gets the questions in another order
  const a = [...(mem.get(key) || old?.a || '')].slice(0, N); while (a.length < N) a.push('-');
  let i = Math.max(0, order.findIndex(x => a[x] === '-')), sent = false, turn = 0;
  const rec = fin => ({ name: me?.name || 'स्टूडेंट', d: me?.mob?.slice(-2) || '', a: a.join(''), t: Math.max(0, Math.min(S.now(), endFor(e, at)) - at), ...(fin ? { fin: true } : {}) });
  const note = t => { if ($('#xs')) $('#xs').textContent = t; };
  const save = () => {
    mem.set(key, a.join('')); const my = ++turn; note('सेव हो रहा है…');
    setTimeout(() => my === turn && $('#xs')?.textContent === 'सेव हो रहा है…' && note('इंटरनेट धीमा है। जवाब फोन में सुरक्षित है।'), 5000);
    S.set(`exans/${e.id}/${S.uid}`, rec()).then(() => my === turn && note('जवाब सेव है ✓')).catch(() => my === turn && note('जवाब सेव नहीं हुआ। इंटरनेट जाँचें।'));
  };
  const finish = async () => {
    if (sent) return; sent = true; if (dlg.open) dlg.close(); sending();
    // no internet: wait for it, but not longer than the allowed late minute
    const ok = await Promise.race([S.set(`exans/${e.id}/${S.uid}`, rec(true)).then(() => true, () => false), new Promise(k => setTimeout(() => k(false), Math.max(8000, endFor(e, at) + LATE - S.now())))]);
    examSent(e, ok);
  };
  go('quiz', `<div class="ex"><div class="gt"><span id="xt" class="num"></span><div class="bar"><i id="tb"></i></div><button class="link" id="ex">जमा करें</button></div>
    <div class="exq" id="xq"></div><p class="mu" id="xs" style="text-align:center;min-height:23px"></p><div class="two"><button class="b g" id="xp">पिछला</button><button class="b" id="xn"></button></div><div class="pal" id="xl"></div></div>`);
  sfx.mood('none');
  const draw = () => {
    const q = qs[order[i]], my = a[order[i]];
    $('#xq').innerHTML = `<p class="mu">प्रश्न ${i + 1} / ${N}</p><h2>${esc(q.t)}</h2><div class="stack" style="gap:10px">${q.o.map((o, k) => `<button class="op" data-o="${k}" aria-pressed="${my === String(k)}"><b>${LET[k]}</b><span>${esc(o)}</span></button>`).join('')}</div>${my !== '-' ? '<button class="link" id="xc" style="justify-self:center">जवाब हटाएँ</button>' : ''}`;
    $('#xl').innerHTML = order.map((x, k) => `<button data-q="${k}" class="${a[x] !== '-' ? 'on' : ''}" ${k === i ? 'aria-current="true"' : ''}>${k + 1}</button>`).join('');
    $('#xp').disabled = i === 0; $('#xn').textContent = i === N - 1 ? 'जमा करें' : 'अगला';
    on('[data-o]', b => { a[order[i]] = b.dataset.o; save(); draw(); }, app); on('[data-q]', b => { i = +b.dataset.q; draw(); }, app);
    if ($('#xc')) $('#xc').onclick = () => { a[order[i]] = '-'; save(); draw(); };
  };
  const sure = () => { const left = a.filter(x => x === '-').length; ask(left ? `${left} प्रश्न बाकी हैं। फिर भी जमा करें?` : 'परीक्षा जमा करें? इसके बाद जवाब नहीं बदल सकेंगे।', 'जमा करें', finish); };
  $('#xp').onclick = () => { i--; draw(); }; $('#xn').onclick = () => { if (i === N - 1) sure(); else { i++; draw(); } }; $('#ex').onclick = sure;
  draw(); examClock(e, at, finish);
}

/* Dobble alone */
function soloRun(e, at) {
  const N = e.rounds, key = 'jd-ex-' + e.id, pairs = deckPairs(hash(e.id), N), log = mem.get(key) || [];   // log: per round [right?, wrong taps, tap time]
  let bad = 0, busy = false, sent = false, from = S.now();
  const sum = () => { const r = log.filter(x => x[0]).length, w = log.reduce((t, x) => t + x[1], 0) + (sent ? bad : 0); return { r, w, m: num(Math.max(0, r * e.c - w * e.w)) }; };
  const finish = async () => {
    if (sent) return; sent = true; if (dlg.open) dlg.close(); sending();
    const p = `results/${e.id}/${S.uid}`, rec = { name: me?.name || 'स्टूडेंट', d: me?.mob?.slice(-2) || '', ...sum(), ms: Math.max(0, Math.min(S.now(), endFor(e, at)) - at), at: S.now(), n: N };
    let ok = false;
    for (let k = 0; k < 4 && !ok; k++) { ok = await S.set(p, rec).then(() => true, () => S.get(p).then(x => !!x, () => false)); if (!ok) await new Promise(z => setTimeout(z, 2500)); }
    examSent(e, ok);
  };
  if (log.length >= N) return finish();
  preload([...new Set(pairs.slice(log.length).flat())]);
  go('solo', `<div id="game"><div class="gt"><span id="xt" class="num"></span><div class="bar"><i id="tb"></i></div><button class="link" id="ex">जमा करें</button></div><div class="ps"><span class="me" id="rn"></span><button class="b g s" id="sk">यह राउंड छोड़ें</button></div><div class="say" id="say"></div><div class="bd"><div class="cd" id="ca"></div><div class="cd" id="cb"></div></div></div>`);
  sfx.mood('learn');
  const bd = $('.bd'); fitCards(bd);
  const say = (t, c = '') => { const s = $('#say'); if (s) { s.textContent = t; s.className = 'say ' + c; } };
  const next = right => { log.push([right ? 1 : 0, bad, S.now() - from]); bad = 0; mem.set(key, log); busy = true; setTimeout(() => { busy = false; if (sent) return; if (log.length >= N) finish(); else draw(); }, right ? 700 : 900); };
  const draw = () => {
    const [x, y] = pairs[log.length], k = common(x, y); from = S.now();
    $('#rn').textContent = `राउंड ${log.length + 1} / ${N}`; say('दोनों कार्ड में एक जैसा चित्र दबाएँ');
    [['#ca', x], ['#cb', y]].forEach(([s, c]) => { $(s).innerHTML = cardHtml(c); $$('button', $(s)).forEach(el => {
      const hit = () => {
        if (busy || sent) return;
        if (+el.dataset.s === k) { $$(`#game [data-s="${k}"]`).forEach(z => z.className = 'y'); sfx.play('right'); say('सही!', 'good'); return next(true); }
        bad++; el.className = 'x'; sfx.play('wrong'); setTimeout(() => { if (el.className === 'x') el.className = ''; }, 600);
        if (bad >= 3) { say('3 गलत टैप। अगला राउंड आ रहा है।', 'bad'); return next(false); }
        say(`गलत चित्र। ${3 - bad} मौके बाकी।`, 'bad'); busy = true; setTimeout(() => busy = false, 500);
      };
      el.onpointerdown = ev => { ev.preventDefault(); hit(); }; el.onclick = ev => { if (ev.detail === 0) hit(); };
    }); });
  };
  $('#sk').onclick = () => { if (!busy && !sent) { say('राउंड छोड़ा।'); next(false); } };
  $('#ex').onclick = () => ask(`${N - log.length} राउंड बाकी हैं। फिर भी जमा करें?`, 'जमा करें', finish);
  draw(); examClock(e, at, finish);
}

/* after the event: the student's own paper with the right answers */
async function paper(e) {
  try {
    const [mine, k, p] = await Promise.all([S.get(`exans/${e.id}/${S.uid}`), S.get('examkey/' + e.id), S.get('exam/' + e.id)]);
    const qs = asList(p); if (!mine || !k || !qs.length) return '';
    return `<h2 style="margin-top:10px">मेरे जवाब</h2>${qs.map((q, i) => { const a = mine.a[i], c = +k[i]; return `<div class="box stack" style="gap:6px"><b>${i + 1}. ${esc(q.t)}</b><span style="color:var(--ok);font-weight:700">सही: ${esc(q.o[c])}</span>${a === k[i] ? '<span class="mu">आपका जवाब सही है ✓</span>' : `<span class="mu">${!a || a === '-' ? 'आपने जवाब नहीं दिया' : 'आपका जवाब: ' + esc(q.o[+a] ?? '')}</span>`}</div>`; }).join('')}`;
  } catch (x) { return ''; }
}

/* ---- admin: writing the questions ---- */
/* Reads many questions at once. Two forms: (1) copied from Excel: question, options, right answer; (2) typed text: blank line between questions, * before the right option. */
function parseQ(text) {
  const good = [], bad = [], letter = s => { s = String(s).trim().replace(/[().]/g, ''); const k = ['1अकAa१', '2बखBb२', '3सगCc३', '4दघDd४', '5इङEe५'].findIndex(x => s.length === 1 && x.includes(s)); return k; };
  const add = (n, t, o, c) => { t = t.trim(); o = o.map(x => x.trim()); if (!t) bad.push(`${n}: प्रश्न खाली है`); else if (o.length < 2 || o.length > 5 || o.some(x => !x)) bad.push(`${n}: 2 से 5 विकल्प चाहिए (${t.slice(0, 30)})`); else if (!(c >= 0 && c < o.length)) bad.push(`${n}: सही जवाब नहीं बताया (${t.slice(0, 30)})`); else good.push({ t: t.slice(0, 500), o: o.map(x => x.slice(0, 200)), c }); };
  text = text.replace(/\r/g, '').trim(); if (!text) return { good, bad };
  if (text.includes('\t')) text.split('\n').filter(l => l.trim()).forEach((l, n) => {
    const c = l.split('\t').map(x => x.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"')); while (c.length && !c.at(-1)) c.pop();
    if (c.length > 4 && /^[\d०-९]+[.)]?$/.test(c[0])) c.shift();
    const ans = c.pop() ?? '', t = c.shift() ?? '', o = c.filter(Boolean); let k = o.indexOf(ans); if (k < 0) k = letter(ans);
    if (n === 0 && k < 0) return;                        // heading row
    add('लाइन ' + (n + 1), t, o, k);
  });
  else text.split(/\n\s*\n/).forEach((b, n) => {
    const L = b.split('\n').map(x => x.trim()).filter(Boolean), t = (L.shift() || '').replace(/^(प्रश्न|Q)?\s*[\d०-९]+\s*[.):-]\s*/i, ''); let k = -1; const o = [];
    for (const l of L) {
      const an = l.match(/^(सही\s*)?(उत्तर|जवाब|answer|ans)\s*[:=.-]\s*(.+)$/i); if (an) { const j = o.indexOf(an[3].trim()); k = j >= 0 ? j : letter(an[3]); continue; }
      const star = /^[*✓✔]|[*✓✔]$/.test(l); let x = l.replace(/^[*✓✔]\s*|\s*[*✓✔]$/g, '').replace(/^\(?[A-Ea-e1-5१-५अबसदइकखगघङ]\s*[).:]\s*/, ''); if (star || /^[*✓✔]/.test(x)) { k = o.length; x = x.replace(/^[*✓✔]\s*/, ''); } o.push(x);
    }
    add('प्रश्न ' + (n + 1), t, o, k);
  });
  return { good, bad };
}
async function exEditor(e) {
  go('admin', `<header class="hero"><div class="in top"><h1 style="font-size:32px">प्रश्न</h1><button class="link" id="bk">वापस</button></div></header><section class="sheet" style="margin-top:16px"><div class="in stack" id="ab"><p class="mu">खुल रहा है…</p></div></section>`);
  $('#bk').onclick = () => panel('ev');
  let p, k; try { [p, k] = await Promise.all([A.get('exam/' + e.id), A.get('examkey/' + e.id)]); } catch (x) { $('#ab').innerHTML = `<p class="err">${OLD_RULES}</p>`; return; }
  let l = asList(p).map((q, i) => ({ ...q, c: +(k || '')[i] || 0 }));
  const lock = phase(e) !== 'soon';
  const save = async n => {
    try { await A.set('examkey/' + e.id, n.length ? n.map(q => q.c).join('') : null); await A.set('exam/' + e.id, n.length ? { q: n.map(({ t, o }) => ({ t, o })) } : null); await A.set(`events/${e.id}/rounds`, n.length); l = n; draw(); return true; }
    catch (x) { console.warn(x); tell('प्रश्न सेव नहीं हुए। इंटरनेट जाँचकर फिर कोशिश करें।'); return false; }
  };
  const form = i => {
    const q = l[i] || { t: '', o: ['', '', '', ''], c: -1 }, o = [...q.o]; while (o.length < 4) o.push('');
    openDlg(`<form class="stack" id="qf"><h2>${l[i] ? 'प्रश्न बदलें' : 'नया प्रश्न'}</h2><label>प्रश्न<textarea id="qt" rows="3" maxlength="500" required>${esc(q.t)}</textarea></label><p class="mu">विकल्प लिखें और सही वाले के आगे गोला चुनें।</p>
      ${o.map((x, j) => `<div class="oq"><input type="radio" name="qc" value="${j}" aria-label="विकल्प ${LET[j]} सही है" ${j === q.c ? 'checked' : ''}><input data-qo maxlength="200" aria-label="विकल्प ${LET[j]}" placeholder="विकल्प ${LET[j]}" value="${esc(x)}"></div>`).join('')}
      <p class="err" id="qe"></p><div class="row"><button type="button" class="b g" data-x>बंद करें</button><button class="b">सेव करें</button></div></form>`);
    $('#qf').onsubmit = async ev => {
      ev.preventDefault(); const v = $$('[data-qo]', dlg).map(x => x.value.trim()), pickd = $('[name=qc]:checked', dlg), er = t => $('#qe').textContent = t, t = $('#qt').value.trim();
      const o = v.filter(Boolean); if (!t) return er('प्रश्न लिखें।'); if (o.length < 2) return er('कम से कम 2 विकल्प लिखें।'); if (!pickd || !v[+pickd.value]) return er('सही विकल्प के आगे गोला चुनें।');
      const n = [...l], x = { t, o, c: v.slice(0, +pickd.value).filter(Boolean).length }; if (l[i]) n[i] = x; else n.push(x);
      dlg.close(); await save(n);
    };
  };
  const paste = () => {
    openDlg(`<div class="stack"><h2>एक साथ पेस्ट करें</h2><p class="mu">प्रश्नों के बीच एक खाली लाइन रखें। सही विकल्प के आगे * लगाएँ। Excel से भी कॉपी कर सकते हैं: प्रश्न, विकल्प, आखिर में सही विकल्प (1, 2, 3 या 4)।</p>
      <textarea id="pt" rows="9" placeholder="${esc('पहले तीर्थंकर कौन थे?\nमहावीर स्वामी\n*ऋषभदेव भगवान\nपार्श्वनाथ भगवान\nनेमिनाथ भगवान\n\nअगला प्रश्न…')}"></textarea><p id="pr" class="mu"></p><div class="row"><button class="b g" data-x>बंद करें</button><button class="b" id="pa" disabled>जोड़ें</button></div></div>`);
    let r = { good: [], bad: [] };
    $('#pt').oninput = () => { r = parseQ($('#pt').value); $('#pr').innerHTML = `<b style="color:var(--ok)">${r.good.length} प्रश्न सही मिले।</b>${r.bad.length ? `<br><span class="err">${r.bad.length} में गलती: ${r.bad.slice(0, 4).map(esc).join('; ')}</span>` : ''}`; $('#pa').disabled = !r.good.length || l.length + r.good.length > 100; if (l.length + r.good.length > 100) $('#pr').innerHTML = '<span class="err">एक परीक्षा में 100 प्रश्न तक रख सकते हैं।</span>'; };
    $('#pa').onclick = async () => { dlg.close(); await save([...l, ...r.good]); };
  };
  const draw = () => {
    const el = $('#ab'); if (!el) return;
    el.innerHTML = `<div><h2>${esc(e.name)}</h2><p class="mu">${when(e)}. <b>${l.length} प्रश्न</b>, ${e.mins} मिनट, कुल ${num(l.length * e.c)} अंक।</p></div>
      ${lock ? '<p class="mu">परीक्षा शुरू हो चुकी है, इसलिए प्रश्न नहीं बदल सकते।</p>' : `<div class="row"><button class="b" id="qa">एक प्रश्न जोड़ें</button><button class="b g" id="qp">एक साथ पेस्ट करें</button></div>`}
      ${l.map((q, i) => `<div class="box stack" style="gap:8px"><b style="white-space:pre-line">${i + 1}. ${esc(q.t)}</b><div>${q.o.map((o, j) => `<div ${j === q.c ? 'style="color:var(--ok);font-weight:700"' : ''}>${LET[j]}) ${esc(o)}${j === q.c ? ' ✓' : ''}</div>`).join('')}</div>${lock ? '' : `<div class="row"><button class="b g s" data-qe="${i}">बदलें</button><button class="b g s" data-qd="${i}">हटाएँ</button></div>`}</div>`).join('') || '<p class="mu">अभी कोई प्रश्न नहीं है।</p>'}`;
    if (lock) return;
    $('#qa').onclick = () => form(-1); $('#qp').onclick = paste;
    on('[data-qe]', b => form(+b.dataset.qe), el); on('[data-qd]', b => ask('यह प्रश्न हटाएँ?', 'हटाएँ', () => save(l.filter((_, j) => j !== +b.dataset.qd))), el);
  };
  draw();
}
const OLD_RULES = 'प्रश्न परीक्षा के लिए Firebase में नए rules डालने होंगे। Realtime Database > Rules में नया टेक्स्ट पेस्ट करके Publish करें।';

/* ---------- learn ---------- */
const gallery = l => `<div class="gal">${l.map(i => `<button data-l="${i}"><img loading="lazy" src="${pic(`sym/${i}.webp`)}" alt="">${NAMES[i - 1]}</button>`).join('')}</div>`;
const bindGal = () => on('[data-l]', b => { const i = +b.dataset.l; sfx.say?.(NAMES[i - 1]); openDlg(`<div class="stack">${BAD_TEXT.includes(i) ? `<img src="${pic(`sym/${i}.webp`)}" alt="" style="width:60%;margin:auto"><h2 style="text-align:center">${NAMES[i - 1]}</h2><p class="mu" style="text-align:center">इस कार्ड का सही विवरण अभी आना बाकी है।</p>` : `<img class="tx" src="${pic(`text/${i}.webp`)}" alt="${NAMES[i - 1]} का विवरण">`}<button class="b" data-x>बंद करें</button></div>`); });
function learn() {
  go('learn', `<header class="hero"><div class="in top"><h1 style="font-size:32px">57 चित्र सीखें</h1><button class="link" id="hm">होम</button></div></header><section class="sheet" style="margin-top:16px"><div class="in stack"><p class="mu">चित्र दबाकर उसका अर्थ पढ़ें।</p>${gallery(NAMES.map((_, i) => i + 1))}</div></section>`);
  $('#hm').onclick = home; bindGal();
}

/* ---------- results ---------- */
let part = 'all';
async function results(tab, evId) {
  const l = evList(), cur = currentEvent();
  tab ||= cur ? 'ev' : 'lb';
  const e = l.find(x => x.id === evId) || cur || l[0];
  go('results', `<header class="hero"><div class="in top"><h1 style="font-size:32px">रिज़ल्ट</h1><button class="link" id="hm">होम</button></div></header><section class="sheet" style="margin-top:16px"><div class="in stack">
    ${l.length ? `<div class="seg"><button data-t="ev" aria-pressed="${tab === 'ev'}">इवेंट</button><button data-t="lb" aria-pressed="${tab === 'lb'}">लीडरबोर्ड</button></div>` : '<h2>लीडरबोर्ड</h2>'}
    <div class="stack" id="rb"><p class="mu">खुल रहा है…</p></div></div></section>`);
  $('#hm').onclick = home; on('[data-t]', b => results(b.dataset.t, evId));
  const rb = $('#rb');
  if (tab === 'ev' && e) {
    let body;
    if (phase(e) !== 'over') body = `<p class="big num">रिज़ल्ट ${dt(e.end)}, ${tm(e.end)} के बाद</p>`;
    else if (S.now() < readyAt(e)) { body = '<p class="big num">रिज़ल्ट तैयार हो रहा है…</p><p class="mu">यह पेज 1-2 मिनट में अपने आप खुलेगा।</p>'; const t = setTimeout(() => page === 'results' && results('ev', e.id), readyAt(e) - S.now() + 1500); unRooms = () => clearTimeout(t); }
    else if (after(e)) try {
      const s = await bothScores(S, e), l = part === 'g' ? s.g : part === 'q' ? s.q : s.all;
      body = `<div class="seg">${[['all', 'कुल'], ['g', 'गेम'], ['q', 'परीक्षा']].map(([k, t]) => `<button data-p="${k}" aria-pressed="${k === part}">${t}</button>`).join('')}</div>` + rankList(vals(l).map(([id, p]) => ({ id, ...p })).sort(byRank)) + (part === 'q' ? await paper(after(e)) : '');
    } catch (x) { body = '<p class="err">रिज़ल्ट नहीं खुला। इंटरनेट जाँचें।</p>'; }
    else try { body = rankList(vals(await scores(S, e)).map(([id, p]) => ({ id, ...p })).sort(byRank)) + (e.mode === 'quiz' ? await paper(e) : ''); } catch (x) { body = '<p class="err">रिज़ल्ट नहीं खुला। इंटरनेट जाँचें।</p>'; }
    if (!rb.isConnected) return;
    rb.innerHTML = `${l.length > 1 ? `<select id="es" aria-label="इवेंट चुनें">${l.map(x => `<option value="${x.id}" ${x.id === e.id ? 'selected' : ''}>${esc(x.name)}, ${dt(x.start)}</option>`).join('')}</select>` : ''}<div><h2>${esc(e.name)}</h2><p class="mu">${when(e)}. ${what(e)}.</p></div>${body}`;
    if ($('#es')) $('#es').onchange = ev => results('ev', ev.target.value);
    on('[data-p]', b => { part = b.dataset.p; results('ev', e.id); }, rb);
  } else {
    const draw = async n => {
      let b; try { b = rankList(vals(await S.top('board/' + (mode === 'classic' ? 'c' : '') + slot(n), 100)).filter(([, p]) => onBoard(p, n)).map(([id, p]) => ({ id, ...p, ...(p.g ? { show: p.n + ' राउंड' } : {}) })).sort(byRank)); } catch (x) { b = '<p class="err">लीडरबोर्ड नहीं खुला। इंटरनेट जाँचें।</p>'; }
      if (!rb.isConnected) return;
      rb.innerHTML = `${modeSeg(mode)}<div class="seg">${ROUNDS.map(([k, t]) => `<button data-b="${k}" aria-pressed="${k === n}">${t}</button>`).join('')}</div>${b}`;
      on('[data-b]', x => draw(+x.dataset.b), rb); on('[data-m]', x => { mode = x.dataset.m; draw(n); }, rb);
    };
    draw(pick);
  }
}

/* ---------- admin ---------- */
let A = null;
async function admin() {
  leave(false);
  A = await openAdmin().catch(() => null);
  if (A) return panel('ev');
  openDlg(`<form class="stack" id="af"><h2>एडमिन लॉगिन</h2><label>ईमेल<input id="ae" type="email" autocomplete="username" required></label><label>पासवर्ड<input id="ap" type="password" autocomplete="current-password" required></label><p class="err" id="ax"></p><div class="row"><button type="button" class="b g" data-x>बंद करें</button><button class="b">लॉगिन</button></div></form>`);
  $('#af').onsubmit = async ev => { ev.preventDefault(); try { A = await openAdmin($('#ae').value.trim(), $('#ap').value); await A.get('regs'); dlg.close(); panel('ev'); } catch (x) { $('#ax').textContent = /PERMISSION|permission/.test(x.message) ? 'यह ईमेल एडमिन नहीं है। rules में ईमेल जाँचें।' : 'ईमेल या पासवर्ड गलत है।'; } };
}
const local = t => { const d = new Date(t); return { d: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, t: `${pad(d.getHours())}:${pad(d.getMinutes())}` }; };
async function panel(tab, arg) {
  go('admin', `<header class="hero"><div class="in top"><h1 style="font-size:32px">एडमिन</h1><span><button class="link" id="hm">होम</button>${A.demo ? '' : ' <button class="link" id="lo">लॉगआउट</button>'}</span></div></header>
    <section class="sheet" style="margin-top:16px"><div class="in stack"><div class="seg">${[['ev', 'इवेंट'], ['st', 'स्टूडेंट'], ['rm', 'रूम'], ['op', 'ओपन']].map(([k, t]) => `<button data-t="${k}" aria-pressed="${k === tab}">${t}</button>`).join('')}</div><div class="stack" id="ab"><p class="mu">खुल रहा है…</p></div></div></section>`);
  $('#hm').onclick = home; if ($('#lo')) $('#lo').onclick = () => { closeAdmin(); home(); };
  on('[data-t]', b => panel(b.dataset.t));
  try { await ({ ev: adEvents, st: adStudents, rm: adRooms, op: adOpen })[tab]($('#ab'), arg); } catch (x) { console.warn(x); if ($('#ab')) $('#ab').innerHTML = '<p class="err">डेटा नहीं खुला। इंटरनेट और लॉगिन जाँचें।</p>'; }
}
async function adEvents(el) {
  const l = evList(), label = { soon: 'आने वाला', live: 'अभी चालू', over: 'पूरा हुआ' };
  el.innerHTML = `<button class="b" id="ne">नया इवेंट सेट करें</button><p class="mu">इवेंट के समय सिर्फ इवेंट खेला जाएगा। कोई इवेंट न हो तो ओपन गेम चलेगा।</p>${A.demo ? '<button class="b g" id="wipe">सारा टेस्ट डेटा साफ करें</button>' : ''}` + (l.length ? l.map(e => `<div class="box stack"><div><h3>${esc(e.name)}</h3><p class="mu">${when(e)}<br>${what(e)}${e.mode === 'classic' || isExam(e) ? '' : `, ${e.limit} सेकंड`}.${isExam(e) || after(e) ? ' ' + marksText(after(e) || e) : ''} ${e.closed ? 'रिज़ल्ट होम से हटाया गया' : label[phase(e)]}</p>${(e.mode === 'quiz' && !e.rounds) || (after(e) && !after(e).rounds) ? '<p class="err">इसमें अभी कोई प्रश्न नहीं है।</p>' : ''}</div>
    <div class="row">${e.mode === 'quiz' || after(e) ? `<button class="b s" data-xq="${(after(e) || e).id}">प्रश्न (${(after(e) || e).rounds || 0})</button>` : ''}<button class="b g s" data-e="${e.id}">बदलें</button><button class="b g s" data-s="${e.id}">स्टूडेंट</button>${phase(e) !== 'over' ? `<button class="b g s" data-c="${e.id}">मैसेज कॉपी</button>` : `<button class="b g s" data-h="${e.id}">${e.closed ? 'रिज़ल्ट फिर दिखाएँ' : 'लीडरबोर्ड पर लौटें'}</button>`}${phase(e) === 'live' ? `<button class="b g s" data-end="${e.id}">अभी समाप्त करें</button>` : ''}<button class="b g s" data-d="${e.id}">हटाएँ</button></div></div>`).join('') : '');
  $('#ne').onclick = () => evForm();
  if ($('#wipe')) $('#wipe').onclick = () => ask('इस फोन का सारा टेस्ट डेटा हटाएँ?', 'हटाएँ', async () => { for (const p of ['events', 'regs', 'regu', 'results', 'exam', 'examkey', 'exans', 'rooms', 'lobby', 'board', 'players']) await S.set(p, null); setTimeout(() => panel('ev'), 100); });
  const refresh = () => setTimeout(() => page === 'admin' && panel('ev'), 250), up = async (id, p) => { const { id: _, ...e } = l.find(x => x.id === id); await A.set('events/' + id, { ...e, ...p }); if (after({ id }) && p.end) await A.set(`events/${id}x/end`, p.end); refresh(); };
  on('[data-xq]', b => exEditor({ id: b.dataset.xq, ...events[b.dataset.xq] }), el); on('[data-e]', b => evForm(l.find(x => x.id === b.dataset.e)), el); on('[data-s]', b => panel('st', b.dataset.s), el);
  on('[data-c]', b => { const e = l.find(x => x.id === b.dataset.c); copy(b, `${e.name} (Jaina Dobble)\n${when(e)}\n${what(e)}\n${isExam(e) ? marksText(e) + '\n' : ''}नाम और मोबाइल से पहले रजिस्टर करें:\n${location.href.split('#')[0]}`); }, el);
  on('[data-h]', b => up(b.dataset.h, { closed: !events[b.dataset.h].closed }), el);
  on('[data-end]', b => ask('इवेंट अभी समाप्त करें?', 'समाप्त करें', () => up(b.dataset.end, { end: A.now() })), el);
  on('[data-d]', b => ask('इवेंट, रजिस्ट्रेशन और रिज़ल्ट हमेशा के लिए हटाएँ?', 'हटाएँ', async () => { await wipeEvent(b.dataset.d + 'x'); await wipeEvent(b.dataset.d); refresh(); }), el);
}
async function wipeEvent(id) {
  if (!events[id]) return;
  for (const p of [...(events[id].mode === 'quiz' ? ['exans/', 'exam/', 'examkey/'] : []), 'results/', 'regs/', 'regu/', 'events/']) await A.set(p + id, null);
}
function evForm(e) {
  const tw = after(e);
  const s = local(e?.start || S.now() + 86400000), f = local(e?.end || S.now() + 86400000 + 3600000), st = e ? s.t : '20:00', ft = e ? f.t : '21:00';
  let rounds = e && e.mode !== 'quiz' ? kind(e) : 28, md = e?.mode || 'speed';
  openDlg(`<form class="stack" id="ef"><h2>${e ? 'इवेंट बदलें' : 'नया इवेंट'}</h2><label>इवेंट का नाम<input id="en" maxlength="50" required value="${esc(e?.name)}"></label>
    <label>तारीख<input id="ed" type="date" required value="${s.d}"></label><div class="two"><label>शुरू<input id="e1" type="time" required value="${st}"></label><label>समाप्त<input id="e2" type="time" required value="${ft}"></label></div>
    <div class="seg s4">${[...vals(MODES), ...vals(EXAMS)].map(([k, x]) => `<button type="button" data-m="${k}" aria-pressed="${k === md}">${x[0]}</button>`).join('')}</div><p class="mu" id="ei"></p>
    <div class="seg" id="er">${ROUNDS.map(([n, t]) => `<button type="button" data-er="${n}" aria-pressed="${n === rounds}">${t}</button>`).join('')}</div>
    <div class="two"><label class="fx">पूरी परीक्षा (मिनट)<input id="em" type="number" min="1" max="180" value="${e?.mins ?? 15}"></label><label class="fg">हर राउंड (सेकंड)<input id="el" type="number" min="8" max="60" value="${e?.limit ?? DEF.limit}"></label><label>सही पर अंक<input id="ec" type="number" min="0.25" max="100" step="0.25" value="${e?.c ?? DEF.c}"></label><label class="fg">स्पीड बोनस तक<input id="eb" type="number" min="0" max="100" value="${e?.s ?? DEF.s}"></label><label>गलत पर घटें<input id="ew" type="number" min="0" max="50" step="0.25" value="${e?.w ?? DEF.w}"></label></div>
    <div class="box stack" id="tw"><label class="ck"><input type="checkbox" id="xo" ${tw ? 'checked' : ''}><span>गेम के बाद प्रश्न परीक्षा भी लें</span></label>
      <div class="three" id="xf"><label>मिनट<input id="xm" type="number" min="1" max="180" value="${tw?.mins ?? 15}"></label><label>सही पर<input id="xr" type="number" min="0.25" max="100" step="0.25" value="${tw?.c ?? 10}"></label><label>गलत पर −<input id="xw" type="number" min="0" max="50" step="0.25" value="${tw?.w ?? 0}"></label></div><p class="mu" id="xi"></p></div>
    <p class="mu" id="ti" style="font-weight:700"></p>
    <p class="err" id="ee"></p><div class="row"><button type="button" class="b g" data-x>बंद करें</button><button class="b">सेव करें</button></div></form>`);
  // how long the event must be open: a full game for one student and then the exam
  const need = () => {
    const x = md in EXAMS, per = (+$('#el').value || 20) + (GLOW + HOLD) / 1000, game = md === 'quiz' ? 0 : x ? +$('#em').value : 2 + (rounds === 500 ? 60 : rounds) * per / 60;
    return Math.ceil(game + (md === 'quiz' ? +$('#em').value : $('#xo').checked ? +$('#xm').value + 2 : 0));
  };
  const span = () => { const [p, q] = ['#e1', '#e2'].map(i => $(i).value.split(':').map(Number)); return q[0] * 60 + q[1] - p[0] * 60 - p[1]; };
  const tips = () => {
    $('#tw').hidden = md === 'quiz'; $('#xf').hidden = !$('#xo').checked;
    $('#xi').textContent = $('#xo').checked ? 'हर स्टूडेंट गेम पूरा होते ही परीक्षा देगा। सेव करने के बाद प्रश्न डालें।' : tw ? 'सेव करने पर इस परीक्षा के प्रश्न भी हट जाएँगे।' : '';
    const t = need(), have = span(); $('#ti').textContent = have > 0 && have < t ? `इवेंट का समय ${have} मिनट है। इस गेम के लिए कम से कम ${t} मिनट रखें।` : ''; $('#ti').style.color = '#b00020';
  };
  const show = () => {
    const x = md in EXAMS; $$('.fx', dlg).forEach(q => q.hidden = !x); $$('.fg', dlg).forEach(q => q.hidden = x); $('#er').hidden = md === 'quiz'; $('[data-er="500"]').hidden = x;
    if (x && rounds === 500) rounds = 28; $$('[data-er]').forEach(q => q.setAttribute('aria-pressed', +q.dataset.er === rounds));
    $('#ei').textContent = x ? EXAMS[md][1] + ' गलत पर अंक न काटने हों तो 0 रखें।' + (md === 'quiz' ? ' सेव करने के बाद प्रश्न डालें।' : '') : 'इवेंट के लिए Speed Challenge बेहतर है: Classic में अंक साथ वाले खिलाड़ियों पर निर्भर होते हैं।'; tips();
  };
  on('[data-m]', b => {
    const was = md; md = b.dataset.m; $$('[data-m]', dlg).forEach(x => x.setAttribute('aria-pressed', x === b));
    if (!e && was !== md) { const d = md === 'quiz' ? [1, 0] : md === 'solo' ? [10, 0] : [DEF.c, DEF.w]; $('#ec').value = d[0]; $('#ew').value = d[1]; }
    show(); $('#ef').oninput = tips;

  }, dlg);
  show(); $('#ef').oninput = tips;

  on('[data-er]', b => { rounds = +b.dataset.er; $$('[data-er]').forEach(x => x.setAttribute('aria-pressed', x === b)); tips(); }, dlg);
  $('#ef').onsubmit = async ev => {
    ev.preventDefault();
    const start = new Date($('#ed').value + 'T' + $('#e1').value).getTime(); let end = new Date($('#ed').value + 'T' + $('#e2').value).getTime();
    if (end <= start) return $('#ee').textContent = 'समाप्ति का समय शुरू होने के बाद रखें।';
    const id = e?.id || 'e' + Date.now().toString(36), clash = evList().find(x => x.id !== id && !x.closed && start < x.end && end > x.start);
    if (clash) return $('#ee').textContent = `इस समय "${clash.name}" पहले से सेट है।`;
    if (e && phase(e) === 'live' && ((md !== 'quiz' && rounds !== kind(e)) || md !== (e.mode || 'speed') || (isExam(e) ? +$('#em').value !== e.mins : +$('#el').value !== e.limit))) return $('#ee').textContent = 'चालू इवेंट में गेम का तरीका, राउंड या सेकंड नहीं बदल सकते।';
    const two = md !== 'quiz' && $('#xo').checked, xid = id + 'x';
    if (e && phase(e) === 'live' && (two !== !!tw || (tw && +$('#xm').value !== tw.mins))) return $('#ee').textContent = 'चालू इवेंट में परीक्षा नहीं जोड़ या बदल सकते।';
    let n = 0, xn = 0;
    if (two) try { xn = (await A.get('examkey/' + xid) || '').length; } catch (x) { return $('#ee').textContent = OLD_RULES; }
    if (md === 'quiz') try { n = (await A.get('examkey/' + id) || '').length; } catch (x) { return $('#ee').textContent = OLD_RULES; }
    const how = md in EXAMS ? { rounds: md === 'quiz' ? n : rounds, mins: Math.min(180, Math.max(1, +$('#em').value || 15)), limit: 0, s: 0 } : { ...size(rounds, md), limit: +$('#el').value, s: +$('#eb').value };
    try { const ev = { name: $('#en').value.trim(), start, end, ...how, mode: md, c: +$('#ec').value, w: +$('#ew').value, closed: false }; await A.set('events/' + id, ev);
      const tv = { name: ev.name, start, end, of: id, mode: 'quiz', rounds: xn, mins: Math.min(180, Math.max(1, +$('#xm').value || 15)), limit: 0, s: 0, c: +$('#xr').value, w: +$('#xw').value, closed: false };
      if (two) await A.set('events/' + xid, tv); else await wipeEvent(xid);
      dlg.close(); setTimeout(() => two && !xn ? exEditor({ id: xid, ...tv }) : md === 'quiz' && !n ? exEditor({ id, ...ev }) : panel('ev'), 250); } catch (x) { $('#ee').textContent = 'सेव नहीं हुआ।'; }
  };
}
const copy = (b, t) => navigator.clipboard.writeText(t).then(() => { const o = b.textContent; b.textContent = 'कॉपी हो गया'; setTimeout(() => b.textContent = o, 1500); }).catch(() => openDlg(`<div class="stack"><textarea rows="8" style="width:100%" readonly>${esc(t)}</textarea><button class="b" data-x>बंद करें</button></div>`));
// a leading = + - @ would run as a formula in Excel
const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
const table = (el, head, rows, file, extra) => {
  const tools = `<div class="row"><button class="b g s" id="cp">कॉपी (Excel में पेस्ट)</button>${A.demo ? '' : '<button class="b g s" id="cs">CSV डाउनलोड</button>'}</div>`;
  el.insertAdjacentHTML('beforeend', `<input id="q" placeholder="नाम या मोबाइल खोजें" aria-label="खोजें">${tools}<div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}${extra ? '<th></th>' : ''}</tr></thead><tbody id="tb2"></tbody></table></div>`);
  const draw = () => { const q = $('#q').value.trim().toLowerCase(); $('#tb2').innerHTML = rows.filter(r => !q || r.join(' ').toLowerCase().includes(q)).map(r => `<tr>${r.slice(0, head.length).map(c => `<td>${esc(c)}</td>`).join('')}${extra ? `<td><button class="b g s" data-rs="${esc(r[head.length])}">रीसेट</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="9" class="mu">कोई नहीं मिला।</td></tr>`; if (extra) on('[data-rs]', b => extra(b.dataset.rs), el); };
  $('#q').oninput = draw; draw();
  $('#cp').onclick = () => copy($('#cp'), [head, ...rows].map(r => r.slice(0, head.length).map(v => String(v).replace(/^[=+\-@]/, "'$&")).join('\t')).join('\n'));
  if ($('#cs')) $('#cs').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...rows].map(r => r.slice(0, head.length).map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = file + '.csv'; a.click(); };
};
async function adStudents(el, evId) {
  const l = evList(), e = l.find(x => x.id === evId) || currentEvent() || l[0];
  if (!e) { el.innerHTML = '<p class="mu">पहले इवेंट सेट करें। रजिस्टर करने वाले स्टूडेंट यहाँ अपने आप आएँगे।</p>'; return; }
  const tw = after(e), [regs, res] = await Promise.all([A.get('regs/' + e.id), tw ? bothScores(A, e).then(s => s.all) : scores(A, e)]);
  const people = vals(regs).map(([mob, r]) => ({ mob, ...r, x: res?.[r.uid] })).sort((a, b) => a.x && b.x ? byRank(a.x, b.x) : a.x ? -1 : b.x ? 1 : a.at - b.at);
  const played = people.filter(p => p.x).length;
  el.innerHTML = `<select id="es" aria-label="इवेंट चुनें">${l.map(x => `<option value="${x.id}" ${x.id === e.id ? 'selected' : ''}>${esc(x.name)}, ${dt(x.start)}</option>`).join('')}</select><p style="margin:0"><b class="big num">${people.length}</b> रजिस्टर, <b class="big num">${played}</b> ${isExam(e) ? 'परीक्षा दे चुके या दे रहे हैं' : 'खेल चुके'}</p>`;
  $('#es').onchange = ev => panel('st', ev.target.value);
  table(el, ['#', 'नाम', 'मोबाइल', 'अंक', 'सही', ...(tw ? [] : isExam(e) ? ['गलत', 'समय'] : [])].flatMap(h => !tw ? h : h === 'अंक' ? ['कुल', 'गेम', 'परीक्षा'] : h === 'सही' ? [] : h), people.map((p, i) => [p.x ? i + 1 : '–', p.name, p.mob, p.x ? p.x.m : '–', ...(tw ? [p.x?.game ?? '–', p.x?.quiz ?? '–'] : [p.x ? p.x.r : '–']), ...(isExam(e) && !tw ? [p.x ? p.x.w : '–', p.x ? clock(p.x.ms) : '–'] : []), p.mob]), 'students-' + local(e.start).d,
    mob => ask(`${esc(regs[mob].name)} का रजिस्ट्रेशन और रिज़ल्ट हटाएँ? वह फिर से रजिस्टर कर सकेगा।`, 'रीसेट करें', async () => { const u = regs[mob].uid; if (tw) for (const p of ['exans/' + tw.id + '/' + u, 'regu/' + tw.id + '/' + u, 'regs/' + tw.id + '/' + mob]) await A.set(p, null); if (e.mode === 'quiz') await A.set(`exans/${e.id}/${u}`, null); await A.set(`results/${e.id}/${u}`, null); await A.set(`regu/${e.id}/${u}`, null); await A.set(`regs/${e.id}/${mob}`, null); panel('st', e.id); }));
}
function adRooms(el) {
  el.innerHTML = `${A.demo ? `<div class="box stack"><h3>बहुत सारे स्टूडेंट का टेस्ट</h3><p class="mu">टेस्ट छात्र एक-एक करके आएँगे और रूम अपने आप बनेंगे। इवेंट चालू हो तो वे इवेंट में जाएँगे।</p><div class="row">${[15, 30, 60].map(n => `<button class="b s" data-cr="${n}">${n} छात्र भेजें</button>`).join('')}</div></div>` : ''}
    <p style="margin:0" id="rs"></p><p class="mu">हर रूम में 6 खिलाड़ी तक। 6 होते ही गेम शुरू, अगला स्टूडेंट नए रूम में जाता है। 90 सेकंड में रूम न भरे तो जितने हैं उतने खेलते हैं।</p><div class="stack" id="rl"></div>`;
  on('[data-cr]', async b => { $$('[data-cr]').forEach(x => x.disabled = true); await sendCrowd(+b.dataset.cr); $$('[data-cr]').forEach(x => x.disabled = false); }, el);
  let all = {};
  const draw = () => {
    if (!$('#rl')) return;
    const now = A.now(), l = vals(all).filter(([, R]) => R.meta && R.s && now - R.meta.at < 3 * 3600000).map(([id, R]) => {
      const n = R.s.n, done = n > lastOf(R) && now >= R.s.at, stale = !done && now - R.s.at > 300000;
      return { id, R, n, k: done || stale ? 2 : n ? 1 : 0, stale, p: vals(R.players).sort((a, b) => a[1].j - b[1].j) };
    }).filter(x => x.p.length).sort((a, b) => a.k - b.k || a.R.meta.at - b.R.meta.at);
    const c = k => l.filter(x => x.k === k), who = a => a.reduce((t, x) => t + x.p.filter(p => !p[1].off).length, 0);
    $('#rs').innerHTML = [['इंतज़ार में', 0], ['खेल रहे हैं', 1], ['पूरे हुए', 2]].map(([t, k]) => `<b class="big num">${c(k).length}</b> रूम ${t}${k < 2 ? ` (${who(c(k))} खिलाड़ी)` : ''}`).join('<br>');
    $('#rl').innerHTML = l.slice(0, 80).map(({ id, R, n, k, stale, p }) => `<div class="box"><div class="row" style="justify-content:space-between"><h3>रूम ${esc(id.slice(-4))}</h3><b>${k === 0 ? `${Math.max(0, Math.ceil((R.meta.at - now) / 1000))} सेकंड बाकी` : k === 1 ? `राउंड ${Math.min(n, lastOf(R))}${R.meta.goal ? `, ${R.meta.goal} अंक तक` : '/' + R.meta.rounds}` : stale ? 'बीच में छूटा' : 'पूरा'}</b></div>
      <p class="mu">${p.length}/6: ${p.map(([, x]) => x.off ? `<s>${esc(x.name)}</s>` : esc(x.name)).join(', ')}${R.s.bot ? ', कंप्यूटर' : ''}</p></div>`).join('') || '<p class="mu">अभी कोई रूम नहीं है।</p>';
  };
  const un = A.on('rooms', v => { all = v || {}; draw(); }), t = setInterval(draw, 1000);
  unRooms = () => { un(); clearInterval(t); };
}
async function adOpen(el) {
  const [p, ...b] = await Promise.all([A.get('players'), ...['c20', 'c40', 'c56', '20', '40', '56'].map(r => A.get('board/' + r))]);
  el.innerHTML = `<p class="mu">सभी खिलाड़ी और उनका सबसे अच्छा ओपन स्कोर (C = Classic, S = Speed)। 500 वाले गेम में दिखता है कि कितने राउंड में 500 अंक पूरे हुए।</p>`;
  table(el, ['नाम', 'मोबाइल', 'C14', 'C28', 'C500', 'S14', 'S28', 'S500'], vals(p).sort((x, y) => y[1].at - x[1].at).map(([u, x]) => [x.name, x.mob, ...b.map((o, i) => { const v = o?.[u], k = [14, 28, 500][i % 3]; return !onBoard(v, k) ? '–' : v.g ? v.n + ' राउंड' : v.m; })]), 'open-players');
  el.insertAdjacentHTML('beforeend', `<div class="row"><button class="b g" id="cb">लीडरबोर्ड खाली करें</button><button class="b g" id="cr">पुराने रूम साफ करें</button></div>`);
  $('#cb').onclick = () => ask('पूरा ओपन लीडरबोर्ड हमेशा के लिए खाली करें?', 'खाली करें', async () => { await A.set('board', null); panel('op'); });
  $('#cr').onclick = () => ask('सभी रूम हटाएँ? अभी चल रहे गेम भी बंद हो जाएँगे।', 'साफ करें', async () => { await A.set('rooms', null); await A.set('lobby', null); tell('रूम साफ हो गए।'); });
}

/* ---------- start ---------- */
(async () => {
  waiting('Jaina Dobble खुल रहा है…');
  const retry = t => { waiting(t); $('.hero', app).insertAdjacentHTML('beforeend', '<button class="b" id="again">फिर कोशिश करें</button>'); $('.hero', app).style.alignContent = 'center'; $('.hero', app).style.gap = '18px'; $('#again').onclick = () => location.reload(); };
  const slow = setTimeout(() => retry('इंटरनेट धीमा है। थोड़ा रुकें…'), 10000);   // still opens by itself when the answer comes
  try { S = window.store = await openStore(); } catch (x) { console.warn(x); clearTimeout(slow); return retry('कनेक्शन नहीं हुआ। इंटरनेट जाँचें।'); }
  me = mem.get('jd-me');
  let first = true;
  S.on('events', v => { clearTimeout(slow); events = v || {}; if (first || (page === 'home' && !dlg.open)) home(); first = false; });
  // the home screen follows the event clock
  let was = '';
  setInterval(() => { const e = currentEvent(), k = e ? e.id + phase(e) : ''; if (was !== k && page === 'home' && !dlg.open) { if (was !== '') home(); } if (page === 'home') was = k || '-'; }, 3000);
})();
