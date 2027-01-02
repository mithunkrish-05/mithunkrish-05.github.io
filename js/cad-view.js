/* ============================================================================
   cad-view.js: an assembly in studio light, that can be taken apart.

   While something moves, one quick picture is drawn per frame. As soon as it
   rests, the picture is built up from many: each has the camera shifted by a
   part of a pixel and the light coming from another point of the lamps and the
   sky. Their average has soft shadows, dark corners and smooth edges, as an
   offline renderer gives. Then drawing stops, so a page at rest costs nothing.

   The parts move in the vertex shader. `t` goes from 0, together, to 1, apart.
   ========================================================================= */
import * as THREE from '../vendor/three.module.min.js';

const TAU = Math.PI * 2;
const frac = (x) => x - Math.floor(x);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
const travel = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };                 // how a part goes: the same line stands in MOVE
const r2 = (i) => [frac(0.5 + (i + 1) * 0.7548776662466927), frac(0.5 + (i + 1) * 0.5698402909980532)];   // evenly spread, however many are taken
const vec = (a) => new THREE.Vector3(...a);
export const MARK = [0xFF, 0xD6, 0x0A].map((v) => v / 255);                         // the outline of the part under the pointer, and in the editor of what is chosen
const APART = 1 / 1500, TOGETHER = 1 / 1200;                                         // how much of the way in a millisecond: 1.5 s to look at the parts leaving, 1.2 s back
const anywhere = (i) => { const [a, b] = r2(i), y = 1 - 2 * b, r = Math.sqrt(1 - y * y); return new THREE.Vector3(Math.cos(a * TAU) * r, y, Math.sin(a * TAU) * r); };

/* the middle of copy i, and of all copies, to a tenth of a millimetre */
const centre = (p, i) => { const g = p.geometry; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(p.at[i]); }, tenth = (v) => +v.toFixed(1) || 0;
export const places = (p) => p.at.map((_, i) => centre(p, i).toArray().map(tenth));
/* what tells a part from others with the same name: the middle of all its copies, how far they lie from it, and how large one is */
export function spot(p) {
  const all = p.at.map((_, i) => centre(p, i)), mid = all.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(all.length);
  return [...mid.toArray(), Math.sqrt(all.reduce((s, v) => s + v.distanceToSquared(mid), 0) / all.length), p.geometry.boundingBox.getSize(new THREE.Vector3()).length()].map(tenth);
}
/* pairs of what lies nearest to each other, the closest first: from[i] -> to[k] */
const between = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
function pair(from, to, far = between) { const out = new Map(), used = new Set(); for (const [, i, k] of from.flatMap((a, i) => to.map((b, k) => [far(a, b), i, k])).sort((a, b) => a[0] - b[0])) if (!out.has(i) && !used.has(k)) { out.set(i, k); used.add(k); } return out; }
/* which saved entry belongs to which part: part id -> id in the file. A name of its own is enough. Of several with one name, and of those without any, the ids are
   only numbers in the order of the CAD tree, and that order changes when something is added there. Then the place decides */
export function whose(parts, saved = {}) {
  const out = new Map(), groups = new Map(), of = (k) => groups.get(k) || groups.set(k, { mine: [], theirs: [] }).get(k), stems = (ids) => { const all = new Set(ids); return (id) => { const s = id.replace(/-\d+$/, ''); return s === 'part' || all.has(s) ? s : id; }; };
  const mine_ = stems(parts.map((p) => p.id)), theirs_ = stems(Object.keys(saved)); for (const p of parts) of(mine_(p.id)).mine.push(p); for (const id of Object.keys(saved)) of(theirs_(id)).theirs.push(id);
  for (const { mine, theirs } of groups.values()) if ((mine.length > 1 || theirs.length > 1) && theirs.every((id) => Array.isArray(saved[id].at)))
    for (const [i, k] of pair(mine.map((p) => ({ id: p.id, at: spot(p) })), theirs, (p, id) => between(p.at, saved[id].at) + (id === p.id ? 0 : 1e-3))) out.set(mine[i].id, theirs[k]);
  const used = new Set(out.values()); for (const { id } of parts) if (!out.has(id) && !used.has(id) && Object.hasOwn(saved, id)) out.set(id, id);
  return out;
}
/* the copies of a part are only numbers too. Those that go their own way are found again by where they stood */
export function again(p, s) {
  if (!s?.split?.length || !Array.isArray(s.places) || s.places.length * p.at.length > 1e6) return s; const now = places(p); if (now.length === s.places.length && now.every((m, i) => between(m, s.places[i]) < 0.15)) return s;
  const to = pair(s.places, now); return [...to].every(([i, k]) => i === k) ? s : { ...s, split: s.split.map((w) => ({ ...w, copies: (w.copies || []).filter((i) => to.has(i)).map((i) => to.get(i)) })) };
}
/* what the editor saved, put into the parts: name, finish, and where each part goes */
export const arrange = (parts, plan) => { const from = whose(parts, plan?.parts); return parts.map((p) => { const s = again(p, plan?.parts?.[from.get(p.id)]); return s ? { ...p, name: s.name || p.name, material: s.finish || p.material, listed: s.listed !== false, explode: s } : p; }); };
const goes = (p, i) => p.explode?.split?.find((s) => s.copies?.includes(i)) || p.explode || {};       // `split`: copies that go their own way
const straight = (d, axis, about) => { d.sub(vec(about?.every?.(Number.isFinite) ? about : axis.through)).setComponent('xyz'.indexOf(axis.along), 0); return d.length() > 1e-3 ? d.normalize() : d.set(0, 0, 0); };
/* from the axis straight out to the middle of copy i: the way `radial` takes it. `about`: a middle of its own, such as that of a bolt circle. Nothing for a copy that sits on the axis */
export const outward = (p, i, axis, about = goes(p, i).about) => straight(centre(p, i), axis, about);

/* ---- what comes out of a CAD file -------------------------------------------
   A part can come without triangles, edges, normals, finish or a way to go, and with points that are not numbers. What
   can't be drawn is left out and the rest is drawn. Every part stays in the list, so its number stays the same. */
const PLAIN = { base: [0.55, 0.56, 0.58], metal: 1, rough: 0.34 }, num = (x) => (Number.isFinite(+x) ? +x : 0);
/* a closed body, with every triangle and every normal facing outwards, is never seen from behind. It shows in two sums: as much surface faces one way as the other,
   and the volume comes out the same whether it is added up along x, y or z. A gap of a thousandth of the surface does not count */
function closed({ index, attributes: { position: p, normal: q } }) {
  const n = (index || p).count, I = index?.array, P = p.array, Q = q?.array; if (!Q || n > 3e6 || [p, q].some((a) => a.isInterleavedBufferAttribute || a.itemSize !== 3)) return false;
  const o = I ? 3 * I[0] : 0, X = 3 * P[o], Y = 3 * P[o + 1], Z = 3 * P[o + 2]; let all = 0, wrong = 0, sx = 0, sy = 0, sz = 0, vx = 0, vy = 0, vz = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    const a = 3 * (I ? I[i] : i), b = 3 * (I ? I[i + 1] : i + 1), c = 3 * (I ? I[i + 2] : i + 2), ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, size = Math.sqrt(x * x + y * y + z * z); all += size; sx += x; sy += y; sz += z;
    vx += x * (P[a] + P[b] + P[c] - X); vy += y * (P[a + 1] + P[b + 1] + P[c + 1] - Y); vz += z * (P[a + 2] + P[b + 2] + P[c + 2] - Z);
    if (x * (Q[a] + Q[b] + Q[c]) + y * (Q[a + 1] + Q[b + 1] + Q[c + 1]) + z * (Q[a + 2] + Q[b + 2] + Q[c + 2]) < 0) wrong += size;
  }
  const least = Math.min(vx, vy, vz); return Math.max(wrong, Math.hypot(sx, sy, sz)) < all * 1e-3 && least > all ** 1.5 * 1e-6 && Math.max(vx, vy, vz) < least * 1.01;
}
function tidy({ geometry: g, at, edges }) {
  const p = g?.attributes?.position, n = p ? (g.index || p).count : 0, box = new THREE.Box3(), v = new THREE.Vector3(), bad = new Set(); let good = 0;
  for (let i = 0; i < (p?.count || 0); i++) { v.fromBufferAttribute(p, i); if (Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z) < 1e12) { box.expandByPoint(v); good = i; } else bad.add(i); }
  if (bad.size) {              // a triangle with a corner nowhere shrinks to a point
    const index = new Uint32Array(n), q = new THREE.BufferGeometry(); for (let i = 0; i + 2 < n; i += 3) { const t = [i, i + 1, i + 2].map((k) => (g.index ? g.index.getX(k) : k)); index.set(t.some((k) => bad.has(k)) ? [good, good, good] : t, i); }
    for (const [name, a] of Object.entries(g.attributes)) q.setAttribute(name, a); q.setIndex(new THREE.BufferAttribute(index, 1)); q.groups = g.groups; g = q;
  }
  at ||= [new THREE.Matrix4()]; let copy = [...at.keys()].filter((i) => at[i].elements.every(Number.isFinite) && at[i].determinant()); const tris = box.isEmpty() ? 0 : Math.floor(n / 3) * copy.length; if (!tris) copy = [];
  let e = edges instanceof Float32Array ? edges : Float32Array.from(edges || []); if (!e.every(Number.isFinite)) e = e.filter((_, i) => e.subarray(i - i % 6, i - i % 6 + 6).every(Number.isFinite));
  return { g, box, tris, edges: e, copy, at: copy.map((i) => at[i]), open: tris > 0 && !closed(g) };
}

/* ---- shaders -------------------------------------------------------------- */
export const MOVE = /* glsl */`
  uniform float uT, uLag, uFlip, uFloorY;
  invariant gl_Position;      // depth is drawn first, by another program: both have to put a point at the same place
  attribute mat4 iAt; attribute vec3 iTo; attribute vec2 iOrder;      // where a copy sits, how far it goes, when it leaves and its number
  varying vec3 vP, vA, vN, vE, vX; varying float vS, vId;
  vec3 normalAt(vec3 n) { mat3 m = mat3(iAt); vec3 a = cross(m[1], m[2]); return (a * n.x + cross(m[2], m[0]) * n.y + cross(m[0], m[1]) * n.z) * sign(dot(m[0], a)); }      // also right for mirrored and squeezed copies
  float travel(float x) { x = clamp(x, 0., 1.); return x * x * (3. - 2. * x); }
  void place(vec3 p) {
    vS = travel(uT * (1. + uLag) - iOrder.x * uLag); vId = iOrder.y;
    vA = (iAt * vec4(p, 1.)).xyz; vP = vA + iTo * vS; vE = mat3(iAt) * vec3(0., p.yz); vX = iAt[0].xyz;
    vec3 w = vP; if (uFlip > .5) { float h = w.y - uFloorY; w.y = uFloorY - h; }
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
  }`;

const TONE = /* glsl */`
  uniform float uExposure, uContrast;
  vec3 tone(vec3 c) {
    c = max(c * uExposure, 0.); float peak = max(c.r, max(c.g, c.b));
    if (peak > .7) { float to = 1. - .09 / (peak - .4); c *= to / peak; c = mix(c, vec3(to), 1. - 1. / (.12 * (peak - to) + 1.)); }
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c));
    return mix(c, c * c * (3. - 2. * c), uContrast);
  }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }`;

