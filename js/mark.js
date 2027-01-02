/* ============================================================================
   mark.js — the person's sign, which builds itself beside the text of About.

   One number drives it through four stages: pencil lines along its outline, the
   lines and circles that it is constructed from, the flat black shape, and the same
   shape as a drop of the black liquid that follows the pointer.

   Its shapes come from the svg in the page, where tools/mark.js has put them as
   closed outlines of M, L, C and Z. Everything in here is measured in shares of the
   square that the sign stands in, from its upper left corner. So all of it is worked
   out once, and stays right when the window gets another size.
   ========================================================================= */

import { UNIT } from './stage.js';

const FILLS = 0.78;                   // how much of the square the sign takes
const STEP = 0.008;                   // between two points along an outline
const CORNER = 0.35;                  // a turn sharper than this is a corner, in radians
const GRID = 512;                     // points along one side of the drawing that the black is made from
const REACH = 20;                     // how far from the edge distances are worked out, in points of that grid
const SOFT = 3;                       // how round the corners of the liquid are, in the same
const SWELL = 2.6;                    // how far the liquid runs out over the flat shape
const FLAT = 26;                      // how far from its edge the liquid is nearly level

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const part = (p, from, to) => clamp((p - from) / (to - from));
const away = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/* when what happens, in shares of the whole. Each stage has its name under the sign */
const SKETCH = [0, 0.28], BUILD = [0.26, 0.4], RISE = [0.35, 0.52], CLEAR = [0.45, 0.54], GLOSS = [0.59, 0.77];
export const stageAt = (p) => (p < 0.28 ? 1 : p < 0.43 ? 2 : p < 0.65 ? 3 : 4);

/* ---- shaders --------------------------------------------------------------
   Lines: a thin ribbon along every line. The pencil presses harder here and lighter
   there, and the grain of the paper stays with the paper. */
const LINES = [`
layout(location = 0) in vec4 aAt;     // where, and which way is across the line
layout(location = 1) in vec4 aLine;   // how far along it, which side, how far the hand is off, how long all of it is
layout(location = 2) in vec4 aHow;    // when it is drawn, from and to; how dark; what it is: 0 and 1 pencil, 2 guide, 3 crop mark
uniform vec4 uBox;                    // the square: left, top, side. In pixels of the canvas, and so is all below
uniform vec2 uCanvas;
uniform vec4 uGo;                     // how far the sketch is, and the guides; how exact the hand; how much is left of them all
uniform float uDpr;
out vec2 vAt;
out vec4 vLine;
flat out vec4 vHow;
void main() {
  float go = aHow.w < 1.5 ? uGo.x : aHow.w < 2.5 ? uGo.y : 1.;
  float wide = (aHow.w < .5 ? 1.6 : aHow.w < 1.5 ? 1.2 : aHow.w < 2.5 ? .8 : 1.) * uDpr;
  float t = clamp((go - aHow.x) / (aHow.y - aHow.x), 0., 1.);
  float side = aLine.y * (wide * .5 + 1.);
  vAt = aAt.xy + aAt.zw * aLine.z * (1. - uGo.z);
  vLine = vec4(aLine.x * uBox.z, side, t * t * (3. - 2. * t) * aLine.w * uBox.z, aLine.w * uBox.z);
  vHow = vec4(wide, aHow.z * (aHow.w > 2.5 ? 1. : uGo.w * (aHow.w == 1. ? 1. - uGo.z : 1.)), aHow.w, aHow.x * 97.);
  vec2 p = uBox.xy + vAt * uBox.z + aAt.zw * side + (aHow.w > 2.5 ? .5 - step(.5, vAt) : vec2(0.));      // a crop mark lies on whole pixels, inside the square
  gl_Position = vec4(p.x / uCanvas.x * 2. - 1., 1. - p.y / uCanvas.y * 2., 0., 1.);
}`, `
in vec2 vAt;
in vec4 vLine;
flat in vec4 vHow;
uniform vec4 uBox;
uniform vec3 uInk;
uniform float uDpr;
out vec4 color;
float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float far = vLine.x / uDpr, press = vHow.z < 1.5 ? .72 + .2 * sin(far * .031 + vHow.w) + .08 * sin(far * .11 + vHow.w * 3.) : 1.;
  float a = clamp(vHow.x * press * .5 + .5 - abs(vLine.y), 0., 1.) * clamp(vLine.z - vLine.x + .5, 0., 1.);
  if (vHow.z < 1.5) {
    a *= smoothstep(-2., 22., min(far, vLine.w / uDpr - far)) * (.35 + .65 * press) * mix(.62, 1., grain(vAt * uBox.z / uDpr * 1.1));
  } else if (vHow.z < 2.5) {
    vec2 rim = min(vAt, 1. - vAt);
    a *= smoothstep(-.02, .12, min(rim.x, rim.y));
  }
  color = vec4(uInk, a * vHow.y);
}`];

