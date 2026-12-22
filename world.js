// Maps, missions, collision, sight and pathfinding. No graphics here, so test.mjs can check it in Node.
export const W = 64, H = 46;                                   // cells, 1 cell = 1 metre
export const FREE = 0, SOLID = 1, LOW = 2, GLASS = 3, HIDE = 4; // LOW hides you only when sneaking; GLASS is a shop window (they do not see through it) or water (they do)

export const hash = (x, z = 0) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

function base(id, name) {
  const L = { id, name, grid: new Uint8Array(W * H).fill(SOLID), zone: new Uint8Array(W * H), occ: new Uint8Array(W * H), props: [], doors: [], hides: [], lights: [], signs: [], gates: [], mobs: [], missions: [] };
  const each = (x, z, w, d, f) => { for (let j = z; j < z + d; j++) for (let i = x; i < x + w; i++) f(j * W + i, i, j); };
  L.carve = (x0, z0, x1, z1, zone, type = FREE) => each(x0, z0, x1 - x0 + 1, z1 - z0 + 1, k => { L.grid[k] = type; L.zone[k] = zone; });
  L.put = (k, x, z, w = 1, d = 1, type = SOLID, o = {}) => { each(x, z, w, d, c => { L.grid[c] = type; L.occ[c] = 1; }); L.props.push({ k, x, z, w, d, ...o }); };
  L.hide = (k, x, z, dir) => { L.grid[z * W + x] = HIDE; L.occ[z * W + x] = 1; L.hides.push({ k, x: x + .5, z: z + .5, dir: DIR[dir] }); L.props.push({ k, x, z, w: 1, d: 1, dir: DIR[dir] }); };
  L.light = (x, z, r, color, i = 1, always = false) => L.lights.push({ x, z, r, color, i, always });
  L.sign = (text, x, y, z, dir, w, color) => L.signs.push({ text, x, y, z, dir: DIR[dir], w, color });
  return L;
}

