// Rules and monster brains. Runs only on the host phone. No graphics here either.
import { at, DARK, FREE, W, collide, findPath, sees, nearestFree } from './world.js';

/* ------------------------------------------------------------------ mission state (host decides, guest copies) */
const step = (L, s) => L.missions[s.mi]?.steps[s.si];
export const begin = (L, s) => { const st = step(L, s); s.mask = 0; s.carry = st?.t === 'carry' ? st.at.map(p => [p[0], p[1], -1]) : []; s.code = st?.t === 'code' ? pick3(st.keys.length) : []; return s; };
const pick3 = n => { const a = []; while (a.length < 3) { const v = Math.floor(Math.random() * n); if (!a.includes(v)) a.push(v); } return a; };
export const newState = (L, lv, mi = 0) => begin(L, { ep: 1, lv, mi, si: 0, mask: 0, carry: [], code: [] });

function next(L, s) { s.si++; if (s.si >= L.missions[s.mi].steps.length) { s.si = 0; s.mi++; } begin(L, s); }

// ev = [kind, index, extra...]; returns true when it changed something
export function apply(L, s, ev, who) {
  const st = step(L, s), [k, i] = ev; if (!st) return false;
  const all = (1 << st.at.length) - 1, bit = 1 << i;
  if (k === 'take' && st.t === 'carry') { const c = s.carry[i]; if (!c || c[2] !== -1 || s.mask & bit || s.carry.some(q => q[2] === who)) return false; c[2] = who; return true; }
  if (k === 'drop' && st.t === 'carry') { const c = s.carry[i]; if (!c || c[2] !== who) return false; [c[0], c[1]] = nearestFree(L, +ev[2] || c[0], +ev[3] || c[1]); c[2] = -1; return true; }
  if (k === 'put' && st.t === 'carry') { const c = s.carry[i]; if (!c || c[2] !== who) return false; c[2] = -1; s.mask |= bit; if (s.mask === all) next(L, s); return true; }
  if (k === 'code' && st.t === 'code') { if (s.mask !== all || String(ev[1]) !== s.code.join()) return false; next(L, s); return true; }
  if (k === 'got' && ['items', 'use', 'code'].includes(st.t) && bit <= all && !(s.mask & bit)) { s.mask |= bit; if (s.mask === all && st.t !== 'code') next(L, s); return true; }
  return false;
}
export function exitCheck(L, s, players) {
  const st = step(L, s); if (st?.t !== 'exit') return false; const up = players.filter(p => p && p.life !== 2);
  if (up.length && up.every(p => p.life === 0 && Math.hypot(p.x - st.at[0][0], p.z - st.at[0][1]) < st.r)) { next(L, s); return true; } return false;
}
export const restart = (L, s) => { s.ep++; s.si = 0; return begin(L, s); };

/* ------------------------------------------------------------------ monsters */
export const KIND = {
  zombie: { walk: 1.05, run: 3.75, view: 11, cone: .42, grab: .85, r: .32, react: 1 },
  gorilla: { walk: 1.25, run: 5.3, view: 13, cone: .5, grab: 1.25, r: .46, react: 1.25, charge: 2.6, rest: 2.2 } };
export const PATROL = 0, LOOK = 1, HUNT = 2, SEARCH = 3, REST = 4;
const turn = (a, b, m) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + Math.max(-m, Math.min(m, d)); };

// how visible a player is: 1 in the light, 0 in the dark. Your own lamp gives you away, and so does the partner's lamp shining on you
export function visible(L, p, other) {
  if (p.torch) return 1;
  if (other?.torch && other.life === 0 && !other.hid) { const dx = p.x - other.x, dz = p.z - other.z, d = Math.hypot(dx, dz); if (d < 9 && (dx * Math.sin(other.look) + dz * Math.cos(other.look)) / (d || 1) > .87 && sees(L, other.x, other.z, p.x, p.z, false)) return 1; }
  return Math.max(0, Math.min(1, ((L.lit?.[Math.floor(p.z) * W + Math.floor(p.x)] ?? 1) - DARK(L)) / .25));
}
// a hunter that lost sight of you looks like a searcher, so nobody seems to be watched through a wall
export const mood = m => m.st === HUNT && m.seen > .5 ? SEARCH : m.st;

