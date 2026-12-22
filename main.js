// Night Mall: the game loop. The host phone runs the rules and the monsters, each phone runs its own player.
import * as THREE from './lib/three.module.js';
import { W, H, FREE, SOLID, LOW, HIDE, makeLevel, setGates, gateOpen, collide, at, nearestFree } from './world.js';
import { newState, apply, begin, exitCheck, restart, Pack, KIND, HUNT, LOOK, SEARCH, mood, visible } from './sim.js';
import { Link, newCode, cleanCode, validCode } from './net.js';
import { U, flatLight, glowTex } from './gfx.js';
import { unlock, listen, play, loop } from './audio.js';
import { buildStage, loadArt, thing, beam, mark } from './stage.js';
import { figure, preload, pose, IDLE, WALK, RUN, LOWI, LOWW, USE, DOWN, DEAD, KNEEL, CARRY } from './people.js';

const $ = s => document.querySelector(s), NAME = ['Abada', 'Nola'], CHAR = ['abada', 'nola'], TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), angle = (a, b) => { let d = (b - a) % TAU; return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d; }, num = (v, a, b) => Number.isFinite(v) ? clamp(v, a, b) : 0;
const DOWN_SECS = 10, REVIVE_SECS = 2.5, LAG = 130;

/* ------------------------------------------------------------------ renderer */
const R = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: true, stencil: true, powerPreference: 'high-performance' });
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.25; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .08, 140), hemi = new THREE.HemisphereLight('#9fb4e6', '#2a2430', .5), torch = [0, 1].map(i => { const l = new THREE.SpotLight('#ffe9c9', 46, 17, .52, .55, 1.7); if (!i) { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = .3; l.shadow.bias = -.0006; l.shadow.normalBias = .03; } scene.add(l, l.target); return l; }); // dim with intensity, never visible: a changed light count rebuilds every shader and freezes the phone
scene.add(hemi); let quality = 1;
function size() { const w = innerWidth, h = innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * quality); R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w > h ? 58 : 74; cam.updateProjectionMatrix(); }
addEventListener('resize', size); size();

/* ------------------------------------------------------------------ everything that changes */
let mode = 'menu', L = null, S = null, stage = null, pack = null, link = null, code = '', isHost = true, solo = false, ending = null;
const me = { i: 0, c: 0, x: 0, z: 0, ry: 0, look: 0, sp: 0, low: false, hid: -1, life: 0, downT: DOWN_SECS, rev: 0, safe: 0, stam: 1, tired: false, noise: 0, act: 0, anim: IDLE, torch: true }, mate = { torch: true, on: false, seen: -1e9, sid: '', buf: [], life: 0, act: 0, x: 0, z: 0, ry: 0, look: 0, sp: 0, anim: IDLE, hid: false, low: false, noise: 0, downT: DOWN_SECS, ep: 0, mi: 0 };
const input = { x: 0, y: 0, run: false, held: false, keys: new Set() }, view = { yaw: 0, pitch: .24, idle: 9 };
let rigs = [], mobs = [], things = [], mobBuf = [], seen = {}, outbox = [], evId = 0, evSeen = 0, evAck = 0, sentAt = 0, bothDown = 0, nextStage = 0, hold = null, coolAct = 0, bigT = 0, lampFlick = 0, sid = Math.random().toString(36).slice(2, 10);
const step = () => L?.missions[S.mi]?.steps[S.si], myCarry = () => S.carry.findIndex(c => c[2] === me.i), tex = glowTex();

function big(a, b = '', secs = 2.6) { $('#big strong').textContent = a; $('#big span').textContent = b; $('#big').classList.add('on'); bigT = secs; }
const save = () => { if (isHost && S) try { localStorage.setItem('night-mall', JSON.stringify({ code, c: me.c, lv: S.lv, mi: Math.min(S.mi, 4) })); } catch { } };
const saved = () => { try { const s = JSON.parse(localStorage.getItem('night-mall')); return s && validCode(s.code) && (s.lv || s.mi) && s.lv < 2 ? s : null; } catch { return null; } };

/* ------------------------------------------------------------------ stage loading and respawn */
function loadStage() {
  stage?.dispose(); mobs.forEach(m => m.r.g.removeFromParent()); mobs = []; mobBuf = []; clearThings();
  L = makeLevel(S.lv); stage = buildStage(L); scene.add(stage.g); setGates(L, S.mi, S.si); scene.fog = new THREE.FogExp2(S.lv ? '#17363f' : '#0a0e1a', S.lv ? .036 : .026); scene.background = scene.fog.color; U.uAmb.value.set(...(S.lv ? [.022, .04, .042] : [.04, .05, .08])); hemi.intensity = S.lv ? .3 : .42;
  if (!rigs.length) rigs = [0, 1].map(c => { const r = figure(CHAR[c]); scene.add(r.g); return r; });
  if (isHost) { pack = new Pack(L); pack.reset(L.mobBase + S.mi, [spawnAt(0), spawnAt(1)]); }
  drawMap(); stage.update(0, S);
}
const spawnAt = i => { const m = L.missions[Math.min(S.mi, 4)]; if (!S.mi) return L.spawn[i]; const [x, z] = m.cp; return nearestFree(L, x + (i ? .8 : -.8), z); };
function respawn(near) { [me.x, me.z] = near || spawnAt(me.i); me.life = 0; me.downT = DOWN_SECS; me.rev = 0; me.hid = -1; me.safe = 3; me.stam = 1; me.act = 0; hold = null; const t = target(); if (t) { me.ry = Math.atan2(t[0] - me.x, t[1] - me.z); view.yaw = me.ry; } }