/* ------------------------------------------------------------------ Stage 1: Viaport */
function mall() {
  const L = base(0, 'Viaport Mall'), { carve, put, hide, light, sign } = L;
  // zones: 1 corridor, 2 service, 3 fashion, 4 toys, 5 tech, 6 cinema, 7 books, 8 power, 9 pharmacy, 10 food, 11 sneakers, 12 security, 13 atrium
  carve(2, 20, 61, 25, 1); carve(29, 2, 34, 43, 1); carve(22, 16, 41, 29, 13);
  carve(2, 2, 61, 3, 2); carve(2, 42, 61, 43, 2); carve(29, 2, 34, 3, 1); carve(29, 42, 34, 43, 1);
  carve(2, 6, 13, 18, 3); carve(3, 19, 12, 19, 3, GLASS); carve(7, 19, 8, 19, 3); carve(10, 4, 11, 5, 2);
  carve(16, 6, 27, 14, 4); carve(28, 7, 28, 13, 4, GLASS); carve(28, 10, 28, 11, 4); carve(17, 4, 18, 5, 2); carve(18, 15, 19, 15, 1);
  carve(36, 6, 47, 14, 5); carve(35, 7, 35, 13, 5, GLASS); carve(35, 10, 35, 11, 5); carve(38, 4, 39, 5, 2); carve(44, 15, 45, 15, 1);
  carve(50, 6, 61, 18, 6); carve(55, 19, 56, 19, 6); carve(50, 4, 51, 5, 2);
  for (const [x0, z0] of [[16, 16], [43, 16], [16, 26], [43, 26]]) carve(x0, z0, x0 + 4, z0 + 3, 1);
  carve(2, 27, 13, 34, 7); carve(3, 26, 12, 26, 7, GLASS); carve(7, 26, 8, 26, 7); carve(10, 35, 11, 35, 8);
  carve(2, 36, 13, 40, 8); carve(4, 41, 5, 41, 2);
  carve(16, 31, 27, 40, 9); carve(28, 32, 28, 39, 9, GLASS); carve(28, 35, 28, 36, 9); carve(18, 30, 19, 30, 1); carve(22, 41, 23, 41, 2);
  carve(35, 31, 47, 40, 10); carve(37, 30, 40, 30, 10); carve(44, 30, 45, 30, 1); carve(40, 41, 41, 41, 2);
  carve(50, 27, 61, 34, 11); carve(51, 26, 60, 26, 11, GLASS); carve(55, 26, 56, 26, 11);
  carve(50, 36, 61, 40, 12);
  for (const z of [31, 34, 37, 40]) put('pillar', 35, z);
  L.doors = [[7, 19, 2, 1], [28, 10, 1, 2], [35, 10, 1, 2], [55, 19, 2, 1], [7, 26, 2, 1], [28, 35, 1, 2], [55, 26, 2, 1], [10, 4, 2, 2], [17, 4, 2, 2], [38, 4, 2, 2], [50, 4, 2, 2], [18, 15, 2, 1], [44, 15, 2, 1], [18, 30, 2, 1], [44, 30, 2, 1], [37, 30, 4, 1], [10, 35, 2, 1], [4, 41, 2, 1], [22, 41, 2, 1], [40, 41, 2, 1], [54, 41, 2, 1]];

  // atrium and corridors
  put('fountain', 30, 21, 4, 4, LOW);
  for (const [x, z] of [[25, 20], [38, 20], [25, 25]]) put('pillar', x, z);
  put('vends', 25, 17, 2, 2); put('escalator', 33, 25, 6, 2); put('bench', 36, 29, 2, 1, LOW);
  put('palm', 23, 26, 2, 2, LOW); put('palm', 39, 18, 2, 2, LOW);
  put('palm', 31, 9, 2, 2, LOW); put('palm', 31, 33, 2, 2, LOW);
  put('planter', 8, 22, 2, 1, LOW); put('planter', 14, 23, 2, 1, LOW); put('planter', 48, 22, 2, 1, LOW); put('planter', 54, 23, 2, 1, LOW);
  put('bench', 4, 25, 2, 1, LOW); put('bench', 51, 20, 2, 1, LOW); put('bench', 29, 7, 1, 2, LOW); put('bench', 34, 38, 1, 2, LOW);
  put('vend', 20, 16, 1, 1, SOLID, { dir: [0, 1] }); put('vend', 43, 16, 1, 1, SOLID, { dir: [0, 1] }); put('vend', 20, 29, 1, 1, SOLID, { dir: [0, -1] });
  hide('booth', 16, 17, 'e'); hide('booth', 47, 17, 'w'); hide('booth', 16, 28, 'e'); hide('booth', 47, 28, 'w');
  hide('booth', 22, 28, 'e'); hide('booth', 41, 17, 'w'); hide('bin', 29, 14, 'e'); hide('bin', 34, 30, 'w');
  hide('bin', 20, 2, 's'); hide('bin', 42, 2, 's'); hide('bin', 16, 43, 'n'); hide('bin', 45, 43, 'n');
  // fashion
  put('rail', 4, 8, 1, 3, LOW); put('rail', 7, 8, 1, 3, LOW); put('rail', 10, 8, 1, 3, LOW); put('rail', 4, 13, 3, 1, LOW); put('rail', 10, 13, 1, 3, LOW);
  put('dummy', 3, 18); put('dummy', 11, 18); put('dummy', 12, 18);
  hide('rack', 13, 11, 'w'); hide('rack', 2, 12, 'e');
  // toys
  put('shelf', 18, 8, 4, 1, SOLID, { p: 'toy' }); put('shelf', 18, 11, 4, 1, SOLID, { p: 'toy' }); put('shelf', 24, 7, 1, 2, SOLID, { p: 'toy' }); put('teddy', 16, 6, 2, 2);
  hide('box', 27, 6, 's'); hide('box', 16, 13, 'e');
  // tech
  for (const [x, z] of [[38, 8], [42, 8], [38, 12], [42, 12]]) put('desk', x, z, 2, 1, LOW);
  put('tvwall', 47, 9, 1, 4, SOLID); hide('box', 47, 6, 'w'); hide('box', 36, 14, 'e');
  // cinema
  put('screen', 52, 6, 8, 1); for (const z of [10, 12, 14]) put('seats', 53, z, 6, 1, LOW);
  put('projector', 59, 17, 1, 1, SOLID); hide('locker', 50, 16, 'e'); hide('locker', 61, 9, 'w');
  // books and power room
  for (const x of [4, 7, 10]) put('shelf', x, 29, 1, 4, SOLID, { p: 'book' });
  hide('locker', 13, 29, 'w'); hide('locker', 2, 34, 'e');
  put('gen', 6, 37, 3, 2); put('fusebox', 2, 38, 1, 1, SOLID, { dir: [1, 0] }); hide('locker', 13, 39, 'w');
  // pharmacy
  put('shelf', 19, 33, 1, 4, SOLID, { p: 'med' }); put('shelf', 22, 33, 1, 4, SOLID, { p: 'med' }); put('counter', 24, 38, 3, 1, LOW);
  hide('locker', 16, 36, 'e'); hide('locker', 27, 31, 'w');
  // food court
  for (const [x, z] of [[38, 33], [41, 33], [44, 33], [38, 36], [41, 36], [44, 36]]) put('table', x, z, 1, 1, LOW);
  put('stall', 36, 40, 3, 1, LOW, { c: '#ff4d3d' }); put('stall', 43, 40, 4, 1, LOW, { c: '#ffc21a' }); hide('bin', 47, 32, 'w'); hide('bin', 47, 38, 'w');
  // sneakers and security
  put('shelf', 52, 30, 3, 1, SOLID, { p: 'shoe' }); put('shelf', 57, 30, 3, 1, SOLID, { p: 'shoe' }); put('bench', 55, 32, 2, 1, LOW);
  hide('box', 61, 33, 'w'); hide('box', 50, 28, 'e');
  put('monitors', 51, 36, 6, 1, LOW); hide('locker', 61, 37, 'w');
  put('lever', 29, 43, 1, 1, SOLID, { dir: [0, -1] }); put('motor', 34, 43, 1, 1, SOLID, { dir: [0, -1] });
  L.props.push({ k: 'keypad', x: 56, z: 41, w: 1, d: 1, dir: [0, 1] });
  L.gates.push({ k: 'door', x: 54, z: 41, w: 2, d: 1, at: [1, 1] }, { k: 'shutter', x: 30, z: 44, w: 4, d: 1, at: [4, 1] });

  // light pools: always = works before the power is back
  const warm = '#ffb469', cool = '#8fb8ff';
  for (const [x, z] of [[6, 23], [13, 21], [20, 23], [43, 23], [50, 24], [58, 22]]) light(x, z, 7, warm, .75);
  light(32, 23, 13, '#7ea6ff', .85, true);                      // moon through the skylight
  for (const z of [6, 13, 33, 40]) light(32, z, 7, warm, .7);
  light(7.5, 20.6, 6, '#ff4fa3', 1, true); light(8, 12, 8, '#ff9bd0', .6);
  light(29.4, 10.5, 6, '#ffd21a', .95, true); light(22, 10, 8, '#ffe08a', .55);
  light(34.6, 10.5, 6, '#1ad1ff', .95, true); light(41.5, 10.5, 8, '#8fe6ff', .6);
  light(56, 20.6, 6, '#ff3b30', 1, true); light(56, 8.5, 8, '#b9c6ff', .8, true);
  light(7.5, 25.4, 6, '#ff9a3d', .9, true); light(8, 31, 7, '#ffcf96', .55);
  light(7, 38.5, 7, '#ff5a2a', .7, true);
  light(29.4, 35.5, 7, '#2bff88', 1, true); light(21, 36, 9, '#c9ffe2', .65);
  light(41, 32, 7, '#ffb02e', .85, true); light(42, 38.8, 7, '#ff7a45', .8);
  light(56, 25.4, 6, '#9a5bff', 1, true); light(56, 30, 8, '#cbb0ff', .6);
  light(54, 37.5, 7, '#4da3ff', .8, true); light(55, 42.6, 5, '#ff3b30', .8, true);
  for (const x of [5, 14, 24, 40, 52, 60]) { light(x, 2.6, 5, cool, .5); light(x, 43, 5, cool, .5); }
  light(14, 2.8, 4, '#ff3b30', .5, true); light(48, 2.8, 4, '#ff3b30', .5, true); light(20, 43, 4, '#ff3b30', .5, true);
  light(32, 42.6, 6, '#3dff7a', .9, true);
  for (const [x, z] of [[18, 18], [45, 18], [18, 28], [45, 28]]) light(x, z, 4, cool, .55, true);

  sign('FASHION', 7.5, 3.35, 20, 's', 5, '#ff4fa3'); sign('TOYS', 29, 3.35, 10.5, 'e', 3.4, '#ffd21a'); sign('TECH', 35, 3.35, 10.5, 'w', 3.4, '#1ad1ff');
  sign('CINEMA', 55.5, 3.35, 20, 's', 5, '#ff3b30'); sign('BOOKS', 7.5, 3.35, 26, 'n', 4, '#ff9a3d'); sign('PHARMACY', 29, 3.35, 35.5, 'e', 5, '#2bff88');
  sign('FOOD COURT', 38.5, 3.35, 30, 'n', 4.6, '#ffb02e'); sign('SNEAKERS', 55.5, 3.35, 26, 'n', 5, '#9a5bff'); sign('SECURITY', 54.5, 3.1, 42, 's', 2.8, '#4da3ff');
  sign('POWER', 4.5, 3.1, 42, 's', 2.2, '#ff5a2a'); sign('EXIT', 32, 3.5, 43.9, 'n', 2.6, '#3dff7a'); sign('VIAPORT', 32, 6.6, 16.1, 's', 10, '#ff7a1a');

  L.spawn = [[55.5, 8.5], [57.5, 8.5]];
  L.missions = [
    { title: 'Lights On', cp: [56.5, 8.5], steps: [
      { t: 'items', what: 'fuse', text: 'Find the fuses', at: [[22.5, 9.9], [40.5, 10.5], [8.8, 30.5]] },
      { t: 'use', text: 'Fit the fuses in the power room', verb: 'Fit fuses', secs: 3, noise: 8, at: [[3.6, 38.5]] }] },
    { title: 'Secret Code', cp: [8.5, 39.8], steps: [
      { t: 'code', text: 'Find the 3 code notes, then open the security door', at: [[6.5, 16.5], [20.5, 38.5], [59.5, 28.6]], pad: [56.5, 42.5], keys: '123456789' }] },
    { title: 'Heavy Battery', cp: [50.5, 42.9], steps: [
      { t: 'carry', what: 'battery', text: 'Carry the battery to the exit gate motor', at: [[59.2, 38.5]], to: [34.4, 42.3] }] },
    { title: 'Movie Night', cp: [32, 40.5], steps: [
      { t: 'items', what: 'reel', text: 'Find the film reels', at: [[46.2, 34.8], [12.3, 7.5]] },
      { t: 'use', text: 'Start the film in the cinema to lure the zombies', verb: 'Start film', secs: 4, noise: 0, lure: [56, 8.5], at: [[59.5, 16.4]] }] },
    { title: 'Escape', cp: [57, 16], steps: [
      { t: 'use', text: 'Hold the lever to open the exit gate', verb: 'Open gate', secs: 8, noise: 16, at: [[29.5, 42.4]] },
      { t: 'exit', text: 'Run to the exit together', at: [[32, 43.6]], r: 2.3 }] }];
  L.kind = 'zombie'; L.mobBase = 4;
  L.mobs = [
    [[24, 24], [28, 28], [35, 28], [36, 18], [28, 18]], [[5, 21], [12, 24], [20, 21], [26, 23]], [[32, 37], [30, 42], [10, 43], [30, 42], [52, 43]], [[44, 24], [52, 24], [60, 21], [46, 21]],
    [[31, 12], [30, 3], [14, 3], [30, 3], [48, 3]], [[42, 38], [42, 34], [56, 29], [58, 24]], [[8, 16], [19, 17], [24, 13], [40, 10], [45, 17]], [[21, 32], [25, 35], [12, 33], [12, 36], [5, 43]]];
  return L;
}

