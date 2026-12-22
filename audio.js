// Plays the user's sounds (sounds/*.mp3). Everything stays silent until the first tap, as iPhones require.
const LOOPS = { heart: 3, mall: 29, jungle: 24, chase: 30.857 };           // exact length in seconds, so a loop never stutters
const FILES = ['step', 'step_leaf', 'heart', 'caught', 'revive', 'hide', 'zombie', 'zombie_see', 'gorilla', 'gorilla_step', 'pick', 'star', 'door', 'wrong', 'mall', 'jungle', 'chase', 'love'];
let ctx, out; const buf = {}, raw = {}, on = {}, ear = { x: 0, z: 0, yaw: 0 };
for (const n of FILES) raw[n] = fetch(`sounds/${n}.mp3`).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);

export function unlock() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => { }); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.connect(ctx.destination); ctx.resume().catch(() => { });
  for (const n of FILES) raw[n].then(a => a && ctx.decodeAudioData(a)).then(b => { if (b) buf[n] = b; }).catch(() => { });
}
export const listen = (x, z, yaw) => { ear.x = x; ear.z = z; ear.yaw = yaw; };

// one-shot sound; with a place it gets quieter with distance and comes from its side
export function play(name, vol = 1, at, reach = 16, rate = 1) {
  const b = buf[name]; if (!b || ctx.state !== 'running') return; let pan = 0;
  if (at) { const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, dz); if (d > reach) return; vol *= (1 - d / reach) ** 1.5; pan = d < .6 ? 0 : (-dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / d * .8; }
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate * (.96 + Math.random() * .08); g.gain.value = vol; p.pan.value = pan; s.connect(g).connect(p).connect(out); s.start();
}
// background sound: call every frame with the volume it should have now
export function loop(name, vol, slow = .5) {
  const b = buf[name]; if (!b) return; let l = on[name];
  if (!l) { if (vol < .01) return; const s = ctx.createBufferSource(), g = ctx.createGain(), len = LOOPS[name]; s.buffer = b; if (len) { s.loop = true; s.loopStart = Math.min(.025, Math.max(0, b.duration - len)); s.loopEnd = s.loopStart + len; } g.gain.value = 0; s.connect(g).connect(out); s.start(); l = on[name] = { s, g, v: -1 }; }
  if (Math.abs(l.v - vol) > .01) { l.v = vol; l.g.gain.setTargetAtTime(vol, ctx.currentTime, slow); l.off = ctx.currentTime + slow * 5; }
  if (vol < .01 && ctx.currentTime > l.off) { l.s.stop(); delete on[name]; }
}