/* the small open circles at the corners. What is inside them is paper */
const NODES = [`
layout(location = 0) in vec3 aAt;     // where, and when
uniform vec4 uBox;
uniform vec2 uCanvas;
uniform vec4 uGo;
uniform float uDpr;
out float vThere;
void main() {
  vThere = smoothstep(aAt.z, aAt.z + .3, uGo.y);
  vec2 p = uBox.xy + aAt.xy * uBox.z;
  gl_Position = vec4(p.x / uCanvas.x * 2. - 1., 1. - p.y / uCanvas.y * 2., 0., 1.);
  gl_PointSize = 12. * uDpr;
}`, `
in float vThere;
uniform vec3 uInk, uPaper;
uniform vec4 uGo;
uniform float uDpr;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - .5) * 12. * uDpr - (1.2 + 2. * vThere) * uDpr;
  float disc = clamp(.5 - d + .5 * uDpr, 0., 1.), ring = clamp(.5 - abs(d) + .5 * uDpr, 0., 1.);
  color = vec4(mix(uPaper, uInk, ring * .8), disc * vThere * uGo.w);
}`];

/* The black. uShape holds, for every point of the square: how far the edge is (below 0 is
   inside), the same with its corners rounded, and which way the liquid leans there. */
const BLACK = [`
layout(location = 0) in vec2 aAt;
uniform vec4 uBox;
uniform vec2 uCanvas;
out vec2 vAt;
void main() {
  vAt = aAt * 1.16 - .08;
  vec2 p = uBox.xy + vAt * uBox.z;
  gl_Position = vec4(p.x / uCanvas.x * 2. - 1., 1. - p.y / uCanvas.y * 2., 0., 1.);
}`, `
in vec2 vAt;
uniform sampler2D uShape;
uniform vec4 uBox;
uniform vec3 uInk;
uniform vec2 uLevel;                  // how far down the black has come up to, and where its small wave is
uniform float uGloss;                 // 0 flat, 1 liquid
uniform vec2 uLight;                  // how far the light leans towards the pointer
out vec4 color;

const float SWELL = ${(SWELL / GRID).toFixed(5)};
/* The mirror image of a lamp: where the liquid leans that way, and as much as at.z says. It is never
   thinner than a pixel, but gets paler instead */
float lamp(vec2 lean, vec3 at, vec2 size, float soft) {
  float off = dot(lean, at.xy) - at.z, pixel = fwidth(off) * .8, wide = max(size.x, pixel);
  float far = length(vec2(off, dot(lean, vec2(at.y, -at.x))) / vec2(wide, size.y));
  soft = max(soft, pixel / wide);
  return size.x / wide * (1. - smoothstep(1. - soft, 1. + soft, far));
}

void main() {
  vec4 s = texture(uShape, vAt);
  float d = mix(s.r, s.g - SWELL, uGloss);
  float slope = max(length(vec2(dFdx(d), dFdy(d))), .35 / uBox.z);
  float inside = clamp(.5 - d / slope, 0., 1.);
  float level = uLevel.x + .006 * sin(vAt.x * 17. + uLevel.y) * smoothstep(0., .05, uLevel.x);
  inside *= clamp((vAt.y - level) * uBox.z + .5, 0., 1.);

  /* While it swells it leans more and more, so its highlights come in from the edge. Where it is thin
     they are small */
  float t = min(length(s.ba), 1.), thick = smoothstep(.006, .045, (SWELL - s.g) / (1.04 - t));
  vec2 lean = s.ba * uGloss / sqrt(1.001 - t * t * (1. - uGloss * uGloss));
  t = length(lean);
  vec3 black = uInk * mix(1.25, .45, smoothstep(.2, .95, t)) + .055 * (1. - smoothstep(0., .8, t));
  black += .2 * lamp(lean + uLight * .5, vec3(.66, -.75, .66), vec2(.16, .4), .9) + .1 * smoothstep(.86, 1., t);
  black = mix(uInk, black, uGloss);
  float white = lamp(lean - uLight, vec3(-.62, .78, .63), vec2(.035 + .125 * thick, .36), .12);
  black = mix(black, vec3(1.), white * smoothstep(0., .25, thick) * smoothstep(1., 3., -d / slope));

  /* the shadow on the paper, down and to the right */
  float under = smoothstep(.03, -.02, texture(uShape, vAt - vec2(.014, .026)).g) * .18 * uGloss;
  float a = inside + under * (1. - inside);
  color = vec4(black * inside / max(a, .0001), a);
}`];

