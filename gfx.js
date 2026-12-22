// Shared drawing helpers: one merged mesh per thing, and a baked 2D light map that lights floor, walls and people alike.
import * as THREE from './lib/three.module.js';
import { W, H, SOLID, DARK } from './world.js';

const V = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Matrix4(), N3 = new THREE.Matrix3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), C = new THREE.Color();
export const xf = (x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));

export class Batch {
  constructor(skinned) { this.p = []; this.n = []; this.c = []; this.g = []; this.i = []; this.t = []; if (skinned) { this.si = []; this.sw = []; } }
  // color: '#hex' or (x,y,z)=>THREE.Color ; bone: index or (x,y,z)=>[a, b, weightOfB]
  add(geo, m = M.identity(), color = '#fff', glow = 0, bone = 0) {
    const o = this.p.length / 3, pa = geo.attributes.position, na = geo.attributes.normal; N3.getNormalMatrix(m); const flat = typeof color === 'string' ? new THREE.Color(color) : null;
    for (let k = 0; k < pa.count; k++) {
      V.fromBufferAttribute(pa, k).applyMatrix4(m); N.fromBufferAttribute(na, k).applyMatrix3(N3).normalize(); this.p.push(V.x, V.y, V.z); this.n.push(N.x, N.y, N.z);
      const c = flat || color(V.x, V.y, V.z); this.c.push(c.r, c.g, c.b); this.g.push(glow);
      if (this.si) { const b = typeof bone === 'number' ? [bone, 0, 0] : bone(V.x, V.y, V.z); this.si.push(b[0], b[1], 0, 0); this.sw.push(1 - b[2], b[2], 0, 0); }
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) this.i.push(geo.index.getX(k) + o); else for (let k = 0; k < pa.count; k++) this.i.push(k + o);
    return this;
  }
  box(w, h, d, x, y, z, color, glow = 0, ry = 0, bone = 0) { return this.add(BOX, xf(x, y + h / 2, z, w, h, d, 0, ry), color, glow, bone); }   // y = bottom
  cyl(r0, r1, h, x, y, z, color, glow = 0, seg = 10, bone = 0) { return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), xf(x, y + h / 2, z), color, glow, bone); }
  ball(rx, ry, rz, x, y, z, color, glow = 0, bone = 0, seg = 12) { return this.add(new THREE.SphereGeometry(1, seg, Math.ceil(seg * .7)), xf(x, y, z, rx, ry, rz), color, glow, bone); }
  quad(a, b, c, d, n, color, glow = 0) { const o = this.p.length / 3; for (const q of [a, b, c, d]) { this.p.push(...q); this.n.push(...n); const k = C.set(color); this.c.push(k.r, k.g, k.b); this.g.push(glow); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); return this; }
  tex(r) { this.t.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]); return this; }   // picture area for the quad just added: [left, bottom, right, top]
  geo() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('aGlow', this.g, 1);
    if (this.si) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); f('skinWeight', this.sw, 4); } if (this.t.length) f('uv', this.t, 2); g.setIndex(this.i); return g;
  }
}
const BOX = new THREE.BoxGeometry(1, 1, 1);

