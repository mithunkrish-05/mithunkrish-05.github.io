/* ============================================================================
   statement.js — the giant sentence on the dark, and the flight into it.

   The lines come up from below with the page and stand still for a moment. Then
   they grow around one point, in the stem of a letter, until that stem is wider
   than the screen. It has the colour of the paper, so it simply is the ground of
   the next section.

   On the way the letters become about a hundred times as large, and no picture of
   them stays sharp for that long. So there are about six, each about twice as close
   as the one before, and only of what can still be seen by then.
   A 2D canvas draws them, a strip at a time, while the browser has nothing else
   to do. The shader finds the edges in them again and draws them one pixel wide.
   ========================================================================= */

import { UNIT } from './stage.js';
import { CAPITALS, measure, type } from './type.js';

const TRACKING = -0.04;
const STANDS = 0.1;            // of the way through the section the lines stand still (classic.css holds the page's own as long),
const FILLED = 0.94;           // and from here on the screen is all paper
const START = 0.12;            // of the flight it takes to come up to speed
const GLIDE = 0.36;            // of the flight it takes until the aim is in the middle of the screen
const CLOSER = 2.2;            // how much closer the next picture may be
const RIM = 3;                 // empty pixels at the edge of a picture
const STRIP = 16;              // rows drawn at a time
const STEM = 2.2;              // how much taller than wide a place to fly into has to be
const BLACK = 16;              // up to here a pixel is bare,
const WHITE = 239;             // and from here on all ink. Some browsers alter a little what a page reads back

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

const LETTERS = [`
layout(location = 0) in vec2 aAt;
uniform vec4 uBox;
void main() { gl_Position = vec4(mix(uBox.xy, uBox.zw, aAt), 0., 1.); }`, `
uniform highp sampler2D uPicture;
uniform float uStep;             // how far in it one pixel of the canvas goes
uniform vec2 uFrom;              // where in it the lower left corner of the canvas is
uniform vec3 uPaper;
out vec4 color;

/* The picture, smoothed over 4 x 4 of its pixels, so that its own steps don't show when it is
   enlarged. Each of the four looks falls between two pixels, and gets the right mixture of both. */
float look(vec2 at) {
  vec2 i = floor(at - .5), f = at - .5 - i, g = 1. - f;
  vec2 a = g * g * g / 6., d = f * f * f / 6., b = 2. / 3. - f * f * (1. - .5 * f), c = 1. - a - b - d;
  vec2 size = vec2(textureSize(uPicture, 0)), ab = a + b;
  vec2 low = (i - .5 + b / ab) / size, high = (i + 1.5 + d / (c + d)) / size;
  return mix(
    mix(textureLod(uPicture, high, 0.).r, textureLod(uPicture, vec2(low.x, high.y), 0.).r, ab.x),
    mix(textureLod(uPicture, vec2(high.x, low.y), 0.).r, textureLod(uPicture, low, 0.).r, ab.x), ab.y);
}
/* Smoothing also rounds the corners of the letters off. An edge bends most at a corner: so near an
   edge, what the ink bends by along it is given back. In a picture that is enlarged more than usual,
   because it stands in for a closer one, that would be the waves of its own pixels: there it gets less */
float ink(vec2 at) {
  float here = look(at);
  if (here < .001 || here > .999) return here;
  vec2 x = vec2(.5, 0.), y = x.yx, climbs = vec2(look(at + x) - look(at - x), look(at + y) - look(at - y));
  vec2 along = vec2(-climbs.y, climbs.x) / max(length(climbs), 1e-4);
  return here + .25 * min(1., 2.2 * uStep) * (2. * here - look(at + along) - look(at - along));
}
void main() {
  /* an edge is where a pixel is half covered. There the smoothed picture climbs by .6 a pixel */
  float over = ink(uFrom + gl_FragCoord.xy * vec2(uStep, -uStep)) - .5;
  color = vec4(uPaper, clamp(over / (.6 * uStep) + .5, 0., 1.));
}`];

/* a canvas in ordinary memory: its pixels are read, and that is slow from the graphics card */
const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });

