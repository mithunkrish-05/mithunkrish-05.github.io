/* ============================================================================
   column.js — the spiral of project cards.

   The cards lie on a ribbon that winds up around a cylinder. They share one
   height, each keeps the shape of its own picture, and the gap between two is
   always the same, so the ones above stand over the gaps below. The set repeats
   for as long as there is column to fill. The ribbon itself stands still: the
   cards travel down along it, and dissolve where it ends.

   Everything is measured in screen heights at the depth of the axis: 1 is as
   tall as the scene. A pose says where the axis stands and how it leans.
   ========================================================================= */

import { NIGHT } from './ground.js';
import { UNIT } from './stage.js';

const HEIGHT = 0.741;                 // of a card, in radii
const GAP = 0.36;                     // between two cards, in radians
const RISE = 0.182;                   // of the ribbon, in radii for every radian
const VIEW = 2.367;                   // how far away the viewer stands
const LAYERS = [[960, 640], [576, 384]];     // what every picture is stored as, the second on a phone
const LABEL = [512, 96];              // one line of the label sheet
const STEPS = 28;                     // straight pieces along one card
const MOST = 72;                      // cards drawn at once
const FADE = 1.1;                     // how far before the ribbon's end a card starts to go, in radians

const VERTEX = `
layout(location = 0) in vec2 aGrid;
layout(location = 1) in vec4 aCard;   // angle, height, half its arc, which project
layout(location = 2) in vec4 aState;  // radius, how far open, picture there, brightness of its label
uniform mat3 uLean;
uniform vec3 uAxis;
uniform vec4 uScreen;                 // x and y scale, y offset, distance of the viewer
uniform float uRadius, uMargin;
out vec2 vAt;
out float vFacing, vAway;
flat out vec2 vHalf;
flat out float vProject;
flat out vec3 vState;
void main() {
  float r = uRadius * aState.x, h = uRadius * ${HEIGHT.toFixed(4)};
  vHalf = vec2(aCard.z * uRadius / h, .5);
  vAt = (aGrid * 2. - 1.) * (vHalf + uMargin);
  float a = aCard.x + vAt.x * h / uRadius;
  vec3 out_ = vec3(sin(a), 0., cos(a));
  vec3 p = uLean * (out_ * r + vec3(0., aCard.y + vAt.y * h, 0.)) + uAxis;
  vFacing = dot(uLean * out_, normalize(vec3(0., 0., uScreen.w) - p));
  vAway = aCard.y / uRadius;
  float w = 1. - p.z / uScreen.w;
  gl_Position = vec4(p.x * uScreen.x, p.y * uScreen.y + uScreen.z * w, 0., w);
  vProject = aCard.w;
  vState = aState.yzw;
}`;

/* where words stand in its way the column dissolves: above one height, and below another */
const MIST = `
uniform vec4 uMist;
float mist(float y) { return max(smoothstep(uMist.x, uMist.y, y), 1. - smoothstep(uMist.z, uMist.w, y)); }`;

/* Inside the column a picture is turned round, so that it never reads backwards.
   Cards lose their colour to the ground as they go round the back, and their
   sharpness where they turn away. */