// tube through rings [y, x, z, rx, rz], smoothed between them, closed at both ends
export function loft(rings, seg = 16, sub = 4, wob) {
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), R = [];
  for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sub; s++) R.push([0, 1, 2, 3, 4].map(k => cr(rings[Math.max(0, i - 1)][k], rings[i][k], rings[i + 1][k], rings[Math.min(rings.length - 1, i + 2)][k], s / sub)));
  R.push(rings.at(-1)); const p = [], idx = [];
  for (const [y, x, z, rx, rz] of R) for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, w = wob ? wob(y, a) : 1; p.push(x + Math.sin(a) * rx * w, y, z + Math.cos(a) * rz * w); }
  const down = R[0][0] > R.at(-1)[0];
  for (let r = 0; r < R.length - 1; r++) for (let k = 0; k < seg; k++) { const a = r * seg + k, b = r * seg + (k + 1) % seg, c = a + seg, d = b + seg; down ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  for (const [r, f] of [[0, down], [R.length - 1, !down]]) { const c = p.length / 3; p.push(R[r][1], R[r][0], R[r][2]); for (let k = 0; k < seg; k++) { const a = r * seg + k, b = r * seg + (k + 1) % seg; f ? idx.push(c, a, b) : idx.push(c, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ------------------------------------------------------------------ baked light */
const RES = 4, LW = W * RES, LH = H * RES;
export const U = { uTile: { value: null }, uWood: { value: null }, uCarpet: { value: null }, uGround: { value: null }, uMask: { value: null }, uLit: { value: null }, uPow: { value: 1 }, uAmb: { value: new THREE.Color(.035, .045, .075) }, uTime: { value: 0 }, uInv: { value: new THREE.Vector2(1 / W, 1 / H) } };
export function bake(L, power) {
  let a = new Float32Array(LW * LH * 3); const block = (x, z) => { x |= 0; z |= 0; return x < 0 || z < 0 || x >= W || z >= H || L.grid[z * W + x] === SOLID; };
  for (const l of L.lights) { if (!l.always && !power) continue; C.set(l.color); const r = l.r, dimmed = l.always && !power ? .9 : 1;
    for (let j = Math.max(0, Math.floor((l.z - r) * RES)); j < Math.min(LH, (l.z + r) * RES); j++) for (let i = Math.max(0, Math.floor((l.x - r) * RES)); i < Math.min(LW, (l.x + r) * RES); i++) {
      const x = (i + .5) / RES, z = (j + .5) / RES, dx = l.x - x, dz = l.z - z, d = Math.hypot(dx, dz); if (d >= r || block(x, z)) continue;
      let ok = true; const n = Math.ceil((d - .7) / .3); for (let k = 1; k < n && ok; k++) if (block(x + dx * k * .3 / d, z + dz * k * .3 / d)) ok = false;
      const q = 1 - (d / r) ** 2, f = (ok ? 1 : .1) * q * q * l.i * dimmed, o = (j * LW + i) * 3; a[o] += C.r * f; a[o + 1] += C.g * f; a[o + 2] += C.b * f; } }
  for (let pass = 0; pass < 2; pass++) { const b = new Float32Array(a.length); for (let j = 1; j < LH - 1; j++) for (let i = 1; i < LW - 1; i++) for (let c = 0; c < 3; c++) { let s = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) s += a[((j + v) * LW + i + u) * 3 + c]; b[(j * LW + i) * 3 + c] = s / 9; } a = b; }
  const h = new Uint16Array(LW * LH * 4); for (let k = 0; k < LW * LH; k++) { const s = .4 + .6 * THREE.MathUtils.smoothstep(.3 * a[k * 3] + .59 * a[k * 3 + 1] + .11 * a[k * 3 + 2], DARK(L) * .75, DARK(L) * 2); // what is safe must look dark
    for (let c = 0; c < 3; c++) h[k * 4 + c] = THREE.DataUtils.toHalfFloat(a[k * 3 + c] * s); h[k * 4 + 3] = 15360; }
  U.uLit.value?.dispose(); const t = new THREE.DataTexture(h, LW, LH, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uLit.value = t;
}
export function flatLight(r, g, b) { U.uLit.value?.dispose(); const f = THREE.DataUtils.toHalfFloat, t = new THREE.DataTexture(new Uint16Array([f(r), f(g), f(b), 15360]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.needsUpdate = true; U.uLit.value = t; }

// every material goes through here: vertex colours, own glow, baked light with a soft direction
export function mat(o = {}, floor = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0, ...o });
  m.customProgramCacheKey = () => 'nm' + floor; m.stencilWrite = true; m.stencilRef = floor ? 1 : 0; m.stencilZPass = THREE.ReplaceStencilOp; // marks which pixels are floor, for the neon reflections
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vGlow = aGlow; vec4 wp_ = vec4(transformed, 1.); vec3 wn_ = objectNormal;
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_; wn_ = mat3(instanceMatrix) * wn_;
        #endif
        vWP = (modelMatrix * wp_).xyz; vWN = normalize(mat3(modelMatrix) * wn_);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLit, uTile, uWood, uCarpet, uGround, uMask; uniform float uPow, uTime; uniform vec3 uAmb; uniform vec2 uInv; varying float vGlow; varying vec3 vWP; varying vec3 vWN;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (floor ? FLOOR : 'float rough_ = roughness;'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough_;')
      .replace('#include <emissivemap_fragment>', `
        vec2 luv = (vWP.xz + vWN.xz * .55) * uInv, ex = uInv * .8; vec3 l0 = texture2D(uLit, luv).rgb;
        vec2 gr = vec2(dot(texture2D(uLit, luv + vec2(ex.x,0.)).rgb - texture2D(uLit, luv - vec2(ex.x,0.)).rgb, vec3(.34)), dot(texture2D(uLit, luv + vec2(0.,ex.y)).rgb - texture2D(uLit, luv - vec2(0.,ex.y)).rgb, vec3(.34)));
        float sh = mix(.42, 1., vWN.y * .5 + .5) + clamp(dot(gr, vWN.xz) * 1.5, -.3, .8);
        totalEmissiveRadiance += diffuseColor.rgb * (l0 * sh * uPow * (1. - smoothstep(1.6, 6., vWP.y) * .72) + uAmb * (1.2 + vWN.y * .5)) ${floor ? '' : '+ diffuseColor.rgb * vGlow'};`);
  };
  return m;
}
// a body skinned with its own character sheet: front, side and back pictures blended by the direction the skin faces
export function skin(map, cx, roughness) {
  const m = mat({ roughness }), base = m.onBeforeCompile, own = { uMap: { value: map }, uCx: { value: new THREE.Vector3(...cx) } }; m.customProgramCacheKey = () => 'nmskin';
  m.onBeforeCompile = s => { base(s); Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader.replace('attribute float aGlow;', 'attribute float aGlow; attribute vec4 aRest; varying vec4 vRest; varying vec3 vRN;').replace('vGlow = aGlow;', 'vGlow = aGlow; vRest = aRest; vRN = normal;');
    s.fragmentShader = s.fragmentShader.replace('totalEmissiveRadiance += diffuseColor.rgb * (l0', 'totalEmissiveRadiance += diffuseColor.rgb * (.05 + l0 * 1.2').replace('uniform sampler2D uLit,', 'uniform sampler2D uMap; uniform vec3 uCx; varying vec4 vRest; varying vec3 vRN; uniform sampler2D uLit,')
      .replace('float rough_ = roughness;', `float rough_ = roughness;
        if (vRest.w > .5) { vec3 n = normalize(vRN); float v = 1. - vRest.y / 756.; vec3 f = texture2D(uMap, vec2((uCx.x + vRest.x) / 1344., v)).rgb, k = texture2D(uMap, vec2((uCx.z - vRest.x) / 1344., v)).rgb, s = texture2D(uMap, vec2((uCx.y + vRest.z) / 1344., v)).rgb;
          vec3 fb = mix(k, f, smoothstep(-.12, .12, n.z)); float w = vRest.w > 1.5 ? smoothstep(.5, .72, abs(n.x) / (length(n.xz) + .001) - .12) : 0.; diffuseColor.rgb *= mix(fb, s, w); }`); };
  return m;
}
// floor pattern chosen by the aGlow number: 1 tiles, 2 planks, 3 concrete, 4 checker, 5 carpet, 6 grass, 7 sand, 8 slabs, 9 water
const FLOOR = `
  int pt = int(vGlow + .5); vec2 w = vWP.xz; float rough_ = .85; float n1 = vn(w * 1.7), n2 = vn(w * 9.);
  if (pt == 1) { diffuseColor.rgb *= texture2D(uTile, w / 4.).rgb * (.95 + .2 * n1); rough_ = .2 + .22 * n1; }
  else if (pt == 2) { diffuseColor.rgb *= texture2D(uWood, w / 3.6).rgb * 1.15; rough_ = .42; }
  else if (pt == 3) { diffuseColor.rgb *= .7 + .35 * n1 + .14 * n2; vec2 q = abs(fract(w / 3.) - .5); diffuseColor.rgb *= 1. - .3 * smoothstep(.49, .497, max(q.x, q.y)); rough_ = .8; }
  else if (pt == 4) { vec2 c = floor(w * 2.); diffuseColor.rgb *= mod(c.x + c.y, 2.) < .5 ? .5 : 1.05; rough_ = .32; }
  else if (pt == 5) { diffuseColor.rgb *= texture2D(uCarpet, w / 3.4).rgb * 1.7; rough_ = .95; }
  else if (pt == 6) { float g = vn(w * .7) * .6 + n1 * .3 + n2 * .35; diffuseColor.rgb = mix(diffuseColor.rgb * .55, diffuseColor.rgb * 1.35, g); rough_ = .95; }
  else if (pt == 7) { diffuseColor.rgb *= .82 + .22 * n1 + .1 * n2 + .05 * sin(w.y * 7. + n1 * 6.); rough_ = .9; }
  else if (pt == 8) { vec2 s = w * vec2(.8, .9) + vec2(.5 * step(1., mod(floor(w.y * .9), 2.)), 0.); vec2 q = abs(fract(s) - .5); diffuseColor.rgb *= (.75 + .4 * h2(floor(s))) * (1. - .6 * smoothstep(.44, .49, max(q.x, q.y))) * (.85 + .3 * n2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05,.1,.04), .55 * smoothstep(.55, .8, n1)); rough_ = .8; }
  else if (pt == 9) { float a = vn(w * 1.6 + vec2(uTime * .35, uTime * .22)), b = vn(w * 2.7 - vec2(uTime * .3, -uTime * .4)); float k = smoothstep(.48, .5, a * .5 + b * .5) - smoothstep(.52, .56, a * .5 + b * .5); diffuseColor.rgb = diffuseColor.rgb * (.7 + .5 * a) + vec3(.10, .2, .24) * k; rough_ = .12; }
  else if (pt == 12) { vec2 wb = w + vec2(vn(w * 1.1) - .5, vn(w * 1.1 + 9.) - .5) * 1.1; vec3 k = smoothstep(.36, .64, texture2D(uMask, wb * uInv).rgb + (n2 - .5) * .3); vec3 gr = texture2D(uGround, w / 5.).rgb * 2.1 * (.75 + .5 * n1);
    vec3 path = vec3(.215, .135, .07) * (.62 + .5 * n1 + .34 * n2) * (1. - .35 * smoothstep(.62, .7, vn(w * 3.3))); vec2 s = w * vec2(.8, .9) + vec2(.5 * step(1., mod(floor(w.y * .9), 2.)), 0.), q = abs(fract(s) - .5); vec3 slab = vec3(.2, .205, .18) * (.7 + .5 * h2(floor(s))) * (1. - .6 * smoothstep(.43, .49, max(q.x, q.y))) * (.8 + .35 * n2); slab = mix(slab, gr, .75 * smoothstep(.5, .75, n1));
    vec3 sand = vec3(.5, .39, .24) * (.78 + .22 * n1 + .1 * n2 + .05 * sin(w.y * 7. + n1 * 6.)); diffuseColor.rgb = mix(mix(mix(gr, path, k.r), slab, k.g), sand, k.b); rough_ = .95; }
  else if (pt == 10) { float r = floor(w.y * 2.5); float l = smoothstep(.40, .47, abs(fract(w.y * 2.5) - .5)); diffuseColor.rgb *= (.7 + .4 * h2(vec2(r, 1.))) * (1. - .6 * l); rough_ = .8; }
`;

export function picture(url, repeat) { const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
U.uTile.value = picture('art/tiles.webp', true); U.uWood.value = picture('art/wood.webp', true); U.uCarpet.value = picture('art/carpet.webp', true); U.uGround.value = picture('art/ground.webp', true);
// neon outlines like the ones in the user's mall picture
export function shapeTex(kind, color) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 150; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round';
  const line = o => { g.beginPath(); if (kind === 'wave') for (let x = 40; x <= 344; x += 6) g.lineTo(x, 75 + o * 17 + Math.sin(x / 21) * 13); if (kind === 'zig') for (let i = 0; i <= 10; i++) g.lineTo(44 + i * 29.6, 75 + (i % 2 ? -26 : 26)); if (kind === 'arc') { g.arc(192, 118, 84 + o * 17, Math.PI * 1.06, Math.PI * 1.94); } if (kind === 'box') g.roundRect(52 - o * 9, 42 - o * 9, 280 + o * 18, 66 + o * 18, 6); if (kind === 'oval') g.ellipse(192, 75, 92 + o * 24, 32 + o * 11, 0, 0, 7); if (kind === 'tri') for (const x of [84, 168, 252]) { g.moveTo(x - 32, 104); g.lineTo(x + (x === 168 ? 0 : 0), 46); g.lineTo(x + 32, 104); g.closePath(); } g.stroke(); };
  for (const o of kind === 'zig' || kind === 'tri' ? [0] : [-1, 0, 1].slice(kind === 'box' ? 1 : 0)) { g.shadowColor = color; g.strokeStyle = color; g.lineWidth = 6; for (const b of [34, 16, 8]) { g.shadowBlur = b; line(o); } g.shadowBlur = 4; g.strokeStyle = '#fff'; g.lineWidth = 2.6; line(o); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { r: c.width / c.height }; return t;
}
export function soft(tex) { const s = tex.image, c = document.createElement('canvas'); c.width = Math.max(8, s.width >> 4); c.height = Math.max(5, s.height >> 4); c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; } // tiny copy = blurred copy

export function glowTex(size = 64, stops = [[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(s => r.addColorStop(...s)); g.fillStyle = r; g.fillRect(0, 0, size, size); return new THREE.CanvasTexture(c);
}
export function textTex(text, color, o = {}) {                 // neon lettering
  const c = document.createElement('canvas'), f = o.size || 120, g = c.getContext('2d'), font = `700 ${f}px Clash, system-ui, sans-serif`; g.font = font; const w = g.measureText(text).width; c.width = Math.ceil(w + f * 1.2); c.height = Math.ceil(f * 1.9);
  const d = c.getContext('2d'); d.font = font; d.textAlign = 'center'; d.textBaseline = 'middle'; d.lineJoin = 'round'; const x = c.width / 2, y = c.height / 2;
  if (!o.plain) { d.shadowColor = color; for (const b of [f * .5, f * .25, f * .12]) { d.shadowBlur = b; d.strokeStyle = color; d.lineWidth = f * .05; d.strokeText(text, x, y); } d.shadowBlur = f * .08; d.strokeStyle = '#fff'; d.lineWidth = f * .022; d.strokeText(text, x, y); d.globalAlpha = .28; d.fillStyle = color; d.fillText(text, x, y); } else { d.fillStyle = color; d.fillText(text, x, y); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { r: c.width / c.height }; return t;
}