/* ---- the outline ------------------------------------------------------------ */

/* The closed outlines of all shapes, each as a list of runs: the points from one corner to
   the next, STEP apart. An outline without corners is one run that ends where it began. */
function outlines(paths, put) {
  return paths.flatMap((path) => path.getAttribute('d').split(/(?=M)/)).map((d) => {
    const pieces = [];
    let at = null, start = null;
    for (const [, letter, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      const v = (rest.match(/-?[\d.]+/g) || []).map(Number), p = [];
      for (let i = 0; i < v.length; i += 2) p.push(put(v[i], v[i + 1]));
      if (letter === 'M') { [at] = p; start = at; continue; }
      const end = letter === 'Z' ? start : p.at(-1);
      if (away(at, end) > 1e-5 || letter === 'C') pieces.push(letter === 'C' ? [at, ...p] : [at, mix(at, end, 1 / 3), mix(at, end, 2 / 3), end]);
      at = end;
    }
    return runs(pieces);
  }).filter((r) => r.length);
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/* the way a curve leaves its first point, or, turned round, arrives at its last one */
function leaves(piece) {
  const to = piece.slice(1).find((p) => away(piece[0], p) > 1e-5) || piece[3];
  return Math.atan2(to[1] - piece[0][1], to[0] - piece[0][0]);
}
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));

function runs(pieces) {
  if (!pieces.length) return [];
  const corner = pieces.map((p, i) => turn(leaves([...pieces.at(i - 1)].reverse()) + Math.PI, leaves(p)) > CORNER);      // at the start of this one
  const first = Math.max(0, corner.indexOf(true)), out = [];
  for (let i = 0; i < pieces.length; i++) {
    const n = (first + i) % pieces.length;
    if (corner[n] || !i) out.push([]);
    out.at(-1).push(pieces[n]);
  }
  return out.map(even);
}

/* the same line as points, with the same distance between any two of them */
function even(pieces) {
  const fine = [pieces[0][0]];
  for (const [a, b, c, d] of pieces) {
    for (let i = 1; i <= 40; i++) {
      const t = i / 40, s = 1 - t;
      fine.push([0, 1].map((k) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]));
    }
  }
  const at = [0];
  for (let i = 1; i < fine.length; i++) at.push(at[i - 1] + away(fine[i - 1], fine[i]));
  const long = at.at(-1), n = Math.max(6, Math.round(long / STEP)), out = [];
  for (let i = 0, k = 1; i <= n; i++) {
    const want = (long * i) / n;
    while (k < fine.length - 1 && at[k] < want) k++;
    out.push(mix(fine[k - 1], fine[k], clamp((want - at[k - 1]) / (at[k] - at[k - 1] || 1))));
  }
  return out;
}