/* Wipes the canvas and writes lines on it, white on black. A place (x, y) of theirs lands at
   ((x - left) * wide, (y - top) * high). The font always has 100 px, and the canvas does the
   enlarging: Firefox rounds other sizes, and its letters would be a little too large */
function write(g, lines, size, left, top, wide, high) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.fillStyle = '#fff';
  g.font = type(100, 100);
  g.setTransform((wide * size) / 100, 0, 0, (high * size) / 100, -left * wide, -top * high);
  for (const { set, x, y } of lines) {
    set.letters.forEach((letter, i) => {
      const at = x + set.at[i] * size;
      if ((at + 2 * size - left) * wide > 0 && (at - size - left) * wide < g.canvas.width) g.fillText(letter, (at / size) * 100, (y / size) * 100);
    });
  }
  g.resetTransform();
}

/* ---- where to fly to ---------------------------------------------------------
   A place in the line that is all ink: thick, in something tall and straight, and near
   the middle. All numbers here are font sizes, from the start of the line and up from
   its baseline. The line is drawn so that a stem, a piece of it STEM times as tall as
   it is wide, is a square. Then `far` is worked out for every pixel: how large a square
   around it is still all ink. */
function findStem(set) {
  const wide = set.right - set.left, sharp = Math.min(120, 1200 / wide);
  const w = Math.ceil(wide * sharp) + 2, h = Math.ceil((1.1 * sharp) / STEM) + 2;
  const left = set.left - 1 / sharp, top = -0.8 - STEM / sharp;
  const g = canvas(w, h);
  write(g, [{ set, x: 0, y: 0 }], 100, 100 * left, 100 * top, sharp / 100, sharp / STEM / 100);
  const { data } = g.getImageData(0, 0, w, h);

  const far = new Uint16Array(w * h), tall = new Uint16Array(w * h);      // tall: how high the ink goes on, up and down from here
  for (let i = w + 1; i < w * (h - 1) - 1; i++) {
    if (data[i * 4] < 128) continue;
    far[i] = 1 + Math.min(far[i - 1], far[i - w - 1], far[i - w], far[i - w + 1]);
    tall[i] = 1 + tall[i - w];
  }
  let most = 1;
  for (let i = w * (h - 1) - 2; i > w; i--) {
    if (!far[i]) continue;
    far[i] = Math.min(far[i], 1 + Math.min(far[i + 1], far[i + w + 1], far[i + w], far[i + w - 1]));
    tall[i] = Math.max(tall[i], tall[i + w]);
    most = Math.max(most, far[i]);
  }

  let best = 0, score = 0;
  for (let i = w + 1; i < w * (h - 1) - 1; i++) {
    if (!far[i]) continue;
    /* nearly as thick is as good, but in one stem its middle is the best */
    const thick = 0.95 * Math.min(1, far[i] / (0.8 * most)) + (0.05 * far[i]) / most;
    const high = Math.min(1, (tall[i] * STEM) / sharp / 0.7), off = Math.abs((2 * (i % w)) / w - 1);
    const now = (thick * high) ** 2 * (1 - 0.45 * off);
    if (now > score) { score = now; best = i; }
  }
  /* It is as good all along the stem: then a little above its foot, which stays in sight for a while that way */
  const nearly = Math.max(1, far[best] - 1), up = (row) => -top - (row * STEM) / sharp;
  let low = best, high = best;
  while (far[high - w] >= nearly) high -= w;
  while (far[low + w] >= nearly) low += w;
  let foot = low;
  while (data[(foot + w) * 4] > BLACK) foot += w;
  const [lowest, middle] = [low, (low + high) / 2].map((i) => up(Math.floor(i / w) + 0.5));
  const above = up(Math.floor(foot / w) + data[foot * 4] / 255) + 0.155;
  return { at: left + ((best % w) + 0.5) / sharp, up: Math.min(middle, Math.max(lowest, above)), about: (far[best] + 2) / sharp };
}

