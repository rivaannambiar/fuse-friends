// Fuse Friends — every sound is made on the fly (no sound files to download).
let ctx = null, master = null, sfx = null, voice = null, filter = null, noiseBuf = null, vol = 0.8;
function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination);
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 20000; filter.connect(master);
    sfx = ctx.createGain(); sfx.connect(filter);
    voice = ctx.createGain(); voice.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  if (Sound.pendingHearing) { const m = Sound.pendingHearing; Sound.pendingHearing = null; Sound.setHearing(m); }
  return ctx;
}
function tone(freq, start, dur, type, vol, endFreq, dest) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, start);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
  g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(vol, start + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g); g.connect(dest || sfx); o.start(start); o.stop(start + dur + 0.05);
}
function noise(start, dur, vol, type, freq, endFreq, q) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(freq || 1200, start); if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, start + dur); f.Q.value = q || 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, start); g.gain.exponentialRampToValueAtTime(vol, start + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  s.connect(f); f.connect(g); g.connect(sfx); s.start(start); s.stop(start + dur + 0.05);
}
const SOUNDS = {
  click: (t, v) => tone(1400, t, 0.04, 'square', 0.12 * v),
  switch: (t, v) => { tone(700, t, 0.03, 'square', 0.15 * v); tone(380, t + 0.03, 0.05, 'square', 0.12 * v); },
  snip: (t, v) => { noise(t, 0.06, 0.5 * v, 'highpass', 3000); tone(2400, t, 0.05, 'triangle', 0.2 * v, 900); },
  beep: (t, v) => tone(880, t, 0.09, 'sine', 0.3 * v),
  tick: (t, v) => tone(1800, t, 0.025, 'square', 0.05 * v),
  buzz: (t, v) => { tone(110, t, 0.45, 'sawtooth', 0.35 * v); tone(116, t, 0.45, 'sawtooth', 0.25 * v); },
  ding: (t, v) => { tone(1320, t, 0.6, 'sine', 0.3 * v); tone(1980, t, 0.5, 'sine', 0.12 * v); },
  win: (t, v) => [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.12, 0.35, 'triangle', 0.3 * v)),
  lose: (t, v) => [392, 330, 262, 196].forEach((f, i) => tone(f, t + i * 0.16, 0.4, 'triangle', 0.3 * v)),
  boom: (t, v) => { noise(t, 1.8, 1 * v, 'lowpass', 900, 60); tone(70, t, 1.4, 'sine', 0.9 * v, 28); },
  whoosh: (t, v) => noise(t, 0.45, 0.35 * v, 'bandpass', 400, 2400, 1.2),
  static: (t, v) => noise(t, 1.6, 0.4 * v, 'bandpass', 2500, 1800, 0.4),
  honk: (t, v) => { for (const d of [0, 0.32]) { tone(350, t + d, 0.26, 'square', 0.25 * v); tone(440, t + d, 0.26, 'square', 0.2 * v); } },
  clang: (t, v) => [523, 1187, 1873, 2711].forEach((f, i) => tone(f, t, 1.1 - i * 0.2, 'sine', (0.22 - i * 0.04) * v)),
  thud: (t, v) => tone(110, t, 0.2, 'sine', 0.6 * v, 45),
  punch: (t, v) => { noise(t, 0.12, 0.6 * v, 'lowpass', 1500); tone(160, t, 0.18, 'sine', 0.5 * v, 60); },
  splash: (t, v) => noise(t, 1.1, 0.6 * v, 'lowpass', 2600, 300),
  crackle: (t, v) => { for (let i = 0; i < 8; i++) noise(t + i * 0.05, 0.04, 0.3 * v, 'highpass', 2000); },
  wind: (t, v) => noise(t, 1.6, 0.4 * v, 'bandpass', 300, 900, 2),
  pop: (t, v) => tone(600, t, 0.08, 'sine', 0.3 * v, 1200),
  wave: (t, v) => noise(t, 1.4, 0.5 * v, 'lowpass', 400, 1800)
};
export const Sound = {
  ensure,
  get ctx() { return ctx; },
  get voiceOut() { ensure(); return voice; },
  play(name, vol) { if (!ensure() || !SOUNDS[name]) return; try { SOUNDS[name](ctx.currentTime + 0.01, vol === undefined ? 1 : vol); } catch (e) { /* */ } },
  setVolume(v) { vol = Math.max(0, Math.min(1.5, v)); if (master) master.gain.value = vol; },
  /** what this player's ears can do: 'all', 'muffled' or 'none' */
  setHearing(mode) { if (!ctx) { this.pendingHearing = mode; return; } this.deaf = mode === 'none'; sfx.gain.value = this.deaf ? 0 : 1; filter.frequency.value = mode === 'muffled' ? 450 : 20000; this._voices(); },
  /** loud moments drown out every voice */
  muteVoices(on) { if (this.drowned === !!on) return; this.drowned = !!on; this._voices(); },
  _voices() { if (voice) voice.gain.value = this.deaf || this.drowned ? 0 : 1; }
};