// called whenever the shared state may have changed, on both phones
function sync() {
  if (S.lv >= 2) { if (mode !== 'end') startEnding(); return; }
  if (seen.lv !== S.lv) { loadStage(); seen = { lv: S.lv, ep: S.ep, mi: S.mi, si: -1 }; respawn(); big(S.lv ? 'The Jungle' : 'Viaport Mall', S.lv ? 'Stage 2. Something big lives here.' : 'Stage 1. Find all 5 stars.', 3.6); save(); }
  if (seen.ep !== S.ep) { seen.ep = S.ep; seen.si = -1; respawn(); big('Try again', 'Both of you were caught. This task starts over.'); }
  if (seen.mi !== S.mi) { seen.mi = S.mi; seen.si = -1; save(); play('star', .9);
    if (S.mi >= 5) big(S.lv ? 'You made it!' : 'Stage 1 complete', S.lv ? '' : 'All 5 stars. Next: the jungle.', 4.4); else big('★ Star ' + S.mi + ' of 5', L.missions[S.mi - 1].title + ' done', 2.8);
    if (me.life) respawn(mate.on && mate.life === 0 && me.life === 2 ? nearestFree(L, mate.x + .9, mate.z) : [me.x, me.z]); if (S.mi === 1 && !S.lv) lampFlick = 1.3; if (isHost && S.mi < 5) pack.fill(L.mobBase + S.mi, [[me.x, me.z], [mate.x, mate.z]]); }
  const doors = L.gates.filter(g => gateOpen(g, S.mi, S.si)).length; if (doors > seen.doors) play('door', .9); seen.doors = doors;
  if (seen.si !== S.si) { seen.si = S.si; setGates(L, S.mi, S.si); hold = null; closePad(); showThings(); }
  const st = step(), k = S.mi + '/' + S.si + '/' + S.mask + '/' + S.carry.map(c => c[2]).join(); if (k === seen.k) return; const part = S.ep + '/' + S.mi; if (seen.part === part) play('pick', .75); if (st?.fire) st.at.forEach((p, i) => { if (S.mask & 1 << i && !stage.lit?.[i]) { (stage.lit ||= [])[i] = 1; stage.fire(p[0], p[1], 1.5); } }); seen.part = part; seen.k = k;
  $('#stars').innerHTML = [0, 1, 2, 3, 4].map(i => i < S.mi ? '<b>★</b>' : '<span>★</span>').join(''); $('#stars').setAttribute('aria-label', S.mi + ' of 5 stars');
  $('#task h2').textContent = L.missions[S.mi]?.title || ''; if (st) { const n = st.at.length, d = bits(S.mask); $('#task p').textContent = st.text + (n > 1 && !(st.t === 'code' && d === n) ? ` (${d}/${n})` : ''); }
  if (st?.t === 'code' && S.mask && S.mask !== seen.mask) { const last = Math.log2(S.mask & ~(seen.mask || 0)) | 0; big(st.keys[S.code[last]] + '\uFE0E', `Digit ${last + 1} of the code`, 2.6); } seen.mask = S.mask;
}
const bits = n => { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; };

function clearThings() { things.forEach(t => t.g.removeFromParent()); things = []; }
function showThings() {
  clearThings(); const st = step(); if (!st) return;
  const add = (kind, p, y, color, data) => { const g = new THREE.Group(), m = thing(kind); m.position.y = y; const ray = beam(color); if (y > .2) ray.position.y += y + .3; g.add(m, ray); g.position.set(p[0], 0, p[1]); scene.add(g); things.push({ g, m, y, ...data }); };
  if (st.t === 'items') st.at.forEach((p, i) => add(st.what, p, .75, '#ffd23a', { bit: i })); if (st.t === 'use') st.at.forEach((p, i) => add('station', p, .06, '#ff8a2a', { bit: i }));
  if (st.t === 'code') { st.at.forEach((p, i) => add(st.stone ? 'stone' : 'note', p, st.stone ? .4 : 1.05, '#ffffff', { bit: i })); add('station', st.pad, .06, '#3affa0', { pad: 1 }); }
  if (st.t === 'carry') { st.at.forEach((p, i) => add(st.what, p, .3, '#ffd23a', { carry: i })); add('station', st.to, .06, '#3affa0', { to: 1 }); } if (st.t === 'exit') add('station', st.at[0], .06, '#3affa0', { to: 1 });
}
// where the arrows point
function targets() {
  const st = step(); if (!st) return []; const left = st.at.map((p, i) => [p, i]).filter(([, i]) => !(S.mask & 1 << i));
  if (st.t === 'code' && !left.length) return [st.pad]; if (st.t === 'carry') return myCarry() >= 0 ? [st.to] : left.filter(([, i]) => S.carry[i]?.[2] === -1).map(([, i]) => S.carry[i]); return left.map(([p]) => p);
}
const target = () => targets().sort((a, b) => Math.hypot(a[0] - me.x, a[1] - me.z) - Math.hypot(b[0] - me.x, b[1] - me.z))[0];

/* ------------------------------------------------------------------ actions */
function emit(ev) { coolAct = .45; if (isHost) { const lure = step()?.lure; if (apply(L, S, ev, 0)) { if (lure && ev[0] === 'got') pack.lure(...lure); sync(); } } else { outbox.push([++evId, ...ev]); if (outbox.length > 20) outbox.shift(); sendNow(); } }
const near = (p, r) => Math.hypot(p[0] - me.x, p[1] - me.z) < r;
function findAction() {
  if (mode !== 'play' || me.life || coolAct > 0 || S.mi >= 5) return null; const st = step(), c = myCarry();
  if (mate.on && mate.life === 1 && near([mate.x, mate.z], 1.9)) return { id: 'rev', label: 'Help ' + NAME[1 - me.c], secs: REVIVE_SECS, act: 2 };
  if (me.hid >= 0) return { id: 'out', label: 'Come out', fn: unhide };
  if (st) {
    if (['items', 'use', 'code'].includes(st.t)) for (let i = 0; i < st.at.length; i++) if (!(S.mask & 1 << i) && near(st.at[i], 1.45)) return st.t === 'use' ? { id: 'u' + i, label: st.verb, secs: st.secs, noise: st.noise, act: 1, fn: () => emit(['got', i]) } : { id: 'i' + i, label: st.t === 'code' ? 'Read' : 'Pick up', secs: .5, act: 1, fn: () => emit(['got', i]) };
    if (st.t === 'code' && near(st.pad, 1.5)) return S.mask === (1 << st.at.length) - 1 ? { id: 'pad', label: 'Enter code', fn: openPad } : { id: 'nopad', label: `Need ${st.at.length - bits(S.mask)} more`, off: true };
    if (st.t === 'carry') { if (c >= 0) return near(st.to, 1.7) ? { id: 'put', label: 'Put in', secs: .8, act: 1, fn: () => emit(['put', c]) } : { id: 'drop', label: 'Drop', fn: () => emit(['drop', c, me.x, me.z]) }; const i = S.carry.findIndex((q, k) => q[2] === -1 && !(S.mask & 1 << k) && near(q, 1.5)); if (i >= 0) return { id: 'take', label: 'Carry', secs: .5, act: 1, fn: () => emit(['take', i]) }; }
  }
  const h = L.hides.findIndex(h => near([h.x, h.z], 1.35)); return h >= 0 ? { id: 'hide', label: 'Hide', fn: () => { me.hid = h; view.yaw = Math.atan2(L.hides[h].dir[0], L.hides[h].dir[1]); view.pitch = .1; coolAct = .4; play('hide', .7); } } : null;
}
function unhide() { if (me.hid < 0) return; const h = L.hides[me.hid]; [me.x, me.z] = [h.x + h.dir[0], h.z + h.dir[1]]; me.ry = Math.atan2(h.dir[0], h.dir[1]); me.hid = -1; coolAct = .4; play('hide', .6); }
function caught() { const c = myCarry(); if (c >= 0) emit(['drop', c, me.x, me.z]); unhide(); play('caught', .95); me.life = 1; me.downT = DOWN_SECS; me.rev = 0; me.act = 0; hold = null; closePad(); navigator.vibrate?.(200); }