/* ---- the lines that are drawn --------------------------------------------------- */

/* always the same chance, so that the hand draws the same sign every time */
function dice(n) { return () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; }

/* Somebody who draws goes on a little past the corner, in the same bend, and draws every line
   twice, the second time looser and lighter. What stands highest comes first, and every line goes
   from left to right, or down. */
function strokes(all) {
  const roll = dice(7), out = [], top = (outline) => Math.min(...outline.flat().map((p) => p[1]));
  let when = 0;
  for (const run of [...all].sort((a, b) => top(a) - top(b)).flat()) {
    const [a, z] = [run[0], run.at(-1)], closed = away(a, z) < 1e-4;
    const line = !closed && (z[0] - a[0]) + (z[1] - a[1]) * 0.8 < 0 ? [...run].reverse() : run;
    const long = line.length * STEP, over = Math.min(0.055, long * 0.3), takes = long + 0.1;
    for (const pass of [0, 1]) {
      const from = when + takes * 0.45 * pass, more = () => over * (0.6 + 0.8 * roll());
      const loose = 0.0016 + 0.0022 * pass, waves = [roll() * 6, roll() * 6, 2 + 2 * roll(), 7 + 4 * roll()], lean = (roll() - 0.5) * 0.007 * pass;
      const off = (s, share) => loose * (Math.sin(s * waves[2] * 6 + waves[0]) + 0.5 * Math.sin(s * waves[3] * 6 + waves[1])) + lean * (share - 0.5) * 2;
      out.push({ points: longer(line, more(), more()), off, from, to: from + takes, dark: pass ? 0.3 : 0.72, kind: pass });
    }
    when += takes * 0.72;
  }
  const end = Math.max(...out.map((s) => s.to), 0.001);
  return out.map((s) => ({ ...s, from: s.from / end, to: s.to / end }));
}

/* goes on past both ends, and bends as the line did there */
function longer(line, before, after) {
  const on = (p, way) => {
    const n = Math.min(p.length - 1, 8), a = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), b = Math.atan2(p[n][1] - p[n - 1][1], p[n][0] - p[n - 1][0]);
    const bend = n > 1 ? Math.atan2(Math.sin(a - b), Math.cos(a - b)) / (n - 1) : 0, out = [];
    let [x, y] = p[0], angle = a + Math.PI;
    for (let gone = 0; gone < way; gone += STEP) { x += Math.cos(angle) * STEP; y += Math.sin(angle) * STEP; angle += bend; out.push([x, y]); }
    return out;
  };
  return [...on(line, before).reverse(), ...line, ...on([...line].reverse(), after)];
}

/* The circle through both ends and the middle of a piece of line, if all of the piece lies on it.
   A very large one is a straight line. */
function circle(run, i, j) {
  const [a, b, c] = [run[i], run[(i + j) >> 1], run[j]];
  const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]], area = 2 * (bx * cy - by * cx);
  const long = Math.hypot(cx, cy) || 1e-9, bow = Math.abs(area) / 2 / long;
  let far, found;
  if (bow < 0.002 || bow / long < 0.004) {
    found = { a, way: [cx / long, cy / long] };
    far = (p) => Math.abs((p[0] - a[0]) * found.way[1] - (p[1] - a[1]) * found.way[0]);
  } else {
    const [bb, cc] = [bx * bx + by * by, cx * cx + cy * cy], x = (cy * bb - by * cc) / area, y = (bx * cc - cx * bb) / area;
    found = { middle: [a[0] + x, a[1] + y], r: Math.hypot(x, y) };
    far = (p) => Math.abs(away(p, found.middle) - found.r);
  }
  for (let k = i; k <= j; k++) if (far(run[k]) > 0.0032) return null;
  return found;
}

/* What the sign is constructed from: lines at its four edges, and the lines and circles that its
   longest pieces lie on */