const SURFACE = /* glsl */`
  precision highp sampler2DShadow; precision highp sampler2D;
  #define ENVMAP_TYPE_CUBE_UV
  #include <common>
  #include <cube_uv_reflection_fragment>
  varying vec3 vP, vA, vN, vE, vX; varying float vS, vId;
  uniform vec3 uEye, uMid, uHeart, uNudge, uBase; uniform vec2 uGrain; uniform float uBehind, uOutline, uSize, uTurned, uMetal, uRough, uFar, uNear, uLive, uBounce, uFloorY, uMirrorDepth;
  uniform sampler2D uFill, uKey, uVol0, uVol1; uniform vec3 uLo0, uLo1, uInv0, uInv1, uDim0, uDim1; uniform vec2 uTile0, uTile1;
  uniform sampler2DShadow uSunA[4], uSunK[2], uSunL; uniform mat4 uMatA[4], uMatK[2], uMatL; uniform vec3 uDirA[4], uDirK[2], uDirL; uniform vec2 uTexA, uTexK, uTexL;   // size of a texel: in mm, and as a part of the map
  uniform float uLampWide;
  ${TONE}
  vec3 far(vec3 d) { return normalize((vA - uHeart) / uNear + (vP - vA - uMid + uHeart) / uFar + d); }          // the lamps stand at a distance, so a flat face is not one flat colour. Apart, each part keeps the light it has together
  vec3 env(sampler2D t, vec3 d, float r) { return textureCubeUV(t, d, r).rgb; }
  vec2 slice(float z, float across) { float row = floor((z + .5) / across); return vec2(z - row * across, row); }      // half a step more, because a phone may divide 6 by 3 and get a hair less than 2
  vec4 around(sampler2D t, vec3 p, vec3 lo, vec3 inv, vec3 dim, vec2 tile) {
    vec3 q = clamp((p - lo) * inv * dim - .5, vec3(0.), dim - 1.); float z = floor(q.z), z1 = min(z + 1., dim.z - 1.);
    vec2 s = 1. / (tile * dim.xy), a = slice(z, tile.x), b = slice(z1, tile.x);
    return mix(textureLod(t, (a * dim.xy + q.xy + .5) * s, 0.), textureLod(t, (b * dim.xy + q.xy + .5) * s, 0.), q.z - z);
  }
  vec3 lift(vec3 n, vec3 d, float mm, float r) { float c = dot(n, d); return n * mm * (.7 + (r + 1.) * sqrt(max(0., 1. - c * c))); }
  float four(sampler2DShadow t, mat4 m, vec3 p, float px, float r) {
    vec3 q = (m * vec4(p, 1.)).xyz; vec2 a = vec2(.93, .37) * r * px, b = vec2(-a.y, a.x);
    return .25 * (textureLod(t, vec3(q.xy + a, q.z), 0.) + textureLod(t, vec3(q.xy - a, q.z), 0.) + textureLod(t, vec3(q.xy + b, q.z), 0.) + textureLod(t, vec3(q.xy - b, q.z), 0.));
  }
  float soft(sampler2DShadow t, mat4 m, vec3 p, float px) {
    vec3 q = (m * vec4(p, 1.)).xyz; vec2 c = floor(q.xy / px + .5), f = q.xy / px + .5 - c; c = (c - .5) * px; float s = 0.;      // nine looks between the texels weigh as much as five by five on them
    vec3 kx = vec3(4. - 3. * f.x, 7., 1. + 3. * f.x), ky = vec3(4. - 3. * f.y, 7., 1. + 3. * f.y), x = c.x + px * vec3((3. - 2. * f.x) / kx.x - 2., (3. + f.x) / 7., f.x / kx.z + 2.), y = c.y + px * vec3((3. - 2. * f.y) / ky.x - 2., (3. + f.y) / 7., f.y / ky.z + 2.);
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += kx[i] * ky[j] * textureLod(t, vec3(x[i], y[j], q.z), 0.);
    return s / 144.;
  }
  float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  uniform float uShot, uWide, uClose;                    // the number of the picture; how far a shadow may be shifted; what counts as near, in mm
  float spread(float seed, float step_) { return fract(h3(vec3(gl_FragCoord.xy + seed, seed)) + uShot * step_); }
  /* the part of the light from d that is held back at p. Hundreds of sharp shadow edges side by side show as patches on a flat face: what stands further off than uClose is
     therefore looked up a little to the side, elsewhere in every picture. What stands near keeps its true shadow, or a rib would get a speckled halo */
  float held(sampler2DShadow t, mat4 m, vec3 p, vec3 by, vec3 d, float px, float r) {
    vec3 q = p + d * uClose; float off = 1. - .5 * (textureLod(t, (m * vec4(q + by, 1.)).xyz, 0.) + textureLod(t, (m * vec4(q - by, 1.)).xyz, 0.));
    return clamp(off + four(t, m, q, px, r) - four(t, m, p, px, r), 0., 1.);
  }
  float bumps(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0., 1.); return mix(mix(mix(h3(i), h3(i + e.yxx), f.x), mix(h3(i + e.xyx), h3(i + e.yyx), f.x), f.y), mix(mix(h3(i + e.xxy), h3(i + e.yxy), f.x), mix(h3(i + e.xyy), h3(i + e.yyy), f.x), f.y), f.z); }
  uniform sampler2D uUnder; uniform vec4 uUnderAt;       // the floor's light map; its middle, its scale, how dark the shadow is
  /* what a mirror sees of the floor: 1 is the bare floor, less where the model's shadow lies on it */
  float under(vec3 d, float r) {
    if (d.y > -.02) return 1.; float go = max(0., vP.y - uFloorY) / -d.y; vec2 p = (vP.xz + d.xz * go - uUnderAt.xy) * uUnderAt.z + .5;
    return 1. - uUnderAt.w * smoothstep(.02, .3, -d.y) * (1. - textureLod(uUnder, p, clamp(log2(1. + go * r * uUnderAt.z * 700.) + 1., 1., 7.)).r);
  }
  /* light from the sky and from the main lamp that a mirror with this normal would show. The light map is coarse where it is blurred: at rest each picture looks a little beside the spot, so its pixels do not show on flat faces */
  vec3 seen(vec3 n, vec3 v, float r, float so, float kv) { vec3 d = far(normalize(mix(reflect(-v, n), n, r * r)) + uNudge * min(1., r * r * 22.)); return env(uFill, d, r) * so + env(uKey, d, r) * kv; }
  #define SKY(i) { float c = dot(flat_, uDirA[i]); if (c > 0.) { float s = held(uSunA[i], uMatA[i], vP + lift(flat_, uDirA[i], uTexA.x, 1.8), by, uDirA[i], uTexA.y, 1.8), l = max(0., dot(r0, uDirA[i])); ao -= c * s; so -= 1.5 * l * l * s; } }
  #define LAMP(i) { if (dot(flat_, uDirK[i]) > 0.) kv -= .5 * held(uSunK[i], uMatK[i], vP + lift(flat_, uDirK[i], uTexK.x, 1.2), by, uDirK[i], uTexK.y, 1.2); }
  void main() {
    vec3 eye = uEye;
  #ifdef FLIP
    if (vP.y < uFloorY) discard; eye.y = 2. * uFloorY - eye.y;      // a program of its own: a shader with discard costs a phone its early depth test
  #endif
    vec3 v = normalize(eye - vP), face = cross(dFdx(vP), dFdy(vP)); float size = length(face); face = size > 0. ? face / (dot(face, v) < 0. ? -size : size) : v;      // how the triangle lies, seen from here
    vec3 n = dot(vN, vN) > 0. ? normalize(vN) : face; if (uBehind > .5 && dot(n, face) < -.2) n = -n;      // no normal in the file; the back of an open surface
    if (dot(n, v) < 0.) n = normalize(n - v * dot(n, v) * 1.02);
    vec3 flat_ = n; float px = length(fwidth(vA)), mm = uGrain.x * uSize;      // the grain is as fine as on a model of 218 mm, whatever the unit of the file
    if (uGrain.y > 0.) { float a = uGrain.y * (1. - smoothstep(.4, 1.6, px / mm)); if (a > .001) { vec3 q = mat3(-.3335, -.7183, .6106, .7176, -.6135, -.3297, .6114, .3282, .7200) * vA / mm; float o = bumps(q), e = .35; n = normalize(n - a * (vec3(bumps(q + vec3(e, 0., 0.)), bumps(q + vec3(0., e, 0.)), bumps(q + vec3(0., 0., e))) - o) / e); } }
    float nv = clamp(dot(n, v), 0., 1.), r = uRough; vec3 r0 = reflect(-v, flat_);
    float ao, so, kv;
    #ifndef SLOW
      vec4 a = around(uVol0, vA + flat_ * 1.1 / (uInv0.x * uDim0.x), uLo0, uInv0, uDim0, uTile0), b = around(uVol1, vP + flat_ * 1.1 / (uInv1.x * uDim1.x), uLo1, uInv1, uDim1, uTile1), c = mix(a, b, vS);
      ao = clamp(c.x + .667 * dot(c.yzw, n), 0., 1.); so = clamp(c.x + .75 * dot(c.yzw, r0) + max(0., .5 - .5625 * dot(n, r0)), 0., 1.);
      /* one shadow picture of the lamp has hard edges. The wider the lamp, the more of its light is taken from the light map, which knows how open the space towards it is */
      kv = dot(flat_, uDirL) < 0. ? 1. : mix(soft(uSunL, uMatL, vP + lift(flat_, uDirL, uTexL.x, 2.5), uTexL.y), clamp(c.x + .75 * dot(c.yzw, uDirL) + max(0., .5 - .5625 * dot(n, uDirL)), 0., 1.), uLampWide);
    #else
      /* what is hidden is taken away from 1, so a face that sees everything has no noise at all */
      vec3 side = normalize(cross(flat_, abs(flat_.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))); float turn = 6.2832 * spread(0., .7548777);
      vec3 by = (side * cos(turn) + cross(flat_, side) * sin(turn)) * sqrt(spread(71., .5698403)) * uWide;
      ao = so = kv = 1.; SKY(0) SKY(1) SKY(2) SKY(3) LAMP(0) LAMP(1)
    #endif
    ao = mix(uBounce, 1., ao); so = mix(uBounce, 1., so) * under(normalize(mix(reflect(-v, n), n, r * r)), r);
    vec3 fn = far(n), irr = env(uFill, fn, 1.) * ao + env(uKey, fn, 1.) * kv, rad;
    if (uTurned > 0.) {        /* fine rings round the part's axis: they spread the reflection across the rings, not along them */
      vec3 g = cross(cross(vX, vE), n); float l = length(g); g = l > 1e-4 ? g / l * uTurned : vec3(0.); 
      #ifdef SLOW
      n = normalize(n + g * (spread(31., .6180340) - .5));
      #endif
      rad = .30 * seen(n, v, r, so, kv) + .235 * (seen(normalize(n + g), v, r, so, kv) + seen(normalize(n - g), v, r, so, kv)) + .115 * (seen(normalize(n + 2. * g), v, r, so, kv) + seen(normalize(n - 2. * g), v, r, so, kv));
    } else rad = seen(n, v, r, so, kv);
    vec3 f0 = mix(vec3(.04), uBase, uMetal), alb = uBase * (1. - uMetal);
    vec4 c0 = r * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a4 = min(c0.x * c0.x, exp2(-9.28 * nv)) * c0.x + c0.y; vec2 ab = vec2(-1.04, 1.04) * a4 + c0.zw;
    vec3 fs = f0 * ab.x + ab.y; float ems = 1. - ab.x - ab.y; vec3 fav = f0 + (1. - f0) * .047619, fms = fs * fav / (1. - ems * fav) * ems;
    vec3 col = rad * fs + irr * fms + irr * alb * (1. - fs - fms);
    if (uOutline > 0.) { float e = dot(flat_, v); col *= 1. - uOutline * (1. - smoothstep(.4, 1.5, .5 * e / max(fwidth(e), 1e-5))); }      // a thin outline where a round part turns away
    float alpha = 1.;
  #ifdef FLIP
    alpha = exp(-(vP.y - uFloorY) / uMirrorDepth);
  #endif
    gl_FragColor = uLive > .8 ? vec4(tone(col) + grain(gl_FragCoord.xy) / 255., 1.) : vec4(col * alpha, alpha);      // uLive: 1 straight to the screen, .6 the quick light but added up, 0 the slow light
  }`;

const LINES = /* glsl */`
  uniform vec4 uInk; ${TONE}
  void main() { gl_FragColor = vec4(tone(uInk.rgb), uInk.a); }`;

