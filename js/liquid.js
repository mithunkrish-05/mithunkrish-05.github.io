/* ============================================================================
   liquid.js — the drop of glossy liquid that follows the mouse.

   How it moves. A spring pulls a head after the pointer, and all the time the head
   sets down circles, one behind the other: a chain. Every new circle pushes the
   others one place further back, and the further back, the less liquid. If the mouse
   is slow the circles lie on top of each other, and the drop only leans. If it is
   fast they lie far apart, and that is a neck: it gets thin, thinner by itself, and
   snaps. A very quick stroke is only a thread, and breaks into a row of drops. What
   has come off shrinks away, while new liquid gathers at the pointer. When the mouse
   stops the liquid swings past it a little, and comes to rest. All of it goes in
   steps of 1/240 of a second, so it is the same on every screen.

   How it is drawn. The links from circle to circle are strokes of a soft brush, and
   where strokes overlap they add up. Where the sum, the field, is more than 1, there
   is liquid. The field changes so slowly from place to place that it is worked out
   for every second pixel only. The edge, the light and the shadow are then worked out
   for every one.

   Black on the paper, pearl on the night: night() in ground.js decides that for
   every pixel, so on the wave's edge one drop is both. Only with a mouse or a
   trackpad, and not with reduced motion. At rest nothing is drawn any more.
   ========================================================================= */

import { UNIT } from './stage.js';
import { NIGHT } from './ground.js';

const SIZE = 0.025;                   // radius of the drop at rest, in window widths. It is the unit of length below: "radii"
const CHAIN = 33;                     // circles in the chain
const COUNT = 56;                     // and in all, an even number: the rest are for what has come off
const SOFT = 0.34;                    // how far the liquid of a circle reaches
const STEP = 1 / 240;                 // seconds

const HEAD = 23.5;                    // the spring that pulls the head: how quick it is
const FIRM = 0.9, LOOSE = 0.25;       // how much it is damped while the pointer moves, and when it has stopped
const CALM = 0.02;                    // and in how many seconds the one becomes the other
const OFTEN = 37;                     // circles set down in a second. CHAIN, LEVEL, REACH, PINCH and ROUND are tuned to it
const REST = 0.5;                     // at rest only this share of them
const BRISK = 4;                      // from this speed on all of them, and a firm spring. In radii in a second
const QUICK = 100;                    // the faster the head, the less liquid in a circle: at this speed only half of it
const THREAD = 180;                   // but always enough for a thread. The higher this number, the thinner the thread
const LEVEL = 80, REACH = 0.41;       // how fast the chain's corners are rounded off, and how long a link may be for that
const PINCH = 21;                     // how fast a neck gets thinner
const BEADS = 9;                      // how fast a thread gets thick in some places and thin in others
const LOSE = 4.5, ROUND = 9;          // how fast a drop that has come off shrinks, and becomes round
const DRIFT = 0.5;                    // and how much of the page's scrolling it goes along with

const K = 1 / SOFT ** 2;
const FULL = Math.exp(K / 2);         // the field in the middle of a round drop
const share = (a) => Math.max(0, 1 - a) ** 2;      // how much liquid a circle has, from the head (0) to the end of the chain (1)
const ALL = Array.from({ length: CHAIN }, (_, i) => share((i + 1) / CHAIN)).reduce((a, b) => a + b);

/* What a link adds to the field at a place: a stroke of a soft round brush, thickest along its middle. Links that follow
   each other make one even stroke, however long they are. side: how much of the brush lies on one side of a place (the
   error function), with e = exp(-v * v). x, y: from the link's middle to the place. dx, dy: from there to the link's end */
