// Plays the two tunes in music/ and makes the short sounds (bells, ticks) live.
// snd.scene(page), snd.quiet(true/false), snd.play(name), snd.button()
const snd = (() => {
  const HZ = [261.63, 294.33, 327.03, 392.44, 436.05];            // Sa Re Ga Pa Dha
  const hz = d => HZ[((d % 5) + 5) % 5] * 2 ** Math.floor(d / 5);
  // Two original tunes, saved as music/calm.mp3 and music/play.mp3. They load after the game has opened.
  // Each file holds one loop with 1 extra second on both ends, so it repeats without a gap.
  const TUNES = { calm: 64 * 60 / 76, play: 64 * 60 / 108 };          // length of one loop in seconds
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

  const get = {}, make = tune => ready[tune] ||= (get[tune] ||= fetch(`music/${tune}.mp3?v=1`).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }))
    .then(d => new Promise((ok, no) => ac.decodeAudioData(d, ok, no))).catch(e => { delete get[tune]; delete ready[tune]; throw e; });
  async function change() {
    if (!ac || !isOn) return;
    const want = cur;
    if (now?.tune === want) return;
    if (now) { const o = now; now = null; o.g.gain.setTargetAtTime(0, ac.currentTime, .25); o.s.stop(ac.currentTime + 1.5); }
    if (!want) return;
    let b; try { b = await make(want); } catch (e) { return; }
    if (cur !== want || now) return;
    const s = ac.createBufferSource(), g = ac.createGain(), t = Math.max(ac.currentTime + .05, due);
    s.buffer = b; s.loop = true; s.loopStart = 1.2; s.loopEnd = 1.2 + TUNES[want]; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .5);
    s.connect(g); g.connect(music); s.start(t, 1.2); now = { tune: want, s, g };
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