const FULL = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

/* one slice map of the space round the parts: from how many sides, and from which, light gets there */
const VOLUME = /* glsl */`
  precision highp sampler2DShadow; varying vec2 vUv; uniform sampler2DShadow uSun; uniform mat4 uMat; uniform vec3 uDir, uLo, uSize, uDim; uniform vec2 uTile; uniform float uWeight;
  void main() {
    vec2 c = floor(gl_FragCoord.xy), t = floor(gl_FragCoord.xy / uDim.xy); vec3 i = vec3(c - t * uDim.xy, t.y * uTile.x + t.x);
    if (i.z >= uDim.z) { gl_FragColor = vec4(0.); return; }
    vec3 q = (uMat * vec4(uLo + (i + .5) / uDim * uSize, 1.)).xyz; float s = texture(uSun, q);
    gl_FragColor = s * uWeight * vec4(1., 3. * uDir);
  }`;
/* a cell inside a solid is dark from every side: give it its neighbours' light, or it would darken the surface */
const HEAL = /* glsl */`
  varying vec2 vUv; uniform sampler2D uMap; uniform vec3 uDim; uniform vec2 uTile; uniform float uGain;
  vec4 at(vec3 i) { float row = floor((i.z + .5) / uTile.x); vec2 t = vec2(i.z - row * uTile.x, row); return texelFetch(uMap, ivec2(t * uDim.xy + i.xy), 0) * uGain; }
  void main() {
    vec2 c = floor(gl_FragCoord.xy), t = floor(gl_FragCoord.xy / uDim.xy); vec3 i = vec3(c - t * uDim.xy, t.y * uTile.x + t.x); vec4 me = at(i); if (i.z >= uDim.z) { gl_FragColor = vec4(0.); return; }
    if (me.x > .03) { gl_FragColor = me; return; } vec4 s = vec4(0.); float n = 0.;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 j = i + vec3(x, y, z); if (any(lessThan(j, vec3(0.))) || any(greaterThanEqual(j, uDim))) continue; vec4 o = at(j); if (o.x > .03) { s += o; n += 1.; } }
    gl_FragColor = n > 0. ? s / n : me;
  }`;

const FLOOR_LIGHT = /* glsl */`
  precision highp sampler2DShadow; varying vec2 vUv; uniform sampler2DShadow uSun[4]; uniform mat4 uMat[4]; uniform vec3 uMid; uniform float uFloorY, uHalf, uAge, uSoft;
  float four(sampler2DShadow t, mat4 m, vec4 p) { vec3 q = (m * p).xyz; vec2 a = vec2(.93, .37) * uSoft, b = vec2(-a.y, a.x); return .25 * (texture(t, vec3(q.xy + a, q.z)) + texture(t, vec3(q.xy - a, q.z)) + texture(t, vec3(q.xy + b, q.z)) + texture(t, vec3(q.xy - b, q.z))); }
  void main() {
    vec4 p = vec4(uMid.x + (vUv.x * 2. - 1.) * uHalf, uFloorY, uMid.z + (vUv.y * 2. - 1.) * uHalf, 1.); float s = 0.;
    s = four(uSun[0], uMat[0], p) + four(uSun[1], uMat[1], p) + four(uSun[2], uMat[2], p) + four(uSun[3], uMat[3], p);
    gl_FragColor = vec4(vec3(s * .25), uAge);
  }`;
const FLOOR = /* glsl */`
  precision highp sampler2D; varying vec2 vUv; varying vec4 vAt; uniform sampler2D uMap; uniform vec4 uShade; uniform vec2 uOpen; uniform float uSide, uReach, uFade, uCurve;
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }
  /* away from the parts the single shadows lie side by side and show as streaks: the weaker the shadow, the softer the map is read */
  float light(vec2 p) {
    float l = mix(5., 1., smoothstep(.12, .6, 1. - textureLod(uMap, p, 5.).r)); vec2 e = vec2(.75, -.75) * exp2(l) / 1024.;
    return clamp(.25 * (textureLod(uMap, p + e.xx, l).r + textureLod(uMap, p + e.xy, l).r + textureLod(uMap, p + e.yx, l).r + textureLod(uMap, p + e.yy, l).r), 0., 1.);
  }
  void main() {
    float d = length(vUv * 2. - 1.); if (d >= uReach) { gl_FragColor = vec4(0.); return; } float a = pow(1. - light(vUv), uCurve) * uShade.a * (1. - smoothstep(uReach * uFade, uReach, d)) * uSide;
    vec2 e = 1. - uOpen * smoothstep(vec2(.92, .88), vec2(1.), abs(vAt.xy / vAt.w)); a *= e.x * e.y;      // where the page goes on beside the picture a shadow runs out before the edge, or it would end in a line
    a = clamp(a + grain(gl_FragCoord.xy) / 255., 0., 1.); gl_FragColor = vec4(uShade.rgb * a + grain(gl_FragCoord.yx + 17.) / 255., a);
  }`;

/* what the floor mirrors: the parts upside down, drawn small. How high a part stands above the floor is read from the
   depth of that picture. The higher, the softer: first the height of what can blur as far as each spot, then a blur as wide as that */
const SPIRAL = /* glsl */`vec2 spiral(int i, float n) { float a = float(i) * 2.399963; return vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / n); }`;
const HEIGHT = /* glsl */`
  varying vec2 vUv; uniform sampler2D uDepth; uniform mat4 uBack; uniform vec2 uWide; uniform float uFloorY, uTop; ${SPIRAL}
  void main() {
    float s = 0., n = 0.;
    for (int i = 0; i < 28; i++) { vec2 o = spiral(i, 28.); o *= length(o); vec2 p = vUv + o * uWide; float z = texture2D(uDepth, p).r; if (z >= 1.) continue; vec4 w = uBack * vec4(vec3(p, z) * 2. - 1., 1.); float h = max(0., uFloorY - w.y / w.w), k = smoothstep(.6, 1.2, (h + .01 * uTop) / (length(o) * uTop)); s += k * h; n += k; }
    gl_FragColor = vec4(n > .01 ? s / n : 0., 0., 0., 1.);
  }`;
const SOFTEN = /* glsl */`
  varying vec2 vUv; uniform sampler2D uMap, uHigh; uniform vec2 uSpread, uSize; ${SPIRAL}
  void main() {
    vec2 r = uSpread * texture2D(uHigh, vUv).r; float lod = log2(max(1., sqrt(r.x * uSize.x * r.y * uSize.y) * .42)), n = 0.; vec4 c = vec4(0.);
    for (int i = 0; i < 24; i++) { vec2 o = spiral(i, 24.); float k = exp(-2.2 * dot(o, o)); c += k * textureLod(uMap, vUv + o * r, lod); n += k; }
    gl_FragColor = c / n;
  }`;
const MIRROR = /* glsl */`
  varying vec2 vUv; uniform sampler2D uMap; uniform float uStrength; ${TONE}
  void main() { vec4 c = texture2D(uMap, vUv); float a = clamp(c.a, 0., 1.) * uStrength * smoothstep(0., .14, vUv.y); gl_FragColor = vec4(tone(c.rgb / max(c.a, 1e-4)) * a + grain(gl_FragCoord.xy) / 255., a); }`;      // runs out before the lower edge, or it would end in a line there

const BACKDROP = /* glsl */`
  varying vec2 vUv; uniform vec3 uFrom, uTo; uniform vec4 uShape;       // centre, and how far it reaches across and up. Nothing across: a plain top-to-bottom run
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }
  void main() { vec2 q = vUv - uShape.xy; float k = uShape.z > 0. ? length(q / uShape.zw) : -q.y / uShape.w; k = smoothstep(0., 1., k); gl_FragColor = vec4(mix(uFrom, uTo, k) + (grain(gl_FragCoord.xy) + grain(gl_FragCoord.yx + 17.)) / 255., 1.); }`;

const SHOW = /* glsl */`
  varying vec2 vUv; uniform sampler2D uA, uB, uIds, uDrawn; uniform vec3 uCount, uAccent; uniform float uHot, uLines; ${TONE}
  float on(ivec2 p) { vec4 i = texelFetch(uIds, p, 0); return abs(i.r * 65280. + i.g * 255. - uHot) < .5 ? 1. : 0.; }
  void main() {
    vec4 c = mix(texture2D(uA, vUv) * uCount.x, texture2D(uB, vUv) * uCount.y, uCount.z); c.a = clamp(c.a, 0., 1.);
    vec3 rgb = c.a > .001 ? tone(c.rgb / c.a) : vec3(0.);
    vec4 l = texture2D(uDrawn, vUv) * uLines; l /= max(1., l.a); float a = l.a + c.a * (1. - l.a); if (a > .001) rgb = (l.rgb + rgb * c.a * (1. - l.a)) / a; c.a = a;
    if (uHot > .5) { ivec2 p = ivec2(gl_FragCoord.xy); float me = on(p), near = 0.; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) if (x * x + y * y < 6) near += on(p + ivec2(x, y)); near /= 21.;
      float line = smoothstep(0., .5, near) * (1. - smoothstep(.5, 1., near)); rgb = mix(rgb, uAccent, me * .1); c = vec4(mix(rgb, uAccent, line), max(c.a, line)); rgb = c.rgb; }
    gl_FragColor = vec4((rgb + grain(gl_FragCoord.xy) / 255.) * c.a, c.a);
  }`;

const list = (a) => a.map((x) => (+x).toFixed(5)).join(', ');
const PANEL = /* glsl */`
  float panel(vec3 d, vec3 c, vec3 up, vec2 half_, float soft, out vec2 q) { float z = dot(d, c); vec3 r = normalize(cross(up, c)), u = cross(c, r); q = vec2(dot(d, r), dot(d, u)) / max(z, 1e-4); if (z <= 0.) return 0.; vec2 e = 1. - smoothstep(half_ - soft, half_ + soft, abs(q)); return e.x * e.y; }`;
const lamp = (l) => `{ vec2 q; float m = panel(d, normalize(vec3(${list(l.dir)})), vec3(${list(l.up || [0, 1, 0])}), vec2(${list(l.size)}), ${list([l.soft ?? 0.08])}, q); vec3 k = vec3(${list(l.color || [1, 1, 1])}) * ${list([l.power])} * mix(1., ${list([l.fade ?? 1])}, clamp(q.y / ${list([l.size[1]])} * .5 + .5, 0., 1.)); c = ${l.flag ? 'mix(c, k, m)' : 'c + k * m'}; }`;

/* ---- the view -------------------------------------------------------------- */
/* The host hears: cad:used, cad:locked (scrolled over it without a click before), cad:part (what is under the pointer, or null), cad:apart (true or false, when it is told to),
   cad:ready (it can be used: after the start, and again after the graphics card has come back), cad:lost and cad:restored (the graphics card), cad:failed ('slow', 'shader' or 'error': this machine can't show it).
   home, apart: how the model is first seen, together and apart: { yaw, pitch, zoom, x, y }. axis: the line that `radial` leads away from. still: if there is a still picture, the first one drawn is shown only when it is finished */