const Q = Math.sqrt(K / 2), HALF = Math.sqrt(Math.PI / K / 8);
const side = (v, e) => {
  const t = 1 / (1 + 0.47047 * Math.abs(v)), rest = t * (0.34802 + t * (-0.09588 + t * 0.74786)) * e;
  return v < 0 ? rest - 1 : 1 - rest;
};
function stroke(x, y, dx, dy) {
  const h = Math.max(0.01, Math.sqrt(dx * dx + dy * dy)), along = (x * dx + y * dy) / h, off = x * x + y * y - along * along;
  if (off > 3 || Math.abs(along) > h + 1.7) return 0;
  const a = Q * (along + h), b = Q * (along - h);
  return Math.exp(-K / 2 * off) * HALF / h * (side(a, Math.exp(-a * a)) - side(b, Math.exp(-b * b)));
}
/* the same for the graphics card. It also gives the way from the stroke to the place, times what the stroke adds there.
   link: x and y of its middle, and the way from there to its end */
const STROKE = `
float side(float v, float e) {
  float t = 1. / (1. + .47047 * abs(v)), rest = t * (.34802 + t * (-.09588 + t * .74786)) * e;
  return v < 0. ? rest - 1. : 1. - rest;
}
vec3 stroke(vec2 p, vec4 link, float much) {
  vec2 way = p - link.xy;
  float h = max(.01, length(link.zw));
  vec2 dir = link.zw / h;
  float along = dot(way, dir);
  way -= dir * along;
  vec2 ends = ${Q.toFixed(4)} * vec2(along + h, along - h), e = exp(-ends * ends);
  float middle = much * exp(${(-K / 2).toFixed(4)} * dot(way, way)) / h;
  float here = middle * ${HALF.toFixed(5)} * (side(ends.x, e.x) - side(ends.y, e.y));
  return vec3(here, here * way + dir * middle * ${(0.5 / K).toFixed(5)} * (e.y - e.x));
}`;

/* a rectangle around all of the liquid */
const BOX = `
layout(location = 0) in vec2 aAt;
uniform vec4 uBox;                    // left, top, right, bottom, in radii
uniform vec2 uUnit;                   // a radius, in half canvases
out vec2 vAt;
void main() {
  vAt = mix(uBox.xy, uBox.zw, aAt);
  gl_Position = vec4(vAt * uUnit * vec2(1., -1.) + vec2(-1., 1.), 0., 1.);
}`;

/* The field is worked out in a picture of half the size. If the graphics card can add up numbers beyond 0 to 1 in a
   picture, every stroke is drawn there as a rectangle of its own */
const BY_STROKE = [`
layout(location = 0) in vec2 aAt;
layout(location = 1) in vec4 aLink;
layout(location = 2) in float aMuch;
uniform vec2 uUnit;
out vec2 vAt;
flat out vec4 vLink;
flat out float vMuch;
void main() {
  float far = length(aLink.zw);
  vec2 along = far > 0. ? aLink.zw / far : vec2(1., 0.);
  vec2 at = (aAt * 2. - 1.) * vec2(1.65 + far, 1.65);
  vAt = aLink.xy + along * at.x + vec2(-along.y, along.x) * at.y;
  vLink = aLink; vMuch = aMuch;
  gl_Position = vec4(vAt * uUnit * vec2(1., -1.) + vec2(-1., 1.), 0., 1.);
}`, `
in vec2 vAt;
flat in vec4 vLink;
flat in float vMuch;
out vec4 color;
${STROKE}
void main() { color = vec4(stroke(vAt, vLink, vMuch), 0.); }`];

/* If not, every pixel goes through all the strokes itself. Every card can draw whole numbers, so the bits of its three
   numbers are written down as two of those */
const BY_PIXEL = [BOX, `
in vec2 vAt;
uniform vec4 uList[${COUNT * 10 / 4}];
uniform float uCount;
out highp uvec4 bits;
${STROKE}
void main() {
  vec3 f = vec3(0.);
  for (int i = 0; i < int(uCount); i++) {
    vec2 way = abs(vAt - uList[i].xy) - abs(uList[i].zw);
    if (max(way.x, way.y) < 1.65) f += stroke(vAt, uList[i], uList[${COUNT * 2} + i / 4][i % 4]);
  }
  bits = uvec4(floatBitsToUint(f.x), packHalf2x16(f.yz), 0, 0);
}`];