function guides(all, [left, top, right, bottom]) {
  const found = [];
  for (const run of all.flat()) {
    for (let i = 0; i < run.length - 5;) {
      let best = null;
      for (let j = i + 5; j < run.length; j++) { const c = circle(run, i, j); if (c) best = { ...c, long: (j - i) * STEP, end: j }; else if (j - i > 24) break; }
      if (best) found.push(best);
      i = best ? best.end : i + 5;
    }
  }
  const level = [[[left, top], [1, 0]], [[left, bottom], [1, 0]], [[left, top], [0, 1]], [[right, top], [0, 1]]].map(([a, way]) => ({ a, way, long: 9 }));
  const kept = [];
  for (const g of [...level, ...found.filter((f) => f.long > 0.13 && !(f.r > 1.4)).sort((x, y) => y.long - x.long)]) {
    const same = kept.some((k) => (g.r ? k.r && away(g.middle, k.middle) < 0.03 && Math.abs(g.r - k.r) < 0.03
      : k.way && Math.abs(g.way[0] * k.way[1] - g.way[1] * k.way[0]) < 0.03 && Math.abs((g.a[0] - k.a[0]) * k.way[1] - (g.a[1] - k.a[1]) * k.way[0]) < 0.012));
    if (!same && kept.length < 11) kept.push(g);
  }
  return kept.map((g, i) => {
    const n = 90, points = Array.from({ length: n + 1 }, (_, k) => {
      if (g.r) { const t = (k / n) * 2 * Math.PI - Math.PI / 2; return [g.middle[0] + g.r * Math.cos(t), g.middle[1] + g.r * Math.sin(t)]; }
      const t = (k / n - 0.5) * 2.4, near = (0.5 - g.a[0]) * g.way[0] + (0.5 - g.a[1]) * g.way[1];
      return [g.a[0] + g.way[0] * (near + t), g.a[1] + g.way[1] * (near + t)];
    });
    return { points, off: () => 0, from: (i / kept.length) * 0.5, to: (i / kept.length) * 0.5 + 0.5, dark: g.r ? 0.2 : 0.26, kind: 2 };
  });
}

/* the four corners around it, as on a sheet that is cut to size later */
const CROP = 0.036;
const crops = [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([x, y]) => [[1, 0], [0, 1]].map(([i, j]) =>
  ({ points: [[x, y], [x + (x ? -1 : 1) * CROP * i, y + (y ? -1 : 1) * CROP * j]], off: () => 0, from: -1, to: 0, dark: 0.2, kind: 3 })));

/* all lines as one long ribbon. Between two of them it has no width */
function ribbon(lines) {
  const list = [];
  const parts = lines.map(({ points, off, from, to, dark, kind }) => {
    const at = [0];
    for (let i = 1; i < points.length; i++) at.push(at[i - 1] + away(points[i - 1], points[i]));
    const long = at.at(-1), first = list.length / 12;
    points.forEach((p, i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]], l = away(a, b) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      const row = (side) => [p[0], p[1], ...n, at[i], side, off(at[i], at[i] / long), long, from, to, dark, kind];
      if (!i) list.push(...row(-1));
      list.push(...row(-1), ...row(1));
      if (i === points.length - 1) list.push(...row(1));
    });
    return [first, list.length / 12 - first, kind];
  });
  return { data: new Float32Array(list), parts };
}

/* ---- the black shape ---------------------------------------------------------------- */

/* What is in this part takes a moment, so it is done in small portions: at every "yield" the page
   can go on with something else. */
const PORTION = 100;                  // rows of the grid, or pieces of the outline

/* every point becomes the mean of those around it, three times: that is very nearly a soft blur */
function* blur(field, r) {
  let from = field, to = new Float32Array(field.length);
  for (let pass = 0; pass < 6; pass++) {
    const step = pass % 2 ? GRID : 1, row = pass % 2 ? 1 : GRID;
    for (let k = 0; k < GRID; k++) {
      const first = k * row, last = first + (GRID - 1) * step;
      let sum = (r + 1) * from[first];
      for (let i = 1; i <= r; i++) sum += from[first + i * step];
      for (let i = 0, at = first; i < GRID; i++, at += step) {
        to[at] = sum / (2 * r + 1);
        sum += from[i + r + 1 < GRID ? at + (r + 1) * step : last] - from[i > r ? at - r * step : first];
      }
      if (k % PORTION === 0) yield;
    }
    [from, to] = [to, pass ? from : new Float32Array(field.length)];
  }
  return from;
}

