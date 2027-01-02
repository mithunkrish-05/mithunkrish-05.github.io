/* ============================================================================
   skills.js — the skills: a dark room with a glossy floor, and a picture for
   each skill in it.

   The picture of the skill in front stands flat in the middle. The one before it
   and the one after it are walls: they begin far back, beside the middle, and
   sweep out towards the viewer until they leave the screen. From one skill to the
   next all of them swing round like doors.

   Everything follows one number, `front`: which skill is in front, with a fraction
   on the way from one to the next. A picture only needs to know how many places it
   is away from there, and pose() says how it stands. The titles follow the same
   number, so they can't drift apart from the pictures.

   On a phone the words stand under the picture, and it gets the room that they leave.
   There is little of it at its sides, so the walls stand steeper there.

   The last part of this file is for everything besides the scrolling that can turn to
   another skill: a click, the wheel, the keyboard. And a finger: it turns the pictures
   itself, and not by how far the page has come.
   ========================================================================= */

import { UNIT, sharpest } from './stage.js';
import { NIGHT } from './ground.js';
import { type, measure as measureWord, CAPITALS } from './type.js';

/* The room, measured in pictures: 1 is as tall as one of them. The middle of the
   picture in front is at 0, and z goes towards the viewer. */
const SHAPE = 0.777;                  // how wide a picture is
const GAP = 0.057;                    // between its lower edge and the floor
const EYE = 3.85;                     // how far away the viewer stands
const TALL = 0.487;                   // how much of the screen's height the picture in front takes
const BROAD = 0.58;                   // and how much of its width on a phone
const MIDDLE = 0.4945;                // how far down the room its middle is
const ABOVE = 0.04004;                // the title in front stands so much higher
const PIECES = 44;                    // straight pieces along a picture that is bent
const REACH = 1.4;                    // places from the front. Farther away than that a picture is in the dark

/* The scrolling. From one skill to the next it is --step screens, and the stylesheet says how many that are.
   rest: the part of a step in which nothing turns. soft: 1 if a turn begins and ends from a standstill, less if some
   of it is even. last: after how many screens the last picture turns away, and for how long.
   A finger wants an answer at once, so there the pictures turn from the start. But they are heavy: they come a little
   after it, and when it lets go they swing on. draws, swings: how closely they follow then, in 1 a second */
const WHEEL = { rest: 0.65, soft: 1, last: [0.423, 0.378] };
const FINGER = { rest: 0.01, soft: 0.7, draws: 18, swings: 8 };

const LARGEST = 1024;                 // height of a picture on the graphics card, in pixels
const LOOKS = [['--paper', '--ink'], ['--ink', '--paper'], ['--accent', '--ink']];      // ground and letters of a skill without a picture, in turn

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };

/* ---- how a picture stands -------------------------------------------------
   It hangs on the edge beside the gap, like a door. On its way from the middle
   (0 places away) to the wall (1 place) that hinge goes back and outwards, and the
   door turns half a circle round it, past the viewer and on to the other side. Only
   there it gets its curve, when its free end comes forward.

   Worked out for the left side. The right side is the same in a mirror. */
const hingeX = (t) => SHAPE / 2 + 0.21 * (1 - (1 - clamp(t / 0.35)) ** 2);
const hingeZ = (t) => -1.95 * Math.sin((Math.PI * t) / 2) ** 1.2;

/* d: places from the front, below 0 to the left. spread: how far apart the walls stand.
   steep: by how much less than half a circle they have turned, so that they come more towards the viewer */
function pose(d, spread, steep) {
  const t = Math.min(1, Math.abs(d)), past = Math.abs(d) - t, side = d < 0 ? -1 : 1;
  const turn = Math.PI * t - steep * t ** 5, curl = clamp((t - 0.5) / 0.5) ** 3;
  const wide = 1 + (spread - 1) * t, long = SHAPE + 0.083 * curl;
  const hinge = [side * (hingeX(t) + 0.28 * curl + 1.2 * past) * wide, hingeZ(t)];
  const flat = [-side * long * Math.cos(turn) * wide, long * Math.sin(turn)];
  /* Does the viewer still see the side that faces him in the middle? Where that changes, the picture is
     edge-on and only a line. So there, unseen, its left and right edge change places, and it never reads
     backwards */
  const middle = side * (flat[0] * (EYE - hinge[1]) + flat[1] * hinge[0]) < 0;
  return {
    away: Math.abs(d), middle, hinge, flat,
    bend: [-side * 0.75 * curl * wide, 5.1 * curl],
    ends: (side < 0) === middle ? [0, 1] : [1, 0],
    light: 1 - smooth(past / 0.33),          // the wall that makes room for the next one goes dark
  };
}

/* a little noise, less than one step of brightness: so that a slow change of light shows no steps */
const GRAIN = `
float grain() { return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.; }`;

const PICTURE = [`
layout(location = 0) in vec2 aAt;     // along the picture from its hinge, and up
uniform vec2 uHinge, uFlat, uBend;    // x and z: where the hinge is, and from there the way to the free end, straight and bent
uniform vec3 uScreen;                 // scale in x and y, and the height of the middle
uniform float uMirror;                // 1: the image in the floor
out vec2 vAt;
void main() {
  vAt = aAt;
  float far = pow(aAt.x, 4.);
  vec2 p = uHinge + uFlat * aAt.x + uBend * vec2(far * far, far);
  float y = mix(aAt.y - .5, -.5 - ${(2 * GAP).toFixed(4)} - aAt.y, uMirror);
  float w = 1. - p.y / ${EYE.toFixed(4)};
  gl_Position = vec4(p.x * uScreen.x, y * uScreen.y + uScreen.z * w, 0., w);
}`, `
in vec2 vAt;
uniform sampler2DArray uPictures;
uniform vec3 uPicture;                // which one, and where its hinge and its free end are in it
uniform vec2 uRoom;                   // upper edge and height of the room, in canvas pixels
uniform float uLight, uDim, uMirror, uLens;
out vec4 color;
${NIGHT}
${GRAIN}
void main() {
  vec2 at = vec2(mix(uPicture.y, uPicture.z, vAt.x), 1. - vAt.y);
  vec2 dx = dFdx(at), dy = dFdy(at);

  /* the lens: towards the sides of the screen red and blue drift apart along the wall, and it all gets softer */
  float side = max(0., abs(gl_FragCoord.x * uWave.w * 2. - 1.) - .42) / .58;
  float drift = uLens * pow(side, 2.4);
  vec2 far = vec2(dx.x * drift, 0.);
  dx.x *= 1. + 2. * drift;

  /* The floor is polished, but no mirror: what stands higher over it is a little softer in it, and weaker.
     And it fades towards the viewer */
  float shine = 1.;
  if (uMirror > 0.) {
    float down = (uRoom.x - gl_FragCoord.y) / uRoom.y;
    float soft = 1. + 6. * vAt.y;
    dx *= soft;
    dy *= soft;
    shine = .58 * (1. - smoothstep(.73, .96, down)) * (1. - smoothstep(0., .7, vAt.y));
    if (shine <= 0.) discard;      // up here nothing is left of it
  }

  vec3 c = textureGrad(uPictures, vec3(at, uPicture.x), dx, dy).rgb;
  if (drift > 0.) {
    c.r = textureGrad(uPictures, vec3(at + far, uPicture.x), dx, dy).r;
    c.b = textureGrad(uPictures, vec3(at - far, uPicture.x), dx, dy).b;
  }
  float bright = dot(c, vec3(.2126, .7152, .0722));
  c *= mix(uDim, 1., bright * bright * bright);       // less light for the mid tones. White stays white
  c = c * (1. - .13 * side) + grain();

  /* corners that are not quite sharp */
  vec2 q = max(vec2(0.), .008 - vec2(min(vAt.x, 1. - vAt.x) * ${SHAPE.toFixed(4)}, min(vAt.y, 1. - vAt.y)));
  float over = length(q) - .008;
  float edge = clamp(.5 - over / max(1e-5, length(vec2(dFdx(over), dFdy(over)))), 0., 1.);

  color = vec4(c, uLight * shine * edge * night(gl_FragCoord.xy));
}`];

