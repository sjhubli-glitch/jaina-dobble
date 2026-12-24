// Source of calm.mp3 and play.mp3 (not used by the game itself).
// All music and sounds are made live by the phone. No audio files are needed.
// snd.scene(page), snd.quiet(true/false), snd.play(name), snd.button()
const snd = (() => {
  const HZ = [261.63, 294.33, 327.03, 392.44, 436.05];            // Sa Re Ga Pa Dha
  const hz = d => HZ[((d % 5) + 5) % 5] * 2 ** Math.floor(d / 5);
  /* Two original tunes in five notes. Each is written as [step of the scale, beats]; 0 = middle Sa, 5 = upper Sa, null = rest.
     The phone turns a tune into one ready loop, once. Playing it then costs almost nothing, so the game stays smooth. */
  const R = null;
  const CALM = { bpm: 76, beats: 64, flute: [
    [2,1.5],[3,.5],[4,2], [3,1],[2,1],[1,2], [2,1.5],[1,.5],[0,1],[-1,1], [0,3],[R,1],
    [2,1.5],[3,.5],[4,1],[5,1], [6,1.5],[5,.5],[4,2], [3,1],[4,.5],[3,.5],[2,1],[1,1], [2,3],[R,1],
    [5,2],[6,.5],[5,.5],[4,1], [5,1.5],[4,.5],[3,2], [4,1.5],[3,.5],[2,1],[1,1], [2,3],[R,1],
    [0,1],[1,1],[2,1.5],[3,.5], [4,1],[3,1],[2,1],[1,1], [-1,1],[1,1],[0,2], [0,3],[R,1]],
    chords: [0,0,3,0, 0,4,3,0, 4,4,3,0, 0,4,3,0] };
  const PLAY = { bpm: 108, beats: 64, pluck: [
    [2,.5],[3,.5],[4,1],[3,.5],[2,.5],[1,1], [2,.5],[1,.5],[0,1],[0,1],[R,1], [1,.5],[2,.5],[3,1],[2,.5],[1,.5],[-1,1], [0,1],[0,.5],[1,.5],[2,1],[R,1],
    [2,.5],[3,.5],[4,1],[5,.5],[4,.5],[3,1], [4,.5],[5,.5],[6,1],[5,1],[R,1], [6,.5],[5,.5],[4,1],[3,.5],[2,.5],[1,1], [2,.5],[1,.5],[0,1],[0,1],[R,1],
    [5,1],[5,.5],[6,.5],[7,1],[6,.5],[5,.5], [4,1],[5,.5],[4,.5],[3,1],[R,1], [4,1],[4,.5],[5,.5],[6,1],[5,.5],[4,.5], [3,1],[4,.5],[3,.5],[2,1],[R,1],
    [2,.5],[2,.5],[3,1],[4,.5],[4,.5],[5,1], [4,.5],[3,.5],[2,1],[1,1],[R,1], [2,.5],[3,.5],[2,.5],[1,.5],[-1,1],[1,1], [0,1],[0,1],[0,1],[R,1]],
    chords: [0,0,3,0, 0,4,4,0, 0,4,4,3, 0,3,3,0] };
  const CHORD = { 0: [0, 2, 3], 3: [3, 6, 8], 4: [4, 5, 7] };                       // Sa Ga Pa, Pa Re Dha, Dha Sa Ga
  const TUNES = { calm: CALM, play: PLAY };
  const SCENE = { home: 'calm', learn: 'calm', results: 'calm', wait: 'calm', lobby: 'calm', final: 'calm', game: 'play' };
  let ac, out, music, fx, cur = null, low = false, now = null, due = 0;
  const ready = {};
  let isOn = true; try { isOn = localStorage.getItem('jd-sound') !== '0'; } catch (e) {}

  function build(c) {
    ac = c;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.connect(ac.destination);
    out = ac.createGain(); out.gain.value = .9; out.connect(lim);
    music = ac.createGain(); music.gain.value = LOUD; music.connect(out);
    fx = ac.createGain(); fx.gain.value = .9; fx.connect(out);
  }
  const LOUD = .62, SOFT = .2;
  function tone(f, t, len, vol, to, type = 'sine', slide, c = ac) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len * .6);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g); g.connect(to); o.start(t); o.stop(t + len + .02);
  }
  const bell = (f, t, len, vol, to) => { tone(f, t, len, vol, to); tone(f * 2, t, len * .6, vol * .4, to); tone(f * 3.01, t, len * .3, vol * .16, to); };

  /* ---- making a loop ---- */
  const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647 * 2 - 1;
  function studio(c, tune) {
    const T = TUNES[tune], q = 60 / T.bpm, sr = c.sampleRate, rnd = seeded(77), strings = {};
    const mix = c.createGain(), wet = c.createGain(), room = c.createConvolver();
    const ir = c.createBuffer(2, sr * 2, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let l = 0; for (let k = 0; k < d.length; k++) { l += .35 * (rnd() - l); d[k] = l * Math.exp(-k / sr * 3.4); } }
    room.buffer = ir; mix.connect(c.destination); wet.connect(room); room.connect(c.destination);
    const bus = (dry, send, pan) => { const g = c.createGain(), a = c.createGain(), b = c.createGain(); a.gain.value = dry; b.gain.value = send; let h = g; if (c.createStereoPanner) { h = c.createStereoPanner(); h.pan.value = pan; g.connect(h); } h.connect(a); h.connect(b); a.connect(mix); b.connect(wet); return g; };
    // a plucked string, computed the way a real string rings and fades
    const string = (f, len, bright) => strings[[f, len, bright]] ||= (() => {
      const N = Math.floor(sr / f - .5), b = c.createBuffer(1, Math.floor(sr * len), sr), d = b.getChannelData(0); let l = 0, m = 0;
      for (let k = 0; k < N; k++) { l += bright * (rnd() - l); d[k] = l; m += l; }
      m /= N; for (let k = 0; k < N; k++) d[k] -= m;
      const keep = Math.pow(.001, 1 / (f * len * .95));
      for (let k = N; k < d.length; k++) d[k] = keep * .5 * (d[k - N] + d[Math.max(0, k - N - 1)]);
      let p = 0; for (const x of d) p = Math.max(p, Math.abs(x)); for (let k = 0; k < d.length; k++) d[k] *= Math.min(1, (d.length - k) / 800) / p;
      b.tune = f / (sr / (N + .5)); return b;
    })();
    const pluck = (f, t, len, vol, to, bright = .5) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = string(f, len, bright); s.playbackRate.value = s.buffer.tune; g.gain.value = vol; s.connect(g); g.connect(to); s.start(t); };
    const nb = c.createBuffer(1, sr, sr); { const d = nb.getChannelData(0); for (let k = 0; k < sr; k++) d[k] = rnd(); }
    const puff = (t, len, vol, f, Q, to) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = nb; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = Q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b); b.connect(g); g.connect(to); s.start(t, (t * 7) % .5); s.stop(t + len); };
    const tabla = { ge: (t, v) => { tone(118, t, .42, v, drums, 'sine', 84, c); tone(236, t, .16, v * .35, drums, 'sine', 180, c); }, na: (t, v) => { tone(523.3, t, .2, v * .42, drums, 'sine', 0, c); tone(1050, t, .1, v * .22, drums, 'sine', 0, c); puff(t, .03, v * .5, 2600, 1, drums); }, ti: (t, v) => puff(t, .05, v * .55, 1500, 1.2, drums), dha: (t, v) => { tabla.ge(t, v); tabla.na(t, v); } };
    const manjira = (t, v) => [2616.2, 3924.4, 5232.4].forEach((f, k) => tone(f, t, .7 - k * .15, v / (k + 1), shine, 'sine', 0, c));
    // a flute: one breath per phrase, sliding from note to note, with a slow shake on long notes
    function flute(notes, to) {
      let t = 0; const o = c.createOscillator(), o2 = c.createOscillator(), h = c.createGain(), g = c.createGain(), lfo = c.createOscillator(), dep = c.createGain(), air = c.createBufferSource(), af = c.createBiquadFilter(), ag = c.createGain(), end = T.beats * q;
      o.type = 'sine'; o2.type = 'triangle'; h.gain.value = .28; lfo.frequency.value = 5.1; dep.gain.value = 0; g.gain.value = 0;
      lfo.connect(dep); dep.connect(o.detune); dep.connect(o2.detune); const o3 = c.createOscillator(), h3 = c.createGain(); h3.gain.value = .22; dep.connect(o3.detune); o3.connect(h3); h3.connect(g); o.connect(g); o2.connect(h); h.connect(g);
      air.buffer = nb; air.loop = true; af.type = 'bandpass'; af.Q.value = 2; af.frequency.value = 1900; ag.gain.value = .05; air.connect(af); af.connect(ag); ag.connect(g); g.connect(to);
      let prev = null;
      for (const [n, b] of notes) {
        const len = b * q;
        if (n === null) g.gain.setTargetAtTime(0, t, .12);
        else {
          const f = hz(n + 5);
          for (const x of [o, o2]) prev === null ? x.frequency.setValueAtTime(f, t) : x.frequency.setTargetAtTime(f, t, .028);
          prev === null ? o3.frequency.setValueAtTime(f * 2, t) : o3.frequency.setTargetAtTime(f * 2, t, .028);
          g.gain.setTargetAtTime(.085, t, .05); g.gain.setTargetAtTime(b >= 1.5 ? .13 : .115, t + .06, .1); g.gain.setTargetAtTime(.075, t + len * .72, .12);
          dep.gain.setTargetAtTime(0, t, .03); if (b >= 1.5) dep.gain.setTargetAtTime(13, t + len * .35, .25);
        }
        prev = n; t += len;
      }
      [o, o2, o3, lfo, air].forEach(x => { x.start(0); x.stop(end); });
    }
    const drums = bus(1, .12, 0), shine = bus(.7, .5, .35), harp = bus(.8, .4, -.25), lead = bus(1, .35, .08), tan = bus(.7, .35, .2), pad = bus(.8, .5, 0);
    const warm = (deg, t, len, v) => deg.forEach((d, k) => [-2.5, 2.5].forEach(cent => { const o = c.createOscillator(), l = c.createBiquadFilter(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = hz(d); o.detune.value = cent; l.frequency.value = 1100; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * .3); g.gain.setValueAtTime(v, t + len * .75); g.gain.linearRampToValueAtTime(0, t + len * 1.2); o.connect(l); l.connect(g); g.connect(pad); o.start(t); o.stop(t + len * 1.25); }));
    T.chords.forEach((ch, bar) => {
      const t = bar * 4 * q, n = CHORD[ch];
      warm(n, t, 4 * q, tune === 'calm' ? .035 : .028);
      if (tune === 'calm') {
        [-2, 0, 0, -5].forEach((d, k) => pluck(hz(d), t + k * q, 3.6, k === 3 ? .46 : .36, tan, .35));            // tanpura
        [0, 1, 2, 1, 0, 1, 2, 1].forEach((k, i) => pluck(hz(n[k] + 5), t + (i + .5 * (i % 2 ? .06 : 0)) * q / 2, 1.8, i % 4 ? .24 : .34, harp, .45));   // santoor ripple
        if (bar % 2 === 0) manjira(t, .025);
        if (bar >= 4) { tabla.ge(t, .24); tabla.na(t + 2 * q, .2); tabla.ti(t + 3 * q, .2); tabla.na(t + 3.5 * q, .14); }
      } else {
        [[0, 0], [1.5, 0], [2, 3], [3, 0]].forEach(([b, k]) => pluck(hz((k ? n[0] + (ch ? 0 : 3) : n[0]) - 5), t + b * q, 1.1, .42, tan, .3));     // bass string
        [.5, 1.5, 2.5, 3.5].forEach(b => [1, 2].forEach(k => pluck(hz(n[k] + 5), t + b * q + k * .012, .9, .11, harp, .5)));
        const e = q / 2, sw = .03;                                                                                    // kaharwa: dha ge na ti na ke dhi na
        [['dha', .36], ['ge', .17], ['na', .34], ['ti', .3], ['na', .36], ['ti', .22], ['ge', .3], ['na', .34]].forEach(([d, v], k) => tabla[d](t + k * e + (k % 2 ? sw : 0), v));
        if (bar % 4 === 3) [6.5, 7, 7.5].forEach((k, i) => tabla.na(t + k * e, .24 + i * .06));
        [0, 2].forEach(b => manjira(t + b * q, .02));
      }
    });
    if (T.flute) flute(T.flute, lead);
    if (T.pluck) {
      let b = 0;
      for (const [n, d] of T.pluck) {
        if (n !== null) { const t = b * q + (b % 1 ? .02 : 0), f = hz(n + 5); pluck(f, t, 1.6, .5, lead, .6); pluck(f * 2, t + .006, .8, .1, harp, .6); if (d >= 1 && b % 4 === 2) pluck(f, t + q / 2, 1, .2, lead, .5); }
        b += d;
      }
      flute(T.pluck, under());
    }
    function under() { const g = c.createGain(); g.gain.value = .55; g.connect(lead); return g; }
    return T.beats * q;
  }
  function make(tune) {
    return ready[tune] ||= new Promise((ok, no) => {
      const T = TUNES[tune], L = T.beats * 60 / T.bpm, TAIL = 3, O = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      let c; try { c = new O(2, Math.ceil((L + TAIL) * 32000), 32000); } catch (e) { c = new O(2, Math.ceil((L + TAIL) * 44100), 44100); }
      studio(c, tune);
      c.oncomplete = ev => {
        const r = ev.renderedBuffer, n = Math.round(L * r.sampleRate), b = c.createBuffer(2, n, r.sampleRate); let sum = 0;
        const x = [0, 1].map(k => r.getChannelData(k)), y = [0, 1].map(k => b.getChannelData(k));
        for (let k = 0; k < 2; k++) { for (let i = 0; i < n; i++) y[k][i] = x[k][i]; for (let i = n; i < r.length; i++) y[k][i - n] += x[k][i]; for (let i = 0; i < n; i++) sum += y[k][i] ** 2; }   // the last echo runs into the start, so the loop has no gap
        const g = .13 / Math.sqrt(sum / n / 2); for (const d of y) for (let i = 0; i < n; i++) d[i] *= g;
        ok(b);
      };
      const p = c.startRendering(); p?.catch?.(no);
    });
  }
  async function change() {
    if (!ac || !isOn) return;
    const want = cur;
    if (now?.tune === want) return;
    if (now) { const o = now; now = null; o.g.gain.setTargetAtTime(0, ac.currentTime, .25); o.s.stop(ac.currentTime + 1.5); }
    if (!want) return;
    let b; try { b = await make(want); } catch (e) { return; }
    if (cur !== want || now) return;
    const s = ac.createBufferSource(), g = ac.createGain(), t = Math.max(ac.currentTime + .05, due);
    s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .5);
    s.connect(g); g.connect(music); s.start(t); now = { tune: want, s, g };
    if (want === 'calm') make('play').catch(() => {});
  }
  const FX = {
    join: t => { bell(hz(7), t, .35, .4, fx); bell(hz(10), t + .12, .5, .4, fx); },
    tick: t => tone(880, t, .09, .32, fx, 'triangle'),
    count: t => bell(hz(5), t, .3, .5, fx),
    go: t => { bell(hz(10), t, .5, .5, fx); bell(hz(8), t, .5, .3, fx); },
    right: t => [5, 7, 8, 10].forEach((d, k) => bell(hz(d), t + k * .075, .5, .45, fx)),
    wrong: t => { tone(220, t, .18, .5, fx, 'triangle', 170); tone(165, t + .15, .3, .5, fx, 'triangle', 110); },
    open: t => { bell(hz(8), t, .7, .3, fx); bell(hz(5), t + .14, .9, .3, fx); },
    win: t => { [5, 7, 8, 10, 8, 10, 12].forEach((d, k) => bell(hz(d), t + k * .16, .8, .42, fx)); [5, 7, 8, 10].forEach(d => bell(hz(d), t + 1.2, 1.8, .22, fx)); },
    end: t => [8, 7, 6, 5].forEach((d, k) => bell(hz(d), t + k * .22, .9, .38, fx)),
  };
  const live = () => ac && ac.state === 'running' && isOn && !document.hidden;
  const level = () => { if (ac) music.gain.setTargetAtTime(low ? SOFT : LOUD, ac.currentTime, .3); };
  function sync() { if (!ac) return; (isOn && !document.hidden ? ac.resume() : ac.suspend()).catch(() => {}); }
  // phones allow sound only after the first touch
  function wake() {
    if (!isOn) return;
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; build(new C()); level(); }
    if (ac.state !== 'running') sync();
    change();
  }
  if (typeof document !== 'undefined') {
    ['pointerdown', 'pointerup', 'click', 'keydown'].forEach(e => document.addEventListener(e, wake, true));
    document.addEventListener('visibilitychange', sync);
  }
  const paint = b => { b.textContent = isOn ? '🔊' : '🔇'; b.setAttribute('aria-label', isOn ? 'आवाज़ बंद करें' : 'आवाज़ चालू करें'); };
  return {
    log: [],
    scene(p) { const c = SCENE[p] || null; low = false; level(); if (c === cur) return; cur = c; due = ac ? ac.currentTime + (p === 'final' ? 3.2 : 0) : 0; change(); },
    quiet(v) { if (v !== low) { low = v; level(); } },
    play(n) { this.log.push(n); if (this.log.length > 50) this.log.shift(); if (live()) try { FX[n](ac.currentTime + .01); } catch (e) {} },
    button() {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'snd'; paint(b);
      b.onclick = () => { isOn = !isOn; try { localStorage.setItem('jd-sound', isOn ? '1' : '0'); } catch (e) {} wake(); sync(); paint(b); };
      return b;
    },
    state: () => ({ on: isOn, ctx: ac?.state, tune: cur, low, playing: now?.tune || null }),
    make, sfx(c, name) { build(c); FX[name](.05); },
  };
})();