export class Pack {
  constructor(L) { this.L = L; this.K = KIND[L.kind]; this.list = []; }
  fill(n, avoid) {                                              // more monsters every mission, never next to the players
    n = Math.min(n, this.L.mobs.length);
    while (this.list.length < n) { const route = this.L.mobs[this.list.length]; let b = 0, bd = -1; route.forEach((p, i) => { const d = Math.min(...avoid.map(a => Math.hypot(p[0] + .5 - a[0], p[1] + .5 - a[1]))); if (d > bd) { bd = d; b = i; } });
      this.list.push({ x: route[b][0] + .5, z: route[b][1] + .5, ry: 0, st: PATROL, sus: 0, tgt: -1, route, ri: b, path: null, wait: 0, seen: 9, calm: 0, burst: 0, tx: 0, tz: 0, left: 0, repath: 0 }); }
  }
  reset(n, avoid) { this.list = []; this.fill(n, avoid); }
  goto(m, x, z) { m.tx = x; m.tz = z; m.path = findPath(this.L, m.x, m.z, x, z); m.repath = .4; }
  lure(x, z) { for (const m of this.list) { m.st = LOOK; m.sus = .6; m.tgt = -1; m.left = 24; this.goto(m, x + Math.random() * 3 - 1.5, z + Math.random() * 1.6 - .8); } }