/* How far every point is from the edge, below 0 inside. The shape is drawn once on a small canvas, which
   says what is inside and what is outside, whatever overlaps in it. The distance is worked out from the
   outline itself, because the drawing alone would leave the edge uneven. */
function* distances(all, paths, [k, ox, oy]) {
  const pen = Object.assign(document.createElement('canvas'), { width: GRID, height: GRID }).getContext('2d', { willReadFrequently: true });
  const drawn = paths.map((p) => [new Path2D(p.getAttribute('d')), p.getAttribute('fill-rule') || 'nonzero']);
  pen.setTransform(k * GRID, 0, 0, k * GRID, ox * GRID, oy * GRID);
  drawn.forEach(([path, rule]) => pen.fill(path, rule));
  const ink = pen.getImageData(0, 0, GRID, GRID).data;
  const black = (x, y) => ink[(Math.floor(y) * GRID + Math.floor(x)) * 4 + 3] > 127;
  const covers = (x, y) => drawn.some(([path, rule]) => pen.isPointInPath(path, x, y, rule));

  const far = new Float32Array(GRID * GRID).fill(REACH * REACH);
  let done = 0;
  for (const run of all.flat()) {
    for (let i = 1; i < run.length; i++) {
      const ax = run[i - 1][0] * GRID, ay = run[i - 1][1] * GRID, bx = run[i][0] * GRID, by = run[i][1] * GRID;
      const dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy || 1e-9, l = Math.sqrt(long);
      /* an edge that another shape covers is none */
      const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = -dy / l, ny = dx / l;
      if (black(mx + nx * 1.5, my + ny * 1.5) === black(mx - nx * 1.5, my - ny * 1.5) && covers(mx + nx * 0.05, my + ny * 0.05) === covers(mx - nx * 0.05, my - ny * 0.05)) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - REACH)), x1 = Math.min(GRID - 1, Math.ceil(Math.max(ax, bx) + REACH));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - REACH)), y1 = Math.min(GRID - 1, Math.ceil(Math.max(ay, by) + REACH));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0, at = y * GRID + x0; x <= x1; x++, at++) {
          const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / long));
          const u = px - t * dx, v = py - t * dy, d = u * u + v * v;
          if (d < far[at]) far[at] = d;
        }
      }
      if (++done % PORTION === 0) yield;
    }
  }
  for (let i = 0; i < far.length; i++) {
    const covered = ink[i * 4 + 3] / 255, d = Math.sqrt(far[i]) * (covered > 0.5 ? -1 : 1);
    /* a tip that is thinner than one point of the grid has to fade: there the drawing knows better */
    far[i] = Math.abs(d) < 0.7 ? Math.max(d, 0.44 - covered) : d;
    if (i % (PORTION * GRID) === 0) yield;
  }
  return far;
}

/* Which way the liquid leans at every point, to the right and up, and how much: from 0 where it is level
   to 1 at its edge. First how high it stands. A drop is pulled down to its edge by its own tension, and
   one that is wide is nearly level in the middle. So every point goes to the mean of its four neighbours,
   and a little up, again and again until nothing moves. */