/* keypad */
let typed = [];
function openPad() { const st = step(); typed = []; $('#keys').replaceChildren(...[...st.keys].map((k, i) => { const b = document.createElement('button'); b.textContent = k + '\uFE0E'; b.onclick = () => key(i); return b; })); slots(); $('#pad').hidden = false; me.act = 1; }
const slots = () => $('#slots').replaceChildren(...[0, 1, 2].map(i => { const b = document.createElement('b'); b.textContent = typed[i] === undefined ? '' : step().keys[typed[i]] + '\uFE0E'; return b; }));
function closePad() { $('#pad').hidden = true; $('#pad').classList.remove('no'); }
function key(i) { if (typed.length > 2) return; typed.push(i); slots(); if (typed.length < 3) return; if (typed.join() === S.code.join()) { emit(['code', typed.join()]); setTimeout(closePad, 250); } else { $('#pad').classList.add('no'); play('wrong', .8); me.alarm = .6; setTimeout(() => { typed = []; if (!$('#pad').hidden) slots(); $('#pad').classList.remove('no'); }, 450); } }
$('#padx').onclick = closePad;

/* ------------------------------------------------------------------ online */
const mine = () => [Math.round(me.x * 100), Math.round(me.z * 100), Math.round(me.ry * 100), Math.round(me.look * 100), me.anim, me.life, me.hid >= 0 ? 1 : 0, me.low ? 1 : 0, Math.round(me.noise * 10), me.act, Math.round(me.downT * 10), Math.round(me.sp * 100), S?.ep || 0, S?.mi || 0, me.torch ? 1 : 0];
// what the monsters need to know about a player
const body = w => ({ x: w.x, z: w.z, life: w.life, hid: w === me ? me.hid >= 0 : w.hid, low: w.low, noise: w.noise, torch: w.torch, look: w.look });
function sendNow() {
  if (!link || mode === 'menu' && !isHost) { if (link) link.send({ sid }); return; } sentAt = performance.now();
  if (isHost) { if (mate.sid) link.send({ c: me.c, peer: mate.sid, ack: evSeen, s: S && [S.ep, S.lv, S.mi, S.si, S.mask, S.carry, S.code], p: S && mine(), m: pack && S.lv < 2 ? pack.pack() : [] }); } else link.send({ sid, p: mine(), ev: outbox });
}
function heard(p) {                                            // partner's own player, sanity-checked because the relay is public
  if (!Array.isArray(p)) return; const n = i => +p[i]; mate.buf.push({ t: performance.now(), x: num(n(0) / 100, 0, W), z: num(n(1) / 100, 0, H), ry: num(n(2) / 100, -99, 99), look: num(n(3) / 100, -99, 99), sp: num(n(11) / 100, 0, 9) }); if (mate.buf.length > 12) mate.buf.shift();
  mate.anim = num(n(4), 0, 9) | 0; mate.life = num(n(5), 0, 2) | 0; mate.hid = !!p[6]; mate.low = !!p[7]; mate.noise = num(n(8) / 10, 0, 20); mate.act = num(n(9), 0, 2) | 0; mate.downT = num(n(10) / 10, 0, DOWN_SECS); mate.ep = n(12); mate.mi = n(13); mate.torch = p[14] !== 0;
}
function onMsg(m) {
  const now = performance.now();
  if (isHost) { if (typeof m.sid !== 'string') return; if (mate.sid !== m.sid) { if (mate.sid && now - mate.seen < 8000) return; mate.sid = m.sid; evSeen = 0; mate.buf = []; } mate.seen = now; if (!mate.on) { mate.on = true; mate.life = 0; if (mode === 'menu') startGame(); else { solo = false; big(NAME[1 - me.c] + ' is here'); } } heard(m.p);
    if (Array.isArray(m.ev)) for (const e of m.ev) if (Array.isArray(e) && e[0] > evSeen) { evSeen = +e[0]; const lure = step()?.lure; if (S && apply(L, S, e.slice(1), 1)) { if (lure && e[1] === 'got') pack.lure(...lure); sync(); } } return; }
  if (m.peer !== sid) { if (m.peer) note('This room already has two players.'); return; } mate.seen = now; if (!Array.isArray(m.s)) return; const [ep, lv, mi, si, mask, carry, cd] = m.s; if (![ep, lv, mi, si, mask].every(Number.isInteger) || lv < 0 || lv > 2 || mi < 0 || mi > 5 || si < 0 || si > 3 || !Array.isArray(carry) || !Array.isArray(cd)) return;
  outbox = outbox.filter(e => e[0] > m.ack); S = { ep, lv, mi, si, mask, carry: carry.slice(0, 4).map(c => [num(+c[0], 0, W), num(+c[1], 0, H), c[2] | 0]), code: cd.slice(0, 3).map(v => v | 0) }; if (!mate.on) { mate.on = true; me.i = 1; me.c = m.c ? 0 : 1; if (mode === 'menu') startGame(); } heard(m.p); sync();
  if (Array.isArray(m.m)) { mobBuf.push({ t: now, m: m.m.slice(0, 12).map(q => [num(q[0] / 100, 0, W), num(q[1] / 100, 0, H), num(q[2] / 100, -999, 999), num(q[3], 0, 4) | 0, num(q[4] / 10, 0, 1), q[5] | 0]) }); if (mobBuf.length > 12) mobBuf.shift(); }
}
// position between the two snapshots around (now - LAG)
function between(buf, get) { const t = performance.now() - LAG; let i = buf.length - 1; while (i > 0 && buf[i].t > t) i--; const a = buf[i], b = buf[Math.min(i + 1, buf.length - 1)], k = a === b ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1), p = get(a), q = get(b); return p && q ? [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + angle(p[2], q[2]) * k, p[3] + angle(p[3], q[3]) * k] : null; }