  step(dt, P) {
    const { L, K } = this, vis = P.map((p, i) => p ? visible(L, p, P[1 - i]) : 0);
    for (const m of this.list) {
      m.calm = Math.max(0, m.calm - dt); m.repath -= dt; m.wait = Math.max(0, m.wait - dt); m.seen += dt;
      // eyes
      let best = -1, bd = 99;
      P.forEach((p, i) => { if (!p || p.life !== 0 || p.hid) return; const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz), range = Math.max(m.st === HUNT ? 2.2 : 1.3, K.view * (p.low ? .58 : 1) * (m.st === HUNT ? 1.25 : 1) * vis[i]); // in the dark they have to bump into you
        if (d > range || d > bd) return; const facing = (dx * Math.sin(m.ry) + dz * Math.cos(m.ry)) / (d || 1);
        if (facing < K.cone && d > (p.low ? .9 : 1.7)) return; if (!sees(L, m.x, m.z, p.x, p.z, p.low)) return; best = i; bd = d; });
      if (best >= 0 && !m.calm) { m.sus = Math.min(1, m.sus + dt * K.react * (.55 + 3.4 * Math.max(0, 1 - bd / K.view) ** 1.6)); if (m.st === HUNT || m.sus >= 1) { if (m.st !== HUNT) { m.burst = K.charge || 0; } if (m.st !== REST) m.st = HUNT; m.tgt = best; m.seen = 0; m.tx = P[best].x; m.tz = P[best].z; m.sus = 1; } else if (m.sus > .45 && m.st !== HUNT) { m.st = LOOK; m.left = 4; if (m.repath <= 0) this.goto(m, P[best].x, P[best].z); } }
      else if (m.st !== HUNT) m.sus = Math.max(0, m.sus - dt * .2);
      // ears
      if (m.st !== HUNT && m.st !== REST && !m.calm) P.forEach(p => { if (p && p.life === 0 && p.noise > 0 && m.repath <= 0 && Math.hypot(p.x - m.x, p.z - m.z) < p.noise * (p.noise > 8 || sees(L, m.x, m.z, p.x, p.z, false) ? 1 : .35)) { // walls swallow footsteps, not alarms and engines
        m.st = LOOK; m.left = 5; m.sus = Math.max(m.sus, .4); this.goto(m, p.x, p.z); } });

      let speed = K.walk;
      if (m.st === HUNT) {
        const p = P[m.tgt]; speed = K.run;
        if (!p || p.life !== 0) { this.release(m); }
        else {
          // it saw you climb in: hiding does not help
          if (p.hid && !m.wasHid) m.knows = m.seen < .8 && Math.hypot(p.x - m.x, p.z - m.z) < 6; m.wasHid = p.hid;
          if (p.hid && m.knows) { m.seen = 0; m.tx = p.x; m.tz = p.z; }
          if (K.charge) { m.burst -= dt; if (m.burst <= 0) { m.st = REST; m.wait = K.rest; } }
          if (m.seen > 1.6 || (p.hid && !m.knows)) { m.st = SEARCH; m.left = 7; m.tgt = -1; m.sus = .7; this.goto(m, m.tx, m.tz); }
          else if (m.repath <= 0) this.goto(m, m.tx, m.tz);
        }
      } else if (m.st === REST) { speed = 0; if (m.wait <= 0) { m.st = m.seen < 3 ? HUNT : SEARCH; m.burst = K.charge; m.left = 6; if (m.st === SEARCH) m.tgt = -1; } }
      else if (m.st === LOOK || m.st === SEARCH) {
        speed = K.walk * 1.45; m.left -= dt; if (m.left <= 0) { m.st = PATROL; m.path = null; }
        else if (!m.path?.length && m.wait <= 0) { m.wait = 1.1; const a = Math.random() * 6.28, r = 1.5 + Math.random() * 3, q = nearestFree(L, m.tx + Math.sin(a) * r, m.tz + Math.cos(a) * r); m.path = findPath(L, m.x, m.z, q[0], q[1]); }
      } else if (!m.path?.length && m.wait <= 0) { m.ri = (m.ri + 1) % m.route.length; this.goto(m, m.route[m.ri][0] + .5, m.route[m.ri][1] + .5); m.wait = .8 + Math.random() * 1.6; }

      // legs
      if (speed && m.path?.length && (m.wait <= 0 || m.st === HUNT || m.repath > 0)) {
        const [tx, tz] = m.path[0], dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
        if (d < .25) m.path.shift(); else { m.ry = turn(m.ry, Math.atan2(dx, dz), dt * (m.st === HUNT ? 9 : 4)); const s = Math.min(d, speed * dt * Math.max(.25, Math.cos(m.ry - Math.atan2(dx, dz)))); m.x += dx / d * s; m.z += dz / d * s; }
      } else if (m.st !== HUNT && m.st !== REST) m.ry += Math.sin(m.left * 1.7 + m.ri * 2 + performance.now() / 900) * dt * .7; // look around
    }
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) { const a = this.list[i], b = this.list[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), o = K.r * 2.3 - d; if (o > 0 && d > .001) { a.x -= dx / d * o / 2; a.z -= dz / d * o / 2; b.x += dx / d * o / 2; b.z += dz / d * o / 2; } }
    for (const m of this.list) collide(L, m, K.r);
  }
  release(m) {                                                  // caught someone: wander off so the partner gets a chance
    let far = 0, fd = -1; m.route.forEach((p, i) => { const d = Math.hypot(p[0] - m.x, p[1] - m.z); if (d > fd) { fd = d; far = i; } });
    m.st = PATROL; m.sus = 0; m.tgt = -1; m.calm = 5; m.ri = far; m.wait = 0; this.goto(m, m.route[far][0] + .5, m.route[far][1] + .5);
  }
  pack() { return this.list.map(m => [Math.round(m.x * 100), Math.round(m.z * 100), Math.round(m.ry * 100), mood(m), Math.round(m.sus * 10), m.tgt]); }
}
export const free = (L, x, z) => at(L, x, z) === FREE;