const CARD = `
in vec2 vAt;
in float vFacing, vAway;
flat in vec2 vHalf;
flat in float vProject;
flat in vec3 vState;
uniform sampler2DArray uPictures;
uniform sampler2D uLabels;
uniform vec3 uPaper, uNight;
uniform float uProjects, uSeen, uBoth, uFocus, uSoft;
out vec4 color;
${NIGHT}${MIST}
void main() {
  float dark = night(gl_FragCoord.xy), here = max(uBoth, 1. - dark) * uSeen;
  if (here == 0.) discard;
  bool front = gl_FrontFacing;
  float facing = abs(vFacing), open = vState.x;
  float soft = 2.4 * (1. - smoothstep(.05, .55, facing)) + (front ? 0. : .7) + 4.5 * (1. - smoothstep(.15, .9, open)) + uFocus * .9 * smoothstep(.35, 1.1, abs(vAway)) + uSoft;

  vec2 px = vec2(length(vec2(dFdx(vAt.x), dFdy(vAt.x))), length(vec2(dFdx(vAt.y), dFdy(vAt.y)))) * (1. + soft * .9);
  vec2 rim = vHalf - abs(vAt);
  vec2 edge = clamp(rim / px + .5, 0., 1.);
  vec2 inner = clamp((rim - .021) / px + .5, 0., 1.);

  vec2 at = vec2(front ? vAt.x : -vAt.x, vAt.y);
  vec2 uv = at / (2. * vHalf) + .5;
  uv.y = 1. - uv.y;
  vec3 q = vec3(uv, vProject);
  vec2 s = px * .35 * smoothstep(.4, 2., soft) / (2. * vHalf);
  vec3 c = (texture(uPictures, q, soft * .6).rgb * 2.
    + texture(uPictures, q + vec3(s.x, s.y, 0.), soft * .6).rgb + texture(uPictures, q + vec3(-s.x, s.y, 0.), soft * .6).rgb
    + texture(uPictures, q + vec3(s.x, -s.y, 0.), soft * .6).rgb + texture(uPictures, q - vec3(s.x, s.y, 0.), soft * .6).rgb) / 6.;
  c = mix(vec3(.86), c, vState.y);

  vec2 l = (at + vHalf - vec2(.07, .05)) / vec2(${(0.2 * LABEL[0] / LABEL[1]).toFixed(4)}, .2);
  float text = 0.;
  if (l.x > 0. && l.y > 0. && l.x < 1. && l.y < 1.) text = texture(uLabels, vec2(l.x, (vProject + 1. - l.y) / uProjects), soft * .5).r;
  c = mix(c, vec3(vState.z), text);

  c = mix(vec3(1.), c, inner.x * inner.y);
  float pale = front ? .16 * (1. - smoothstep(0., .5, facing)) : mix(.34, .6, smoothstep(0., .8, facing));
  pale = max(pale, .84 * (1. - smoothstep(.1, .85, open)));
  vec3 ground = mix(uPaper, uNight, dark);
  c = mix(c, ground, pale);
  c = mix(c, ground, mist(gl_FragCoord.y));                             /* turns into the ground; were it see-through, the cards behind would show */
  color = vec4(c, edge.x * edge.y * smoothstep(0., .6, open) * here);
}`;

/* the soft shadow a card leaves on whatever is behind it */
const SHADOW = `
in vec2 vAt;
flat in vec2 vHalf;
flat in vec3 vState;
uniform float uDark, uSeen;
out vec4 color;
${NIGHT}${MIST}
vec2 blurred(vec2 p, vec2 b) { return .5 * (tanh((p + b) / .11) - tanh((p - b) / .11)); }
void main() {
  vec2 a = blurred(vAt + vec2(0., .075), vHalf - .03);
  color = vec4(vec3(.05), a.x * a.y * uDark * vState.x * uSeen * (1. - mist(gl_FragCoord.y)) * (1. - night(gl_FragCoord.xy)));
}`;