/* ------------------------------------------------------------------ Stage 2: the jungle */
function jungle() {
  const L = base(1, 'The Jungle'), { carve, put, hide, light } = L;
  // zones: 1 path, 2 grass, 3 stone, 4 sand, 5 water, 6 bridge, 7 temple floor
  const cell = (x, z, zone, type = FREE) => { if (x > 0 && z > 0 && x < W - 1 && z < H - 1) { L.grid[z * W + x] = type; L.zone[z * W + x] = zone; } };
  const blob = (cx, cz, r, zone, type) => { for (let z = Math.floor(cz - r - 1); z <= cz + r + 1; z++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) if (Math.hypot(x + .5 - cx, z + .5 - cz) < r + (hash(x, z) - .5) * .9) cell(x, z, zone, type); };
  const trail = (x0, z0, x1, z1, amp = 1.6) => { const n = Math.hypot(x1 - x0, z1 - z0), ux = (z1 - z0) / n, uz = -(x1 - x0) / n;
    for (let i = 0; i <= n * 3; i++) { const u = i / (n * 3), o = Math.sin(u * Math.PI * 2) * amp; const cx = x0 + (x1 - x0) * u + ux * o, cz = z0 + (z1 - z0) * u + uz * o;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const x = Math.floor(cx + a), z = Math.floor(cz + b), k = z * W + x; if (L.zone[k] === 5) cell(x, z, 6); else if (L.grid[k] === SOLID) cell(x, z, 1); } } };
  for (let z = 1; z < H - 1; z++) { const c = 45 + 2 * Math.sin(z / 6); for (let x = Math.floor(c - 1.5); x <= c + 1.5; x++) cell(x, z, 5, GLASS); }
  carve(56, 13, 60, 33, 4); carve(61, 1, 62, 44, 5, GLASS); carve(59, 22, 61, 23, 6);
  blob(6, 23, 4.3, 2); blob(31, 23, 6.5, 2); blob(17, 9, 6.3, 3); blob(17, 37, 6.3, 2); blob(34.5, 13, 3.6, 3); blob(33, 38, 6.3, 2); blob(33, 38, 3, 5, GLASS); blob(53, 9, 5.2, 2); blob(53, 37, 5.2, 2);
  trail(6, 23, 17, 9); trail(6, 23, 17, 37); trail(6, 23, 31, 23); trail(17, 9, 34, 13); trail(34, 13, 31, 23, .8); trail(31, 23, 33, 33, .6); trail(17, 37, 28, 38, 1);
  trail(34, 13, 53, 9, 1); trail(38, 38, 53, 37, 1); trail(31, 23, 58, 23, 2); trail(53, 9, 58, 16, .5); trail(53, 37, 58, 30, .5);
  // temple
  carve(29, 1, 40, 10, 7, SOLID); carve(31, 3, 38, 8, 7); carve(34, 9, 35, 10, 7);
  L.gates.push({ k: 'stone', x: 34, z: 9, w: 2, d: 1, at: [1, 1] }); L.props.push({ k: 'keypad', x: 36, z: 10, w: 1, d: 1, dir: [0, 1] });
  put('idol', 34, 3, 2, 1); put('column', 32, 5); put('column', 37, 5); hide('urn', 31, 8, 'e'); hide('urn', 38, 8, 'w');
  put('column', 32, 12); put('column', 37, 12);
  // clearings
  put('rock', 28, 20, 2, 2); put('rock', 34, 25, 2, 1); put('log', 29, 26, 3, 1, LOW); put('log', 33, 20, 2, 1, LOW); put('nest', 31, 22, 2, 2, LOW);
  for (const [x, z] of [[14, 6], [20, 6], [13, 11], [21, 11]]) put('column', x, z);
  put('statue', 17, 7, 1, 1); put('ruin', 15, 9, 2, 1, LOW); put('ruin', 18, 11, 2, 1, LOW);
  put('tent', 13, 34, 2, 2, SOLID, { c: '#ff7a1a' }); put('tent', 19, 34, 2, 2, SOLID, { c: '#2aa7a0' }); put('campfire', 17, 37, 1, 1, LOW); put('crate', 14, 40, 2, 1, LOW);
  put('tower', 53, 7, 2, 2); put('crate', 56, 9, 1, 1, LOW);
  for (const [x, z] of [[51, 35], [55, 36], [52, 39]]) put('bamboo', x, z);
  put('palmtree', 58, 17); put('palmtree', 57, 27); put('rock', 58, 31, 2, 1, LOW); put('log', 57, 20, 1, 2, LOW);
  L.props.push({ k: 'boat', x: 62, z: 21, w: 2, d: 4 });
  // bushes: turn the nearest tree cell next to open ground into a hiding place
  const near = (cx, cz) => { let best = null, bd = 99;
    for (let z = 2; z < H - 2; z++) for (let x = 2; x < W - 2; x++) if (L.grid[z * W + x] === SOLID && L.zone[z * W + x] === 0) for (const d in DIR) { const k = (z + DIR[d][1]) * W + x + DIR[d][0], q = Math.hypot(x + .5 - cx, z + .5 - cz); if (L.grid[k] === FREE && L.zone[k] !== 6 && q < bd) { bd = q; best = [x, z, d]; } }
    hide('bush', ...best); };
  for (const p of [[5, 18], [8, 28], [11, 15], [11, 31], [18, 21], [18, 25], [25, 20], [37, 21], [37, 28], [27, 28], [12, 6], [23, 9], [16, 16], [11, 38], [22, 34], [20, 44], [28, 10], [38, 15], [26, 35], [39, 41], [34, 45], [41, 24], [50, 13], [58, 7], [49, 7], [48, 39], [55, 43], [58, 35], [51, 24], [50, 21], [31, 31], [42, 10], [42, 37]]) near(...p);

  light(32, 23, 11, '#7fb8d8', .75, true); light(6, 23, 7, '#8fc4e6', .8, true); light(17, 9, 9, '#7fc8c0', .7, true); light(34.5, 13, 6, '#6fffd0', .8, true);
  light(17.5, 37.5, 9, '#ffa458', .95, true); light(33, 38, 9, '#5fc8ff', .8, true); light(53, 9, 8, '#8fc4e6', .75, true); light(53, 37, 8, '#a6e08a', .6, true);
  light(58.5, 22, 13, '#a9c6ff', .9, true); light(45, 23, 9, '#5f9ed0', .5, true); light(45, 11, 7, '#5f9ed0', .5, true); light(45, 37, 7, '#5f9ed0', .5, true);
  light(34.5, 5.5, 7, '#ffcf5a', 1.1, true); light(54, 8, 4, '#ff3b30', .8, true);
  for (const [x, z, c] of [[11, 16, '#3fe0ea'], [12, 30, '#58d0ff'], [19, 23, '#3fe0ea'], [25, 11, '#58d0ff'], [32, 30, '#3fe0ea'], [24, 38, '#58d0ff'], [41, 12, '#3fe0ea'], [42, 37, '#58d0ff'], [51, 23, '#3fe0ea'], [50, 41, '#58d0ff']]) light(x, z, 4.5, c, .75, true);

  L.spawn = [[5.5, 22.5], [5.5, 24.5]];
  L.missions = [
    { title: 'Torn Map', cp: [5.5, 23.5], steps: [{ t: 'items', what: 'map', text: 'Find the torn map pieces', at: [[17.5, 13.4], [18.5, 40.6], [51.5, 8.6]] }] },
    { title: 'Temple Lock', cp: [34.5, 14.5], steps: [
      { t: 'code', text: 'Find the 3 carved stones, then open the temple', at: [[27.4, 24.5], [36.4, 42.2], [55.5, 38.6]], pad: [36.5, 11.4], keys: '☀☾★♥♦♣♠▲●', stone: true },
      { t: 'items', what: 'key', text: 'Take the boat key from the temple', at: [[36.5, 4.5]] }] },
    { title: 'Fuel Run', cp: [32, 17], steps: [{ t: 'carry', what: 'fuel', text: 'Carry the fuel cans to the boat', at: [[15.5, 39.2], [55.4, 10.6]], to: [59.6, 22.6] }] },
    { title: 'Signal Fires', cp: [58.5, 26], steps: [{ t: 'use', text: 'Light the signal fires', verb: 'Light fire', secs: 3, noise: 12, fire: true, at: [[17.5, 14.2], [30.2, 42.4], [58.5, 29.4]] }] },
    { title: 'Sail Away', cp: [57.5, 28], steps: [
      { t: 'use', text: 'Start the boat engine', verb: 'Start engine', secs: 8, noise: 18, at: [[60.6, 22.6]] },
      { t: 'exit', text: 'Get on the boat together', at: [[60.6, 23]], r: 2.2 }] }];
  L.kind = 'gorilla'; L.mobBase = 3;
  L.mobs = [
    [[31, 20], [34, 15], [24, 12], [17, 13], [24, 23]], [[27, 23], [31, 31], [28, 39], [22, 37], [17, 40]], [[58, 25], [53, 12], [50, 10], [58, 19]],
    [[12, 23], [22, 23], [11, 30], [16, 32], [10, 19]], [[53, 36], [50, 38], [38, 37], [37, 40], [58, 30]]];
  // the clearings have ragged edges, so pull every point onto open ground
  const snap = p => nearestFree(L, p[0] % 1 ? p[0] : p[0] + .5, p[1] % 1 ? p[1] : p[1] + .5);
  L.mobs = L.mobs.map(r => r.map(p => snap(p).map(Math.floor))); for (const m of L.missions) { m.cp = snap(m.cp); if (m.steps[0].t !== 'code' && !L.gates.some(g => m === L.missions[g.at[0]])) for (const st of m.steps) st.at = st.at.map(snap); }
  L.missions[1].steps[0].at = L.missions[1].steps[0].at.map(snap);
  return L;
}