/* the liquid itself. adds: the field was made in the first of the two ways */
const drop = (adds) => [BOX, `
uniform vec3 uInk;
uniform vec4 uLook;                   // the canvas' size and a radius, in canvas pixels, and view.fill
out vec4 color;
${NIGHT}
${adds ? `
uniform highp sampler2D uField;
vec3 sum(vec2 p) { return texture(uField, p / uLook.xy).xyz; }` : `
uniform highp usampler2D uField;
vec3 at(ivec2 i) {
  highp uvec4 bits = texelFetch(uField, clamp(i, ivec2(0), textureSize(uField, 0) - 1), 0);
  return vec3(uintBitsToFloat(bits.x), unpackHalf2x16(bits.y));
}
vec3 sum(vec2 p) {
  p = p / uLook.xy * vec2(textureSize(uField, 0)) - .5;
  ivec2 i = ivec2(floor(p));
  vec2 k = fract(p);
  return mix(mix(at(i), at(i + ivec2(1, 0)), k.x), mix(at(i + ivec2(0, 1)), at(i + 1), k.x), k.y);
}`}

/* here: the way from the middle of the liquid to this pixel, and the height of the liquid, squared */
vec3 field(vec2 p) {
  vec3 f = sum(p);
  float much = max(f.x, 1e-5);
  return vec3(f.yz / much * vec2(1., -1.), log(much) * ${(2 / K).toFixed(4)});
}
/* how far it is to the edge: more than 0 inside */
float inside(vec3 f) { float way = length(f.xy); return f.z / max(way + sqrt(max(way * way + f.z, 0.)), 1e-3); }

void main() {
  vec2 p = gl_FragCoord.xy;
  float px = 1. / uLook.z;
  float dark = night(p) * (1. - uLook.w);

  /* the edge is one pixel soft, and what is smaller than a pixel gets fainter */
  vec3 f = field(p);
  float wide = sqrt(max(dot(f.xy, f.xy) + f.z, 1e-6));
  float cover = clamp(inside(f) / px + .5, 0., 1.) * clamp(2. * wide / px, 0., 1.);
  /* the shadow falls to the lower right. Under thin liquid it is faint, so that it goes together with its drop */
  vec3 g = field(p - vec2(.24, -.3) / px);
  float shade = .17 * smoothstep(-.28, .3, g.z) * smoothstep(-.05, .12, dot(g.xy, g.xy) + g.z) * (1. - dark);

  /* the surface leans by 0 on top and by 1 at the edge. A thick drop is flatter on top than a ball */
  float t = min(1., pow(length(f.xy) / wide, 1. + .3 * min(wide, 1.4)));
  float each = max(fwidth(t), min(px / wide, .5));           // how much t grows from one pixel to the next, or would on a ball
  vec2 way = f.xy / max(length(f.xy), 1e-4);

  /* a window is reflected to the upper left, as a sharp crescent: inside one circle and outside another. Where it is
     narrower than a pixel it gets fainter, so that it is an even line on a thin neck too */
  vec2 sides = clamp(vec2(.54 - t, length(way * t - .55 * vec2(.622, -.783)) - .95) / each + .5, 0., 1.);
  float window = max(0., sides.x + sides.y - 1.);
  /* and a soft light to the lower right, along the edge */
  float low = dot(way, vec2(.84, -.543)) * t, broad = length(vec2(.1, each));
  vec2 q = vec2(t - .74, dot(way, vec2(.543, .84))) / vec2(broad, .66);
  float glow = exp(-dot(q, q)) * .1 / broad * smoothstep(0., .3, low);

  /* black: lightest on top, darkest just before the edge, and there the paper shines back */
  vec3 black = mix(uInk + .062, uInk * .4, smoothstep(.1, .92, t));
  black += vec3(.36, .36, .38) * glow + (.1 + .1 * low) * smoothstep(.84, 1., t);
  /* pearl: nearly white, with a soft grey band before the edge, and the edge itself is white again */
  vec3 white = vec3(.925, .92, .931) - vec3(.185, .185, .17) * smoothstep(.4, .87, t) * (.7 + .3 * low);
  white += .12 * smoothstep(.85, 1., t);

  vec3 body = mix(mix(black, white, dark), vec3(1.), window);
  float alpha = cover + shade * (1. - cover);
  if (alpha < .002) discard;
  color = vec4(mix(uInk * .6, body, cover / alpha), alpha);
}`];