/* what little light there is: on the floor, and behind the pictures */
const LIGHT = [`
layout(location = 0) in vec2 aAt;
void main() { gl_Position = vec4(aAt * 2. - 1., 0., 1.); }`, `
uniform vec2 uRoom;
uniform float uLight;
out vec4 color;
${NIGHT}
${GRAIN}
void main() {
  float x = (gl_FragCoord.x - .5 / uWave.w) / uRoom.y, y = (uRoom.x - gl_FragCoord.y) / uRoom.y;
  float ground = smoothstep(.62, .76, y) * (1. - smoothstep(.78, .98, y)) * exp(-.3 * x * x);
  float air = exp(-2.2 * x * x - 5. * (y - .42) * (y - .42));
  color = vec4(.92, .94, 1., (.05 * ground + .012 * air) * uLight * night(gl_FragCoord.xy) + grain());
}`];

export function createSkills(stage, glide) {
  const root = document.querySelector('.skills'), html = document.documentElement;
  if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const { gl } = stage;
  const list = root.querySelector('.skills__list');
  const skills = [...root.querySelectorAll('.skill')].map((el) => ({ el, title: el.querySelector('.skill__t'), img: el.querySelector('.skill__pic img'), seen: -1, dim: 1 }));
  root.querySelectorAll('.skill__line').forEach((el) => el.style.setProperty('--long', el.textContent.length));
  const last = skills.length - 1, words = [...root.querySelectorAll('.skill__line, .skill__seen')], nav = document.querySelector('.bar__nav');
  const off = new AbortController(), { signal } = off;          // takes all listeners off again

  /* The title in front turns the colours behind it round: blue over yellow, black over white. The weaker
     ones are a pale grey everywhere. One element can't do both, so every title has a grey copy lying on
     it, which is not read out. On the way from line to line one fades into the other */
  const greys = Object.assign(document.createElement('div'), { className: 'skills__greys', hidden: true });
  greys.setAttribute('aria-hidden', 'true');
  for (const k of skills) {
    k.grey = document.createElement('span');
    k.grey.dataset.name = k.title.textContent;
    greys.append(k.grey);
  }
  list.after(greys);

  const finger = html.classList.contains('finger'), pace = finger ? FINGER : WHEEL;

  const picture = stage.program(...PICTURE);
  const light = stage.program(...LIGHT);

  /* one strip for every picture. The shader puts it where it belongs, and bends it */
  const strip = gl.createVertexArray(), corners = gl.createBuffer();
  gl.bindVertexArray(strip);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Array.from({ length: PIECES + 1 }, (_, i) => [i / PIECES, 1, i / PIECES, 0]).flat()), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  /* ---- the page ---------------------------------------------------------- */
  let h = 1, top = 0, end = 0, step = 1, pitch = 0, front = 0, now = -1, over = false;      // over: the last skill has gone
  let wide = 0, high = 0, stacked = false, tall = 1, middle = 0, clear = -1e4;      // do the words stand under the picture? How tall is that, and how far down the screen is its middle? And how far down does the navigation go, if the titles stand under it?

  /* writes a value for the stylesheet, if it is a new one */
  const put = (el, name, value) => { if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value); };

  /* A title that is too long for the window is set smaller. Beside the navigation, which has one of the upper
     corners, the titles further up have to stay clear of it. On a phone that would make the longest one half as
     large as its neighbours, even when it is in front: so there all of them get smaller together, as far as --all */
  function fit(view) {
    if (high && (wide !== view.width || high !== view.h)) anew();
    stacked = getComputedStyle(skills[0].el).position === 'absolute';      // the stylesheet decides that
    skills.forEach((k) => k.title.style.removeProperty('--fit'));
    root.style.removeProperty('--all');
    const wants = skills.map((k) => k.title.scrollWidth), most = (stacked ? 0.92 : 0.8) * view.width;
    const all = stacked ? Math.max(0.72, Math.min(1, most / Math.max(...wants))) : 1;
    if (all < 1) root.style.setProperty('--all', all.toFixed(4));
    skills.forEach((k, i) => {
      const size = wants[i] * all > most ? (most / (wants[i] * all)).toFixed(4) : '1';
      put(k.title, '--fit', size);
      put(k.grey, '--fit', size);
    });
  }

  function measure(view) {
    const box = root.getBoundingClientRect();
    h = view.h;
    top = box.top + scrollY;
    end = top + box.height - h;                    // here the list lets go of the screen
    step = parseFloat(getComputedStyle(root).getPropertyValue('--step')) * h;
    /* whole pixels of the screen, so that a title at rest is sharp */
    pitch = Math.round(parseFloat(getComputedStyle(skills[0].title).lineHeight) * devicePixelRatio) / devicePixelRatio;
    /* The stylesheet says where the title in front stands, and that is a little above the middle of its picture. In an
       upright window the picture gets smaller. On a phone it stands between the navigation and the words, with its
       image in the floor, which is a little less than half as tall. Only where that would make it tiny, it goes up
       beside the navigation */
    root.style.removeProperty('--middle');
    clear = -1e4;
    tall = TALL * Math.min(1, view.width / h / 1.25) * h;
    middle = parseFloat(getComputedStyle(root).getPropertyValue('--middle')) / 100 * h + ABOVE * tall;
    if (stacked) {
      const free = Math.min(...words.map((el) => el.getBoundingClientRect().top)) - list.getBoundingClientRect().top;
      const above = nav ? nav.offsetTop + nav.offsetHeight + 0.01 * h : 0;
      clear = above;
      tall = Math.min(TALL * h, (BROAD * view.width) / SHAPE, Math.max(0.2 * h, (free - above) / 1.44));
      const spare = free - above - 1.44 * tall;
      middle = above + (spare > 0 ? 0.4 * spare : spare) + tall / 2;
      root.style.setProperty('--middle', `${(middle - ABOVE * tall).toFixed(1)}px`);
    }
    scene.from = top - view.height;
    scene.to = end + h;
    laid(wide !== view.width || high !== view.h);
    [wide, high] = [view.width, view.h];
    if (wanted) load();
  }

  /* where the page stands to show skill i, and how many skills it has come at y. Under a finger that is another matter, see below */
  let placeOf = (i) => top + i * step, stepsTo = (y) => (y - top) / step;

  /* On the way from one skill to the next, counted in steps: which one is in front. With a wheel it stays a whole number
     for most of a step. While the section arrives, the first one is still half a turn away, and after the last one it goes
     on into the dark */
  function turned(steps) {
    const i = Math.floor(steps), t = clamp((steps - i - pace.rest / 2) / (1 - pace.rest));
    return i + t + (smooth(t) - t) * pace.soft;
  }
  const comes = (y) => -0.5 * (1 - smooth(((y - top) / h + 0.82) / 0.6));
  const goes = (far) => smooth((far / h - pace.last[0]) / pace.last[1]);
  let ways = last;                                   // to how many a finger can turn: the sentence after the skills is one more
  let frontAt = (y) => (y < top ? comes(y) : stepsTo(y) < last ? turned(stepsTo(y)) : last + goes(y - placeOf(last)));
  /* These are for a finger, see below. follow: how the pictures go after that. grip: which fingers may move the page, if the room
     is on the screen. anew: the window has another size, and everything is going to be measured. laid: it has been, and perhaps
     for a window of another size. arrived: show.js has brought the page to one of the skills itself. touched: a finger is on
     the glass, or was there just now */
  let follow = (goal) => goal, grip = () => {}, anew = () => {}, laid = () => {}, arrived = () => {}, touched = () => false;

  /* how strong a title is that is d lines away, and how strong its grey copy */
  const strong = (d) => 1 - Math.min(1, d) ** 3.3;
  const grey = (d) => 0.67 * (d < 1 ? d ** 1.4 : 1 - clamp((d - 1) / 2) ** 1.8);

  /* leaving: how many screens the list has gone up after the last skill. Below 0 it still stands. The
     words in the corners go first, before the next section comes up under them. A title that is not in front
     fades before it gets to the navigation. Under a finger the list stands, and the sentence comes in its place */
  function write(leaving) {
    const past = ways > last ? clamp(front - last) : 0;
    const left = 1 - smooth(past ? past / 0.8 : (leaving - 0.25) / 0.5), corners = past ? (past > 0.5 ? 0 : 1) : 1 - smooth((leaving + (finger ? 0 : 0.05)) / 0.08);      // a finger leaves the page standing just where the list begins to go
    skills.forEach((k, i) => {
      const d = Math.abs(i - front), y = `${((i - front) * pitch).toFixed(2)}px`;
      put(k.title, '--y', y);
      put(k.grey, '--y', y);
      const under = smooth((middle - ABOVE * tall + (i - front - 0.35) * pitch - Math.max(0, leaving) * h - clear) / (0.4 * pitch) + 0.5);
      const seen = left * (1 - Math.min(1, d) * (1 - under));
      put(k.title, '--o', (strong(d) * seen).toFixed(3));
      put(k.grey, '--o', (grey(d) * seen).toFixed(3));
      put(k.el, '--small', (corners * (1 - smooth((d - 0.36) / 0.1))).toFixed(3));
    });
    const next = Math.min(last, Math.max(0, Math.round(front))), gone = corners === 0;      // gone: nothing of the words can be seen any more, so none of their links may be hit
    if (next === now && gone === over) return;
    now = next;
    over = gone;
    skills.forEach((k, i) => {
      k.el.classList.toggle('now', i === now && !over);
      k.el.classList.toggle('near', i !== now && Math.abs(i - now) < 3);
    });
  }

  /* ---- the pictures --------------------------------------------------------
     All are cut to one shape, so they lie in one texture, a layer for each. */
  const [short, long] = [screen.width, screen.height].sort((a, b) => a - b);
  const most = finger ? Math.max(TALL * short, Math.min(TALL * long, (BROAD * short) / SHAPE)) : TALL * screen.height;      // a phone or a tablet can be turned round, and held upright its width says how tall a picture gets
  const HIGH = Math.min(LARGEST, 32 * Math.ceil((most * Math.min(sharpest(short, long), devicePixelRatio)) / 32)), WIDE = Math.round(HIGH * SHAPE);
  const blurred = finger ? gl.createSampler() : null;      // for the images in the floor. They are soft, so on a phone they get by with less filtering, which is most of what they cost
  let textures = null, wanted = false, gone = false, pen = null, bare = 0;

  /* A skill without a picture, or with one that doesn't come, shows its first two letters instead */
  function lacks(k) {
    k.img = null;
    k.look ||= LOOKS[bare++ % LOOKS.length];
  }
  skills.forEach((k) => {
    if (!k.img || (k.img.complete && !k.img.naturalWidth)) lacks(k);      // it can have failed before this file began, and then no event comes any more
    else k.img.addEventListener('error', () => lacks(k), { signal });
  });

  const colour = (name) => getComputedStyle(html).getPropertyValue(name).trim();

  function letters(k) {
    /* they stand below the title, which is a little above the middle */
    const name = k.title.textContent, set = measureWord((name.match(/[\p{L}\p{N}]/gu) || [...name]).slice(0, 2).join(''), 100, -0.04);
    const size = Math.min(0.8 * WIDE * Math.min(1, 1 / (set.right - set.left)), (0.24 * HIGH) / CAPITALS), left = (WIDE - (set.left + set.right) * size) / 2, base = 0.88 * HIGH;
    pen.fillStyle = colour(k.look[1]);
    pen.globalAlpha = 0.2;
    for (const up of [CAPITALS, 0.52, 0, -0.2]) pen.fillRect(0, Math.round(base - up * size), WIDE, Math.max(1, Math.round(HIGH / 700)));
    pen.globalAlpha = 1;
    pen.font = type(100, size);
    set.letters.forEach((c, n) => pen.fillText(c, left + set.at[n] * size, base));
  }

  /* The title in front turns the colours behind it round, and on a mid grey that is grey on grey. So a picture
     with much of it there gets less light, by as little as it takes. The answer is how much it keeps: 1 is all */
  function dim() {
    const { data } = pen.getImageData(0, Math.round(0.36 * HIGH), WIDE, Math.round(0.28 * HIGH)), many = new Float64Array(256);
    for (let p = 0; p < data.length; p += 16) many[Math.round(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2])] += 16 / data.length;
    const shown = (v, left) => v * (left + (1 - left) * v ** 3);                  // as in the shader
    const lost = (left) => many.reduce((sum, part, v) => sum + (Math.abs(shown(v / 255, left) - 0.5) < 0.155 ? part : 0), 0);      // where the contrast is under 3 to 1
    const price = (left) => Math.max(0, lost(left) - 0.15) + 0.2 * (1 - left);      // a few grey spots do no harm, and a darker picture is a loss too
    return [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2].reduce((a, b) => (price(b) < price(a) ? b : a));
  }

  /* puts picture i on the graphics card */
  function keep(i, img) {
    pen ||= Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH }).getContext('2d', { alpha: false, willReadFrequently: true });
    pen.imageSmoothingQuality = 'high';
    pen.fillStyle = colour(img ? '--night' : skills[i].look[0]);      // a picture can have see-through parts. They show the night
    pen.fillRect(0, 0, WIDE, HIGH);
    if (img) {
      /* as large as it takes to fill the shape, and the rest is cut off. A photo that has its size already is only
         copied, as long as it goes to whole pixels */
      const w = img.naturalWidth || img.width || WIDE, t = img.naturalHeight || img.height || HIGH, k = Math.max(WIDE / w, HIGH / t);
      const [x, y] = [(WIDE - w * k) / 2, (HIGH - t * k) / 2].map((v) => (k === 1 ? Math.round(v) : v));
      pen.drawImage(img, x, y, w * k, t * k);
      skills[i].dim = dim();
    } else letters(skills[i]);
    gl.activeTexture(gl.TEXTURE0 + UNIT.skills);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, WIDE, HIGH, 1, gl.RGBA, gl.UNSIGNED_BYTE, pen.canvas);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  /* A photo is decoded beside the page's own work. Drawn from an <img> it would be decoded in the middle of
     it, and the page would stand still for that long. A drawing (svg) can only come as an <img> */
  async function bring(src) {
    try {
      const photo = await (await fetch(src, { priority: 'low' })).blob();
      if (!finger) return await createImageBitmap(photo);
      /* on a phone it is also made smaller there: to the height of the shape, or to its width if the photo is narrower than that */
      const img = await createImageBitmap(photo, { resizeHeight: HIGH, resizeQuality: 'high' });
      return img.width < WIDE ? await createImageBitmap(photo, { resizeWidth: WIDE, resizeQuality: 'high' }) : img;
    } catch { /* a drawing */ }
    const img = Object.assign(new Image(), { src });
    await img.decode();
    return img;
  }

  async function load() {
    wanted = true;
    if (textures || gone) return;
    textures = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + UNIT.skills);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(HIGH)) + 1, gl.RGBA8, WIDE, HIGH, skills.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    if (blurred) {
      gl.samplerParameteri(blurred, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.samplerParameteri(blurred, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(blurred, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharp) gl.samplerParameterf(blurred, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }

    /* the one in front first, and then its neighbours. The last one is a neighbour of the first */
    const far = (i) => Math.min(Math.abs(i - front), skills.length - Math.abs(i - front));
    const order = skills.map((k, i) => ({ i, k, coming: k.img && bring(k.img.currentSrc || k.img.src).catch(() => null) })).sort((a, b) => far(a.i) - far(b.i));
    for (const { i, k, coming } of order) {
      const img = await coming;
      await new Promise(requestAnimationFrame);      // one a frame, so that nothing stutters
      if (gone) return;
      if (!img) lacks(k);
      keep(i, img);
      img?.close?.();
      k.seen = scrollY > scene.from && scrollY < scene.to && far(i) < REACH ? 0 : 1;      // where somebody is looking already, it comes out of the dark
      stage.ask();
    }
  }

  /* late, because they are large: when the opening is over and nothing else is to be done, or
     when the section is less than two screens away */
  const near = new IntersectionObserver((seen) => { if (seen.at(-1).isIntersecting) load(); }, { rootMargin: '200% 0px' });
  near.observe(root);
  const idle = setTimeout(() => (window.requestIdleCallback || setTimeout)(load), 5000);

  /* ---- one picture of the whole ------------------------------------------- */
  let stand = [], common = null, lit = 1, before = 0, fresh = true;      // fresh: there was no picture of the room just before

  function arrange(view) {
    const { y, width, height, dpr } = view, goal = frontAt(y), jumped = Math.abs(y - before) > h;      // jumped: a link has led here, behind the curtain
    before = y;
    grip(y);
    front = follow(goal, fresh || jumped ? Infinity : view.step, y);
    fresh = false;
    write((y - end) / h);
    if (ways > last) view.rises = front > last ? 0.75 * h * (1 - smooth(front - last)) : height;
    lit = 1 - smooth((front - last - 0.2) / 0.5);
    const at = middle + Math.max(0, top - y) + Math.min(0, end - y), room = tall / TALL;           // it moves with the list
    common = {
      ...view.wave,
      uScreen: [(2 * tall) / width, (2 * tall) / height, 1 - (2 * at) / height],
      uRoom: [(height - at + MIDDLE * room) * dpr, room * dpr],
      uLens: 0.013 * width * dpr,
    };
    /* the pictures stand in a ring: left of the first one is the last one, and right of the last one the first */
    const [spread, steep] = stacked ? [0.72, 1.4] : [0.5 + 0.5 * Math.min(1.5, Math.max(0.7, width / h / 1.778)), 0];
    let busy = front !== goal;
    stand = [];
    for (let i = Math.ceil(front - REACH); i <= front + REACH; i++) {
      const n = last > 1 ? (i + skills.length) % skills.length : i, k = skills[n];
      if (!k || k.seen < 0) continue;
      if (k.seen < 1) { k.seen = Math.min(1, k.seen + view.step / 0.6); busy = true; }
      stand.push({ n, k, ...pose(i - front, spread, steep) });
    }
    stand.sort((a, b) => b.away - a.away);
    return busy;
  }

  function hang(p, mirror) {
    picture.use({ uHinge: p.hinge, uFlat: p.flat, uBend: p.bend, uPicture: [p.n, ...p.ends], uLight: p.light * lit * p.k.seen, uDim: p.k.dim, uMirror: mirror });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, (PIECES + 1) * 2);
  }
  function ready() {
    picture.use(common);
    picture.unit('uPictures', UNIT.skills);
    gl.bindVertexArray(strip);
  }

  /* ---- turning to another skill --------------------------------------------- */
  const here = () => html.classList.contains('show');            // on the plain page all of this is off
  const which = (el) => skills.findIndex((k) => k.el.contains(el));
  const sentence = finger && root.nextElementSibling?.matches('.state') ? root.nextElementSibling : null;      // a finger turns to it as to one skill more
  const turnsTo = (el) => (sentence?.contains(el) ? last + 1 : which(el));
  const inMiddle = () => { const { top: a, bottom: b } = list.getBoundingClientRect(); return Math.abs(a + b - innerHeight) < 0.4 * innerHeight; };
  let aim = 0, since = -1e4, move = () => glide.to(skills[aim].el);      // aim: the one that it goes to. move: how

  function go(i) {
    aim = i;
    since = performance.now();
    move();
  }

  /* One on, or one back. Answers false where there is none. However fast somebody presses a key, it is one
     skill at a time */
  function turn(by) {
    const passed = performance.now() - since;
    if (passed < 300) return true;
    const next = (passed < 600 ? aim : over && finger ? last + 1 : now) + by;      // where the last one has gone, one back is that one
    if (next < 0 || next > ways) return false;
    go(next);
    return true;
  }

  list.addEventListener('click', (e) => {
    const i = which(e.target);
    if (here() && i >= 0 && !e.target.closest('a') && getSelection().isCollapsed && skills[i].el.matches('.near')) go(i);
  }, { signal });

  if (finger) {
    /* A finger. How far a flick lets the page glide is up to the browser and to the hand: a third of a screen, or ten. So the
       pictures don't go by the page. They go by the finger, half a screen for each skill, and when it lets go they swing on
       to the next one, or back. One swipe is one skill, however long, strong or slow it was.

       The page needn't move for that, and where the browser allows it, it is held: see grip(), and keeps in touchmove. Other
       fingers take it along: those that lead into the room or out of it, and on an iPhone those that go back to the skill
       before, too. What is left of a glide then goes on underneath. Nobody sees that, because the room stands still on the
       screen.

       An iPhone keeps some fingers to itself. One that comes down while the page still glides moves the page, but the page
       hears nothing of it: no touch, no click, until it has come to rest, and that can take four seconds. (WebKit's source:
       WKTouchEventsGestureRecognizer, touchesBegan. Firefox on Android does the same.) Where nobody sees that it glides, it
       seems to be broken: an earlier version let the page glide under every skill, and somebody was stuck at the second one.
       So a page that glides out of sight is stopped, see halt(). And if a finger comes down before that, the way the page
       moves gives it away, see feel().

       The sentence after them comes in the same way, and there the room ends. Only on the way in and out does the place of
       the page count, so while the room fills the screen it can be anywhere in it: see tidy() */
    const EDGE = 8;                                  // how near the way out comes, in pixels
    const QUICK = 300;                               // in milliseconds: a finger that lets go sooner has flicked
    const opening = document.querySelector('.hero'), bar = document.querySelector('.bar');
    const on = (names, f) => names.split(' ').forEach((name) => addEventListener(name, f, { signal, passive: true, capture: true }));
    const inside = (y) => Math.min(end, Math.max(top, y)), one = (i) => Math.min(ways, Math.max(0, i));
    const within = (y) => y > top - 1 && y <= end;      // the room fills the screen
    /* hides: an iPhone or iPad, or Firefox. The others tell of every finger. pans: the browser can hold the page for a finger
       that goes up, and let one that goes down move it, or the other way round. That is Chrome */
    const iphone = CSS.supports('-webkit-touch-callout', 'none'), hides = iphone || CSS.supports('-moz-appearance', 'none'), pans = CSS.supports('touch-action', 'pan-up');
    /* pull: the finger that turns the pictures. glass: how many are on the glass. lifted: when the last one has let go.
       stirred: when the page moved last, and hand: when a finger was behind that. came: where the page was when the last one
       came down. sent: it has sent the page on, not back. still: the page hasn't moved since then. loose: it moves without a
       finger, by a wheel or a link or a tap at the top of the screen, and the pictures go along. was: where it was last.
       clicked: when the last click came. rolled: when somebody turned a wheel last, or pressed a key. speed: of the pictures,
       in skills a second. known: the room has been measured. shift: how much later the page begins, in pixels. spread: until
       then somebody zooms. until: till then the browser may put the page back to where it was before it was loaded again.
       calm and frame: what quiet() waits for */
    let pull = null, glass = 0, lifted = -1e4, hand = -1e4, came = Infinity, sent = false, still = false, loose = null, was = glide.y(), stirred = -1e4, clicked = -1e4, rolled = -1e4, calm = 0, frame = 0, speed = 0, known = false, spread = 0, until = 0;
    let shift = parseFloat(getComputedStyle(opening || root).getPropertyValue('--shift')) || 0;
    /* No finger moves the page. If one did just now, it may be another one that the page hasn't heard of: a glide ends so
       slowly that the page seems to rest a second earlier */
    const free = (t) => !pull && (clicked >= lifted || t - hand > 1500);

    /* A place for every skill, for a link that leads to one from elsewhere. In the room itself they turn without the page */
    ways = last + (sentence ? 1 : 0);
    placeOf = (i) => (fresh ? top + (i / Math.max(1, ways)) * (end - top) : glide.y() + (i - aim) * step);
    stepsTo = (y) => (y < top ? (y - top) / step : y > end ? ways + (y - end) / step : aim);

    /* without a finger: a screen for each skill at most */
    const loosely = (y) => {
      const { page, from } = loose, on = y > page, left = on ? ways - from : from;
      return left ? from + (y - page) / Math.max(1, Math.min(h, (on ? end - page : page - top) / left)) : from;
    };
    /* How far the finger has drawn the pictures: to the next skill at most. On the way in and out the page says that. (While a
       finger moves the page, Chrome tells of the finger only now and then) */
    const once = (n) => Math.min(1, Math.max(-1, n));
    const drawn = (y) => once((pull.keeps || (hides && pull.whole && aim) ? pull.base - pull.at : y - pull.page) / step);
    frontAt = (y) => {
      if (y > end) return ways;
      const at = inside(y), n = loose ? loosely(at) : pull ? aim + drawn(at) : aim;
      return (n < 0 ? 0.25 * (Math.exp(n) - 1) : turned(Math.min(ways, n))) + (y < top ? comes(y) : 0);      // below 0: there is none before the first one, so that only gives way a little
    };
    /* like something heavy on a spring that doesn't swing back and forth. It keeps the speed that the finger gave it */
    follow = (goal, time, y) => {
      if (time === Infinity) { speed = 0; quiet(); return goal; }
      const tight = pull || loose || y < top || y > end ? pace.draws : pace.swings;
      const off = front - goal, v = speed + tight * off, left = Math.exp(-tight * time), next = goal + (off + v * time) * left;
      speed = (speed - tight * v * time) * left;
      if (Math.abs(next - goal) > 5e-4 || Math.abs(speed) > 5e-3) return next;
      speed = 0;
      return goal;
    };

    /* where the room begins and ends */
    function lay(begins, ends) {
      const by = Math.max(-shift, Math.round(begins - top));
      if (Math.abs(by) < 2 && Math.abs(ends - end) < 2) return;
      shift += by;
      top += by;
      end = ends;
      opening?.style.setProperty('--shift', `${shift}px`);
      root.style.setProperty('--deep', deep());
      stage.onSize();                                // measures everything anew
    }
    const deep = () => `${(((end - top) / h) * 100).toFixed(3)}svh`, depth = () => Math.max(12 * h, 7500);      // no single swipe lets the page glide farther than that. The stylesheet says the same
    /* The room is so deep that no single swipe gets through it, and nobody sees what lies above it and below it. So the way out
       can be wherever it has to be: at the first skill the entrance is right above the window, at the sentence the end is right
       below it, and from the others both are farther away than one swipe goes. rests: nothing moves the page, and it can be put there.
       The room is always the same then, so nothing has to be measured. As long as the page may still glide, it must not be
       touched. Then the opening stands longer, and the entrance comes to the page, or the end does */
    function tidy(y, rests) {
      if (!known) return;
      const far = depth();
      rests &&= !iphone || !close();                 // where somebody has zoomed in, they would see that
      y = Math.max(0, y);                            // an iPhone lets a finger pull the page down below its beginning
      const waits = performance.now() < until;
      if (waits && y < 1) return;
      if (y < shift) return lay(top + y - shift, waits ? end : end + y - shift);      // the opening doesn't need to stand any longer than up to there
      if (y <= top - 1 && end - top < far) return lay(top, top + 2 * far);      // from above nobody sees how deep the room is
      if (y <= top - 1 || y > end) return;
      let begins = top, ends = end, to = y;
      if (rests) { begins = top - shift; ends = begins + 2 * far; to = !aim ? begins + EDGE : aim < ways ? begins + far : ends - EDGE; }
      else if (!aim) begins = Math.max(top, y - EDGE);
      if (aim === ways) ends = Math.min(ends, to + EDGE);      // it only ever comes nearer: or it would run ahead of a page that moves slowly
      else if (ends - to < far / 2) ends = to + 2 * far;
      lay(begins, ends);
      if (Math.abs(to - y) < 2) return;
      scrollTo({ top: to, behavior: 'instant' });
      was = before = glide.y();                      // and the browser is going to tell of that, but it isn't news
      stands();
    }
    const shallow = () => aim > 0 && glide.y() - top < depth() / 2;      // a finger that moves the page back could get it out of the room at once

    /* Does a finger push the page that it hasn't heard of? Left alone, a glide only gets slower. So: how fast was the page in
       the last 80 ms, and is that more than in the 140 ms before them, or than just now, when it nearly stood still? The
       answer is 1 for on and -1 for back, once for each push, and 0 for none. track: where the page was lately, as [when,
       where, how fast at most, after a silence]. heard: when it was heard of last. ready: it has got slower since the last push.
       grew: when it hadn't yet. odd: since when it is too fast. All speeds are in pixels a millisecond. The numbers come from
       simulated glides, seen as unevenly as a page sees them: no false alarm in thousands, and from half a second after the
       last finger on nearly every push */
    let track = [], ready = false, grew = 0, odd = 0, heard = 0;
    const begin = (t) => { ready = false; odd = tries = 0; grew = t; for (const p of track) p[2] = Infinity; };
    const stands = () => { begin(performance.now()); ready = true; track = [[grew, glide.y(), Infinity, false]]; };      // whatever moves it from here on is a push
    function feel(t, y) {
      const at = (ago) => track.findLast(([when]) => when <= t - ago) || track[0], told = heard;
      heard = t;
      if (Math.abs(y - was) > h) track = [];         // a link has led here
      /* A busy browser says nothing for a while, then tells an old place, and right after that the true one. The old one is
         forgotten, because from there on the page would seem to run */
      const [old, older] = [track.at(-1), track.at(-2)];
      if (older && old[3] && Math.abs(y - old[1]) * (t - older[0]) > 1.2 * Math.abs(y - older[1]) * (t - old[0])) track.pop();
      track.push([t, y, Infinity, t - told > 40]);
      while (track.length > 3 && track[1][0] < t - 240) track.shift();
      const a = at(80), b = at(220);
      if (a[0] === t || b[0] === a[0]) { grew = t; return 0; }
      const now = (y - a[1]) / (t - a[0]), sure = told - a[0];
      let before = (a[1] - b[1]) / (a[0] - b[0]);
      track.at(-1)[2] = sure > 0 ? Math.abs(y - a[1]) / sure : Infinity;      // this place can be an old one too, from right after the last time it was heard of
      if (t - halted < 500 && (goal - y) * Math.sign(now) > -3) { grew = t; return 0; }      // that is the stop itself
      /* If the stop has only held the glide up, it goes on: about as fast as it would be by now */
      const left = tries ? glides * 0.9985 ** (t - halted) : 0;
      if (Math.abs(left) > Math.abs(before)) before = left;
      const way = Math.sign(before || now), fast = Math.abs(before), least = tries ? Infinity : Math.min(...track.map((p) => p[2]));
      const most = Math.min(1.3 * fast, least < 0.35 * fast ? 1.8 * least : Infinity) + 0.1;
      const push = now * way < -0.12 ? -way : now * way > most ? way : 0;
      if (!push) {
        odd = 0;
        if (Math.abs(now) > 1.05 * fast) grew = t; else if (told - grew > 40) ready = true;
        return 0;
      }
      grew = t;
      odd ||= t;
      if (!ready || t - odd < 30) return 0;          // one picture can be late, and the next one makes up for it
      begin(t);
      return push;
    }
    /* Stops a page that glides under the pictures, so that it hears of the next finger again. To the browser that is a soft
       way to a place, namely to where the page is anyway by the time it hears of it. (Never to where it thinks it is: then
       there is nothing to do.) halted, goal, glides: when that was, where to, and how fast it was. tries: it is asked twice for
       one glide at most */
    let halted = -1e4, goal = 0, glides = 0, tries = 0;
    function halt(t, y, fast) {
      if (!hides || tries > 1 || y < top + 4 || y > end - 4) return;
      const most = track.at(-1)?.[2];                // a finger can seem slower than it was
      tries++;
      halted = t;
      glides = Math.sign(fast) * Math.max(Math.abs(fast), most < 9 ? most : 0);
      goal = Math.min(end - 1, Math.max(top + 1, Math.round(y + 40 * glides) + Math.sign(glides)));
      scrollTo({ top: goal + scrollY - glide.y(), behavior: 'smooth' });
    }

    /* Without a finger the next skill is only a notch of the wheel away. From farther off, or on the way in, it is the nearest */
    function settle() {
      if (!loose) return;
      const { page, from, enters } = loose, y = inside(glide.y()), n = loosely(y);
      if (Math.abs(y - page) >= 40) aim = one(enters || Math.abs(n - from) >= 1 ? Math.round(n) : from + Math.sign(y - page));
      loose = null;
    }
    /* The page has come to rest when it hasn't moved for 0.16 s. A phone that is busy tells late that it moves: so the next
       picture is waited for, because it brings the news. Just before the room, where its lower corners can't be seen yet, a
       finger that has sent the page on gets it into the room as well, as a wheel does */
    const quiet = (wait = 160) => {
      clearTimeout(calm);
      cancelAnimationFrame(frame);
      calm = setTimeout(() => {
        frame = requestAnimationFrame(() => {
          if (glass || gone || !here()) return;      // glass: a finger rests on it
          if (fresh && within(glide.y())) return;      // show.js hasn't drawn it yet, and still brings the page to its place. The first picture asks again, see follow()
          /* caught: a glide ends slowly. If it has stopped all at once, and not because of halt(), a finger lies on the page that
             it hasn't heard of, and then it must not go on by itself */
          const [a, b] = [track.at(-3), track.at(-1)], caught = a && b[0] > Math.max(lifted + 50, halted + 500) && Math.abs(b[1] - a[1]) > 0.05 * (b[0] - a[0]);
          stands();
          settle();
          tidy(glide.y(), !hides || still);
          mark(true);                                // somebody has come back here, and gone on
          if (glide.y() < top - 0.1 * h) aim = 0;
          if ((sent || aim) && !caught && !close() && glide.y() > top - 0.35 * h && glide.y() < top - 1) {      // aim: another one than the first is in front, so this is only where a glide has been stopped
            halted = performance.now();              // with goal: so that feel() knows what this is
            scrollTo({ top: goal = top + EDGE, behavior: 'smooth' });
          }
          sent = false;
          stage.ask();
          /* Now it has only been still for a moment. When that has lasted, no glide can be left, and it is safe to put the page
             where the next finger needs it. One that comes down on the page does that itself. But an iPhone on its side leaves
             a margin beside the page, and from a finger there the page hears nothing */
          if (hides && !caught && shallow()) calm = setTimeout(() => { if (!glass && !gone && here() && shallow() && !close() && performance.now() > until) { tidy(glide.y(), true); mark(true); } }, 1600);
        });
      }, wait);
    };

    /* Which skill was in front, and where the page stood then, for when it comes back there: loaded again, or by the browser's
       way back. Loaded again, an iPhone shows the top of the page first, and puts it back only when all pictures have come, even
       if somebody has moved it by then. What lies below the room has to be where it was, or that place is somewhere else. So
       until then tidy() does nothing at the top of the page, and farther down it leaves the end of the room alone. But over a
       slow line that can take so long that it doesn't wait any more. So it is also written down how far above or below the
       room that was. kept: all three. And the notes can be from a later visit to this page than the one that somebody has gone
       back to. What mark() has written down is not, and if they belong together, at is the same */
    let kept = null;
    try { if (performance.getEntriesByType('navigation')[0]?.type !== 'navigate') kept = JSON.parse(sessionStorage.skill || null); } catch { /* not allowed */ }
    const entry = history.state;
    if (kept && entry?.off !== undefined && entry.at !== kept[3]) kept = [entry.y, entry.skill, entry.off];
    if (kept?.[0] > 1) {
      const come = () => { until = performance.now() + 2000; setTimeout(quiet, 2050); };
      until = Infinity;
      if (document.readyState === 'complete') come(); else addEventListener('load', come, { once: true, signal });
    }
    function enter(y) {
      const same = kept && within(y) && (known ? Math.abs(y - kept[0]) < 3 : within(kept[0]));      // before the room was measured, somebody may have swiped already
      const left = !known && within(y) && history.state?.off === 0 ? history.state.skill : null;      // what mark() has written down
      aim = one(same ? kept[1] : left ?? Math.round(((y - top) / Math.max(1, end - top)) * ways));
      if (same) kept = null;
      loose = null;
    }
    const note = () => {
      if (!known) return;                            // left before anything was measured: then the notes from before still hold
      try { sessionStorage.deep = `--deep:${deep()};--shift:${shift}px`; sessionStorage.skill = JSON.stringify([glide.y(), aim, offOf(glide.y()), history.state?.at]); } catch { /* not allowed */ }
    };
    addEventListener('pagehide', note, { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) note(); }, { signal });      // a phone that needs the room throws a page away without a word

    /* A phone has been turned. show.js keeps the page at the same part of the room, and a finger that is on the glass doesn't
       count any more */
    anew = () => { pull = null; };
    touched = () => glass > 0 || performance.now() - lifted < 600;
    laid = (changed) => {
      if (!here() || (known && !changed)) return;
      if (known) kept = null; else enter(glide.y());      // in a window of another size that place is another one
      if (known || within(glide.y())) { lifted = hand = performance.now(); came = Infinity; }      // a phone has been turned, or the page is ready at last: what it does now nobody has meant
      known = true;
      track = [];
      begin(hand);
      quiet();
    };
    /* The page has been brought somewhere else. A finger that is on the glass doesn't count any more, and a glide that goes on
       there has nothing to say */
    const brought = () => {
      pull = loose = null;
      was = glide.y();
      track = [];
      begin(since = lifted = hand = performance.now());
      quiet();
    };
    arrived = (el) => {
      const i = el === root ? 0 : turnsTo(el);
      if (i < 0) return;
      aim = i;
      brought();
      holds({ off: 0, skill: i });                   // an iPhone that still glides can tell of the old place once more
    };
    /* By a tap on a name, or by a key: a tablet can have a keyboard. Five seconds after the last finger no glide is left */
    move = () => {
      const y = glide.y(), i = aim, asked = rolled = since;
      const turns = () => { tidy(glide.y(), still || performance.now() - hand > 5000); quiet(); stage.ask(); };
      loose = null;
      if (within(y)) turns();
      else glide.to(y < top ? top + EDGE : end - EDGE).then(() => { if (!pull && since === asked) { aim = i; turns(); } });
    };

    /* Which fingers may move the page. From one skill to the next none, at the first one only one that goes back, and at the
       sentence only one that goes on. Chrome has to know that before the finger comes. The others can't tell those two apart,
       and are asked when it begins to move. But where somebody has zoomed in, a finger moves the page to all sides. (Only a
       little doesn't count: two fingers leave that behind, and nobody notices.) And while the room doesn't fill the screen,
       every finger moves the page as it does elsewhere: also one that begins sideways, which Chrome takes for a sideways one
       and leaves out if only up and down are allowed */
    const close = () => visualViewport?.width < 0.9 * html.clientWidth;
    const takes = [root, sentence, bar].filter(Boolean);      // where a finger comes down that turns the skills: it can also be on the words of the sentence, or on the menu
    let held = '';
    grip = (y) => {
      const way = y === undefined ? '' : close() ? 'auto' : !pans ? '' : ways && within(y) ? `${aim ? '' : 'pan-up '}${aim < ways ? '' : 'pan-down '}pinch-zoom` : 'auto';
      if (way === held) return;
      held = way;
      for (const el of takes) el.style.touchAction = way;
    };
    /* Two quick taps zoom out as well, and then no finger is on the glass. scale: how large everything was the last time */
    let scale = visualViewport?.scale;
    visualViewport?.addEventListener('resize', () => {
      if (visualViewport.scale !== scale) spread = Math.max(spread, performance.now() + 500);
      scale = visualViewport.scale;
      stage.ask();
    }, { signal });
    visualViewport?.addEventListener('scroll', () => stage.ask(), { signal });      // an iPhone tells last where the window has come to rest, see glide.y()

    /* No timer may be set in here: an iPhone keeps the click of a tap back until it has run. Nobody knows where the room is
       before it has been measured, so until then a finger doesn't count */
    on('touchstart', (e) => {
      const t = e.touches[0];
      pull = returns = null;
      glass = e.touches.length;
      if (!known) return;
      settle();
      if (glass > 1) spread = Infinity;
      if (glass > 1 || close()) { lifted = hand = -1e4; return; }
      hand = performance.now();
      still = true;
      tidy(glide.y(), shallow());                    // the page rests, but this finger is going to move it: so only where it has to be
      /* there: the room is as good as in its place. whole: it fills the screen. base: from where the way of the finger counts.
         held: the browser has been told to hold the page */
      const y = came = glide.y(), there = y > top - 0.1 * h && y < end + 0.1 * h;
      pull = { x: t.clientX, y: t.clientY, base: t.clientY, at: t.clientY, since: e.timeStamp, page: inside(y), there, whole: within(y), held: false, glided: e.timeStamp - stirred < 120, trail: [[e.timeStamp, t.clientY]], words: String(getSelection()) };
    });
    on('touchmove', (e) => {
      if (!pull) return;
      const { clientY: at } = e.touches[0];
      /* Its first movement decides for all that follow. On an iPhone the page is held only for one that goes up: in a window
         that an app has slid in over its own, one that goes down and that the page doesn't use would push that window away */
      pull.keeps ??= pull.whole && (at > pull.y ? !iphone && aim > 0 : aim < ways);
      pull.at = at;
      pull.base = Math.min(at + step, Math.max(at - step, pull.base));      // what goes beyond the next skill doesn't count, and a finger that turns round there takes the pictures along at once
      pull.trail.push([e.timeStamp, at]);
      if (pull.trail.length > 16) pull.trail.shift();
      if (pull.keeps) stage.ask();
    });
    /* Chrome holds the page by grip() already. But without this it would keep the strength of a flick, and add it to the next
       one: then that leads out of the room, past everything that follows */
    for (const el of takes) el.addEventListener('touchmove', (e) => {
      if (!pull?.keeps || !e.cancelable) return;
      e.preventDefault();
      pull.held = true;
    }, { signal, passive: false });
    on('touchend touchcancel', (e) => {
      glass = e.touches.length;
      if (glass) return;
      if (spread === Infinity) spread = performance.now() + 500;
      quiet();
      if (!pull) return;
      const { x, y, base, since: began, page, there, whole, glided, trail, words } = pull, t = e.changedTouches[0], long = e.timeStamp - began;
      const keeps = pull.keeps && (pans || pull.held);
      const right = x - t.clientX, up = y - t.clientY, slanted = Math.abs(right) > Math.max(30, Math.abs(up)), taps = long <= 400 && Math.max(Math.abs(right), Math.abs(up)) <= 10;
      const [when, where] = trail.findLast(([at]) => e.timeStamp - at > 40) || trail[0], fast = (where - t.clientY) / Math.max(8, e.timeStamp - when);      // in pixels a millisecond
      /* A flick leads to the next skill, and so does a finger that goes sideways. A slow one only has to go a third of the way
         there, unless it is on its way back again. One that has come from outside leads to the nearest: nobody is carried past
         the first skill. by: one on, one back, or none */
      const part = once((whole ? base - t.clientY : inside(glide.y()) - page) / step), on = Math.sign(fast);
      let by = Math.abs(part) > (there && part * fast >= 0 ? 0.33 : 0.5) ? Math.sign(part) : 0;
      if (e.type === 'touchend' && String(getSelection()) === words) {      // or it has marked words
        if (slanted) by = there ? Math.sign(right) : 0;
        else if (there && long < QUICK && Math.abs(up) > 15) by = Math.sign(up);
        else if (there && !taps && Math.abs(fast) > 0.3) by = part * on < -0.02 ? 0 : on;      // a tap can slip a little, and so quickly that it looks like a flick
      }
      const leaves = one(aim + by) !== aim + by;
      aim = one(aim + by);
      pull = null;
      lifted = e.timeStamp;
      since = hand = performance.now();
      if (e.type === 'touchcancel') stands();        // the browser has taken it over, and from here on only the page shows what it does
      else {
        if (keeps && still) tidy(glide.y(), true);     // it was held, so it rests, and now no finger is on it any more
        begin(since);
        if (!keeps && Math.abs(fast) > 0.03 && !leaves) halt(since, glide.y(), fast);
        /* It led out of the room, and the browser may not have moved the page: because it began towards the next skill and was
           held, or because it began sideways, as a thumb does. If the page did move, it says so within 0.1 s */
        if (leaves && !slanted && (keeps || still)) setTimeout((asked) => {
          if ((keeps || still) && !glass && since === asked) glide.to(by < 0 ? top - h : end + h);
        }, keeps ? 0 : 100, since);
      }
      if (taps) quiet(500);                          // on an iPhone its click still has to come, and that goes to the place where the page stood
      stage.ask();
      /* For the browser, a tap on a page that glides only stops it, and no click comes. But here nobody has seen it glide. And
         none comes from a finger that has moved a little while the page was held. What belongs to a skill has to be in its
         place, or nearly */
      if (!(glided || keeps) || !there || !taps) return;
      const el = document.elementFromPoint(t.clientX, t.clientY)?.closest('a, button, .skill__t');
      if (el && (!root.contains(el) || Math.abs(front - aim) < 0.15)) setTimeout(() => { if (clicked < began) el.click(); }, 100);
    });
    /* A link leads away. The browser remembers where the page stood, and goes back there. But it knows nothing of the skills,
       and the room can have moved meanwhile. So for a link the page itself writes down where it was: how many screens above or
       below the room (off), or at which skill. Once it has, it does so whenever it comes to rest. returns: that, when
       somebody has gone back there, and until when it holds (ends). The browser can put the page to the old place a moment
       later: an iPhone does, and doesn't listen to the page before that (WebKit's source: WKWebViewIOS,
       commitDidRestoreScrollPosition). The page hears of it with the next picture, and a busy phone can take long for that
       one, so the time counts from there. glides: when that was, if the page was still gliding, because a jump doesn't end a glide */
    let returns = null, stopped = 0;
    function holds(place) {
      const it = returns = { ...place, ends: Infinity };
      requestAnimationFrame(() => { it.ends = performance.now() + 500; });
    }
    const offOf = (y) => (y < top - 1 ? y - top : Math.max(0, y - end)) / h;
    function mark(again) {
      if (again && history.state?.off === undefined) return;
      try { history.replaceState({ ...history.state, off: offOf(glide.y()), skill: aim, y: glide.y(), at: Date.now() }, ''); } catch { /* not allowed */ }
    }
    on('click', (e) => {
      clicked = e.timeStamp;
      returns = null;
      if (!known) return;
      const a = e.target.closest?.('a[href]');
      if (!offOf(glide.y())) kept = [glide.y(), aim, 0];
      if (a && a.href !== location.href) mark();
    });
    function lead() {
      const { off, skill, glides } = returns;
      aim = off < 0 ? 0 : off > 0 ? ways : one(skill);
      fresh = true;                                  // the pictures are there at once
      glide.jump(off < 0 ? top + off * h : off > 0 ? end + off * h : inside(glide.y()));
      tidy(glide.y(), true);
      if (glides) { if (off) stop(); else glide.jump(top + depth()); }      // in the middle of the room nobody sees that it glides on
      brought();
      stage.ask();
    }
    /* Ends a glide where nothing hides it. An iPhone takes a soft way in place of the glide, if it is a way at all: one pixel.
       The others end it when the page can't be moved for a moment. On a busy phone two pictures can be too short for that */
    function stop() {
      if (iphone) { scrollTo({ top: scrollY + 1, behavior: 'smooth' }); return; }
      html.style.overflow = 'hidden';
      html.style.scrollbarGutter = 'stable';         // on a tablet the scrollbar can take up room, and everything would move aside without it
      clearTimeout(stopped);
      stopped = setTimeout(() => { html.style.overflow = html.style.scrollbarGutter = ''; }, 120);
    }
    on('popstate', (e) => {
      lifted = hand = -1e4;                          // on a phone the way back begins with a finger at the edge of the screen, but then it is the browser that moves the page
      returns = null;
      if (!known || !here()) return;
      const el = document.getElementById(location.hash.slice(1)), t = performance.now(), glides = !glass && t - stirred < 250 ? t : 0;
      if (e.state?.off !== undefined) holds({ ...e.state, glides });
      else if (el) holds({ off: offOf(glide.place(el)), skill: Math.max(0, turnsTo(el)), glides });      // the way forward again: to the beginning of the section, as bar.js does it
      else return;
      e.stopImmediatePropagation();                  // and it needn't any more
      lead();
    });
    on('wheel', () => { lifted = hand = -1e4; });
    on('wheel keydown', () => { rolled = performance.now(); returns = null; });
    on('scroll', (e) => {
      const y = glide.y(), from = was, t = performance.now();
      if (y === from) return;                        // tidy() has put it there
      if (!known) { was = y; return; }
      if (returns && t < returns.ends) {
        if (Math.abs(y - from) <= 1) return;
        stirred = e.timeStamp;                       // somebody can go back twice, one right after the other
        if (returns.off && returns.glides && t - returns.glides < 4000) holds(returns);      // it still glides
        return lead();
      }
      if (from < shift && y > from) tidy(from);      // above the opening, and down again: there it has to begin where the page turns round, or nothing would seem to happen
      const felt = hides ? feel(t, y) : 0, push = t < spread ? 0 : felt;      // two fingers that zoom can move the page too
      if (push && t - Math.max(clicked, rolled) > 1500) {      // there is a finger, even if the page has heard of none for a while
        /* And it has come down about here. But a thumb that leads back can slip as it lets go, and that doesn't send the page on:
           not one that has just been heard of, and no other one as long as it is such a short way */
        if (push > 0 && !pull && t - lifted > 200) came = Math.min(came, from + 100);
        lifted = hand = t;
        loose = null;
      }
      const alone = free(t);
      was = y;
      still = false;
      stirred = e.timeStamp;
      /* The browser has put it back to its old place, perhaps after somebody has touched it. If the page has become shorter
         since then, it has only come as far as its end */
      if (kept && Math.abs(y - from) > h && t - Math.max(clicked, rolled) > 1000 && Math.abs(y - Math.min(kept[0], html.scrollHeight - innerHeight)) < 3) {
        holds({ off: kept[2], skill: kept[1] });
        kept = null;
        return lead();
      }
      if (!alone) hand = t;
      /* Quick swipes add up, in Chrome and in Firefox, to glides that are longer than the room. There the page can be put back
         under the pictures while it glides. In Chrome it glides on from there. In Firefox it is stopped, so that it hears of the
         next finger again */
      if (!iphone && !alone && !glass && within(y) && ((aim < ways && end - y < depth() / 2) || (aim && y - top < depth() / 2))) {
        tidy(y, true);
        if (hides) stop();
        return quiet();
      }
      sent = !alone && y > from && y > came;         // and not only because a finger that led back has slipped when it let go
      if (y > end) { aim = ways; loose = null; }
      else if (y < top - 0.95 * h) { aim = 0; loose = null; }      // out of sight
      else if (alone) {
        if (t < spread) loose = null;
        else if (Math.abs(y - from) > h) { if (within(from) && within(y)) loose = null; else enter(y); }      // in the room itself no place means anything
        else {
          loose ||= { page: inside(from), from: aim, enters: from < top - 1 || from > end + 1 };
          const n = loosely(inside(y));
          if (n <= 0 || n >= ways) { aim = one(n); loose = null; tidy(y); }      // and from here on it leads out of the room
        }
      } else if (!pull && push) {
        const [, first] = track[0];                  // where it began. A finger that brings the page into the room only does that
        if (first > top - 0.1 * h && first < end + 0.1 * h) { tidy(y); aim = one(aim + push); since = t; }
      } else if (!pull && ready && t - grew > 40 && t - halted > 600) {
        /* a page that hears of itself only now and then still has to be stopped: then it goes by all that it knows */
        const most = track.at(-1)[2], [when, where] = track[0], fast = most < Infinity ? most : t - when > 150 ? Math.abs(y - where) / (t - when) : Infinity;
        if (fast > 0.03 && fast < Infinity) halt(t, y, fast * Math.sign(y - from));
      }
      quiet();
    });
  }

  /* the keyboard reaches a link of a skill that is not in front */
  list.addEventListener('focusin', (e) => {
    const i = which(e.target);
    if (here() && i >= 0 && e.target.matches(':focus-visible') && Math.abs(stepsTo(glide.y()) - i) > Math.max(0.02, pace.rest / 2)) go(i);
  }, { signal });

  let paged = -1e4, pressed = -1e4;                  // when a key has last led into the room, and when one has last turned a page
  addEventListener('keydown', (e) => {
    const back = e.shiftKey && e.key === ' ', turns = !e.target.closest?.('button') && { ' ': back ? -1 : 1, PageDown: 1, PageUp: -1 };
    const page = finger && turns;                 // under a finger the pictures don't go by the page, so these keys turn them too
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], way = { ArrowDown: 1, ArrowUp: -1, ...page }[e.key];
    if (e.altKey || e.ctrlKey || e.metaKey || (e.shiftKey && !back) || !here()) return;
    /* With a wheel the browser does that, by up to 0.95 of a window. Its step into the room ends where the room begins, or it could
       lead past the words of the first skill. Somebody who presses on before the page is there isn't held up. A key that is held
       down or pressed quickly is left to the browser: its own glide is still under way, and on a busy computer the page would go
       back a little first */
    const far = (top - glide.y()) / h, t = performance.now(), quick = e.repeat || e.timeStamp - pressed < 250;
    if (turns?.[e.key]) pressed = e.timeStamp;
    if (!finger && !quick && turns?.[e.key] > 0 && far > 0.04 && far < 0.95 && t - paged > 700) { paged = t; e.preventDefault(); scrollTo({ top, behavior: 'smooth' }); return; }
    if (!(by || way) || !inMiddle()) return;
    if (by) { if (turn(by)) e.preventDefault(); return; }
    /* up and down also go from one to the next, as they do in the work */
    const n = stepsTo(glide.y()), i = way > 0 ? Math.floor(n + 0.02) + 1 : Math.ceil(n - 0.02) - 1;
    if (i < 0 || i > ways) return;                // out of the room
    e.preventDefault();
    go(i);
  }, { signal });

  /* A search in the page has found words of a skill that is not in front. A mouse or a finger that marks words there doesn't
     search: a finger only has to rest on a name for that */
  document.addEventListener('selectionchange', () => {
    const s = getSelection(), i = s.isCollapsed ? -1 : which(s.anchorNode);
    if (here() && i >= 0 && i !== now && !list.matches(':active') && !touched()) go(i);
  }, { signal });

  /* The wheel has stopped. One notch is enough for the next skill. Somebody who has come from farther away stays
     with the one that is in front there, and in the middle of a turn the pictures swing on, or back. Just before
     the room, where its lower corners can't be seen yet, the page goes on into it */
  if (!finger) glide.rested((way, from, to) => {
    const n = stepsTo(to), began = stepsTo(from), near = began > -0.02 && Math.abs(n - began) < 0.6;
    if (!here() || n > last || n < (way > 0 ? -0.35 : 0)) return;
    const slip = glide.slip(0.06, step), slack = near ? slip : pace.rest / 2 + 0.2 * (1 - pace.rest), next = Math.max(0, way > 0 ? Math.ceil(n - slack) : Math.floor(n + slack));
    if (Math.abs(next - n) > (n < 0 ? 0 : near ? slip : pace.rest / 2)) glide.ride(placeOf(next));
  }, signal);

  const scene = {
    programs: [picture, light], from: 0, to: -1, fit, measure,

    /* the light, the images in the floor, and the walls */
    under(view) {
      const busy = arrange(view);
      if (lit > 0) {
        light.use({ ...view.wave, uRoom: common.uRoom, uLight: lit });
        stage.square();
        ready();
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);        // an image in the floor only adds light
        gl.bindSampler(UNIT.skills, blurred);
        stand.forEach((p) => hang(p, 1));
        gl.bindSampler(UNIT.skills, null);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        stand.forEach((p) => { if (!p.middle) hang(p, 0); });
        gl.bindVertexArray(null);
      }
      return busy ? 0 : null;
    },

    /* the one in the middle, as long as it has not turned past the viewer */
    draw() {
      if (lit <= 0) return null;
      ready();
      stand.forEach((p) => { if (p.middle) hang(p, 0); });
      gl.bindVertexArray(null);
      return null;
    },

    leave() { fresh = true; grip(); },

    place(el) {
      if (!here()) return null;
      if (el === root) return top;
      const i = turnsTo(el);
      return i < 0 ? null : placeOf(i);
    },

    arrived: (el) => arrived(el),

    font() { if (textures) skills.forEach((k, i) => { if (k.seen >= 0 && k.look) keep(i, null); }); },

    /* the pictures are by far the largest thing on the graphics card, so they don't wait for the browser to clear up */
    drop() {
      gone = true;
      grip();
      clearTimeout(idle);
      near.disconnect();
      off.abort();
      greys.remove();
      if (gl.isTexture(textures)) gl.deleteTexture(textures);      // not one from before the graphics card was lost
      if (gl.isBuffer(corners)) gl.deleteBuffer(corners);
      if (gl.isVertexArray(strip)) gl.deleteVertexArray(strip);
      if (blurred && gl.isSampler(blurred)) gl.deleteSampler(blurred);
      textures = null;
    },
  };
  return scene;
}
