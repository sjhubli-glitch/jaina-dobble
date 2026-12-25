// Music and sounds. The game never waits for this file: if music cannot load, the game simply runs without it.
// snd.scene(page), snd.mood(name), snd.play(name), snd.button()
const snd = (() => {
  // length of one loop in seconds. A loop file has 1 extra second on both ends, so it repeats without a gap.
  const LOOP = { home: 64 * 60 / 66, lobby: 48, lobby_t: 12, round: 40, round_t: 10, shaant: 48 * 60 / 58 };
  // which pieces sound together, and how loud. _t = the tabla that joins for the thrill
  const MOOD = {
    none: {}, home: { home: 1 }, read: { shaant: 1, round: 0, round_t: 0 }, learn: { shaant: 1 },
    lobby: { lobby: 1, lobby_t: 0 }, lobbyEnd: { lobby: 1, lobby_t: .9 }, count: { round: 0, round_t: 0 },
    round: { round: 1, round_t: 0 }, rise: { round: 1, round_t: .5 }, thrill: { round: 1, round_t: 1 },
  };
  const PAGE = { home: 'home', learn: 'learn', results: 'learn', final: 'none', admin: 'none' };   // lobby and game choose their own mood
  const NEXT = { home: ['lobby', 'lobby_t'], lobby: ['round', 'round_t', 'shaant'], round: ['shaant', 'win', 'end'] };   // fetched quietly ahead of time
  const net = navigator.connection || {}, light = net.saveData || /2g/.test(net.effectiveType || '');                    // very slow internet: bells only
  let ac, out, music, fx, mood = 'none', want = {}, voices = {}, start = {}, shot = null, reads = 0, after = 0;
  const files = {}, bufs = {};
  let isOn = true; try { isOn = localStorage.getItem('jd-sound') !== '0'; } catch (e) {}

  function build(c) {
    ac = c;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 8; lim.connect(ac.destination);
    out = ac.createGain(); out.gain.value = 1; out.connect(lim);
    music = ac.createGain(); music.gain.value = .95; music.connect(out);
    fx = ac.createGain(); fx.gain.value = .8; fx.connect(out);
  }

  /* ---- files: one download at a time, lowest priority, so cards always come first ---- */
  let line = Promise.resolve();
  function file(n) {
    if (light) return Promise.reject('slow');
    return files[n] ||= (line = line.catch(() => {}).then(() => fetch(`music/${n}.mp3?v=2`, { priority: 'low' })).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }))
      .catch(e => { setTimeout(() => { delete files[n]; }, 20000); throw e; });
  }
  const load = n => bufs[n] ||= file(n).then(d => new Promise((ok, no) => ac.decodeAudioData(d.slice(0), ok, no))).catch(e => { delete bufs[n]; throw e; });
  function ahead() {
    const k = ['home', 'lobby', 'round'].find(x => x in want);
    (NEXT[k] || []).forEach(n => file(n).catch(() => {}));
    if (k === 'lobby') ['round', 'round_t'].forEach(n => load(n).catch(() => {}));         // ready before the countdown ends
    const keep = [...Object.keys(want), ...(NEXT[k] || [])];
    if (k) for (const n in bufs) if (!keep.includes(n)) delete bufs[n];                    // give memory back to the phone
  }

  /* ---- music ---- */
  const family = n => n.replace('_t', '');
  function apply() {
    if (!ac || !isOn) return;
    const now = ac.currentTime;
    for (const n in voices) if (!(n in want)) { const v = voices[n]; delete voices[n]; v.g.gain.setTargetAtTime(0, now, .22); v.s.stop(now + 1.4); }
    for (const n in want) {
      if (voices[n]) { voices[n].g.gain.setTargetAtTime(want[n], now, want[n] ? .3 : .22); continue; }
      load(n).then(b => {
        if (!(n in want) || voices[n] || !isOn) return;
        const f = family(n), L = LOOP[n], t = Math.max(ac.currentTime + .04, after), s = ac.createBufferSource(), g = ac.createGain();
        if (!voices[f] && !voices[f + '_t']) start[f] = t - (n === 'shaant' && mood === 'read' ? (reads++ % 6) * L / 6 : 0);   // each reading time continues with the next phrase
        s.buffer = b; s.loop = true; s.loopStart = 1.2; s.loopEnd = 1.2 + L;
        g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(want[n], t, .25);
        s.connect(g); g.connect(music); s.start(t, 1.2 + (t - start[f]) % L); voices[n] = { s, g };
      }).catch(() => {});
    }
    ahead();
  }
  function set(m) {
    if (m === mood) return;
    mood = m; want = MOOD[m] || {};
    if (m !== 'home') after = 0;
    if (shot && m !== 'none') { shot.g.gain.setTargetAtTime(0, ac.currentTime, .2); shot.s.stop(ac.currentTime + 1); shot = null; }
    apply();
  }
  // the tune of the result screen; the home tune follows it
  function once(n) {
    if (!ac || !isOn) return;
    const from = mood;
    load(n).then(b => {
      if (mood !== from || !live()) return;
      const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.connect(g); g.connect(music); s.start();
      shot = { s, g }; s.onended = () => { if (shot?.s === s) { shot = null; if (mood === from) set('home'); } };
    }).catch(() => FX.right(ac.currentTime + .02));
  }

  /* ---- short sounds, made live ---- */
  const HZ = [261.63, 294.33, 327.04, 392.44, 436.05], hz = d => HZ[((d % 5) + 5) % 5] * 2 ** Math.floor(d / 5);
  function tone(f, t, len, vol, type = 'sine') {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g); g.connect(fx); o.start(t); o.stop(t + len + .02);
  }
  const chime = (d, t, vol) => { const f = hz(d); tone(f, t, 1.5, vol); tone(f * 2, t, .9, vol * .33); tone(f * 3, t, .5, vol * .11); };
  const FX = {
    join: t => { chime(7, t, .22); chime(10, t + .13, .22); },
    tick: t => { tone(1046.5, t, .11, .2); tone(2093, t, .07, .07); },
    count: (t, c) => chime({ 4: 5, 3: 5, 2: 7, 1: 10 }[c] ?? 5, t, .32),
    go: t => chime(10, t, .16),
    right: t => [5, 7, 8, 10].forEach((d, k) => chime(d, t + k * .09, .26)),
    wrong: t => { tone(hz(1), t, .3, .24, 'triangle'); tone(hz(-1), t + .16, .45, .26, 'triangle'); },
    open: t => { chime(8, t, .15); chime(5, t + .15, .15); },
  };

  /* ---- the name of the picture, spoken by the phone's own Hindi voice (no files) ---- */
  const tts = window.speechSynthesis; let spoke = false, saying = null;
  const calm = v => { if (ac) music.gain.setTargetAtTime(v ? .28 : .95, ac.currentTime, .15); };                // the music goes soft under the voice
  function hush() { if (saying) { saying = null; tts.cancel(); calm(false); } }
  function say(text) {
    if (!tts || !isOn || document.hidden) return;
    const all = tts.getVoices(), v = all.find(x => /^hi\b|^hi[-_]/i.test(x.lang));
    if (all.length && !v) return;                                                  // no Hindi voice on this device: better silent than wrong
    hush();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'hi-IN'; if (v) u.voice = v; u.rate = .85; saying = u;
    u.onend = u.onerror = () => { if (saying === u) { saying = null; calm(false); } };
    setTimeout(() => { if (saying !== u) return; calm(true); tts.speak(u); }, 450);   // after the small bell
    setTimeout(() => { if (saying === u) hush(); }, 6000);
  }
  // iPhones speak only if the first words were started by a touch
  function firstWord() { if (spoke || !tts || !isOn) return; spoke = true; tts.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; tts.speak(u); }
  if (tts) document.addEventListener('click', () => { try { firstWord(); } catch (e) {} }, true);

  /* ---- on, off, asleep ---- */
  const live = () => ac && ac.state === 'running' && isOn && !document.hidden;
  function sync() { if (ac) try { (isOn && !document.hidden ? ac.resume() : ac.suspend())?.catch?.(() => {}); } catch (e) {} }
  // phones allow sound only after the first touch
  function wake() {
    if (!isOn) return;
    try {
      if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; build(new C()); sync(); setTimeout(apply, 0); }
      else if (ac.state !== 'running') sync();
    } catch (e) { console.warn(e); }
  }
  ['pointerdown', 'pointerup', 'click', 'keydown'].forEach(e => document.addEventListener(e, wake, true));
  document.addEventListener('visibilitychange', sync);
  const paint = b => { b.textContent = isOn ? '🔊' : '🔇'; b.setAttribute('aria-label', isOn ? 'आवाज़ बंद करें' : 'आवाज़ चालू करें'); };
  const safe = f => (...a) => { try { return f(...a); } catch (e) { console.warn(e); } };                    // a sound problem must never stop the game
  return {
    log: [],
    scene: safe(p => { if (PAGE[p]) set(PAGE[p]); }),
    mood: safe(m => { if (m !== 'read' && m !== mood) hush(); set(m); }),
    say: safe(say),
    quiet() {},                                            // an older saved copy of the game still calls this
    play: safe(function (n, x) { snd.log.push(n); if (snd.log.length > 60) snd.log.shift(); if (n === 'win' || n === 'end') once(n); else if (live()) FX[n](ac.currentTime + .01, x); }),
    button() {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'snd'; paint(b);
      b.onclick = safe(() => { isOn = !isOn; if (!isOn) hush(); try { localStorage.setItem('jd-sound', isOn ? '1' : '0'); } catch (e) {} wake(); sync(); apply(); paint(b); });
      return b;
    },
    state: () => ({ mood, ctx: ac?.state, playing: Object.fromEntries(Object.entries(voices).map(([n, v]) => [n, +v.g.gain.value.toFixed(2)])), shot: !!shot, decoded: Object.keys(bufs).join() }),
  };
})();