export const LEVELS = [mall, jungle];
export const makeLevel = id => { const L = LEVELS[id](); L.gateCells = L.gates.map(g => { const c = []; for (let z = g.z; z < g.z + g.d; z++) for (let x = g.x; x < g.x + g.w; x++) { const k = z * W + x; c.push(k); L.zone[k] ||= id ? 7 : 2; L.occ[k] = 2; } return c; }); setGates(L, 0, 0); return L; };
export const gateOpen = (g, mi, si) => mi > g.at[0] || (mi === g.at[0] && si >= g.at[1]);
export function setGates(L, mi, si) { L.gates.forEach((g, i) => { const t = gateOpen(g, mi, si) ? FREE : SOLID; for (const c of L.gateCells[i]) L.grid[c] = t; }); }

/* ------------------------------------------------------------------ geometry queries */
export const at = (L, x, z) => { x = Math.floor(x); z = Math.floor(z); return x < 0 || z < 0 || x >= W || z >= H ? SOLID : L.grid[z * W + x]; };

export function collide(L, p, r) {                             // push a circle out of blocked cells
  for (let pass = 0; pass < 2; pass++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = Math.floor(p.x) + i, cz = Math.floor(p.z) + j; if (at(L, cx, cz) === FREE) continue;
    const nx = Math.max(cx, Math.min(p.x, cx + 1)), nz = Math.max(cz, Math.min(p.z, cz + 1)); let dx = p.x - nx, dz = p.z - nz; const d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-6) { p.x += dx / d * (r - d); p.z += dz / d * (r - d); } else { dx = p.x - cx - .5; dz = p.z - cz - .5; if (Math.abs(dx) > Math.abs(dz)) p.x = cx + .5 + Math.sign(dx) * (.5 + r); else p.z = cz + .5 + (Math.sign(dz) || 1) * (.5 + r); }
  }
}