/* ------------------------------------------------------------------ one frame */
function player(dt) {
  coolAct -= dt; me.safe -= dt; me.alarm = Math.max(0, (me.alarm || 0) - dt); const k = input.keys; let ix = input.x + (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), iy = input.y + (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), mag = Math.min(1, Math.hypot(ix, iy));
  if (me.life === 1) { const helped = mate.on && mate.act === 2 && mate.life === 0 && near([mate.x, mate.z], 2.3); if (helped) { me.rev += dt; if (me.rev >= REVIVE_SECS) { me.life = 0; me.safe = 3; me.rev = 0; play('revive', .85); big('Back on your feet', '', 1.4); } } else { me.rev = 0; me.downT -= dt; if (me.downT <= 0) { me.life = 2; } } }
  const a = findAction(), pressed = input.held || input.tap || k.has('KeyE'); input.tap = false; me.act = $('#pad').hidden ? 0 : 1; let noise = me.alarm ? 11 : 0;
  if (hold && (!a || a.id !== hold.id || !pressed)) hold = null; if (a && pressed && !a.off) { if (!hold && !input.used) { hold = { id: a.id, t: 0 }; input.used = true; } if (hold) { hold.t += dt; if (a.act) me.act = a.act; if (a.noise) noise = a.noise; if (!a.secs) { hold = null; a.fn(); } else if (hold.t >= a.secs && a.fn) { hold = null; a.fn(); } } } if (!pressed) input.used = false;
  const btn = $('#act'); btn.hidden = !a; if (a) { btn.firstElementChild.textContent = a.label; btn.style.opacity = a.off ? .5 : 1; btn.querySelector('circle').style.strokeDashoffset = 352 * (1 - (hold && a.secs ? Math.min(1, hold.t / a.secs) : 0)); }

  let sp = 0; const busy = me.life || me.hid >= 0 || me.act || S.mi >= 5 || !$('#pad').hidden, carry = myCarry() >= 0;
  if (!busy && mag > .12) {
    const want = input.run || k.has('ShiftLeft') || k.has('ShiftRight'), run = want && !me.low && !carry && !me.tired && mag > .5; sp = run ? 4.6 : me.low ? 1.55 * mag : carry ? 2.1 * mag : 2.75 * mag;
    const dir = view.yaw + Math.atan2(-ix, iy); me.ry += angle(me.ry, dir) * Math.min(1, dt * 12); const ox = me.x, oz = me.z; me.x += Math.sin(dir) * sp * dt; me.z += Math.cos(dir) * sp * dt; collide(L, me, .32); const real = Math.hypot(me.x - ox, me.z - oz) / dt; sp = Math.min(sp, real);
    noise = Math.max(noise, run ? 7.5 : me.low ? 0 : sp > 1.6 ? 2.8 : 1); me.running = run && sp > 2.5; view.idle += dt; if (view.idle > 1.1 && Math.abs(angle(view.yaw, me.ry)) < 2.3) view.yaw += angle(view.yaw, me.ry) * dt * .9;
  } else me.running = false;
  me.stam = clamp(me.stam + (me.running ? -dt / 4.6 : dt / 5), 0, 1); if (!me.stam) me.tired = true; if (me.stam > .3) me.tired = false;
  me.sp += (sp - me.sp) * Math.min(1, dt * 14); me.noise = me.life || me.hid >= 0 ? 0 : noise; me.look = view.yaw;
  me.anim = me.life === 2 ? DEAD : me.life ? DOWN : me.act === 2 ? KNEEL : me.act ? USE : carry ? CARRY : me.low ? (sp > .1 ? LOWW : LOWI) : me.running ? RUN : sp > .1 ? WALK : IDLE;
}

function host(dt) {
  const guestFresh = mate.on && mate.ep === S.ep && mate.mi === S.mi, P = [body(me), mate.on ? { ...body(mate), life: guestFresh ? mate.life : 0 } : null];
  if (S.mi >= 5) { nextStage += dt; if (nextStage > 4.4) { nextStage = 0; const lv = S.lv + 1; if (lv < 2) { const nl = makeLevel(lv); S = { ...newState(nl, lv), ep: S.ep }; } else S = { ...S, lv }; sync(); if (S.lv >= 2) try { localStorage.removeItem('night-mall'); } catch { } } return; }
  pack.step(dt, P); const up = P.filter(Boolean); if (up.every(p => p.life)) { bothDown += dt; if (bothDown > 2.4) { bothDown = 0; restart(L, S); pack.reset(L.mobBase + S.mi, [spawnAt(0), spawnAt(1)]); sync(); } } else bothDown = 0;
  if (exitCheck(L, S, up)) sync();
}

function monsters(dt) {
  const n = isHost ? pack.list.length : mobBuf.at(-1)?.m.length || 0; while (mobs.length < n) { const v = mobs.length, r = figure(L.kind, v), a = mark('?', '#ffd23a'), b = mark('!', '#ff4a3a'); scene.add(r.g); r.g.add(a, b); a.position.y = b.position.y = L.kind === 'zombie' ? 2.15 : 2.5; mobs.push({ r, a, b, v, x: 0, z: 0, ry: 0, sp: 0 }); } while (mobs.length > n) mobs.pop().r.g.removeFromParent();
  let eye = 0, hot = false, close = false; const K = KIND[L.kind], ape = L.kind === 'gorilla';
  mobs.forEach((m, i) => {
    let q, st, sus, tgt; if (isHost) { const p = pack.list[i]; q = [p.x, p.z, p.ry]; st = mood(p); sus = p.sus; tgt = p.tgt; } else { q = between(mobBuf, s => s.m[i] && [s.m[i][0], s.m[i][1], s.m[i][2], 0]); const l = mobBuf.at(-1).m[i]; if (!q || !l) return; [, , , st, sus, tgt] = l; }
    const v = Math.hypot(q[0] - m.x, q[1] - m.z) / Math.max(dt, .001); m.sp += (Math.min(v, 7) - m.sp) * Math.min(1, dt * 10); [m.x, m.z, m.ry] = q; m.r.g.position.set(m.x, 0, m.z); m.r.g.rotation.y = m.ry; pose(m.r, L.kind === 'zombie' ? 'z' : 'g', st, dt, m.sp, m.v);
    const foot = Math.floor(m.r.ph / Math.PI); if (ape && foot !== m.foot && m.sp > .3) play('gorilla_step', st === HUNT ? 1 : .6, m, 20); m.foot = foot; m.quiet = (m.quiet || 0) - dt; m.say = (m.say ?? Math.random() * 8) - dt;
    if (st === HUNT && m.was !== HUNT && m.quiet <= 0) { m.quiet = 7; m.say = 6; play(ape ? 'gorilla' : 'zombie_see', ape ? .9 : 1, m, 32); } else if (m.say < 0) { m.say = 5 + Math.random() * 9; if (!ape && st !== HUNT) play('zombie', .55, m, 14, .84 + .09 * (m.v % 4)); } m.was = st;
    const d = Math.hypot(m.x - me.x, m.z - me.z); if (st === HUNT && d < 14) close = true; m.b.visible = st === HUNT; m.a.visible = (st === LOOK || st === SEARCH) && d < 16; const mineEye = tgt === me.i || (tgt < 0 && (!mate.on || d < Math.hypot(m.x - mate.x, m.z - mate.z))); if (mineEye && !me.life) { eye = Math.max(eye, st === HUNT ? 1 : Math.min(.75, sus)); if (st === HUNT && tgt === me.i) hot = true; }
    if (st === HUNT && tgt === me.i && me.life === 0 && me.safe <= 0 && d < K.grab + (me.hid >= 0 ? .75 : 0) && !lost()) caught();
  });
  me.eye = eye; me.hot = hot; if (hot || close) me.chase = 3;
  const e = $('#eye'), o = me.life ? 0 : eye; const dark = !me.life && me.hid < 0 && o <= .08 && visible(L, body(me), mate.on ? body(mate) : null) < .05; e.style.opacity = o > .08 ? 1 : dark ? .9 : 0; e.classList.toggle('hot', hot); e.classList.toggle('dark', dark); const h = dark ? 9 : 3 + 15 * o; /* closed eye = hidden in the dark */ $('#lidT').setAttribute('d', `M4 23 Q23 ${23 - (dark ? -h : h)} 42 23`); $('#lidB').setAttribute('d', `M4 23 Q23 ${23 + h} 42 23`); $('#iris').setAttribute('r', 2 + 5 * o); $('#danger').style.opacity = me.life ? .9 : hot ? .75 : 0;
}