/* cards: [{ src, label, shape }], shape being width over height */
export function createColumn(stage, cards) {
  const { gl } = stage;
  const LAYER = LAYERS[Math.min(stage.canvas.clientWidth, stage.canvas.clientHeight) < 600 ? 1 : 0];
  const card = stage.program(VERTEX, CARD);
  const shadow = stage.program(VERTEX, SHADOW);

  /* where each card lies along the ribbon, in radians from the first one */
  const half = cards.map((c) => (c.shape * HEIGHT) / 2);
  const at = [];
  let end = 0;
  half.forEach((w) => { at.push(end + w); end += 2 * w + GAP; });
  const loop = end;
  const place = (n) => at[((n % at.length) + at.length) % at.length] + Math.floor(n / at.length) * loop;

  /* ---- geometry: one strip, bent by the shader, drawn once per card ----- */
  const grid = new Float32Array((STEPS + 1) * 4);
  for (let i = 0; i <= STEPS; i++) grid.set([i / STEPS, 1, i / STEPS, 0], i * 4);
  const many = new Float32Array(MOST * 8);
  const shape = gl.createVertexArray();
  gl.bindVertexArray(shape);
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const list = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, list);
  gl.bufferData(gl.ARRAY_BUFFER, many.byteLength, gl.DYNAMIC_DRAW);
  for (const i of [1, 2]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindVertexArray(null);

  /* ---- pictures: one layer each, all the same size ---------------------- */
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  const texture = (kind, unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(kind, t);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (sharp) gl.texParameterf(kind, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  };
  const pictures = texture(gl.TEXTURE_2D_ARRAY, UNIT.cards);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, LAYER[0], LAYER[1], cards.length);
  const labels = texture(gl.TEXTURE_2D, UNIT.labels);

  const ink = cards.map(() => 0.07);         // how bright its label is
  const there = cards.map(() => 0);          // how far each picture has faded in
  const loaded = cards.map(() => false);
  /* all kept in ordinary memory: fetching pixels back from the graphics card would
     hold up the opening */
  const [crop, paint, probe] = [LAYER, LAYER, [1, 1]].map(([width, height]) =>
    Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { alpha: false, willReadFrequently: true }));
  crop.imageSmoothingQuality = 'high';
  crop.fillStyle = '#fff';

  function keep(i, img) {
    /* fill the card's own shape, cropping what is over, then store it stretched. In
       two steps, because Firefox doesn't stretch a drawing (svg) */
    const w = img.naturalWidth || img.width || LAYER[0], h = img.naturalHeight || img.height || LAYER[1];
    const cw = Math.min(w, h * cards[i].shape), ch = cw / cards[i].shape;
    const k = Math.min(LAYER[0] / cw, LAYER[1] / ch);
    crop.fillRect(0, 0, ...LAYER);             // white under a drawing without a ground of its own
    crop.drawImage(img, ((cw - w) / 2) * k, ((ch - h) / 2) * k, w * k, h * k);
    paint.drawImage(crop.canvas, 0, 0, cw * k, ch * k, 0, 0, ...LAYER);
    /* dark or light under the label? */
    probe.drawImage(paint.canvas, 0, LAYER[1] * 0.76, LAYER[0] * 0.5, LAYER[1] * 0.2, 0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    ink[i] = 0.299 * r + 0.587 * g + 0.114 * b < 118 ? 1 : 0.07;
    gl.activeTexture(gl.TEXTURE0 + UNIT.cards);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, pictures);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, LAYER[0], LAYER[1], 1, gl.RGBA, gl.UNSIGNED_BYTE, paint.canvas);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    loaded[i] = true;
    stage.ask();
  }
  /* A photo is made small beside the page's own work: drawn from an <img> it would be decoded a
     second time, and the opening would stand still for that long. A drawing (svg) can only come
     as an <img>. They are handed over one a frame. The opening shows the first four */
  const picture = async (src, i) => {
    try { return await createImageBitmap(await (await fetch(src, { priority: i < 4 ? 'high' : 'low' })).blob(), { resizeWidth: LAYER[0], resizeQuality: 'high' }); } catch { /* a drawing */ }
    const img = Object.assign(new Image(), { src });
    await img.decode();
    return img;
  };
  const queue = [];
  const waiting = cards.map((c, i) => (c.src ? new Promise((done) => {
    picture(c.src, i).then((img) => { queue.push([i, img, done]); if (queue.length === 1) requestAnimationFrame(next); }, done);
  }) : Promise.resolve()));
  function next() {
    const [i, img, done] = queue[0];
    if (gl.isTexture(pictures)) keep(i, img);      // not one from before the graphics card was lost
    img.close?.();
    done();
    queue.shift();
    if (queue.length) requestAnimationFrame(next);
  }

  /* ---- labels: drawn once the font is there ----------------------------- */
  function label(font) {
    const c = Object.assign(document.createElement('canvas'), { width: LABEL[0], height: LABEL[1] * cards.length });
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    cards.forEach((it, i) => {
      const size = LABEL[1] * 0.76;
      const room = Math.min(LABEL[0] - 8, (it.shape - 0.14) * (LABEL[1] / 0.2));
      g.font = `400 ${size}px ${font}`;
      const fits = Math.min(1, room / g.measureText(it.label).width);
      g.font = `400 ${size * fits}px ${font}`;
      g.fillText(it.label, 4, LABEL[1] * (i + 0.72));
    });
    gl.activeTexture(gl.TEXTURE0 + UNIT.labels);
    gl.bindTexture(gl.TEXTURE_2D, labels);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /* ---- drawing ---------------------------------------------------------- */
  let count = 0;

  /* pose: { x, y, radius, pitch, roll, turn, along, bottom, top, mist }
     along: how far the cards have travelled, in radians
     bottom, top: where the ribbon ends, in screen heights from the middle
     mist: from which height to which it dissolves upwards, and from which to which it
     comes out of the mist below, in canvas pixels
     open(u): how a card at u (0 the lowest, 1 the highest) stands in the opening */
  function arrange(pose, step, open) {
    const r = pose.radius, rise = RISE * r;
    const from = pose.along + (pose.bottom - pose.y) / rise, to = pose.along + (pose.top - pose.y) / rise;
    let n = Math.floor(from / loop) * at.length;
    while (place(n) < from) n++;
    count = 0;
    let busy = false;
    for (; place(n) < to && count < MOST; n++) {
      const i = ((n % at.length) + at.length) % at.length;
      const y = (place(n) - pose.along) * rise;
      const o = open ? open((y + pose.y - pose.bottom) / (pose.top - pose.bottom)) : null;
      const left = Math.min(1, (place(n) - from) / FADE);
      many.set([
        pose.turn - (place(n) - pose.along) + (o ? o.turn : 0), o ? y + (o.low - y) * (1 - o.lift) : y, half[i], i,
        o ? o.wide : 1, Math.min(left, o ? o.open : 1), there[i], ink[i],
      ], count++ * 8);
    }
    loaded.forEach((yes, i) => { if (yes && there[i] < 1) { there[i] = Math.min(1, there[i] + step / 0.35); busy = true; } });
    gl.bindBuffer(gl.ARRAY_BUFFER, list);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, many, 0, count * 8);
    return busy;
  }

  /* The same pose, with a ribbon whose lowest turn has a card at the front, its lower
     edge at the height `foot`. It is the card that has the first project about one turn
     above it, a little to the left: from there it is not far to the front. Below, the
     ribbon goes on round to the back, where the cards dissolve. */
  function endAt(pose, foot) {
    const r = pose.radius, [cp, sp, cr] = [Math.cos(pose.pitch), Math.sin(pose.pitch), Math.cos(pose.roll)];
    const edge = (foot * (1 - (cp * r) / VIEW) - pose.y + cr * sp * r) / (cr * cp + (foot * sp) / VIEW);
    const middle = edge + (HEIGHT * r) / 2;
    const front = middle / (RISE * r);
    let low = -1;
    while (place(0) - (place(low) + place(low - 1)) / 2 < 7) low--;
    return { ...pose, bottom: pose.y + middle - 2.2 * RISE * r, turn: front - 0.15, along: place(low) - front };
  }

  const spin = (p, r) => {
    const [cp, sp, cr, sr] = [Math.cos(p), Math.sin(p), Math.cos(r), Math.sin(r)];
    return [cr, sr, 0, -sr * cp, cr * cp, sp, sr * sp, -cr * sp, cp];
  };

  /* The far half is drawn before whatever stands in the column, the near half
     after it. Seen from outside, neither half ever covers itself, so nothing
     needs sorting.
     seen: how solid the whole column is. both: it also stands on the dark side of the
     wave. focus: how much the cards above and below the one in front lose their sharpness.
     soft: how much all of them do */
  function side(near, view, pose, { seen = 1, both = 0, focus = 0, soft = 0 } = {}) {
    if (!count || !seen) return;
    const { width, height, h } = view;
    const common = {
      ...view.wave, uLean: spin(pose.pitch, pose.roll), uAxis: [pose.x, pose.y, 0], uScreen: [(2 * h) / width, (2 * h) / height, 1 - h / height, VIEW],
      uRadius: pose.radius, uMist: pose.mist, uSeen: seen,
    };
    gl.bindVertexArray(shape);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(near ? gl.BACK : gl.FRONT);
    shadow.use({ ...common, uMargin: 0.4, uDark: near ? 0.2 : 0.07 });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STEPS + 1) * 2, count);
    card.use({ ...common, uMargin: 0.02, uPaper: view.paper, uNight: view.night, uProjects: cards.length, uBoth: both, uFocus: focus, uSoft: soft });
    card.unit('uPictures', UNIT.cards);
    card.unit('uLabels', UNIT.labels);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (STEPS + 1) * 2, count);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  /* Which project's card is at this place of the window, in CSS pixels? The nearest one
     that shows its front, or null */
  function hit(x, y, view, pose) {
    const up = (view.height - y) * view.dpr, [a, b, c, d] = pose.mist;
    if (up > (a + b) / 2 || up < (c + d) / 2) return null;                       // here the column has dissolved
    const lean = spin(pose.pitch, pose.roll), px = (x - view.width / 2) / view.h, py = 0.5 - y / view.h;
    let best = null, depth = -9;
    for (let k = 0; k < count; k++) {
      const [angle, up, wide, i, , open] = many.subarray(k * 8, k * 8 + 6);
      if (open < 0.5) continue;
      const outline = [], tall = (HEIGHT * pose.radius) / 2;
      let z = 0;
      for (let e = 0; e < 18; e++) {
        const low = e > 8, a = angle + wide * (low ? 1 - (e - 9) / 4 : e / 4 - 1);
        const X = Math.sin(a) * pose.radius, Y = up + (low ? -tall : tall), Z = Math.cos(a) * pose.radius;
        const p = [0, 1, 2].map((c) => lean[c] * X + lean[c + 3] * Y + lean[c + 6] * Z);
        const out = [0, 1, 2].map((c) => lean[c] * Math.sin(a) + lean[c + 6] * Math.cos(a));
        const sx = p[0] + pose.x, sy = p[1] + pose.y, w = 1 - p[2] / VIEW;
        if (-out[0] * sx - out[1] * sy + out[2] * (VIEW - p[2]) < 0) continue;      // this part is seen from behind
        outline.push([sx / w, sy / w]);
        z = Math.max(z, p[2]);
      }
      let inside = false;
      outline.forEach(([ax, ay], n) => { const [bx, by] = outline[(n || outline.length) - 1]; if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside; });
      if (inside && z > depth) { best = i; depth = z; }
    }
    return best;
  }

  return {
    programs: [card, shadow], label, arrange, endAt,
    far: (...a) => side(false, ...a),
    near: (...a) => side(true, ...a),
    place, loop, hit,
    /* resolves when the first few pictures are in, or have failed */
    ready: (n) => Promise.all(waiting.slice(0, n)),
    /* what was made before the graphics card was lost isn't there any more */
    free() {
      [pictures, labels].forEach((t) => { if (gl.isTexture(t)) gl.deleteTexture(t); });
      [corners, list].forEach((b) => { if (gl.isBuffer(b)) gl.deleteBuffer(b); });
      if (gl.isVertexArray(shape)) gl.deleteVertexArray(shape);
    },
  };
}