const march = (ax, az, bx, bz, step, hit) => { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / step); for (let i = 1; i < n; i++) if (hit(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; };
export const sees = (L, ax, az, bx, bz, low) => march(ax, az, bx, bz, .2, (x, z) => { const c = at(L, x, z); return c === SOLID || c === HIDE || (low && c === LOW) || (c === GLASS && !L.id); });
// how bright the lamps, neon signs and mushrooms make every cell: monsters only see what is lit
export const DARK = L => L.id ? .28 : .2;                      // below this a cell is dark: safe with the lamp off, and drawn darker (leaves and earth look darker than mall tiles)
export function lightUp(L, power) {
  L.lit = new Float32Array(W * H); for (const l of L.lights) { if (!l.always && !power) continue; const c = parseInt(l.color.slice(1), 16), lin = v => ((v & 255) / 255) ** 2.2, lum = (.3 * lin(c >> 16) + .59 * lin(c >> 8) + .11 * lin(c)) * l.i; // linear like the screen, or coloured lamps count as too bright
    for (let z = Math.max(0, Math.floor(l.z - l.r)); z < Math.min(H, l.z + l.r); z++) for (let x = Math.max(0, Math.floor(l.x - l.r)); x < Math.min(W, l.x + l.r); x++) { const d = Math.hypot(x + .5 - l.x, z + .5 - l.z); if (d < l.r && march(l.x, l.z, x + .5, z + .5, .3, (a, b) => Math.hypot(a - l.x, b - l.z) > .7 && at(L, a, b) === SOLID)) L.lit[z * W + x] += lum * (1 - (d / l.r) ** 2) ** 2; } }
}
const clear = (L, ax, az, bx, bz) => { const d = Math.hypot(bx - ax, bz - az) || 1, ox = -(bz - az) / d * .36, oz = (bx - ax) / d * .36, f = (x, z) => at(L, x + ox, z + oz) !== FREE || at(L, x - ox, z - oz) !== FREE; return !f(bx, bz) && march(ax, az, bx, bz, .25, f); };

export function nearestFree(L, x, z) {
  if (at(L, x, z) === FREE) return [x, z];
  for (let r = 1; r < 9; r++) { let b = null, bd = 99; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const cx = Math.floor(x) + i, cz = Math.floor(z) + j, d = Math.hypot(cx + .5 - x, cz + .5 - z); if (at(L, cx, cz) === FREE && d < bd) { bd = d; b = [cx + .5, cz + .5]; } } if (b) return b; }
  return [x, z];
}

