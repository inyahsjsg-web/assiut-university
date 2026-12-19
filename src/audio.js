// Sound for the campus chase. Everything is synthesised with WebAudio, so there are
// no audio files to download and nothing to go stale: an engine that follows the
// speed, tyre noise on the tarmac, a two-tone siren that fades in with the nearest
// security car, a nitro whoosh, a crash burst and a chime when you escape.
//
// A phone will not start audio without a user gesture, so nothing is created until
// unlock() is called from a tap or a key press.

export function createAudio() {
  let ctx = null, master = null, engine = null, wind = null, siren = null, nitro = null, noise = null;
  let muted = false;
  try { muted = localStorage.getItem('assiutSnd') === '0'; } catch (e) {}
  const dbg = { on: false, state: 'off', rpm: 0, siren: 0 };

  function makeNoise() {
    const n = Math.floor(ctx.sampleRate * 1.0);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    noise = makeNoise();

    // engine: a saw and a triangle an octave and a fifth apart, through a lowpass
    const eGain = ctx.createGain(); eGain.gain.value = 0;
    const eFilt = ctx.createBiquadFilter(); eFilt.type = 'lowpass'; eFilt.frequency.value = 780; eFilt.Q.value = 0.9;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 48;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 72;
    const o2g = ctx.createGain(); o2g.gain.value = 0.5;
    o1.connect(eFilt); o2.connect(o2g); o2g.connect(eFilt);
    eFilt.connect(eGain); eGain.connect(master);
    o1.start(); o2.start();
    engine = { gain: eGain, filt: eFilt, o1, o2 };

    // tyres and wind: looping noise through a bandpass
    const wSrc = ctx.createBufferSource(); wSrc.buffer = noise; wSrc.loop = true;
    const wFilt = ctx.createBiquadFilter(); wFilt.type = 'bandpass'; wFilt.frequency.value = 1500; wFilt.Q.value = 0.55;
    const wGain = ctx.createGain(); wGain.gain.value = 0;
    wSrc.connect(wFilt); wFilt.connect(wGain); wGain.connect(master); wSrc.start();
    wind = { gain: wGain, filt: wFilt };

    // siren: a triangle whose pitch swings on a slow LFO
    const sGain = ctx.createGain(); sGain.gain.value = 0;
    const sOsc = ctx.createOscillator(); sOsc.type = 'triangle'; sOsc.frequency.value = 720;
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.85;
    const lfoG = ctx.createGain(); lfoG.gain.value = 130;
    lfo.connect(lfoG); lfoG.connect(sOsc.frequency);
    const sFilt = ctx.createBiquadFilter(); sFilt.type = 'lowpass'; sFilt.frequency.value = 2400;
    sOsc.connect(sFilt); sFilt.connect(sGain); sGain.connect(master);
    sOsc.start(); lfo.start();
    siren = { gain: sGain, osc: sOsc, lfo };

    // nitro: a whoosh that is only opened while boosting
    const nSrc = ctx.createBufferSource(); nSrc.buffer = noise; nSrc.loop = true;
    const nFilt = ctx.createBiquadFilter(); nFilt.type = 'bandpass'; nFilt.frequency.value = 820; nFilt.Q.value = 1.0;
    const nGain = ctx.createGain(); nGain.gain.value = 0;
    nSrc.connect(nFilt); nFilt.connect(nGain); nGain.connect(master); nSrc.start();
    nitro = { gain: nGain, filt: nFilt };

    dbg.on = true;
    return ctx;
  }

  function unlock() {
    const c = init();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    dbg.state = c.state;
  }

  function ramp(param, to, sec) {
    if (!ctx) return;
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(to, t, Math.max(0.01, sec));
  }

  // burst of filtered noise, used for impacts
  function burst(level, len, from, to) {
    if (!ctx || !noise || muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, to), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(Math.min(0.6, level), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + len + 0.05);
  }

  function chime() {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime;
    [660, 880, 1180].forEach((hz, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0 + i * 0.09);
      g.gain.linearRampToValueAtTime(0.16, t0 + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.09 + 0.42);
      o.connect(g); g.connect(master);
      o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + 0.5);
    });
  }

  function hit(strength) {
    if (!ctx) return;
    burst(0.18 + Math.min(0.42, strength * 0.6), 0.32, 2200, 260);
  }

  // called every frame; takes the car's speed in m/s, whether nitro is lit, and the
  // distance to the nearest security car in metres
  function update(s) {
    if (!ctx || ctx.state !== 'running') return;
    const spd = Math.abs(s.speed || 0);
    const rev = Math.min(1, spd / 40);
    const base = 44 + spd * 3.4;
    ramp(engine.o1.frequency, base, 0.08);
    ramp(engine.o2.frequency, base * 1.52, 0.08);
    ramp(engine.filt.frequency, 620 + rev * 1500, 0.1);
    ramp(engine.gain.gain, muted ? 0 : 0.035 + rev * 0.055, 0.12);
    ramp(wind.gain.gain, muted ? 0 : 0.012 + rev * 0.05, 0.15);
    ramp(wind.filt.frequency, 1100 + rev * 900, 0.15);
    ramp(nitro.gain.gain, muted ? 0 : (s.boosting ? 0.075 : 0), 0.08);
    const near = s.nearest == null ? Infinity : s.nearest;
    const sLevel = s.state === 'chase' ? Math.max(0, Math.min(1, 1 - (near - 12) / 130)) : 0;
    ramp(siren.gain.gain, muted ? 0 : sLevel * 0.055, 0.25);
    ramp(siren.osc.frequency, 620 + sLevel * 240, 0.4);
    dbg.rpm = Math.round(base);
    dbg.siren = +sLevel.toFixed(2);
  }

  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('assiutSnd', muted ? '0' : '1'); } catch (e) {}
    if (master) ramp(master.gain, muted ? 0 : 0.85, 0.05);
    return muted;
  }

  return { unlock, update, hit, chime, setMuted, isMuted: () => muted, dbg, get ctx() { return ctx; } };
}