function people(dt) {
  const A = rigs[me.c], B = rigs[1 - me.c]; A.g.visible = me.hid < 0; A.g.position.set(me.x, 0, me.z); A.g.rotation.y = me.ry; pose(A, 'p', me.anim, dt, me.sp);
  if (mate.on && mate.buf.length) { const q = between(mate.buf, s => [s.x, s.z, s.ry, s.look]); [mate.x, mate.z, mate.ry, mate.look] = q; mate.sp = mate.buf.at(-1).sp; B.g.visible = !mate.hid; B.g.position.set(mate.x, 0, mate.z); B.g.rotation.y = mate.ry; pose(B, 'p', mate.anim, dt, mate.sp); } else B.g.visible = false;
  for (const [w, r, mineToo] of [[me, A, 1], [mate, B, 0]]) { const f = Math.floor(r.ph / Math.PI); if (f !== w.foot && w.sp > .3 && !w.life && (mineToo || mate.on)) { const fast = w.sp > 3.4; play(S.lv ? 'step_leaf' : 'step', w.low ? .05 : fast ? .5 : .24, mineToo ? null : w, 14, fast ? 1.08 : 1); } w.foot = f; }
  if (mate.on) { if (mate.life !== mate.was) { if (mate.was === 0 && mate.life === 1) play('caught', .7, mate, 45); if (mate.was === 1 && !mate.life) play('revive', .7, mate, 45); mate.was = mate.life; } if (mate.hid !== mate.wasHid) { if (mate.wasHid !== undefined) play('hide', .5, mate, 12); mate.wasHid = mate.hid; } }
  things.forEach((t, i) => { const c = t.carry !== undefined ? S.carry[t.carry] : null, done = t.bit !== undefined && S.mask & 1 << t.bit || t.carry !== undefined && S.mask & 1 << t.carry; t.g.visible = !done && !(t.pad && S.mask !== 7); if (done) return; const by = c ? c[2] : -1; t.g.children[1].visible = by < 0;
    if (by >= 0) { const w = by === me.i ? me : mate, y = w === me ? me.ry : mate.ry; t.g.position.set(w.x + Math.sin(y) * .42, 0, w.z + Math.cos(y) * .42); t.m.position.y = 1.08; t.m.rotation.y = y; } else { if (c) t.g.position.set(c[0], 0, c[1]); t.m.position.y = t.y + (t.y > .2 ? Math.sin(U.uTime.value * 2 + i) * .05 : 0); if (t.y > .2) t.m.rotation.y = view.yaw + Math.PI + Math.sin(U.uTime.value * 1.3 + i) * .6; } });
  [[me, A], [mate, B]].forEach(([w], i) => { const l = torch[i], on = w.torch && (i ? mate.on && !mate.hid && mate.life === 0 : me.hid < 0 && me.life === 0); l.intensity = on ? 46 : 0; if (!on) return; const y = i ? w.look : me.sp > .3 ? me.ry : view.yaw, sx = Math.sin(y), cz = Math.cos(y), hy = w.low ? .95 : 1.35; l.position.set(w.x + sx * .32 + cz * -.16, hy, w.z + cz * .32 + sx * .16); l.target.position.set(w.x + sx * 7, .45, w.z + cz * 7); });
}

const camAt = new THREE.Vector3(), foc = new THREE.Vector3(); let camD = 3;
function camera(dt, snap) {
  const w = me.life === 2 && mate.on && mate.life !== 2 ? mate : me, wide = innerWidth > innerHeight, up = w === me && me.life === 1 ? .7 : w.low ? 1.05 : 1.42, sx = Math.sin(view.yaw), cz = Math.cos(view.yaw), side = wide ? .5 : .28; let max = wide ? 3.1 : 3.5; if (me.hid >= 0) max = .35;
  let bx = w.x, bz = w.z; if (me.hid >= 0 && w === me) { const h = L.hides[me.hid]; bx = h.x + h.dir[0] * .8; bz = h.z + h.dir[1] * .8; } const sd = me.hid >= 0 && w === me ? 0 : side; foc.set(bx - cz * sd, up, bz + sx * sd); if (at(L, foc.x, foc.z) !== FREE && at(L, foc.x, foc.z) !== LOW) foc.set(bx, up, bz);
  const cp = Math.cos(view.pitch); let d = .3; for (; d < max; d += .12) { const c = at(L, foc.x - sx * cp * (d + .25), foc.z - cz * cp * (d + .25)); if (c === SOLID || c === HIDE) break; } camD += (d - camD) * (d < camD ? Math.min(1, dt * 18) : Math.min(1, dt * 4)); if (snap) camD = d;
  camAt.set(foc.x - sx * cp * camD, clamp(foc.y + Math.sin(view.pitch) * camD + .12, .3, S.lv ? (L.zone[Math.floor(w.z) * W + Math.floor(w.x)] === 7 ? 3.3 : 9) : 3.9), foc.z - cz * cp * camD); cam.position.lerp(camAt, snap ? 1 : 1 - Math.exp(-dt * 20)); cam.lookAt(foc.x + sx * 2, foc.y - Math.sin(view.pitch) * 1.2 + .1, foc.z + cz * 2);
}