/* A closer look, drawn so that the screen is a square: the largest one around that place that is all ink. `room` is half its width */
function measureStem(set, { at, up, about }, shape) {
  const half = 200, sharp = half / about;
  const g = canvas(2 * half, 2 * half);
  write(g, [{ set, x: 0, y: 0 }], 100, 100 * (at - about), -100 * (up + about * shape), sharp / 100, sharp / shape / 100);
  const { data } = g.getImageData(0, 0, 2 * half, 2 * half);
  const ink = (x, y) => data[(y * 2 * half + x) * 4] >= WHITE;
  let left = 0, right = 2 * half, rows = 0;
  while (rows < half && 2 * rows < right - left) {
    for (const y of [half + rows, half - 1 - rows]) {
      let a = half, b = half;
      while (a > left && ink(a - 1, y)) a--;
      while (b < right && ink(b, y)) b++;
      if (a === b) return { at, up, room: Math.max(1, rows) / sharp };
      left = Math.max(left, a); right = Math.min(right, b);
    }
    rows++;
  }
  return { at: at + ((left + right) / 2 - half) / sharp, up, room: (right - left) / 2 / sharp };
}

export function createStatement(stage) {
  const { gl } = stage;
  const root = document.querySelector('.state'), text = root?.querySelector('.state__text');
  const spans = text ? [...text.children] : [];
  if (!spans.length) return null;
  const letters = stage.program(...LETTERS);

  /* ---- the page's own words ---------------------------------------------
     As large as they go. They are set so that the ink of a line, and not the white
     beside its first and last letter, stands in the middle. */
  let sets;
  function fit({ width }) {
    sets ||= spans.map((el) => measure(el.textContent.trim().replace(/\s+/g, ' '), 100, TRACKING));      // several spaces are one on the page
    const longest = Math.max(...sets.map((s) => s.right - s.left));
    text.style.setProperty('--fit', `${Math.min((0.92 * width) / longest, 0.15 * width).toFixed(2)}px`);
    text.style.setProperty('--lines', sets.length - 1 + CAPITALS);
    spans.forEach((el, i) => {
      el.style.setProperty('--before', `${(-sets[i].left).toFixed(4)}em`);
      el.style.setProperty('--after', `${(sets[i].right - sets[i].end).toFixed(4)}em`);
    });
  }

  /* ---- where everything is, on a screen where the lines stand still ------ */
  let size, lines, screen, top, start, known = '';
  function measureAll({ width, height, dpr, opened }) {
    size = parseFloat(getComputedStyle(text).fontSize);
    const section = root.getBoundingClientRect(), box = text.getBoundingClientRect();
    const mark = document.createElement('i');          // it stands on the baseline
    mark.style.display = 'inline-block';
    spans[0].append(mark);
    const base = mark.getBoundingClientRect().bottom - box.top;
    mark.remove();
    const rects = spans.map((el) => el.getBoundingClientRect());
    /* on whole pixels, so that the feet of the letters are sharp */
    lines = sets.map((set, i) => ({ set, x: rects[i].left, y: Math.round((base + rects[i].top - rects[0].top) * dpr) / dpr }));
    screen = { w: width, h: height, dpr, W: gl.drawingBufferWidth, H: gl.drawingBufferHeight };
    top = section.top + scrollY;
    const way = section.height - height;
    start = top + STANDS * way;
    scene.filled = top + FILLED * way;
    const now = JSON.stringify([screen, size, lines.map((l) => [l.x, l.y])]);
    if (now !== known) { known = now; forget(); }
    clearTimeout(waiting);
    waiting = setTimeout(begin, Math.max(0.5, 4.5 - opened) * 1000);      // not while the page is opening
  }

  /* ---- the flight ---------------------------------------------------------
     How far it is, from 0 to 1, follows the scroll. It starts softly, and from then
     on every step makes the letters larger by the same factor. */
  let stem, aim, end;
  function flown(y) {
    const p = clamp((y - start) / (scene.filled - start));
    return (p < START ? (p * p) / (2 * START) : p - START / 2) / (1 - START / 2);
  }
  function pose(u) {
    const there = smooth(u / GLIDE);
    return { scale: end ** u, x: mix(aim.x, screen.w / 2, there), y: mix(aim.y, screen.h / 2, there) };
  }

  /* ---- the pictures ------------------------------------------------------- */
  let pictures = null, strips = null;      // strips: canvases, for as long as there is something to draw
  function plan() {
    const { w, h, dpr, W, H } = screen, last = lines.at(-1);
    const { at, up, room } = measureStem(last.set, stem, h / w);
    aim = { x: last.x + at * size, y: last.y - up * size, room: room * size };
    end = Math.max(1.5, (1.02 * w) / 2 / aim.room);

    const ink = [
      Math.min(...lines.map((l) => l.x + (l.set.left - 0.03) * size)), lines[0].y - size,
      Math.max(...lines.map((l) => l.x + (l.set.right + 0.03) * size)), last.y + 0.35 * size,
    ];
    const n = Math.ceil(Math.log(end) / Math.log(CLOSER));
    pictures = Array.from({ length: n }, (_, k) => {
      /* what can be seen of the text, from when this picture is needed */
      const seen = [...Array(41)].map((_, i) => {
        const { scale, x, y } = pose(mix(k / n, 1, i / 40));
        return [aim.x - x / scale, aim.y - y / scale, aim.x + (w - x) / scale, aim.y + (h - y) / scale];
      });
      const box = ink.map((v, i) => (i < 2 ? Math.max(v, Math.min(...seen.map((s) => s[i]))) : Math.min(v, Math.max(...seen.map((s) => s[i])))));
      /* pixels for one of the page. The first is for the lines at rest, and has exactly the canvas's own */
      const close = k ? Math.min(dpr * end ** (k / n), (W - 2 * RIM) / (box[2] - box[0]), (H - 2 * RIM) / (box[3] - box[1])) : dpr;
      const [left, top] = box.map((v) => Math.floor(v * close - RIM) / close);
      const rows = STRIP * Math.ceil(((box[3] - box[1]) * close + 2 * RIM + 1) / STRIP);
      /* there: rows that can be used. done: rows that are as they should be, see draw() */
      return { k, box, close, left, top, rows, there: 0, done: 0, sheet: null };
    });
    strips = [4, 2, 1].map((finer) => canvas(W * finer, STRIP * finer));
  }
  /* A picture gets its place on the graphics card with its first strip: all of them at once would hold up the page */
  function bind(p) {
    const { TEXTURE_2D } = gl;
    gl.activeTexture(gl.TEXTURE0 + UNIT.statement);
    if (p.sheet) { gl.bindTexture(TEXTURE_2D, p.sheet); return; }
    p.sheet = gl.createTexture();
    gl.bindTexture(TEXTURE_2D, p.sheet);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(TEXTURE_2D, 1, gl.R8, screen.W, p.rows);
  }
  function forget() {
    for (const { sheet } of pictures || []) if (gl.isTexture(sheet)) gl.deleteTexture(sheet);      // it isn't one any more if the graphics card was lost
    pictures = null;
  }

  /* One strip of a picture. A browser cuts curves into short straight pieces, half a pixel off at the
     worst, and enlarged one would see that. So it is written four times finer, and halved twice.
     Written only twice as fine it takes a third of the time: for somebody who is there before it is */
  function draw(p, quick) {
    const [fine, half, strip] = strips, { width, height } = strip.canvas;
    const row = quick ? p.there : p.done, from = p.top + row / p.close;
    if (quick) write(half, lines, size, p.left, from, 2 * p.close, 2 * p.close);
    else {
      write(fine, lines, size, p.left, from, 4 * p.close, 4 * p.close);
      half.drawImage(fine.canvas, 0, 0, 2 * width, 2 * height);
      p.done = row + height;
    }
    strip.drawImage(half.canvas, 0, 0, width, height);
    p.there = Math.max(p.there, row + height);
    bind(p);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, width, height, gl.RED, gl.UNSIGNED_BYTE, strip.canvas);
  }
  /* The next small piece of what is still to do. The first picture comes first, quickly, because it
     can stand in for all the others. Then each as it should be, from the one that is needed next on.
     False: everything is there */
  function piece() {
    if (!stem) stem = findStem(lines.at(-1).set);
    else if (!pictures) plan();
    else {
      const [first] = pictures, missing = pictures.filter((p) => p.done < p.rows);
      if (!missing.length) { strips = null; stage.ask(); return false; }
      if (first.there < first.rows) draw(first, true);
      else draw(missing.find((p) => p.k >= Math.floor(u * pictures.length)) || missing.at(-1));
    }
    return true;
  }

  /* ---- doing it when there is time ----------------------------------------
     Safari doesn't say when that is. There it is the first 8 ms after a picture of the page */
  const idle = window.requestIdleCallback || ((f) => requestAnimationFrame(() => setTimeout(() => {
    const until = performance.now() + 8;
    f({ timeRemaining: () => until - performance.now() });
  })));
  let waiting = 0, works = false, gone = false, went = false;      // went: it went on since the last picture of the page
  function begin() {
    if (!works) idle(work);
    works = true;
  }
  function work(deadline) {
    do works = !gone && !gl.isContextLost() && piece(); while (works && deadline.timeRemaining() > 3);
    went = true;
    if (works) idle(work);
  }

  /* ---- one picture on the screen ------------------------------------------ */
  let u = 0, flies = false;          // how far the flight is, and whether it has begun
  const scene = {
    programs: [letters],
    /* it is asked for every picture of the page: view.fill has to be 0 wherever this isn't seen */
    from: 0, to: Infinity, filled: 0,
    fit,
    measure: measureAll,
    font() { sets = stem = null; known = ''; },
    place: (el) => (root.contains(el) ? top : null),
    drop() {
      gone = true;
      clearTimeout(waiting);
      forget();
      root.classList.remove('state--drawn', 'state--flies');
    },

    under(view) {
      const { y } = view, { w, h, dpr, W, H } = screen, below = view.rises ?? top - y;      // below: how far it still is under its place
      view.fill = 0;
      u = flown(y);
      if ((u > 0) !== flies) { flies = u > 0; root.classList.toggle('state--flies', flies); }
      if (y > top - 3 * h && y < scene.filled + 2 * h && (!pictures || strips)) {      // somebody is near, and not everything is there
        if (!went) piece();           // the browser found no time for it
        went = false;
        begin();
      }
      if (below >= h || y >= scene.filled) return null;

      while (!pictures) piece();
      const { scale, x, y: at } = pose(u), rise = Math.max(0, Math.round(below * dpr) / dpr);
      /* Somebody can be faster than the drawing. Then a picture from before is used for some frames more:
         its edges are as sharp, just not quite as exact. If there is none, this one is made at once,
         as far down as the screen goes */
      const due = pictures[Math.min(pictures.length - 1, Math.floor(u * pictures.length))];
      const enough = (q) => q.there >= Math.min(q.rows, ((h - at - rise) / scale + aim.y - q.top) * q.close + RIM);
      const before = pictures.findLast((q) => q.k < due.k && enough(q)), until = performance.now() + 5;
      while (!enough(due) && (!before || performance.now() < until)) draw(due, true);
      const p = enough(due) ? due : before;

      /* a place of the text, and where it is on the screen */
      const X = (v) => x + (v - aim.x) * scale, Y = (v) => at + rise + (v - aim.y) * scale;
      const step = p.close / (dpr * scale);
      letters.use({
        uBox: [(2 * X(p.box[0])) / w - 1, 1 - (2 * Y(p.box[3])) / h, (2 * X(p.box[2])) / w - 1, 1 - (2 * Y(p.box[1])) / h],
        uStep: step, uFrom: [(aim.x - p.left) * p.close - x * dpr * step, (aim.y - p.top) * p.close + (H - (at + rise) * dpr) * step],
        uPaper: view.paper,
      });
      letters.unit('uPicture', UNIT.statement);
      bind(p);
      stage.square();
      view.fill = smooth(((2 * aim.room * scale) / w - 0.04) / 0.82);      // how wide the letter's stem is in the window: the liquid turns from pearl to black meanwhile
      return p === due ? null : 0;
    },
  };
  root.classList.add('state--drawn');
  return scene;
}