export function createView(host, { parts, look, home, apart = null, axis = { along: 'x', through: [0, 0, 0] }, label = '3D model', reduce = false, samples = 96, still = host.querySelector('.cad__still') }) {
  const clean = parts.map(tidy), tris = clean.reduce((n, p) => n + p.tris, 0); if (!tris) throw new Error('cad-view: nothing to draw, no part has triangles');
  let lost = false, dead = false, ended = false, weak = tris > 8e5, yes; const tell = new Set(), prepared = new Promise((r) => { yes = r; }), fail = (why) => { if (!dead) { lost = dead = true; yes(false); for (const f of [...tell]) f(); setTimeout(() => host.dispatchEvent(new CustomEvent('cad:failed', { detail: why }))); } };       // it can't work here: the page shows its still picture instead
  /* asked for here: three.js would fall back to WebGL 1, which can't compile any of this */
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { antialias: true, alpha: true, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('cad-view: no WebGL 2, or none that can add up light');
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl }); renderer.debug.checkShaderErrors = false;      // done once for all of them, in start()
  canvas.className = 'cad__canvas'; canvas.tabIndex = 0; host.prepend(canvas);
  canvas.setAttribute('role', 'application'); canvas.setAttribute('aria-label', label + '. Arrow keys turn it, plus and minus zoom, 0 goes back to the start.');
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setClearColor(0, 0); renderer.autoClear = false;
  const small = matchMedia('(any-pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700, MAP = small ? 1024 : 2048;
  const half = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };

  /* ---- light: the lamps drawn once onto a globe, the main one apart from the rest ---- */
  const globe = (body) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 vD; ${PANEL} void main() { vec3 d = normalize(vD), c = vec3(0.); ${body} gl_FragColor = vec4(max(c, 0.), 1.); }` });
  const { sky } = look, dome = `float y = d.y; c = mix(vec3(${list(sky.mid)}), y > 0. ? vec3(${list(sky.top)}) : vec3(${list(sky.low)}), pow(abs(y), ${list([sky.curve ?? 0.7])}));`;
  const globes = [globe(dome + look.panels.map(lamp).join('\n')), globe(lamp({ ...look.key, flag: false }))], mip = 8;      // three makes these maps from a cube of 256, 2 ** 8
  function* lamps() {
    const pmrem = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32)); s.add(ball);
    for (const [i, slot] of [shared.uFill, shared.uKey].entries()) { ball.material = globes[i]; slot.value = pmrem.fromScene(s, 0, 0.1, 100).texture; yield; }
    ball.geometry.dispose(); pmrem.dispose();
  }

  /* ---- uniforms every surface shares ---- */
  const u = (value) => ({ value });
  const shared = {
    uT: u(0), uLag: u(0.55), uSize: u(1), uFlip: u(0), uFloorY: u(0), uExposure: u(look.exposure), uContrast: u(look.contrast), uEye: u(new THREE.Vector3()), uMid: u(new THREE.Vector3()), uHeart: u(new THREE.Vector3()), uNudge: u(new THREE.Vector3()), uFar: u(500), uNear: u(500), uShot: u(0), uWide: u(0), uClose: u(0), uLive: u(1), uBounce: u(look.bounce), uOutline: u(look.edges.outline || 0),
    uLampWide: u(0.7 * clamp((look.key.size[0] - 0.65) / 0.25)), uMirrorDepth: u(1), uFill: u(null), uKey: u(null), uUnder: u(null), uUnderAt: u(new THREE.Vector4()),
  };
  for (const e of [0, 1]) Object.assign(shared, { ['uVol' + e]: u(null), ['uLo' + e]: u(new THREE.Vector3()), ['uInv' + e]: u(new THREE.Vector3()), ['uDim' + e]: u(new THREE.Vector3(1, 1, 1)), ['uTile' + e]: u(new THREE.Vector2(1, 1)) });
  const defines = { CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(2 ** mip, 112)), CUBEUV_TEXEL_HEIGHT: 1 / (4 * 2 ** mip), CUBEUV_MAX_MIP: mip.toFixed(1) };

  /* ---- a depth picture of the parts from one direction ---- */
  function Sun(size) {
    const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false });
    const depth = target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedShortType); depth.compareFunction = THREE.LessEqualCompare; depth.magFilter = depth.minFilter = THREE.LinearFilter;
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2), matrix = new THREE.Matrix4(), dir = new THREE.Vector3(), texel = new THREE.Vector2(), BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    return { depth, matrix, dir, texel, shoot(d, mid, R) {
      dir.copy(d); cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 0; cam.far = R * 2.04; cam.up.set(0, Math.abs(d.y) > 0.9 ? 0 : 1, Math.abs(d.y) > 0.9 ? 1 : 0); cam.position.copy(mid).addScaledVector(d, R * 1.02); cam.lookAt(mid); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      matrix.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); texel.set(2 * R / size, 1 / size);
      scene.overrideMaterial = depthOnly; lines.visible = false; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); scene.overrideMaterial = null; lines.visible = true;
    } };
  }
  const sunA = [0, 1, 2, 3].map(() => Sun(MAP / 2)), sunK = [0, 1].map(() => Sun(MAP)), sunL = Sun(384), sunF = [0, 1, 2, 3].map(() => Sun(512));
  Object.assign(shared, { uSunA: u(sunA.map((x) => x.depth)), uMatA: u(sunA.map((x) => x.matrix)), uDirA: u(sunA.map((x) => x.dir)), uTexA: u(sunA[0].texel), uSunK: u(sunK.map((x) => x.depth)), uMatK: u(sunK.map((x) => x.matrix)), uDirK: u(sunK.map((x) => x.dir)), uTexK: u(sunK[0].texel), uSunL: u(sunL.depth), uMatL: u(sunL.matrix), uDirL: u(sunL.dir), uTexL: u(sunL.texel) });

  /* ---- the parts ---- */
  const scene = new THREE.Scene(), solids = new THREE.Group(), lines = new THREE.Group(), mirror = new THREE.Scene(); scene.add(solids, lines);
  const deep = (extra) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...shared, uFlip: u(0) }, vertexShader: MOVE + 'void main() { place(position); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.); }', colorWrite: false, ...extra }), depthOnly = deep(), depthFirst = deep({ polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 16 });
  const ids = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...shared, uFlip: u(0) }, vertexShader: MOVE + 'varying float vCopy; void main() { place(position); vCopy = float(gl_InstanceID); }', fragmentShader: 'varying float vId, vCopy; void main() { float i = floor(vId + .5), c = floor(vCopy + .5); gl_FragColor = vec4(floor(i / 256.), mod(i, 256.), mod(c, 256.), 255. - floor(c / 256.)) / 255.; }' });
  const surface = (m, open, flip) => { const both = {}, uniforms = { ...shared, uFlip: u(flip ? 1 : 0), uBehind: u(open ? 1 : 0), uBase: u(vec(m.base)), uMetal: u(m.metal), uRough: u(m.rough), uTurned: u(m.turned || 0), uGrain: u(new THREE.Vector2(...(m.grain || [1, 0]))) }; for (const k of flip ? ['quick'] : ['quick', 'slow']) { both[k] = new THREE.ShaderMaterial({ defines: { ...defines, ...(k === 'slow' && { SLOW: 1 }), ...(flip && { FLIP: 1 }) }, uniforms, vertexShader: MOVE + 'void main() { place(position); vN = normalAt(normal); }', fragmentShader: SURFACE, side: THREE.DoubleSide, polygonOffset: !flip, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); both[k].userData = both; } return both.quick; };
  let shader = 'quick'; const shade = (k) => { if (k !== shader) { shader = k; for (const m of solids.children) m.material = Array.isArray(m.material) ? m.material.map((x) => x.userData[k]) : m.material.userData[k]; } };
  const mats = new Map(), mat = (name, open) => { const key = (open ? 'open ' : 'closed ') + name; if (!mats.has(key)) { const m = look.materials[name] || PLAIN, lum = m.base[0] * 0.21 + m.base[1] * 0.72 + m.base[2] * 0.07, e = lum < 0.12 ? look.edges.dark : look.edges.light;
    mats.set(key, { solid: surface(m, open), mirrored: look.mirror && surface(m, open, true), line: new THREE.ShaderMaterial({ uniforms: { ...shared, uFlip: u(0), uInk: u(new THREE.Vector4(...e)) }, vertexShader: MOVE + 'void main() { place(position); }', fragmentShader: LINES, transparent: true, depthWrite: false }) }); } return mats.get(key); };
  clean.forEach(({ g, at: spots, edges }) => {
    const n = spots.length, at = new Float32Array(n * 16); spots.forEach((m, i) => m.toArray(at, i * 16));
    const copies = { iAt: new THREE.InstancedBufferAttribute(at, 16), iTo: new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), iOrder: new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2) };
    const make = (attrs, index = null) => { const q = new THREE.InstancedBufferGeometry(); q.instanceCount = n; q.setIndex(index); q.boundingSphere = new THREE.Sphere(); for (const [name, a] of Object.entries({ ...attrs, ...copies })) if (a) q.setAttribute(name, a); return q; };
    const body = make({ position: g?.attributes.position, normal: g?.attributes.normal }, g?.index), mesh = new THREE.Mesh(body), line = new THREE.LineSegments(make({ position: new THREE.BufferAttribute(edges, 3) })); body.groups = g?.groups || [];
    mesh.visible = n > 0; line.visible = n > 0 && edges.length > 5; mesh.frustumCulled = line.frustumCulled = false; mesh.matrixAutoUpdate = line.matrixAutoUpdate = false; line.renderOrder = 2; solids.add(mesh); if (look.edges.light[3] || look.edges.dark[3]) lines.add(line);
    if (look.mirror) { const f = new THREE.Mesh(body); f.visible = n > 0; f.frustumCulled = false; f.matrixAutoUpdate = false; f.renderOrder = 1; mirror.add(f); }
  });
  /* its finish. A part with several colours has a list, and geometry.groups to match */
  function dress(p, k) { const ms = [p.material].flat().map((name) => mat(name, clean[k].open)), each = (x) => (ms.length > 1 && solids.children[k].geometry.groups.length ? ms.map((m) => m[x]) : ms[0][x]); solids.children[k].material = each('solid'); for (const [g, m] of [[lines, ms[0].line], [mirror, each('mirrored')]]) if (g.children[k]) g.children[k].material = m; }
  parts.forEach(dress);

  /* how far each copy goes, when it leaves, and the room the model then takes. The editor asks for it again after every change */
  const LAG = 0.55, corners = [[], []], outer = [[], []], ends = [new THREE.Box3(), new THREE.Box3()], mids = [new THREE.Vector3(), new THREE.Vector3()], radii = [1, 1], low = [0, 0]; let moves = false, floorHalf = 1;
  function layOut() {
    const ways = clean.map(({ copy }, k) => copy.map((i) => goes(parts[k], i))), orders = ways.flat().map((s) => num(s.order)), first = orders.reduce((a, b) => Math.min(a, b)), most = orders.reduce((a, b) => Math.max(a, b)) - first; shared.uLag.value = most ? LAG : 0;      // all leave at once: no waiting at the end
    for (const e of [0, 1]) { corners[e].length = 0; ends[e].makeEmpty(); }
    clean.forEach(({ box: b, at }, k) => { const { iTo, iOrder } = solids.children[k].geometry.attributes, middle = b.getCenter(new THREE.Vector3()); iTo.needsUpdate = iOrder.needsUpdate = true;
      at.forEach((m, i) => { const s = ways[k][i], d = straight(middle.clone().applyMatrix4(m), axis, s.about).multiplyScalar(num(s.radial)).add(vec([0, 1, 2].map((c) => num(s.to?.[c])))); iTo.setXYZ(i, d.x, d.y, d.z); iOrder.setXY(i, most && (num(s.order) - first) / most, k + 1);
        for (let c = 0; c < 8; c++) { const v = new THREE.Vector3(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).applyMatrix4(m), w = v.clone().add(d); corners[0].push(v); corners[1].push(w); ends[0].expandByPoint(v); ends[1].expandByPoint(w); } }); });
    ends.forEach((b, e) => { b.getCenter(mids[e]); radii[e] = corners[e].reduce((r, v) => Math.max(r, v.distanceTo(mids[e])), 0); low[e] = b.min.y - (look.floor.gap ?? 0) * radii[0]; outer[e] = bounds(corners[e]); });
    moves = corners[0].some((v, i) => v.distanceTo(corners[1][i]) > radii[0] * 1e-4); floorHalf = radii[1] * 1.7;
  }
  /* of thousands of corners, those that bound the picture */
  function bounds(all) { if (all.length < 3000) return [...all]; const s = new Set(); for (let i = 0; i < 240; i++) { const d = anywhere(i); let top = -Infinity, best; for (const v of all) { const x = v.dot(d); if (x > top) { top = x; best = v; } } s.add(best); } return [...s]; }
  layOut(); const floorAt = (s) => low[0] + Math.min(0, low[1] - low[0]) * s;
  shared.uHeart.value.copy(mids[0]); shared.uNear.value = radii[0] * (look.studio || 3.2); shared.uWide.value = radii[0] * 0.045; shared.uClose.value = radii[0] * 0.2; shared.uMirrorDepth.value = radii[0] * (look.mirror?.depth || 1); shared.uSize.value = radii[0] / 108.75;
  const midAt = (s, out) => out.lerpVectors(mids[0], mids[1], s), radiusAt = (s) => radii[0] + (radii[1] - radii[0]) * s, reach = (s) => Math.max(radiusAt(s), s < 1 ? radii[0] + mids[0].distanceTo(mids[1]) * s : 0);

  /* ---- full-frame passes ---- */
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), null), quad = new THREE.Scene(); tri.frustumCulled = false; quad.add(tri);
  function pass(material, target, clear) { tri.material = material; renderer.setRenderTarget(target); if (clear) renderer.clear(); renderer.render(quad, flat); }
  const plain = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: 'precision highp sampler2D;' + fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
  const ADD = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
  const OVER = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const AGE = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  /* the sums have 16 bits: without a little noise, nearly equal numbers all round the same way and leave rings on smooth faces */
  const addMat = plain(`varying vec2 vUv; uniform sampler2D uMap; uniform float uNth;
    void main() { vec4 c = texture2D(uMap, vUv); float k = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uNth, vec2(.06711056, .00583715)))) - .5; c.rgb += k * exp2(floor(log2(max(c.rgb * uNth, 1e-5))) - 10.); gl_FragColor = c; }`, { uMap: u(null), uNth: u(1) }, ADD);
  const show = plain(SHOW, { uA: u(null), uB: u(null), uIds: u(null), uDrawn: u(null), uLines: u(0), uCount: u(new THREE.Vector3()), uAccent: u(vec(MARK)), uHot: u(0), uExposure: shared.uExposure, uContrast: shared.uContrast }, OVER);

  const backdrop = look.backdrop && plain(BACKDROP, { uFrom: u(vec(look.backdrop.from)), uTo: u(vec(look.backdrop.to)), uShape: u(new THREE.Vector4(...look.backdrop.shape)) });
  function under() { renderer.setRenderTarget(null); renderer.clear(); if (backdrop) pass(backdrop, null); renderer.render(groundScene, wide); if (look.mirror) pass(mirrorShow, null); }
  /* the mirrored parts: always in the quick light, so the floor looks the same in motion and at rest */
  const heightMat = look.mirror && plain(HEIGHT, { uDepth: u(null), uBack: u(new THREE.Matrix4()), uWide: u(new THREE.Vector2()), uTop: u(1), uFloorY: shared.uFloorY }), softMat = look.mirror && plain(SOFTEN, { uMap: u(null), uHigh: u(null), uSpread: u(new THREE.Vector2()), uSize: u(new THREE.Vector2()) }), mirrorShow = look.mirror && plain(MIRROR, { uMap: u(null), uStrength: u(0), uExposure: shared.uExposure, uContrast: shared.uContrast }, OVER);
  function reflect(k) {
    if (!look.mirror) return; glass(k); const up = (camera.position.y - shared.uFloorY.value) / camera.position.distanceTo(shared.uMid.value), side = clamp(up * 8); mirrorShow.uniforms.uStrength.value = look.mirror.strength * side; if (!side) return;
    const top = radii[0] * 1.3, b = look.mirror.blur * now.zoom / span; softMat.uniforms.uSpread.value.set(b / camera.aspect, b * clamp((look.mirror.stretch ?? 1) / Math.max(up, 0.05), 1, 3)); softMat.uniforms.uSize.value.set(M0.width, M0.height); heightMat.uniforms.uTop.value = top; heightMat.uniforms.uWide.value.copy(softMat.uniforms.uSpread.value).multiplyScalar(top);
    heightMat.uniforms.uBack.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); shared.uLive.value = 0.6; shared.uNudge.value.set(0, 0, 0); renderer.setRenderTarget(M0); renderer.clear(); renderer.render(mirror, camera); pass(heightMat, MH, true); pass(softMat, M1, true); shared.uLive.value = 1;
  }

  /* ---- light in the space round the parts, for both ends of the movement ---- */
  const upward = (i) => { const [a, b] = r2(i), r = Math.sqrt(b) * (look.floor.spread ?? 1); return new THREE.Vector3(Math.cos(a * TAU) * r, Math.sqrt(1 - r * r), Math.sin(a * TAU) * r); };
  const keyDir = vec(look.key.dir).normalize(), keyR = vec(look.key.up || [0, 1, 0]).cross(keyDir).normalize(), keyU = keyDir.clone().cross(keyR);
  const onKey = (i) => { const [a, b] = r2(i); return keyDir.clone().addScaledVector(keyR, (a * 2 - 1) * look.key.size[0]).addScaledVector(keyU, (b * 2 - 1) * look.key.size[1]).normalize(); };
  const N = small ? 48 : 72, gather = plain(VOLUME, { uSun: u(sunA[0].depth), uMat: u(sunA[0].matrix), uDir: u(sunA[0].dir), uLo: u(new THREE.Vector3()), uSize: u(new THREE.Vector3()), uDim: u(new THREE.Vector3()), uTile: u(new THREE.Vector2()), uWeight: u(1 / N) }, ADD), heal = plain(HEAL, { uMap: u(null), uGain: u(1), uDim: gather.uniforms.uDim, uTile: gather.uniforms.uTile });
  const baked = [];
  function* volumes(which = moves ? [0, 1] : [0]) {
    const m = gather, open = new Set(); if (!baked[0]) for (const x of [...sunK, ...sunA]) x.shoot(keyDir, mids[0], radii[0]);          // every map has to exist before a surface reads it
    try { for (const e of which) {
      const b = ends[e].clone().expandByScalar(radii[0] * 0.08), size = b.getSize(new THREE.Vector3()), cell = Math.max(size.x, size.y, size.z) / (e ? 128 : 72), dim = size.clone().divideScalar(cell).ceil(), across = Math.ceil(Math.sqrt(dim.z * dim.y / dim.x)), tile = new THREE.Vector2(across, Math.ceil(dim.z / across));
      size.copy(dim).multiplyScalar(cell); const raw = new THREE.WebGLRenderTarget(dim.x * tile.x, dim.y * tile.y, half), out = new THREE.WebGLRenderTarget(dim.x * tile.x, dim.y * tile.y, half); m.uniforms.uLo.value.copy(b.min); m.uniforms.uSize.value.copy(size); m.uniforms.uDim.value.copy(dim); m.uniforms.uTile.value.copy(tile); open.add(raw).add(out);
      renderer.setRenderTarget(raw); renderer.clear();
      let i = 0; while (i < (weak ? 24 : N)) { const t = shared.uT.value; shared.uT.value = e; sunA[0].shoot(anywhere(i), mids[e], radii[e]); shared.uT.value = t; pass(m, raw); if (++i % 6 === 0) yield; }
      heal.uniforms.uMap.value = raw.texture; heal.uniforms.uGain.value = N / i; pass(heal, out); raw.dispose(); open.clear(); baked[e]?.dispose(); baked[e] = out;
      for (const k of e || moves ? [e] : [0, 1]) for (const [name, v] of [['uVol', out.texture], ['uLo', b.min.clone()], ['uInv', new THREE.Vector3(1 / size.x, 1 / size.y, 1 / size.z)], ['uDim', dim], ['uTile', tile]]) shared[name + k].value = v; yield;
    } } finally { for (const x of open) x.dispose(); }        // also when it is stopped half way
  }

  /* ---- the floor: a map of how much light reaches it, seen from above ---- */
  const floorMap = new THREE.WebGLRenderTarget(1024, 1024, { ...half, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }), floorMid = u(new THREE.Vector3());
  const floorLight = plain(FLOOR_LIGHT, { uSun: u(sunF.map((s) => s.depth)), uMat: u(sunF.map((s) => s.matrix)), uMid: floorMid, uFloorY: shared.uFloorY, uHalf: u(1), uAge: u(1), uSoft: u(2.4 / 512) }, AGE);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; varying vec4 vAt; void main() { vUv = vec2(uv.x, 1. - uv.y); vAt = gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: FLOOR, uniforms: { uOpen: u(new THREE.Vector2()), uMap: u(floorMap.texture), uShade: u(new THREE.Vector4(...look.floor.tint, look.floor.strength)), uSide: u(1), uReach: u(1), uCurve: u(look.floor.curve ?? 1), uFade: u(look.floor.near ?? 0.35) }, depthTest: false, depthWrite: false, ...OVER })), groundScene = new THREE.Scene(); groundScene.add(ground); ground.frustumCulled = false;
  let floorI = 0, floorN = 0, floorS = 0; shared.uUnder.value = floorMap.texture;
  function floorStep(fresh) {
    const s = pose(), mid = midAt(s, floorMid.value), R = reach(s); shared.uFloorY.value = floorAt(s);
    for (const f of fresh && weak ? [sunF[floorI % 4]] : sunF) { const i = floorI++; f.shoot(frac(i * 0.6180339887) < look.floor.key ? onKey(i) : upward(i), mid, R); }
    floorN = fresh ? Math.min(floorN, clamp(0.1 / Math.max(1e-6, Math.abs(s - floorS)), 6, 30)) + 1 : floorN + 1; floorS = s;      // while the parts move only the last few count, and more of them the slower they are: the shadow would tremble
    floorLight.uniforms.uHalf.value = floorHalf; floorLight.uniforms.uAge.value = floorN < 2 ? 1 : 1 / floorN; pass(floorLight, floorMap);
  }

  const floorAnew = () => { floorN = 0; for (let i = 0; i < (weak ? 5 : 12); i++) floorStep(false); };

  /* ---- where the camera is ---- */
  const camera = new THREE.PerspectiveCamera(look.lens || 26, 1.6, 1, 5000), wide = camera.clone();
  const { yaw, pitch, zoom = 1, x = 0, y = 0 } = home, now = { yaw, pitch, zoom, x, y }, goal = { ...now }, opening = { home, apart }; let spin = 0, spinP = 0, turned = false, flight = null;      // turned: the visitor has chosen a direction of his own
  const dirOf = (o, out) => out.set(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch));
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(), ABOVE = new THREE.Vector3();
  function fit(e, out) {           // the closest place from which everything is in the picture, and centred there: in the same way in a wide picture as in a tall one
    /* together no larger than on the still picture, which is 16:10, or 4:5 on a phone: a long model would jump when the box is wider than that. Apart it may have all the width */
    const tv = Math.tan(camera.fov * Math.PI / 360) * 0.84, th = tv * (e ? camera.aspect : Math.min(camera.aspect, camera.aspect > 1 ? 1.6 : 0.8)) * 1.05; let cx = 0, cy = 0, dist = radii[e] * 4;
    for (let k = 0; k < 5; k++) { let need = -1e9, l = 1e9, r = -1e9, b = 1e9, t = -1e9;
      for (const v of outer[e]) { C.subVectors(v, mids[e]); const x = C.dot(RIGHT) - cx, y = C.dot(ABOVE) - cy, z = C.dot(A), deep = Math.max(dist - z, dist * 0.05); need = Math.max(need, z + Math.abs(x) / th, z + Math.abs(y) / tv); l = Math.min(l, x / deep); r = Math.max(r, x / deep); b = Math.min(b, y / deep); t = Math.max(t, y / deep); }
      dist = need; if (k < 4) { cx += (l + r) / 2 * dist; cy += (b + t) / 2 * dist; } }
    out.copy(mids[e]).addScaledVector(RIGHT, cx).addScaledVector(ABOVE, cy); return dist;
  }
  /* where the camera stands and what it looks at, somewhat below the middle. While parts are moved in the editor the place for the apart end stays what it was (`stand`), so that nothing jumps under the pointer */
  let stand = null, least = 1;
  function whole(s, free = false) {
    dirOf(now, A); RIGHT.crossVectors(UP, A).normalize(); ABOVE.crossVectors(A, RIGHT); const at = new THREE.Vector3(), a1 = new THREE.Vector3(), d0 = fit(0, at); let d1 = fit(1, a1); if (stand && !free) { d1 += (stand.dist - d1) * stand.k; a1.lerp(stand.at, stand.k); }
    const dist = d0 + (d1 - d0) * s, high = dist * Math.tan(camera.fov * Math.PI / 360) * 2; at.lerp(a1, s).addScaledVector(ABOVE, -high * 0.035); return { dist, at, high, d1, a1 };
  }
  let span = 100, px = 0, py = 0; const cut = (dx, dy) => camera.setViewOffset(W, H, px + dx, py + dy, W, H);      // the piece of the lens picture that is shown
  function aim() {
    if (backdrop) backdrop.uniforms.uShape.value.z = look.backdrop.shape[2] * (1 + (Math.min(1, 1.6 / camera.aspect) - 1) * (1 - pose()));      // the light behind it: together no wider than on the still picture, apart as wide as the parts
    const s = pose(), floorY = shared.uFloorY.value = floorAt(s), { dist, at, high } = whole(s); span = high; least = stand ? Math.min(1, dist / whole(s, true).dist) : 1;
    /* zooming and moving sideways only choose another piece of the lens picture. The camera stays where it is: it cannot end up inside a part, and what is under the pointer stays there */
    const k = radii[0] / span * now.zoom * H; px = now.x * k; py = -now.y * k; camera.zoom = now.zoom;
    camera.position.copy(at).addScaledVector(A, dist); camera.up.copy(UP); camera.lookAt(at);
    const R = reach(s) * (look.mirror ? 2.2 : 1.15) + at.distanceTo(midAt(s, B)); camera.near = Math.max(dist * 0.02, dist - R); camera.far = dist + R; cut(0, 0); camera.updateMatrixWorld(); wide.copy(camera); wide.near = dist * 0.02; wide.far = dist + floorHalf * 4; wide.updateProjectionMatrix();
    shared.uEye.value.copy(camera.position); midAt(s, shared.uMid.value); shared.uFar.value = radiusAt(s) * (look.studio || 3.2) / (look.drift ?? 1); ground.position.set(floorMid.value.x, floorY, floorMid.value.z); ground.scale.set(floorHalf, 1, floorHalf); shared.uUnderAt.value.set(floorMid.value.x, floorMid.value.z, 0.5 / floorHalf, look.floor.strength); ground.material.uniforms.uReach.value = Math.min(1, radiusAt(s) * (look.floor.reach ?? 2.6) / floorHalf); ground.material.uniforms.uSide.value = clamp((camera.position.y - floorY) / dist * 8);
  }
  /* what is on screen in the numbers of an opening view, which has no `stand`: what lies in the middle of the picture keeps its size and its place */
  function seen() {
    if (!stand) return { ...now }; const s = pose(), a = whole(s), b = whole(s, true), R = radii[0], tan = a.high / a.dist / 2; let sum = 0, all = 0;
    for (const v of corners[s > 0.5 ? 1 : 0]) { C.subVectors(v, a.at); const deep = a.dist - C.dot(A), side = deep * R / a.dist, half = tan * deep / now.zoom, k = Math.max(0, 1 - Math.abs(C.dot(RIGHT) - now.x * side) / half / camera.aspect) * Math.max(0, 1 - Math.abs(C.dot(ABOVE) - now.y * side) / half); if (deep > 0) { sum += deep * k; all += k; } }
    const deep = all ? sum / all : a.dist, k = R * deep / a.dist, p = a.at.addScaledVector(RIGHT, now.x * k).addScaledVector(ABOVE, now.y * k).addScaledVector(A, a.dist - deep).sub(b.at), far = b.dist - p.dot(A), n = b.dist / far / R; return { ...now, zoom: now.zoom * far / deep, x: p.dot(RIGHT) * n, y: p.dot(ABOVE) * n };
  }
  /* the places, the order, the finishes or the main axis of `parts` have changed */
  function update() {
    if (t > 0.5) { const { d1, a1 } = whole(1); stand = { dist: d1, at: a1, k: 1 }; } layOut(); shade('quick'); parts.forEach(dress); stale = true; if (ready && !lost) { lightLive(); floorStep(true); } stir();
  }

  /* ---- how fast is this machine? ----
     A mark follows every picture to the graphics card and tells when it is through. Never more than two moving pictures
     are on their way, so a slow machine draws fewer of them, but the page still scrolls and answers. A machine that
     can't keep up while the model turns gets fewer pixels; at rest it gets all of them again, only put together from
     fewer samples. `weak` is one that also needs the light looked up less often. */
  const LESS = [1, 0.75, 0.55, 0.4], marks = [], took = []; let less = 0, before = 0, smooth = 0, tries = 2, fixed = false, enough = samples, gaveUp = 0, spent = 0, through = 0;
  const handed = () => { const f = !lost && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (f) marks.push([f, nB]); gl.flush(); };      // no answer: the card has just dropped out, and the event about it is on its way
  const waiting = () => { while (marks.length && gl.clientWaitSync(marks[0][0], 0, 0) !== gl.TIMEOUT_EXPIRED) { const [f, n] = marks.shift(); gl.deleteSync(f); through = n; } return marks.length; };      // through: how many of the exact samples are done
  function judge(ms) {
    if (fixed || took.push(ms) < 6) return; const m = took.sort((a, b) => a - b)[3]; took.length = 0;
    if (m > 28) { smooth = 0; if (before && m > before * 0.88) { less--; fixed = true; } else if (less < 3) { before = m; less++; } }       // no better with fewer pixels: then it is the triangles, or a browser that saves power
    else { before = 0; if (less && tries && ++smooth > 14) { smooth = 0; tries--; less--; } }
  }

  /* ---- pictures ---- */
  let t = 0, goalT = 0, W = 1, H = 1, S, L, sumA, sumB, sumL, idMap, M0, MH, M1, nA = 0, nB = 0, nL = 0, sharp = false, named = false, room = null, shaped = 0, overlay = null;      // overlay: what the editor draws on top of every picture
  const pose = () => travel(t * (1 + shared.uLag.value)), WARM = 8, LINE = 1.3;      // the pose goes as far as the parts that leave first: camera, shadows and light go with them, so nothing leaves the picture on the way. LINE: how wide the thin lines are at rest, in pixels. The quick picture draws them 1 to 1.4 wide, as the machine likes
  function sized() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(6e6 / (w * h)));      // 6 million pixels: enough for the whole screen of most laptops. Below its own size the picture would be stretched, and thin lines get blurred
    room = [w, h, ratio]; shaped = 0; shape(1); [W, H] = [canvas.width, canvas.height]; camera.aspect = w / h; ground.material.uniforms.uOpen.value.set(...[w < innerWidth - 1, h < innerHeight - 1].map((beside) => (beside && !look.backdrop ? 1 : 0))); fixed = false; before = took.length = 0; tries = 2;
    for (const x of [S, L, sumA, sumB, sumL, idMap]) x?.dispose(); idMap = null; if (M0) M0.k = 0; const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    S = new THREE.WebGLRenderTarget(W, H, { ...half, ...near, depthBuffer: true, depthTexture }); L = new THREE.WebGLRenderTarget(W, H, { ...near, depthBuffer: true, depthTexture, generateMipmaps: false }); sumL = new THREE.WebGLRenderTarget(W, H, half); show.uniforms.uDrawn.value = sumL.texture; sumA = new THREE.WebGLRenderTarget(W, H, half); sumB = new THREE.WebGLRenderTarget(W, H, half);
    show.uniforms.uA.value = sumA.texture; show.uniforms.uB.value = sumB.texture; nA = nB = 0; sharp = named = false; moving = true;
  }
  function shape(k) { if (room && shaped !== k) renderer.setDrawingBufferSize(room[0], room[1], room[2] * (shaped = k)); }       // how many pixels the canvas has: fewer while a slow machine turns the model
  /* what the mirrored parts are drawn into: half as wide as the canvas */
  function glass(k) {
    if (M0?.k === k) return; for (const x of [M0, MH, M1]) x?.dispose(); const w = Math.ceil(W * k / 2), h = Math.ceil(H * k / 2);
    M0 = new THREE.WebGLRenderTarget(w, h, { ...half, samples: 4, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); M0.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); M0.k = k; MH = new THREE.WebGLRenderTarget(Math.ceil(W * k / 12), Math.ceil(H * k / 12), half); M1 = new THREE.WebGLRenderTarget(w, h, half);
    heightMat.uniforms.uDepth.value = M0.depthTexture; softMat.uniforms.uMap.value = M0.texture; softMat.uniforms.uHigh.value = MH.texture; mirrorShow.uniforms.uMap.value = M1.texture;
  }
  /* depth first, so the expensive shader runs once per pixel and not for every part behind another */
  function draw() { const l = lines.visible; if (tris < 1e6) { scene.overrideMaterial = depthFirst; lines.visible = false; renderer.render(scene, camera); scene.overrideMaterial = null; lines.visible = l; } renderer.render(scene, camera); }
  function live() {
    named = false; shared.uT.value = t; aim(); shade('quick'); shared.uLive.value = 1; shared.uNudge.value.set(0, 0, 0); shape(LESS[less]); reflect(LESS[less]); under(); draw(); if (ready) overlay?.();
  }
  function lightLive() { shared.uT.value = t; const s = pose(); sunL.shoot(keyDir, midAt(s, B), reach(s)); }
  function sample(i, sum, refined) {
    const s = pose(), [a, b] = r2(i); shared.uT.value = t; shared.uShot.value = i; midAt(s, B); const R = reach(s); shared.uNudge.value.set(frac(i * 0.8191725) - 0.5, frac(i * 0.6710436) - 0.5, frac(i * 0.5497005) - 0.5).multiplyScalar(0.15);
    if (refined) { sunA.forEach((x, j) => x.shoot(anywhere(i * 4 + j), B, R)); sunK.forEach((x, j) => x.shoot(onKey(i * 2 + j), B, R)); }
    cut(a - 0.5, b - 0.5); shade(refined ? 'slow' : 'quick'); shared.uLive.value = refined ? 0 : 0.6; renderer.setRenderTarget(S); renderer.clear(); lines.visible = false; draw(); addMat.uniforms.uMap.value = S.texture; addMat.uniforms.uNth.value = i + 1; pass(addMat, sum);
    lines.visible = true; if (nL < 32 && lines.children.length) { solids.visible = false; renderer.setRenderTarget(L); renderer.clear(true, false, false); renderer.render(scene, camera); solids.visible = true; addMat.uniforms.uMap.value = L.texture; pass(addMat, sumL); nL++; }
    cut(0, 0);
  }
  /* the quick picture's own light, but added up like the slow one */
  function compose() {
    const c = show.uniforms.uCount.value; c.set(nA ? 1 / nA : 0, nB ? 1 / nB : 0, nB < 12 ? 0 : ease((nB - 12) / (enough * 0.6 - 12))); show.uniforms.uLines.value = nL ? LINE / nL : 0;
    shape(1); aim(); under(); pass(show, null); overlay?.();
  }
  function restart() { nA = nB = nL = spent = through = 0; for (const m of marks) m[1] = 0; sharp = named = false; enough = gaveUp > 1 ? 0 : samples; for (const x of [sumA, sumB, sumL]) { renderer.setRenderTarget(x); renderer.clear(); } }
  const done = () => nA >= WARM && nB >= enough && floorN >= 24;
  function refine(k, ms) {
    if (!nA && !nB) { restart(); aim(); reflect(1); }
    if (nB && ms < 2000) { spent += ms; if (nB < enough && (through > 5 || spent > 2500)) { const each = spent / Math.max(1, through); if (each > 220) { enough = 0; gaveUp++; } else enough = clamp(Math.round(5500 / each), 24, samples); } }      // about five seconds and no more. A machine that would need far longer keeps the quick light, with smooth edges
    for (; k > 0 && !done(); k--) { if (nA < WARM) { sample(nA, sumA, false); nA++; k += 0.5; } else if (nB < enough) { sample(nB, sumB, true); nB++; } if ((nB % 2 || nB >= enough) && floorN < 80) floorStep(false); }
    if (nA >= WARM) compose(); if (done()) sharp = true;
  }
  function drawIds() {
    idMap ||= new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); show.uniforms.uIds.value = idMap.texture; named = true;
    scene.overrideMaterial = ids; lines.visible = false; renderer.setRenderTarget(idMap); renderer.clear(); renderer.render(scene, camera); scene.overrideMaterial = null; lines.visible = true;
  }

  /* ---- the clock: runs only while there is something to do ---- */
  let raf = 0, last = 0, perFrame = 2, ready = false, moving = true, resized = false, onScreen = true, shown = false, scrolled = -1e9, pace = 70, speed = 0, streak = 0, late = 0, stale = false, baking = null;
  function wake() { if (!raf && ready && !lost && onScreen && (moving || resized || !done())) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function stir() { nA = nB = 0; sharp = false; moving = true; if (show.uniforms.uHot.value) hot(0); wake(); }
  const settled = () => new Promise((r) => { if (dead || (ready && sharp)) return r(); const f = () => { tell.delete(f); r(); }; tell.add(f); });      // answers when the picture is finished, or when there will never be one
  function step(dt) {
    let busy = false; const k = 1 - Math.exp(-dt / pace); if (pace !== 70) pace = 150 + (pace - 150) * Math.exp(-dt / 120);      // 70 ms behind a hand. After a button: slow, quicker, slow
    if (t !== goalT) {
      const to = goalT > t ? APART : -TOGETHER; speed += (to - speed) * (1 - Math.exp(-dt / 110)); t = reduce ? goalT : clamp(t + speed * dt); if ((goalT - t) * to <= 0) { t = goalT; speed = 0; } busy = true;      // turned back on the way, it slows down first
      if (flight) { const f = travel((t - flight.t) / (goalT - flight.t)); for (const key of ['yaw', 'pitch']) goal[key] = flight[key] + (flight.to[key] - flight[key]) * f; }
      const odd = weak && t !== goalT ? streak % 2 : -1; if (odd !== 1) lightLive(); if (reduce) floorAnew(); else if (odd) floorStep(true);      // a weak machine renews its two kinds of shadow in turn
    }
    if (spin || spinP) { goal.yaw += spin * dt; goal.pitch = clamp(goal.pitch + spinP * dt, -1.45, 1.45); const f = Math.exp(-dt / 180); spin *= f; spinP *= f; if (Math.hypot(spin, spinP) < 2e-5) spin = spinP = 0; busy = true; }
    const z = now.zoom, w = goal.zoom, p = Math.abs(w - z) > 1e-3 * w ? (1 - (z / w) ** k) / (1 - z / w) : k;      // the zoom runs in equal ratios, and sideways keeps in step: so the point under the pointer stays there on the way too
    for (const key of Object.keys(goal)) { const d = goal[key] - now[key]; if (!d) continue; busy = true; now[key] = reduce || Math.abs(d) < 2e-4 ? goal[key] : key === 'zoom' ? z * (w / z) ** k : now[key] + d * (key === 'x' || key === 'y' ? p : flight ? 1 - Math.exp(-dt / 70) : k); }
    if (t === goalT) flight = null;
    if (stand?.free) { stand.k = reduce || stand.k < 1e-3 ? 0 : stand.k * (1 - k); if (!stand.k) stand = null; busy = true; }
    return busy;
  }
  function tick(at) {
    raf = 0; if (lost || !onScreen) return;
    if (resized) { resized = false; const tall = H > W; sized(); if (opening.apart?.upright && H > W !== tall && goalT > 0.5 && !turned && goal.zoom === 1) reset(); }      // a phone was laid on its side: the view for upright pictures does not suit any more
    if (!S) return; const n = waiting(), ms = at - last;
    /* the graphics card gets its work in small portions. If everything is handed over at once, the next movement and the page have to wait until it is through */
    if (n > (moving ? 1 : weak ? 0 : 2)) { if (!moving) perFrame = Math.max(1, perFrame * 0.7); raf = requestAnimationFrame(tick); return; }
    last = at; const busy = step(clamp(ms, 1, 100));
    if (busy || moving) { if (streak++) { if (t === goalT) judge(ms); else if (ms > 40 && ++late > 4) weak = true; } moving = busy; nA = nB = 0; sharp = false; live(); handed(); }
    else if (stale || baking) { if (stale) { stale = false; baking?.return(); baking = volumes([1]); floorAnew(); } if (baking.next().done) baking = null; handed(); }        // parts were moved: the light at the apart end again
    else if (!done() && at - scrolled > 140) { streak = late = 0; perFrame = Math.min(8, perFrame + 0.5); refine(perFrame, ms); handed(); }      // while the page is being scrolled the refining waits, or the page would stutter
    if (!shown && (busy || sharp || !still)) { shown = true; host.classList.add('cad--live'); }      // the still picture gives way to the finished one, or as soon as something moves
    if (busy || moving || !done()) raf = requestAnimationFrame(tick); else for (const f of tell) f();      // still in the frame of the last drawing, so that the canvas can be copied
  }

  /* ---- hands ---- */
  const on = (type, f, o) => canvas.addEventListener(type, f, o), fingers = new Map(), full = () => document.fullscreenElement === host; let armed = false, pinch = null, trail = [], zoomed = -1e9, touched = 0, letGo = -1e9;
  const gear = () => Math.max(1, goal.zoom) ** 0.8;                                    // zoomed in, a turn has to be smaller, or the model runs away from the hand
  const use = () => { host.dispatchEvent(new CustomEvent('cad:used')); stir(); };
  const turn = (a, b) => { flight = null; turned = true; goal.yaw += a; goal.pitch = clamp(goal.pitch + b, -1.45, 1.45); use(); };
  const grab = () => { spin = spinP = 0; flight = null; trail = []; pace = 70; goal.yaw = now.yaw; goal.pitch = now.pitch; };
  const hold = () => { const m = span / radii[0] / 2; goal.x = clamp(goal.x, -m * camera.aspect, m * camera.aspect); goal.y = clamp(goal.y, -m, m); };      // the model cannot be pushed out of the picture
  const panBy = (dx, dy) => { const k = span / goal.zoom / canvas.clientHeight / radii[0]; goal.x -= dx * k; goal.y += dy * k; hold(); use(); };
  const from = (x, y) => { const b = canvas.getBoundingClientRect(); return [(x - b.left) / b.width - 0.5, (y - b.top) / b.height - 0.5]; };
  const zoomBy = (f, a = 0, b = 0) => {                                                // a, b: which point stays where it is, seen from the middle of the picture
    const z = clamp(goal.zoom * f, Math.min(least, goal.zoom), 12), k = (1 / goal.zoom - 1 / z) * span / radii[0]; if (z === goal.zoom && (f > 1 || Math.abs(goal.x) + Math.abs(goal.y) < 1e-3)) return;
    goal.x += a * camera.aspect * k; goal.y -= b * k; goal.zoom = z; if (z <= least && f < 1) { goal.x *= f ** 1.5; goal.y *= f ** 1.5; if (stand) leave(); } hold(); pace = 70; use();
  };
  on('pointerdown', (e) => { touched++; scrolled = -1e9; canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: e.timeStamp }); spin = spinP = 0; if (e.pointerType !== 'touch') grab(); arm(true); pinch = null; host.classList.add('cad--held'); });      // scrolled: whoever clicks is done with scrolling, so the next notch of the wheel is for the model
  on('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f) return hover(e); if (e.pointerType === 'mouse' && !e.buttons) { up(e); return hover(e); }      // let go where nobody could tell
    const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size > 1) { const [a, b] = [...fingers.values()], d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; if (pinch) { pace = 70; panBy(x - pinch.x, y - pinch.y); zoomBy(d / pinch.d, ...from(x, y)); } pinch = { d, x, y }; return; }
    /* a finger turns the model only once it has gone sideways. Up and down belongs to the page, and until the browser has decided the model must not twitch */
    if (e.pointerType === 'touch' && !f.turns) { if ((full() ? Math.hypot(f.x - f.x0, f.y - f.y0) : Math.abs(f.x - f.x0)) > 8) { f.turns = true; grab(); } return; }
    if (e.buttons & 6 || e.shiftKey) { trail = []; panBy(dx, dy); } else { const k = 3.4 / canvas.clientHeight / gear(); turn(-dx * k, dy * k); trail.push([e.timeStamp, goal.yaw, goal.pitch]); }
  });
  /* the speed when it is let go: over the last 90 ms, because the very last step of a finger is often a tiny one */
  const up = (e) => {
    const was = fingers.get(e.pointerId); if (!fingers.delete(e.pointerId)) return; pinch = null; if (e.button === 2) letGo = performance.now(); for (const f of fingers.values()) Object.assign(f, { x0: f.x, y0: f.y, turns: false, at: -1e9 });
    if (fingers.size) return; host.classList.remove('cad--held'); if (e.type === 'pointerup' && e.pointerType === 'touch' && !was.turns && e.timeStamp - was.at < 400 && Math.hypot(was.x - was.x0, was.y - was.y0) < 8) tap(e);
    const [first, ...more] = trail.filter((x) => e.timeStamp - x[0] < 90); trail = [];
    if (!reduce && e.type === 'pointerup' && more.length) { const ms = Math.max(16, e.timeStamp - first[0]); spin = (goal.yaw - first[1]) / ms * 0.5; spinP = (goal.pitch - first[2]) / ms * 0.5; stir(); }
  };
  /* the right button moves the model. Windows opens the menu when it is let go, for whatever is under the pointer then: that can be the text beside the model */
  const menu = (e) => { if (e.target === canvas || performance.now() - letGo < 300) e.preventDefault(); }; addEventListener('contextmenu', menu);
  on('pointerup', up); on('pointercancel', up); on('lostpointercapture', up); on('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });      // the middle button moves the model: without this the browser starts to scroll the page by itself
  on('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
  on('wheel', (e) => {
    if (!ready) return;                                                                // only a still picture stands here: the page scrolls
    const d = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 400 : 1);
    if (!e.ctrlKey && !full()) {
      if (!armed) { host.dispatchEvent(new CustomEvent('cad:locked')); return; }
      if (d > 0 && goal.zoom <= least && e.timeStamp - zoomed > 250) return;               // nothing left to zoom out of: the page scrolls on
    }
    if (!e.cancelable || (!e.ctrlKey && performance.now() - scrolled < 140)) return;   // the page is scrolling already, or still gliding: one or the other, never both
    e.preventDefault(); e.stopPropagation(); zoomed = e.timeStamp;                     // smooth scrolling on the page listens further out, and does not ask whether the wheel has been used
    if (d) zoomBy(Math.exp(e.ctrlKey ? -clamp(d, -25, 25) * 0.01 : -clamp(d, -240, 240) * 0.0016), ...from(e.clientX, e.clientY));
  }, { passive: false });
  let scale = 1; on('gesturestart', (e) => { e.preventDefault(); scale = 1; }); on('gesturechange', (e) => { e.preventDefault(); if (!fingers.size) zoomBy(e.scale / scale, ...from(e.clientX, e.clientY)); scale = e.scale; });      // a pinch on a trackpad in Safari
  function arm(v) { if (armed !== v) { armed = v; host.classList.toggle('cad--armed', v); } }
  let away = 0; on('pointerleave', (e) => { if (e.pointerType !== 'touch') { place = null; hot(0); } if (!fingers.size) away = setTimeout(() => arm(false), 700); }); on('pointerenter', () => clearTimeout(away));
  on('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') return arm(false);
    const q = e.repeat ? 0.35 : 1, s = q / gear(), f = { ArrowLeft: () => turn(-0.2 * s, 0), ArrowRight: () => turn(0.2 * s, 0), ArrowUp: () => turn(0, 0.15 * s), ArrowDown: () => turn(0, -0.15 * s), '+': () => zoomBy(1.25 ** q), '=': () => zoomBy(1.25 ** q), '-': () => zoomBy(1.25 ** -q), 0: reset }[e.key]; if (!f) return; e.preventDefault(); pace = 70; f();      // a key held down repeats about 30 times a second: smaller steps then
  });

  /* which part is under the pointer. The answer is fetched in the background: waiting for it would stop the page at every move of the mouse */
  let hovered = 0, place = null, asking = false; const pixel = new Uint8Array(4);
  const name = () => host.dispatchEvent(new CustomEvent('cad:part', { detail: hovered ? { part: parts[hovered - 1], x: place.clientX, y: place.clientY } : null }));
  function hot(id) { if (parts[id - 1]?.listed === false) id = 0; if (id === hovered) return; hovered = id; show.uniforms.uHot.value = id; if (sharp) compose(); name(); }
  function hover(e) { if (e.pointerType === 'touch') return; place = e; if (hovered) name(); if (sharp && !asking) ask(); }
  /* a finger does not hover: a short tap asks instead, and the name goes again by itself */
  let unname = 0; async function tap(e) { const mine = touched; await settled(); if (mine !== touched || dead) return; place = e; if (!asking) ask(); clearTimeout(unname); unname = setTimeout(() => { place = null; hot(0); }, 2500); }
  /* what is at this point of the window, as the numbers { part, copy }, or null. For the editor: it is right at any moment, but waits for the graphics card */
  function pick(x, y) { const [a, b] = from(x, y); if (!ready || lost || !S || Math.max(Math.abs(a), Math.abs(b)) >= 0.5) return null; if (!named) drawIds(); renderer.readRenderTargetPixels(idMap, Math.floor((a + 0.5) * W), Math.floor((0.5 - b) * H), 1, 1, pixel); const k = pixel[0] * 256 + pixel[1] - 1; return k < 0 ? null : { part: k, copy: clean[k].copy[pixel[2] + (255 - pixel[3]) * 256] }; }
  function ask() {
    if (!named) drawIds(); const buffer = gl.createBuffer(), here = place, [a, b] = from(here.clientX, here.clientY); asking = true;
    renderer.setRenderTarget(idMap); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ); gl.readPixels(clamp(Math.floor((a + 0.5) * W), 0, W - 1), clamp(Math.floor((0.5 - b) * H), 0, H - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); renderer.setRenderTarget(null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    const look_ = () => {
      if (lost || !sync) { asking = false; return; } if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(look_, 4); return; }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixel); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(buffer); gl.deleteSync(sync); asking = false;
      if (sharp && place) { hot(pixel[0] * 256 + pixel[1]); if (place !== here) ask(); }
    }; setTimeout(look_, 4);
  }

  /* ---- the views ---- */
  const viewOf = (v) => ({ zoom: 1, x: 0, y: 0, ...v, yaw: now.yaw + Math.atan2(Math.sin(v.yaw - now.yaw), Math.cos(v.yaw - now.yaw)) });       // the short way round
  const far = () => { const v = opening.apart; return v && (!v.upright || host.clientHeight > host.clientWidth) ? v : null; };      // `upright`: this view is only for pictures that are higher than wide
  const leave = () => { if (stand) { stand.free = true; goal.zoom = 1; goal.x = goal.y = 0; } };
  function go(v) { leave(); flight = null; spin = spinP = 0; const { yaw, pitch, zoom, x, y } = viewOf(v); Object.assign(goal, { yaw, pitch, zoom, x, y }); pace = 900; stir(); }
  function reset() { turned = false; go((goalT > 0.5 && far()) || opening.home); }
  /* as long as the visitor has not turned the model, the view goes from one opening view to the other in step with the parts. After that it is his */
  const bound = (v) => { goalT = v; host.dispatchEvent(new CustomEvent('cad:apart', { detail: v > 0.5 })); };
  function explode(v = goalT < 0.5, fresh = !turned) {
    if (!moves) return false; bound(v ? 1 : 0); if (t === 0 || t === 1) speed = v ? APART : -TOGETHER; const to = fresh && (v ? far() : opening.home); if (to && t === goalT) { go(to); return v; }
    const { yaw, pitch, zoom, x, y } = viewOf(to || { yaw: goal.yaw, pitch: goal.pitch }); leave(); if (to) spin = spinP = 0; flight = to && { t, yaw: goal.yaw, pitch: goal.pitch, to: { yaw, pitch } }; Object.assign(goal, { zoom, x, y }); pace = 900; stir(); return v;
  }

  /* ---- the start: in steps, so that the page can be used meanwhile. It runs again when the graphics card has dropped everything and is back ---- */
  let run = 0;
  const turnOf = (quick) => new Promise((r) => { if (!quick) return setTimeout(r); const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });      // a timer waits 4 ms or more, 26 times: a third of the whole loading
  async function start() {
    const mine = ++run, gone = () => lost || mine !== run, warm = new THREE.Scene(); let n = 0, from = 0;
    /* lets the page breathe, and waits until the graphics card has no more than `most` portions left. In a tab nobody looks at it stops: timers are slow there, and that would pass for a slow machine */
    const rest = async (most = 0, quick = false) => { let first = true; handed(); do { await turnOf(first || quick); first = false; while (document.hidden) { await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true })); from = performance.now(); } } while (!gone() && waiting() > most); return !gone(); };
    for (const m of [...globes, ...[...mats.values()].flatMap((x) => [x.solid, x.solid.userData.slow, x.mirrored, x.line]), depthOnly, depthFirst, ids, gather, heal, floorLight, ground.material, backdrop, heightMat, softMat, mirrorShow, addMat, show]) if (m) warm.add(new THREE.Mesh(tri.geometry, m));
    renderer.compile(warm, flat); while (renderer.info.programs.some((x) => !x.isReady())) { await new Promise((r) => setTimeout(r, 10)); if (gone()) return; }      // translating the shaders takes up to a second. The driver does that on the side, if it is not asked for the result too early
    for (const x of [...renderer.info.programs]) {      // the first question to a shader waits for the graphics card, so all are asked now, while it has nothing else to do
      if (!gl.getProgramParameter(x.program, gl.LINK_STATUS) && !gl.isContextLost()) { console.error('cad-view: a shader failed', gl.getProgramInfoLog(x.program), gl.getShaderInfoLog(x.vertexShader), gl.getShaderInfoLog(x.fragmentShader)); return fail('shader'); }
      x.getUniforms(); await turnOf(); if (gone()) return;
    }
    for (const _ of lamps()) if (!await rest()) return;
    for (const _ of volumes()) { if (!await rest(n > 4 && !weak ? 1 : 0)) return; if (++n === 3) from = performance.now(); if (n === 5 && performance.now() - from > 80) weak = true; }
    resized = false; sized(); lightLive(); floorAnew(); if (!await rest()) return;
    if (S) {                     // pictures on trial, small ones and a whole one: how many pixels can this machine turn?
      const trial = async (k) => { if (gone()) return 0; less = k; from = performance.now(); live(); return await rest(0, true) ? performance.now() - from : 0; };
      await trial(3); let a = await trial(3), b; for (let i = 0; i < 2 && a > 700; i++) a = await trial(3); if (gone()) return; if (a > 700) return fail('slow');      // the first one also waits for the shaders
      if (a > 150) weak = true; else { b = await trial(0); for (let i = 0; i < 4 && b > 16 && b < 200; i++) b = Math.min(b, await trial(0)); if (gone()) return; less = LESS.findIndex((k) => a + (b - a) * (k * k - 0.16) / 0.84 < 28); if (less < 0) less = b < a * 1.25 ? 0 : 3; weak = b > 16; }
    }
    ready = true; host.classList.add('cad--ready'); stir(); yes(true); host.dispatchEvent(new CustomEvent('cad:ready'));
  }
  const begin = () => { const going = start(), mine = run; going.catch((e) => { if (lost || mine !== run || gl.isContextLost()) return; console.warn('[cad]', e); fail('error'); }); };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (dead) return; lost = true; ready = sharp = shown = named = false; hot(0); marks.length = shaped = baked.length = 0; baking = null; S = L = sumA = sumB = sumL = idMap = M0 = MH = M1 = null; host.classList.remove('cad--live', 'cad--ready'); host.dispatchEvent(new CustomEvent('cad:lost')); });
  canvas.addEventListener('webglcontextrestored', () => { if (dead) return; lost = false; begin(); host.dispatchEvent(new CustomEvent('cad:restored')); });

  /* a browser keeps the last pages for the way back, and each would keep its model on the graphics card. So the model goes when the page is left, and is drawn anew when somebody comes back */
  const card = gl.getExtension('WEBGL_lose_context'), again = () => { if (dead || !gl.isContextLost()) return; card.restoreContext(); setTimeout(again, 200); };
  const kept = (e) => { if (!e.persisted || dead || !card) return; if (e.type === 'pagehide') card.loseContext(); else setTimeout(again, 50); };
  addEventListener('pagehide', kept); addEventListener('pageshow', kept);

  /* a new size during the start is noted too, or the picture would stay stretched */
  const anew = () => { resized = true; if (ready) stir(); }, sizes = new ResizeObserver(anew), views = new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; if (onScreen) wake(); }, { rootMargin: '100px' }); sizes.observe(host); views.observe(host);
  /* another zoom of the browser or another screen: the size in the page may stay the same, the number of pixels does not */
  let dense; const denser = () => { dense?.removeEventListener('change', denser); dense = matchMedia(`(resolution: ${devicePixelRatio}dppx)`); dense.addEventListener('change', denser); anew(); }; denser();
  const scrolls = (e) => { if (e.target.contains?.(canvas)) scrolled = performance.now(); }; addEventListener('scroll', scrolls, { passive: true, capture: true });      // only what moves the model too: a running line of text elsewhere never stops
  begin();
  return {
    renderer, canvas, explode, reset, ready: prepared, settled, set reduce(v) { reduce = v; }, get moves() { return moves; }, get apart() { return goalT > 0.5; }, get turned() { return turned; }, now, get goal() { return flight ? { ...goal, ...flight.to } : goal; },
    set(o) { if ('t' in o) { t = o.t; bound(t); speed = 0; if (ready) { lightLive(); floorAnew(); } } turned = !!o.turned; flight = stand = null; for (const k of ['yaw', 'pitch', 'zoom', 'x', 'y']) if (k in o) now[k] = goal[k] = o[k]; spin = spinP = 0; stir(); },
    destroy() { if (ended) return; ended = dead = lost = true; yes(false); for (const f of [...tell]) f(); cancelAnimationFrame(raf); clearTimeout(away); clearTimeout(unname); removeEventListener('contextmenu', menu); sizes.disconnect(); views.disconnect(); dense.removeEventListener('change', denser); removeEventListener('scroll', scrolls, true); removeEventListener('pagehide', kept); removeEventListener('pageshow', kept); renderer.dispose(); if (!gl.isContextLost()) renderer.forceContextLoss(); canvas.remove(); host.classList.remove('cad--live', 'cad--ready', 'cad--armed', 'cad--held'); },
    live, info: () => ({ nA, nB, perFrame, W, H, drawn: canvas.width, less, weak, samples: enough, tris }),
    /* for the editor */
    camera, solids, shared, opening, update, pick, go, arm, get t() { return t; }, get seen() { return seen(); }, set overlay(f) { overlay = f; }, redraw() { if (ready && !lost && S) nA >= WARM ? compose() : live(); },
    slide(v, play = false) { flight = null; goalT = clamp(v); if (!play && t !== goalT) { const jump = Math.abs(t - goalT) > 0.2; t = goalT; speed = 0; if (ready && !lost) { lightLive(); jump ? floorAnew() : floorStep(true); } } stir(); },
  };
}