export function createLiquid(stage) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const { gl, canvas } = stage;

  const adds = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const field = stage.program(...(adds ? BY_STROKE : BY_PIXEL)), look = stage.program(...drop(adds));

  /* ---- the mouse ---------------------------------------------------------- */
  const pointer = { x: 0, y: 0, there: false };              // CSS pixels
  let seen = null, moved = false;
  const off = new AbortController(), on = { passive: true, signal: off.signal };
  const tell = (there) => { pointer.there = there; moved = true; stage.ask(); };
  const follow = ({ clientX: x, clientY: y, pointerType }) => {
    if (pointerType === 'touch' || (seen && seen.x === x && seen.y === y)) return;
    if (seen) { pointer.x = x; pointer.y = y; tell(true); }  // the first one may only say where a mouse lies that nobody moves
    seen = { x, y };
  };
  addEventListener('pointermove', follow, on);
  document.documentElement.addEventListener('pointerleave', ({ pointerType }) => { if (pointerType !== 'touch') tell(false); }, on);
  /* while a link is dragged the browser sends these instead. The second one also comes between two parts of the page,
     and then it names one */
  addEventListener('dragover', follow, on);
  addEventListener('dragleave', ({ relatedTarget }) => { if (!relatedTarget) tell(false); }, on);

  /* ---- the chain ---------------------------------------------------------- */
  /* x, y: where it is, in radii. much: its liquid, 1 is all of a drop. full: 1, or less if it was set down fast or lies in
     a neck. gone: seconds since it has come off, 0 while it is in the chain. What came off in the same moment is one drop.
     now, was: the link between a circle and the next newer one, at this step and at the one before. x, y: its middle.
     dx, dy: from there to the circle. thick: how thick the liquid is there, 0 for none. odd: -1 to 1, which places of
     a thread get thick, and which thin */
  const link = () => ({ x: 0, y: 0, dx: 0, dy: 0, much: 0 });
  const circles = Array.from({ length: COUNT }, (_, i) => (
    { x: 0, y: 0, much: 0, full: 1, gone: STEP, thick: 0, odd: Math.sin(2 * i), now: link(), was: link() }));
  const head = { x: 0, y: 0, u: 0, v: 0 };                   // u, v: its speed
  let hurry = 0;                      // the pointer's speed, smoothed
  const before = { x: 0, y: 0, there: false };               // the pointer at the last picture
  let unit = 1;                       // CSS pixels in a radius
  let first = 0, next = 0;            // the newest circle's place in the list, and how far it is to the next one, 0 to 1
  let joined = 0;                     // circles in the chain. Those after them have come off
  let left = 0, resting = true, scrolled = 0;                // seconds that were too few for a step; nothing moves; the page's place
  const older = (i) => circles[(first + i) % COUNT];         // 0 is the newest
  const newer = (i) => (i ? older(i - 1) : head);

  /* late: seconds since the head was where the circle belongs */
  function setDown(full, late = 0, gone = 0) {
    first = (first + COUNT - 1) % COUNT;
    const c = circles[first], x = head.x - head.u * late, y = head.y - head.v * late;
    Object.assign(c, { x, y, much: 0, full, gone, thick: 0 });
    Object.assign(c.now, { x, y, dx: 0, dy: 0, much: 0 });
  }

  /* x, y, speed: the pointer's. Once it has stopped the spring is loose, so the head swings past it and comes back */
  function pullHead(x, y, speed) {
    hurry += (speed - hurry) * STEP / CALM;
    const damp = 2 * HEAD * (LOOSE + (FIRM - LOOSE) * Math.min(1, hurry / BRISK));
    head.u += (HEAD * HEAD * (x - head.x) - damp * head.u) * STEP;
    head.v += (HEAD * HEAD * (y - head.y) - damp * head.v) * STEP;
    head.x += head.u * STEP;
    head.y += head.v * STEP;
    const own = Math.hypot(head.u, head.v), rate = OFTEN * (REST + (1 - REST) * Math.min(1, own / BRISK));
    next += rate * STEP;
    if (next >= 1) { next -= 1; setDown(Math.max(1 / (1 + own / QUICK), own / THREAD), next / rate); }
  }

  function fieldAt(x, y) {
    let sum = 0;
    for (const { now } of circles) if (now.much > 1e-4) sum += now.much * stroke(x - now.x, y - now.y, now.dx, now.dy);
    return FULL * sum;
  }

  function links() {
    for (let i = COUNT - 1; i >= 0; i--) {
      const c = older(i), n = newer(i), l = c.was;
      c.was = c.now; c.now = l;
      l.dx = (c.x - n.x) / 2; l.dy = (c.y - n.y) / 2;
      l.x = c.x - l.dx; l.y = c.y - l.dy;
      l.much = c.much;
    }
    for (const c of circles) c.thick = c.much > 1e-4 ? Math.max(0, Math.log(fieldAt(c.now.x, c.now.y))) : 0;
  }

  /* from the old end to the head: a link that is thinner than one behind it is a neck, and gets thinner still. The very long
     links of a thread get thicker or thinner instead, each in its own way. Where a link has nothing left, everything behind
     it has come off */
  function necks() {
    joined = 0;
    while (joined < CHAIN && !older(joined).gone) joined++;
    let behind = 1e-9;
    for (let i = joined - 1; i > 0; i--) {
      const c = older(i), neck = Math.max(0, 1 - c.thick / behind);
      const far = c.now.dx ** 2 + c.now.dy ** 2, long = far * far;
      c.full *= Math.exp((BEADS * c.odd * long / (2 + long) - PINCH * neck * far / (1 + long)) * STEP);
      if (!c.thick && behind > 1e-9) joined = i;
      behind = Math.max(behind, c.thick);
    }
  }

  /* in the chain a circle's place says how much liquid it has. What has come off gets less and less */
  function amounts() {
    for (let i = 0; i < COUNT; i++) {
      const c = older(i);
      if (i < joined) c.much = share((i + next) / CHAIN) / ALL * Math.min(1, i + next) * c.full;
      else { c.much *= Math.exp(-LOSE * STEP); c.gone += STEP; }
    }
  }

  /* in the chain every circle goes to the middle between its neighbours. In a drop that has come off, what is thin
     goes into what is thicker beside it */
  function places() {
    const go = (c, x, y, rate) => { c.x += (x - c.x) * rate * STEP; c.y += (y - c.y) * rate * STEP; };
    for (let i = 1; i < COUNT; i++) {
      const c = older(i), n = older(i - 1), o = older(Math.min(i + 1, COUNT - 1));
      if (i < joined - 1) {
        const wide = Math.hypot(o.x - n.x, o.y - n.y) / REACH;
        go(c, (n.x + o.x) / 2, (n.y + o.y) / 2, LEVEL / (1 + wide * wide) ** 2);
      } else if (i >= joined) {
        let to = c;
        if (n.gone === c.gone && n.thick > to.thick) to = n;
        if (o.gone === c.gone && o.thick > to.thick) to = o;
        if (to !== c) go(c, to.x, to.y, ROUND * (1 - c.thick / to.thick));
      }
    }
  }

  function step(x, y, speed) {
    if (pointer.there) pullHead(x, y, speed);
    necks();
    amounts();
    places();
    links();
  }

  /* all of the liquid is under the pointer and nothing can be seen moving, or the pointer is gone and so is the liquid */
  function atRest() {
    let all = 0, astray = 0;
    for (const c of circles) { all += c.much; astray += c.much * Math.min(1, Math.hypot(c.x - head.x, c.y - head.y)); }
    if (!pointer.there) return all < 0.002;
    const way = Math.hypot(pointer.x / unit - head.x, pointer.y / unit - head.y), speed = Math.hypot(head.u, head.v);
    return all > 0.995 && astray + way + speed / HEAD < 0.002;
  }

  /* one round drop right under the pointer, or nothing if the pointer is gone */
  function settle() {
    const x = before.x / unit, y = before.y / unit;
    Object.assign(head, { x, y, u: 0, v: 0 });
    for (let i = 0; i < COUNT; i++) {
      Object.assign(older(i), { x, y, much: 0, full: 1, thick: 0, gone: pointer.there && i < CHAIN ? 0 : STEP });
    }
    necks();
    amounts();
    links(); links();                 // a step ago it was the same
    left = 0;
    resting = true;
  }

  /* a circle without liquid ends the chain. So the next one, wherever it begins, has no link to this one */
  function comeOff() {
    for (const c of circles) c.gone ||= STEP;
    setDown(1, 0, STEP);
  }

  function move(view) {
    const drift = (view.y - scrolled) * DRIFT / unit;
    scrolled = view.y;
    if (resting && !moved) return;
    resting = moved = false;
    if (pointer.there && !before.there) {
      Object.assign(before, pointer);
      Object.assign(head, { x: pointer.x / unit, y: pointer.y / unit, u: 0, v: 0 });
      next = 0;
      setDown(1);
    }
    if (!pointer.there && before.there) { before.there = false; comeOff(); }
    for (const c of circles) if (c.gone) { c.y -= drift; c.now.y -= drift; c.was.y -= drift; }

    /* the pointer went straight from where it was at the last picture. Every step asks where it was just then */
    const n = Math.floor((left + view.step) / STEP), to = pointer.there ? pointer : before;
    const dx = to.x - before.x, dy = to.y - before.y;
    for (let i = 1; i <= n; i++) {
      const a = Math.max(0, (i * STEP - left) / view.step);
      step((before.x + dx * a) / unit, (before.y + dy * a) / unit, Math.hypot(dx, dy) / view.step / unit);
    }
    left += view.step - n * STEP;
    before.x = to.x; before.y = to.y;
    if (n && atRest()) settle();
  }

  /* ---- the picture --------------------------------------------------------
     More than 1.65 radii from its link a stroke adds nothing that can be seen. The drop
     with its shadow ends within 1.7, and it asks for the field a little further out */
  const list = new Float32Array(COUNT * 10);                 // the strokes to draw: first the links, then how much liquid each has
  const box = [0, 0, 0, 0];           // the rectangle around them: left, top, right, bottom, in radii
  let count = 0;                      // how many there are
  let kept = false;                   // they and the field are those of a drop at rest, and can be used again

  function add(x, y, dx, dy, much) {
    const w = Math.abs(dx), h = Math.abs(dy), at = count * 4;
    list[at] = x; list[at + 1] = y; list[at + 2] = dx; list[at + 3] = dy;
    list[COUNT * 8 + count++] = much;
    box[0] = Math.min(box[0], x - w); box[1] = Math.min(box[1], y - h);
    box[2] = Math.max(box[2], x + w); box[3] = Math.max(box[3], y + h);
  }

  /* What is drawn lies between the last two steps, so it moves evenly on every screen. Every link is drawn as two strokes, so
     that the chain has no corners and no steps: the place where the two meet goes out to where the links beside this one
     point, and the half beside the thicker of them gets more liquid. The two newest links get that only as they grow */
  function collect() {
    const k = left / STEP, mix = (a, b) => a + (b - a) * k;
    count = 0;
    box[0] = box[1] = Infinity;
    box[2] = box[3] = -Infinity;
    for (let i = 0; i < COUNT; i++) {
      const c = older(i), { was, now } = c;
      const much = FULL * mix(was.much, now.much) * Math.min(1, (COUNT - i - next) / 10);         // the oldest are about to be set down anew
      if (much < 0.01) continue;
      const x = mix(was.x, now.x), y = mix(was.y, now.y), dx = mix(was.dx, now.dx), dy = mix(was.dy, now.dy);
      const n = older(Math.max(0, i - 1)), o = older(Math.min(COUNT - 1, i + 1));
      const grown = i > 1 ? 1 : i * next, out = grown * Math.hypot(dx, dy) / 8, more = grown * (o.thick - n.thick) / 4;
      const nh = Math.hypot(n.now.dx, n.now.dy) || 1, oh = Math.hypot(o.now.dx, o.now.dy) || 1;
      const bx = (n.now.dx / nh - o.now.dx / oh) * out, by = (n.now.dy / nh - o.now.dy / oh) * out;
      add(x + (bx - dx) / 2, y + (by - dy) / 2, (dx + bx) / 2, (dy + by) / 2, much / (1 + Math.exp(more)));
      add(x + (bx + dx) / 2, y + (by + dy) / 2, (dx - bx) / 2, (dy - by) / 2, much / (1 + Math.exp(-more)));
    }
  }

  const shape = gl.createVertexArray(), corners = gl.createBuffer(), data = gl.createBuffer();
  const frame = gl.createFramebuffer(), texture = gl.createTexture();
  gl.bindVertexArray(shape);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, data);
  gl.bufferData(gl.ARRAY_BUFFER, list.byteLength, gl.DYNAMIC_DRAW);
  for (const [at, numbers, from] of [[1, 4, 0], [2, 1, COUNT * 32]]) {
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, numbers, gl.FLOAT, false, 0, from);
    gl.vertexAttribDivisor(at, 1);
  }
  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0 + UNIT.blob);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [which, how] of [
    [gl.TEXTURE_MIN_FILTER, adds ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, adds ? gl.LINEAR : gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ]) gl.texParameteri(gl.TEXTURE_2D, which, how);

  let where = null;                   // in the way without such pictures: where the shader has its list
  const scale = (view) => [2 * unit / view.width, 2 * unit / view.height];
  const around = (far) => [box[0] - far, box[1] - far, box[2] + far, box[3] + far];
  function drawField(view) {
    const w = Math.ceil(canvas.width / 2), h = Math.ceil(canvas.height / 2), k = unit * stage.dpr / 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, w, h);
    if (adds) {
      const [x0, y0, x1, y1] = around(2.2).map((v) => v * k);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(x0), Math.floor(h - y1), Math.ceil(x1 - x0) + 1, Math.ceil(y1 - y0) + 1);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      gl.blendFunc(gl.ONE, gl.ONE);
      field.use({ uUnit: scale(view) });
      gl.bindVertexArray(shape);
      gl.bindBuffer(gl.ARRAY_BUFFER, data);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, list);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.bindVertexArray(null);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      field.use({ uUnit: scale(view), uBox: around(2.2), uCount: count });
      where ??= gl.getUniformLocation(field.id, 'uList');
      gl.uniform4fv(where, list);
      stage.square();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function drawDrop(view) {
    look.use({
      ...view.wave, uInk: view.ink, uUnit: scale(view), uBox: around(1.7),
      uLook: [canvas.width, canvas.height, unit * stage.dpr, view.fill],
    });
    look.unit('uField', UNIT.blob);
    stage.square();
  }

  return {
    programs: [field, look],
    from: 0, to: Infinity,
    measure(view) {
      const own = SIZE * Math.min(view.width, 1.9 * view.height);      // in a very wide window the height decides
      /* with a new radius everything keeps its place on the screen */
      for (const o of [head, ...circles.flatMap((c) => [c, c.now, c.was])]) {
        for (const at of ['x', 'y', 'u', 'v', 'dx', 'dy']) if (at in o) o[at] *= unit / own;
      }
      unit = own;
      kept = false;
      const w = Math.ceil(canvas.width / 2), h = Math.ceil(canvas.height / 2);
      gl.activeTexture(gl.TEXTURE0 + UNIT.blob);
      if (adds) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32UI, w, h, 0, gl.RG_INTEGER, gl.UNSIGNED_INT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    liquid(view) {
      move(view);
      if (!(resting && kept)) { collect(); if (count) drawField(view); }
      if (count) drawDrop(view);
      kept = resting;
      return resting ? null : 0;
    },
    drop() {
      off.abort();
      if (!gl.isTexture(texture)) return;                    // given back already, or lost with the graphics card
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(texture);
      gl.deleteVertexArray(shape);
      gl.deleteBuffer(corners);
      gl.deleteBuffer(data);
    },
  };
}