const G = new Float32Array(W * H), FROM = new Int32Array(W * H);
export function findPath(L, ax, az, bx, bz) {                  // A* on the grid, then corners pulled straight
  [ax, az] = nearestFree(L, ax, az); [bx, bz] = nearestFree(L, bx, bz);
  const s = Math.floor(az) * W + Math.floor(ax), e = Math.floor(bz) * W + Math.floor(bx), ex = e % W, ez = (e / W) | 0;
  if (s === e || clear(L, ax, az, bx, bz)) return [[bx, bz]];
  G.fill(1e9); G[s] = 0; FROM[s] = -1; const heap = [[0, s]];
  const push = n => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= n[0]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
  const pop = () => { const top = heap[0], n = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= n[0]) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
  while (heap.length) {
    const [, c] = pop(); if (c === e) break; const cx = c % W, cz = (c / W) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const n = c + j * W + i;
      if (L.grid[n] !== FREE || (i && j && (L.grid[c + i] !== FREE || L.grid[c + j * W] !== FREE))) continue;
      const g = G[c] + (i && j ? 1.414 : 1); if (g < G[n]) { G[n] = g; FROM[n] = c; push([g + Math.hypot(cx + i - ex, cz + j - ez), n]); } } }
  if (G[e] > 1e8) return null;
  const cells = []; for (let c = e; c !== -1; c = FROM[c]) cells.push([c % W + .5, ((c / W) | 0) + .5]); cells.reverse(); cells[cells.length - 1] = [bx, bz];
  const out = []; let i = 0; while (i < cells.length - 1) { let j = Math.min(cells.length - 1, i + 14); while (j > i + 1 && !clear(L, ...cells[i], ...cells[j])) j--; out.push(cells[j]); i = j; }
  return out;
}