function* leans(round) {
  const high = new Float32Array(round.length), up = 1 / (FLAT * FLAT), wet = (i) => round[i] < SWELL;
  let count = 0;
  for (let i = GRID; i < round.length - GRID; i++) if (wet(i)) count++;
  const inside = new Int32Array(count), near = new Float32Array(count * 5);
  yield;
  count = 0;
  for (let i = GRID; i < round.length - GRID; i++) {
    if (i % (PORTION * GRID) === 0) yield;
    if (!wet(i)) continue;
    /* between a point inside and one outside, the edge lies somewhere on the way */
    const pull = (j) => (wet(j) ? 1 : 1 / Math.max(0.15, (SWELL - round[i]) / (round[j] - round[i])));
    const k = count * 5;
    inside[count++] = i;
    near[k] = pull(i + 1); near[k + 1] = pull(i - 1); near[k + 2] = pull(i + GRID); near[k + 3] = pull(i - GRID);
    near[k + 4] = 1.93 / (near[k] + near[k + 1] + near[k + 2] + near[k + 3] + up);
    high[i] = 1 - Math.exp((round[i] - SWELL) / FLAT);
  }
  for (let pass = 0; pass < 90; pass++) {
    for (let n = 0, k = 0; n < count; n++, k += 5) {
      const i = inside[n];
      high[i] = high[i] * (1 - 1.93) + (high[i + 1] * near[k] + high[i - 1] * near[k + 1] + high[i + GRID] * near[k + 2] + high[i - GRID] * near[k + 3] + up) * near[k + 4];
    }
    if (pass % 4 === 0) yield;
  }

  /* the steeper it is, and the lower it stands there, the more it leans. Outside it goes on like at the edge */
  const right = new Float32Array(round.length), upwards = new Float32Array(round.length);
  for (let i = GRID; i < round.length - GRID; i++) {
    if (i % (PORTION * GRID) === 0) yield;
    if (round[i] > SWELL + 6) continue;
    const of = wet(i) ? high : round, way = wet(i) ? -FLAT / 2 : 0.5;
    const x = (of[i + 1] - of[i - 1]) * way, y = (of[i - GRID] - of[i + GRID]) * way;
    const long = Math.sqrt(x * x + y * y + (wet(i) ? 2 * high[i] : 0)) || 1;
    right[i] = x / long;
    upwards[i] = y / long;
  }
  return [yield* blur(right, 1), yield* blur(upwards, 1)];
}

/* all that the shader has to know about the shape, four numbers for every point */
function* shape(all, paths, place) {
  const far = yield* distances(all, paths, place), round = yield* blur(far, SOFT), [right, up] = yield* leans(round);
  const out = new Float32Array(far.length * 4);
  for (let i = 0, k = 0; i < far.length; i++) { out[k++] = far[i] / GRID; out[k++] = round[i] / GRID; out[k++] = right[i]; out[k++] = up[i]; }
  return out;
}

/* ---- the sign --------------------------------------------------------------------------- */

/* the numbers of a list of points, on the graphics card. sizes: how many belong to each of the shader's */
function buffer(gl, data, sizes) {
  const array = gl.createVertexArray(), store = gl.createBuffer(), all = sizes.reduce((a, b) => a + b);
  gl.bindVertexArray(array);
  gl.bindBuffer(gl.ARRAY_BUFFER, store);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  sizes.forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, all * 4, sizes.slice(0, i).reduce((a, b) => a + b, 0) * 4);
  });
  gl.bindVertexArray(null);
  return { array, free() { gl.deleteVertexArray(array); gl.deleteBuffer(store); } };
}

/* where the outline has corners: at most 24, and never two in one place */
function corners(all) {
  const ends = all.flat().filter((run) => away(run[0], run.at(-1)) > 1e-4).flatMap((run) => [run[0], run.at(-1)]);
  for (let gap = 0.02; ; gap *= 1.5) {
    const kept = [];
    for (const p of ends) if (!kept.some((c) => away(c, p) < gap)) kept.push(p);
    if (kept.length <= 24) return kept;
  }
}

