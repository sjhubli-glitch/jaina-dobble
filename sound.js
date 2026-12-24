// All music and sounds are made live by the phone. No audio files are needed.
// snd.scene(page), snd.quiet(true/false), snd.play(name), snd.button()
const snd = (() => {
  const HZ = [261.63, 294.33, 327.03, 392.44, 436.05];            // Sa Re Ga Pa Dha
  const hz = d => HZ[((d % 5) + 5) % 5] * 2 ** Math.floor(d / 5);
  const _ = null;
  // numbers are steps of the scale: 0 = Sa, 5 = upper Sa, _ = rest
  const TUNES = {
    calm: { step: .36, vol: .5, len: 1.7, lead: [
      2,_,3,_, 4,_,_,3, 2,_,1,_, 0,_,_,_, 1,_,2,_, 3,_,_,2, 1,_,2,_, 1,_,_,_,
      2,_,4,_, 5,_,_,4, 3,_,4,_, 2,_,_,_, 3,_,2,_, 1,_,_,2, 0,_,1,_, 0,_,_,_] },
    play: { step: .19, vol: .42, len: .7, beat: ['g', _, 't', 't', 'k', _, 't', _, 'g', _, 'g', 't', 'k', _, 't', 't'], lead: [
      0,_,2,_, 3,2,_,3, 4,_,3,_, 2,_,_,_, 1,_,2,_, 3,_,4,3, 2,_,1,_, 0,_,_,_,
      3,_,4,_, 5,_,4,5, 6,_,5,_, 4,_,_,_, 5,_,4,_, 3,2,_,3, 1,_,2,_, 0,_,_,_] },
  };
  const SCENE = { home: 'calm', learn: 'calm', results: 'calm', wait: 'calm', lobby: 'calm', final: 'calm', game: 'play' };
  let ac, out, music, fx, noise, cur = null, i = 0, next = 0, low = false, timer = 0;
  let isOn = true; try { isOn = localStorage.getItem('jd-sound') !== '0'; } catch (e) {}

  function build(c) {
    ac = c;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 8; lim.connect(ac.destination);
    out = ac.createGain(); out.gain.value = .85; out.connect(lim);
    music = ac.createGain(); music.gain.value = .5; music.connect(out);
    fx = ac.createGain(); fx.gain.value = .9; fx.connect(out);
    const d = ac.createDelay(1), fb = ac.createGain(), wet = ac.createGain();
    d.delayTime.value = .27; fb.gain.value = .3; wet.gain.value = .25;
    music.connect(d); d.connect(fb); fb.connect(d); d.connect(wet); wet.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate * .2, ac.sampleRate);
    const b = noise.getChannelData(0); for (let k = 0; k < b.length; k++) b[k] = Math.random() * 2 - 1;
  }
  function tone(f, t, len, vol, to, type = 'sine', slide) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len * .6);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g); g.connect(to); o.start(t); o.stop(t + len + .02);
  }
  const bell = (f, t, len, vol, to) => { tone(f, t, len, vol, to); tone(f * 2, t, len * .6, vol * .4, to); tone(f * 3.01, t, len * .3, vol * .16, to); };
  function hiss(t, len, vol, f, to) {
    const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 1.5;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    s.connect(q); q.connect(g); g.connect(to); s.start(t); s.stop(t + len);
  }
  function drone(t, len) {
    [[130.81, .16], [196.22, .1], [261.63, .06]].forEach(([f, v]) => {
      const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + len * .3); g.gain.linearRampToValueAtTime(.0001, t + len * 1.25);
      o.connect(g); g.connect(music); o.start(t); o.stop(t + len * 1.3);
    });
  }
  const drum = { g: t => tone(150, t, .28, .5, music, 'sine', 82), k: t => { tone(410, t, .12, .2, music); hiss(t, .05, .16, 1500, music); }, t: t => hiss(t, .04, .13, 3800, music) };
  function fill(until) {
    const T = TUNES[cur]; if (!T) return;
    while (next < until) {
      const n = T.lead[i % T.lead.length], b = T.beat?.[i % T.beat.length];
      if (i % 16 === 0) drone(next, T.step * 16);
      if (n != null) bell(hz(n + 5), next, T.len, T.vol, music);
      if (b) drum[b](next);
      i++; next += T.step;
    }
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
  const level = () => { if (ac) music.gain.setTargetAtTime(low ? .16 : .5, ac.currentTime, .25); };
  const loop = () => { if (!live()) return; if (next < ac.currentTime) next = ac.currentTime + .06; fill(ac.currentTime + .4); };
  function sync() { if (!ac) return; (isOn && !document.hidden ? ac.resume() : ac.suspend()).catch(() => {}); }
  // phones allow sound only after the first touch
  function wake() {
    if (!isOn) return;
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; build(new C()); level(); timer = setInterval(loop, 100); }
    if (ac.state !== 'running') sync();
  }
  if (typeof document !== 'undefined') {
    ['pointerdown', 'pointerup', 'click', 'keydown'].forEach(e => document.addEventListener(e, wake, true));
    document.addEventListener('visibilitychange', sync);
  }
  const paint = b => { b.textContent = isOn ? '🔊' : '🔇'; b.setAttribute('aria-label', isOn ? 'आवाज़ बंद करें' : 'आवाज़ चालू करें'); };
  return {
    log: [],
    scene(p) { const c = SCENE[p] || null; low = false; level(); if (c === cur) return; cur = c; i = 0; if (ac) next = ac.currentTime + (p === 'final' ? 3.2 : .3); },
    quiet(v) { if (v !== low) { low = v; level(); } },
    play(n) { this.log.push(n); if (this.log.length > 50) this.log.shift(); if (live()) try { FX[n](ac.currentTime + .01); } catch (e) {} },
    button() {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'snd'; paint(b);
      b.onclick = () => { isOn = !isOn; try { localStorage.setItem('jd-sound', isOn ? '1' : '0'); } catch (e) {} wake(); sync(); paint(b); };
      return b;
    },
    state: () => ({ on: isOn, ctx: ac?.state, tune: cur, low, step: i }),
    render(c, tune, secs, name) { build(c); cur = tune; i = 0; next = .05; if (tune) fill(secs); if (name) FX[name](.05); },
  };
})();