/* ------------------------------------------------------------------ pins, map, messages */
const pins = [...Array(5)].map((_, i) => { const d = document.createElement('div'); d.className = 'pin' + (i === 4 ? ' mate' : ''); d.append(document.createElement('i'), document.createElement('span')); $('#pins').append(d); return d; }), pv = new THREE.Vector3();
function pin(d, x, y, z, text, edge = 34) {
  pv.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const behind = pv.z > -.1; pv.applyMatrix4(cam.projectionMatrix); let u = pv.x, v = pv.y; if (behind) { u = -u; v = -1; const m = Math.max(Math.abs(u), .001); if (m < 1) u = Math.sign(u) || 1; }
  const w = innerWidth, h = innerHeight, px = clamp((u * .5 + .5) * w, edge, w - edge), py = clamp((-v * .5 + .5) * h, edge > 34 ? 146 : 108, h - (edge > 34 ? 190 : 150)); d.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-50%)`; d.lastChild.textContent = text; d.hidden = false;
}
function hud(dt) {
  if (bigT > 0 && (bigT -= dt) <= 0) $('#big').classList.remove('on'); const T = S.mi < 5 ? targets() : []; for (let i = 0; i < 4; i++) { const p = T[i]; if (!p) { pins[i].hidden = true; continue; } const d = Math.hypot(p[0] - me.x, p[1] - me.z); if (d < 1.6) pins[i].hidden = true; else pin(pins[i], p[0], 1.9, p[1], Math.round(d) + ' m'); }
  if (mate.on && mate.life < 2 && !(me.life === 2)) { const d = Math.hypot(mate.x - me.x, mate.z - me.z), sos = mate.life === 1; pins[4].classList.toggle('sos', sos); pin(pins[4], mate.x, sos ? .9 : 2.15, mate.z, sos ? `Help ${NAME[1 - me.c]}! ${Math.ceil(mate.downT)}` : NAME[1 - me.c] + (d > 6 ? ' ' + Math.round(d) + ' m' : ''), 66); } else pins[4].hidden = true;
  if (me.life === 1) { bigT = .3; $('#big strong').textContent = me.rev ? 'Hold on…' : Math.ceil(me.downT); $('#big span').textContent = me.rev ? NAME[1 - me.c] + ' is helping you' : mate.on ? `You were caught. ${NAME[1 - me.c]} has to reach you.` : 'You were caught.'; $('#big').classList.add('on'); } else if (me.life === 2 && mate.on && mate.life === 0) { bigT = .3; $('#big strong').textContent = ''; $('#big span').textContent = `You come back when ${NAME[1 - me.c]} finishes this task.`; $('#big').classList.add('on'); }
  $('#stam').style.opacity = me.stam < .99 ? 1 : 0; $('#stam i').style.transform = `scaleX(${me.stam})`; $('#stam i').style.background = me.tired ? '#ff4a3a' : ''; const l = lost(), el = $('#lost'); el.hidden = !l; if (l) el.textContent = `${NAME[1 - me.c]} lost connection. The game is paused until they are back.`; miniMap();
}
const lost = () => mate.on && performance.now() - mate.seen > 4000, mapBg = document.createElement('canvas'); let mapT = 0;
function drawMap() { mapBg.width = 256; mapBg.height = 184; const g = mapBg.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0)'; for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) { const c = L.grid[z * W + x]; if (!L.zone[z * W + x]) continue; g.fillStyle = c === FREE ? 'rgba(200,212,240,.34)' : c === HIDE ? '#ff8a2a' : 'rgba(200,212,240,.13)'; g.fillRect(x * 4, z * 4, 4, 4); } }
function miniMap() { const now = performance.now(); if (now - mapT < 90) return; mapT = now; const c = $('#map'), g = c.getContext('2d'); g.clearRect(0, 0, 256, 184); g.drawImage(mapBg, 0, 0); const dot = (x, z, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x * 4, z * 4, r, 0, TAU); g.fill(); }; for (const p of targets()) dot(p[0], p[1], 7, '#ffd23a'); if (mate.on) dot(mate.x, mate.z, 7, mate.life ? '#ff3b30' : '#4fb4ff'); g.save(); g.translate(me.x * 4, me.z * 4); g.rotate(-view.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, 12); g.lineTo(8, -8); g.lineTo(-8, -8); g.fill(); g.restore(); }

/* ------------------------------------------------------------------ the end: sunrise and a kiss */
function startEnding() {
  mode = 'end'; clearThings(); mobs.forEach(m => m.r.g.removeFromParent()); mobs = []; stage?.dispose(); stage = null; $('#hud').hidden = true; torch.forEach(t => t.intensity = 0); if (!rigs.length) rigs = [0, 1].map(c => { const r = figure(CHAR[c]); scene.add(r.g); return r; });
  scene.background = new THREE.Color('#f7a26b'); scene.fog = new THREE.FogExp2('#f7a26b', .006); flatLight(.42, .3, .3); U.uAmb.value.set(.1, .07, .1); hemi.intensity = 1; const sun = new THREE.DirectionalLight('#ffd0a0', 2.6); sun.position.set(-3, 2.2, -5); const key = new THREE.DirectionalLight('#ffe2cc', 1.5); key.position.set(2, 2.5, 5);
  const g = new THREE.Group(), sand = new THREE.Mesh(new THREE.CircleGeometry(60, 40), new THREE.MeshStandardMaterial({ color: '#d9ab7c', roughness: 1 })), sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 90), new THREE.MeshStandardMaterial({ color: '#3f7f95', roughness: .25 })), disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#fff1d0', fog: false, depthWrite: false })); sand.rotation.x = sea.rotation.x = -Math.PI / 2; sea.position.set(0, .03, -52); disc.position.set(-9, 5, -70); disc.scale.setScalar(34); g.add(sun, key, sand, sea, disc); scene.add(g);
  const hs = new THREE.Shape(); hs.moveTo(0, -.5); hs.bezierCurveTo(-.9, .1, -.5, .75, 0, .3); hs.bezierCurveTo(.5, .75, .9, .1, 0, -.5); const hg = new THREE.ShapeGeometry(hs), hm = new THREE.MeshBasicMaterial({ color: '#ff3f62', transparent: true, side: THREE.DoubleSide, fog: false }), hearts = [...Array(16)].map((_, i) => { const h = new THREE.Mesh(hg, hm); h.visible = false; h.userData = { d: i * .32, x: (Math.random() - .5) * 1.1, s: .05 + Math.random() * .07 }; g.add(h); return h; });
  rigs.forEach(r => { r.g.visible = true; }); ending = { t: 0, g, hearts };
}
const ease = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function endFrame(dt) {
  const e = ending, t = e.t += dt, walk = 1 - ease(0, 3.4, t), k = ease(6.2, 7.8, t), [A, N] = rigs, gap = .26 + walk * 1.9 - ease(5, 7.8, t) * .055, hug = ease(3.2, 5, t), moving = walk > .02 && walk < .99;
  A.g.position.set(-gap, 0, 0); A.g.rotation.y = Math.PI / 2; N.g.position.set(gap, 0, 0); N.g.rotation.y = -Math.PI / 2; const smile = Math.max(k, 0), rate = moving ? 13 : 5;
  pose(A, 'p', moving ? WALK : IDLE, dt, moving ? 1.1 : 0, 0, { rate, shut: k > .55 ? 1 : undefined, o: moving ? {} : { spine: [.06 + k * .07], chest: [.03 + k * .1], neck: [.1 + k * .2], head: [.12 + k * .02, 0, k * .2], armL: [-.8 * hug, 0, -.18 * hug], armR: [-.72 * hug, 0, .18 * hug], foreL: [-.75 * hug, 0, -.35 * hug], foreR: [-.85 * hug, 0, .35 * hug] } });
  pose(N, 'p', moving ? WALK : IDLE, dt, moving ? 1.1 : 0, 0, { rate, y: moving ? undefined : k * .02, shut: k > .45 ? 1 : undefined, o: moving ? {} : { spine: [.05 + k * .05], neck: [-.08 - k * .06], head: [-.14 - k * .14, 0, k * .16], armL: [-1.75 * hug, 0, -.12 * hug], armR: [-1.8 * hug, 0, .12 * hug], foreL: [-.55 * hug, 0, -.3 * hug], foreR: [-.5 * hug, 0, .3 * hug] } });
  e.hearts.forEach(h => { const a = (t - 7.6 - h.userData.d) % 5.2; h.visible = t > 7.6 + h.userData.d; h.position.set(h.userData.x + Math.sin(a * 2 + h.userData.d) * .06, 1.55 + a * .28, .12); h.scale.setScalar(h.userData.s * ease(0, .5, a) * (1 - ease(4, 5.2, a))); h.quaternion.copy(cam.quaternion); });
  const c = ease(3, 7, t), o = ease(9.5, 16, t), port = innerWidth < innerHeight ? 1.5 : 1, r = (5.2 - 3.5 * c + 2.4 * o) * port, a = .35 - .35 * c + .3 * o; cam.position.set(Math.sin(a) * r, 1.35 + .2 * c, Math.cos(a) * r); cam.lookAt(0, 1.05 + .47 * c - .2 * o, 0);
  if (t > 11 && !e.said) { e.said = true; $('#hud').hidden = false; $('#task').hidden = $('#map').hidden = $('#stick').hidden = $('#sneak').hidden = $('#light').hidden = $('#stam').hidden = $('#act').hidden = $('#pins').hidden = $('#lost').hidden = true; big('The End', 'Nola & Abada. 10 of 10 stars ★', 1e9); const b = document.createElement('button'); b.className = 'b main'; b.textContent = 'Play again'; b.style.cssText = 'position:absolute;left:50%;bottom:calc(28px + var(--sb));transform:translateX(-50%);pointer-events:auto;width:200px'; b.onclick = () => location.assign(location.pathname); $('#hud').append(b); }
  if (e.said) bigT = 9;
}

/* ------------------------------------------------------------------ loop */
let last = performance.now(), slow = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.08, (now - last) / 1000) || .016; if (now - last < 100) { slow += now - last; if (++frames === 90) { const ms = slow / 90; if (ms > 25 && quality > .5) { quality -= .17; size(); if (quality < .7) torch[0].castShadow = false; } slow = frames = 0; } } last = now; U.uTime.value += dt;
  if (mode === 'menu') lobby(dt); else if (mode === 'end') endFrame(dt); else { if (!lost()) { player(dt); if (isHost) host(dt); } if (mode === 'play') { if (S.lv < 2) monsters(dt); people(dt); stage.update(dt, S, cam.position); if (lampFlick > 0) { lampFlick -= dt; U.uPow.value = lampFlick <= 0 ? 1 : Math.random() < .5 ? .25 : 1.1; } camera(dt); cam.updateMatrixWorld(); hud(dt); } }
  background(dt);
  if (link && now - sentAt > (mode === 'menu' ? 700 : 80)) { sendNow(); sentAt = now; } R.render(scene, cam);
}
function background(dt) {                                      // looping sounds follow what is happening
  const run = mode === 'play' && !lost(); me.chase = Math.max(0, (me.chase || 0) - dt); const chase = run && me.chase > 0 && me.life !== 2; listen(me.x, me.z, view.yaw);
  loop('chase', chase ? .42 : 0, chase ? .25 : .8); loop('heart', !run ? 0 : me.life === 1 ? .85 : me.life ? 0 : me.hot ? .6 : me.eye > .2 ? me.eye * .55 : 0, .2); loop('mall', mode === 'menu' ? .2 : run && !S.lv ? (chase ? .1 : .24) : 0, .8); loop('jungle', run && S.lv === 1 ? (chase ? .16 : .38) : 0, .8); loop('love', mode === 'end' ? .6 : 0, .8);
}
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, unlock, true); document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });
// a hidden phone stops drawing; the partner's game pauses by itself after 4 seconds of silence

/* ------------------------------------------------------------------ menu */
let picks = 0;
function lobby(dt) {
  if (!rigs.length) { rigs = [0, 1].map(c => { const r = figure(CHAR[c]); scene.add(r.g); return r; }); S = { lv: 0, mi: 0, si: 0 }; L = makeLevel(0); stage = buildStage(L); scene.add(stage.g); stage.update(0, { mi: 1, si: 0 }); scene.fog = new THREE.FogExp2('#0a0e1a', .026); scene.background = scene.fog.color; S = null; }
  const wide = innerWidth > innerHeight; [[0, 27.35, .32], [1, 26.3, -.12]].forEach(([c, x, ry]) => { const r = rigs[c]; r.g.visible = true; r.g.position.set(x + (wide ? 5.4 : 5.2), 0, 28.2); r.g.rotation.y = ry; pose(r, 'p', IDLE, dt, 0); }); stage?.update(dt, { mi: 1, si: 0 }, cam.position); torch[0].intensity = 46; torch[1].intensity = 0; torch[0].position.set(31.5, 3.4, 33); torch[0].target.position.set(32, .9, 28);
  const t = U.uTime.value, d = wide ? 3.9 : 4.9; cam.position.set(31.2 + Math.sin(t * .2) * .18, 1.45, 28.2 + d); cam.lookAt(wide ? 30.9 : 32.05, wide ? 1.4 : .78, 28.2);
}
const show = s => { $('#menu').dataset.at = s; document.querySelectorAll('#menu section').forEach(e => e.hidden = e.dataset.s !== s); note(''); }, note = t => { $('#note').textContent = t; };
function startGame() {
  mode = 'play'; $('#menu').hidden = true; $('#hud').hidden = false; stage?.dispose(); stage = null; if (isHost) { const s = me.resume; const lv = s?.lv || 0; me.i = 0; S = newState(makeLevel(lv), lv, s?.mi || 0); } seen = {}; if (!isHost && !S) return; sync(); if (mode === 'play') camera(0, true); navigator.wakeLock?.request('screen').catch(() => { });
}
async function hostRoom(c, resume) { isHost = true; me.c = c; me.resume = resume; show('wait'); $('#code').textContent = '·····'; note('Opening the room…'); code = resume?.code || await newCode(); if (!code) { note('No connection to the game server. Check the internet and try again.'); return; } $('#code').textContent = code; note(''); link?.close(); link = new Link(code, 'h', onMsg); }
function joinRoom(v) { v = cleanCode(v); if (!validCode(v)) { note('That code is not complete. It has 5 letters and numbers.'); return; } isHost = false; code = v; note('Joining…'); link?.close(); link = new Link(v, 'g', onMsg); clearTimeout(joinRoom.t); joinRoom.t = setTimeout(() => { if (mode === 'menu' && !isHost) note('No answer yet. Ask your partner to keep the game open on the room screen.'); }, 7000); }
$('#create').onclick = () => show('pick'); $('#join').onclick = () => { show('enter'); $('#inp').focus(); }; $('#go').onclick = () => joinRoom($('#inp').value); $('#inp').onkeydown = e => { if (e.key === 'Enter') joinRoom($('#inp').value); };
document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => hostRoom(+b.dataset.c)); document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { link?.close(); link = null; mate.on = false; mate.sid = ''; show('home'); });
$('#solo').onclick = () => { solo = true; startGame(); }; $('#share').onclick = async () => { const url = `${location.origin}${location.pathname}?r=${code}`; try { if (navigator.share) await navigator.share({ title: 'Night Mall', text: 'Come play with me', url }); else { await navigator.clipboard.writeText(url); note('Link copied.'); } } catch { note(url); } };
{ const s = saved(), r = cleanCode(new URLSearchParams(location.search).get('r')); if (s) { const b = $('#cont'); b.hidden = false; b.textContent = `Continue: stage ${s.lv + 1}, ${s.mi} of 5 stars`; b.onclick = () => hostRoom(s.c ? 1 : 0, s); $('#create').classList.remove('main'); } if (validCode(r)) { show('enter'); $('#inp').value = r; } }

/* ------------------------------------------------------------------ touch and keys */
const cv = $('#view'), stick = $('#stick'), nub = $('#stick i'), touch = new Map();
cv.addEventListener('pointerdown', e => { if (mode !== 'play') return; cv.setPointerCapture(e.pointerId); const left = e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && ![...touch.values()].some(t => t.left); touch.set(e.pointerId, { left, x: e.clientX, y: e.clientY }); if (left) { stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.style.bottom = 'auto'; } });
cv.addEventListener('pointermove', e => { const t = touch.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; if (t.left) { const d = Math.hypot(dx, dy), k = Math.min(1, 62 / (d || 1)); nub.style.transform = `translate(${dx * k}px,${dy * k}px)`; const m = clamp((d - 6) / 48, 0, 1); input.x = d ? dx / d * m : 0; input.y = d ? -dy / d * m : 0; input.run = d > 78; stick.classList.toggle('run', input.run); } else { view.yaw -= dx * .0062; view.pitch = clamp(view.pitch + dy * .0042, -.18, .95); view.idle = 0; t.x = e.clientX; t.y = e.clientY; } });
const lift = e => { const t = touch.get(e.pointerId); touch.delete(e.pointerId); if (t?.left) { input.x = input.y = 0; input.run = false; nub.style.transform = ''; stick.classList.remove('run'); stick.removeAttribute('style'); } }; cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
const act = $('#act'); act.addEventListener('pointerdown', e => { e.preventDefault(); act.setPointerCapture(e.pointerId); input.held = input.tap = true; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) act.addEventListener(n, () => { input.held = false; });
const sneak = () => { me.low = !me.low; $('#sneak').classList.toggle('on', me.low); $('#sneak').setAttribute('aria-pressed', me.low); }; $('#sneak').addEventListener('pointerdown', e => { e.preventDefault(); sneak(); });
const lamp = () => { me.torch = !me.torch; $('#light').classList.toggle('on', me.torch); $('#light').setAttribute('aria-pressed', me.torch); $('#light').lastElementChild.textContent = me.torch ? 'on' : 'off'; if (!me.torch && !lamp.told) { lamp.told = true; big('Light off', 'They cannot see you in the dark. Stay away from lit places, and do not run.', 3.6); } }; $('#light').addEventListener('pointerdown', e => { e.preventDefault(); lamp(); });
addEventListener('keydown', e => { if (mode !== 'play' || e.repeat) return; input.keys.add(e.code); if (e.code === 'KeyE') input.tap = true; if (e.code === 'KeyC') sneak(); if (e.code === 'KeyF') lamp(); if (e.code === 'Escape') closePad(); }); addEventListener('keyup', e => input.keys.delete(e.code)); addEventListener('blur', () => { input.keys.clear(); input.held = false; });
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'play') navigator.wakeLock?.request('screen').catch(() => { }); });
if (new URLSearchParams(location.search).has('debug')) window.game = { me, mate, view, input, get S() { return S; }, set S(v) { S = v; }, get L() { return L; }, get pack() { return pack; }, get mode() { return mode; }, get mobs() { return mobs; }, get code() { return code; }, sync, emit, R, begin, get ending() { return ending; } };
THREE.DefaultLoadingManager.onLoad = () => { $('#fade').style.opacity = 0; }; preload(); loadArt();
document.fonts.load('700 40px Clash').finally(() => requestAnimationFrame(frame));