export function createMark(stage, svg) {
  const { gl } = stage;
  const paths = [...svg.querySelectorAll('path')], { x, y, width, height } = svg.viewBox.baseVal;
  if (!paths.length || !width || !height) return null;
  const k = FILLS / Math.max(width, height), ox = 0.5 - (x + width / 2) * k, oy = 0.5 - (y + height / 2) * k;
  const edges = [ox + x * k, oy + y * k, ox + (x + width) * k, oy + (y + height) * k];
  const lines = stage.program(...LINES), nodes = stage.program(...NODES), black = stage.program(...BLACK);

  /* everything that has to be worked out: first the lines, then the black */
  let drawing = null, texture = null, left = true;
  function* make() {
    const all = outlines(paths, (u, v) => [u * k + ox, v * k + oy]);
    const { data, parts } = ribbon([...crops, ...guides(all, edges), ...strokes(all)]);
    const count = (...kinds) => { const own = parts.filter(([, , kind]) => kinds.includes(kind)), [end, long] = own.at(-1); return [own[0][0], end + long - own[0][0]]; };
    const at = corners(all);
    drawing = {
      lines: buffer(gl, data, [4, 4, 4]), crops: count(3), guides: count(2), pencil: count(0, 1),
      nodes: buffer(gl, new Float32Array(at.flatMap((p, i) => [...p, (i / at.length) * 0.6])), [3]), many: at.length,
    };
    yield;
    const out = yield* shape(all, paths, [k, ox, oy]);
    texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + UNIT.mark);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [what, how] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, what, how);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GRID, GRID, 0, gl.RGBA, gl.FLOAT, out);
  }
  const work = make();
  /* Goes on with it until nothing is left to do, or until enough() says so. True: nothing is left. If something
     goes wrong, the page goes on without the rest of the sign */
  function prepare(enough) {
    while (left) {
      try { left = !work.next().done; } catch (e) { left = false; console.warn('[mark]', e); }
      if (left && enough()) return false;
    }
    return true;
  }
  /* gives the graphics card its memory back */
  function free() {
    if (drawing) { drawing.lines.free(); drawing.nodes.free(); }
    gl.deleteTexture(texture);
    drawing = texture = null;
    left = false;
  }

  /* at: left, top and side of the square, in CSS pixels of the canvas. p: how far it is, 0 to 1.
     light: how far the light leans, to the right and up. True: it isn't all there yet, and goes on
     with the next picture */
  function draw(view, at, p, light) {
    if (!drawing) prepare(() => true);
    if (!drawing) return false;
    const { dpr } = view;
    const box = [Math.round(at[0] * dpr), Math.round(at[1] * dpr), Math.round(at[2] * dpr), 0];
    const go = [part(p, ...SKETCH), part(p, ...BUILD), smooth(part(p, ...BUILD)), 1 - part(p, ...CLEAR)];
    const common = { uBox: box, uCanvas: [stage.canvas.width, stage.canvas.height], uInk: view.ink };
    lines.use({ ...common, uGo: go, uDpr: dpr });
    gl.bindVertexArray(drawing.lines.array);
    gl.drawArrays(gl.TRIANGLE_STRIP, ...drawing.crops);
    if (go[3] > 0) {
      if (go[1] > 0) gl.drawArrays(gl.TRIANGLE_STRIP, ...drawing.guides);
      if (go[0] > 0) gl.drawArrays(gl.TRIANGLE_STRIP, ...drawing.pencil);
      if (go[1] > 0 && drawing.many) {
        nodes.use({ ...common, uGo: go, uDpr: dpr, uPaper: view.paper });
        gl.bindVertexArray(drawing.nodes.array);
        gl.drawArrays(gl.POINTS, 0, drawing.many);
      }
    }
    gl.bindVertexArray(null);
    const up = part(p, ...RISE);
    if (!up) return false;
    /* whoever is here before it is ready sees the lines for a moment longer. The page doesn't stop for it */
    const till = performance.now() + 30;
    if (!prepare(() => performance.now() > till)) return true;
    if (!texture) return false;
    const level = up < 1 ? edges[3] + 0.01 - (edges[3] - edges[1] + 0.02) * up : -1;
    black.use({ ...common, uLevel: [level, p * 60], uGloss: smooth(part(p, ...GLOSS)), uLight: light });
    black.unit('uShape', UNIT.mark);
    stage.square();
    return false;
  }

  return { programs: [lines, nodes, black], draw, prepare, free, glossy: (p) => p > GLOSS[0] };
}
