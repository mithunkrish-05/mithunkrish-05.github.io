/* ============================================================================
   plots.js — the figure layer.

   Two jobs, both driven by attributes the content pipeline emits:

   1. `data-fig-anim` — a rendered figure (the matplotlib SVG/PNG pairs) draws
      itself in. The frame, axes and tick labels are on screen from the first
      frame at low opacity; a full-opacity copy is revealed left to right
      behind a hairline playhead. Nothing the reader needs in order to orient
      is hidden, and no value is implied that the figure does not already
      carry — it is the same figure, arriving.

   2. `data-plot` — a canvas figure drawn from the project's own JSON and
      animated in real time. Four renderers:
        series   — time axis, up to three channels, optional right axis and a
                   dashed reference line (a setpoint, a design point).
        hotfire  — a DAQ replay: the raw test log played back over durationS
                   seconds, with a T+ clock and a live readout. One run
                   stacks its channels by unit; several overlay one channel.
        landing  — a trajectory replay that flies the vehicle down its own
                   logged path, attitude and thrust included.
        nosecone — a wall pressure swept round the body, drag to orbit.

      A figure never makes up a value. A null in the log is a gap, and data
      that does not fit its spec leaves the rendered image in place, with the
      reason in the console.

   The palette is lifted from the matplotlib figures (#52514e axes, #e1e0d9
   grid, #fcfcfb ground) so both kinds of figure read as one family. The site's
   yellow is not used here: on a pale ground it could not be read.
   ========================================================================= */

const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;

const C = {
  bg: '#fcfcfb',
  axis: '#52514e',
  grid: '#e1e0d9',
  ink: '#0b0b0b',
  blue: '#2a78d6',
  orange: '#eb6834',
  teal: '#54a5a5',
  ghost: '#d5d4cb',
};
/* the static figures are matplotlib sans with the top and right spines off, a
   #e1e0d9 grid and #52514e ticks. The canvas figures copy that exactly so the
   two kinds sit side by side without a seam; mono is kept for the live readout. */
const SANS = "400 11px 'Mona Sans', 'Helvetica Neue', Arial, sans-serif";
const SANS_S = "400 10px 'Mona Sans', 'Helvetica Neue', Arial, sans-serif";
const MONO_S = "400 10px ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

/* starts slowly and ends slowly: how a figure draws itself in */
function easeIO(t) {
  /* cubic-bezier(0.62, 0.02, 0.16, 1) sampled by Newton on x */
  const cx = 3 * 0.62, bx = 3 * (0.16 - 0.62) - cx, ax = 1 - cx - bx;
  const cy = 3 * 0.02, by = 3 * (1 - 0.02) - cy, ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 5; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const d = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(d) < 1e-6) break;
    u -= x / d;
  }
  u = Math.min(1, Math.max(0, u));
  return ((ay * u + by) * u + cy) * u;
}

/* ---- 1. the rendered figure, arriving --------------------------------- */

export function initFigAnim() {
  const hosts = document.querySelectorAll('[data-fig-anim]');
  if (!hosts.length) return;

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      run(e.target);
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.25 });

  for (const h of hosts) {
    const img = h.querySelector('img');
    if (!img) continue;
    if (REDUCE) continue;
    /* The two layers live in a shrink-to-fit stack around the image, so the
       full-opacity copy and the playhead line up with the image box exactly —
       whether the figure is a contained plate or a full-bleed band. */
    const stack = document.createElement('span');
    stack.className = 'fig__stack';
    img.parentNode.insertBefore(stack, img);
    stack.appendChild(img);
    /* the second layer is the same file: already decoded, no extra request */
    const ink = img.cloneNode();
    ink.className = 'fig__ink';
    ink.setAttribute('aria-hidden', 'true');
    ink.removeAttribute('id');
    ink.removeAttribute('loading');     /* the copy must be ready when the sweep starts */
    const head = document.createElement('i');
    head.className = 'fig__head';
    head.setAttribute('aria-hidden', 'true');
    stack.append(ink, head);
    h.classList.add('fig--anim');
    io.observe(h);
  }

  /* `is-running` is what dims the base layer, not the resting state: a figure
     whose animation never gets to start still reads at full opacity rather
     than sitting at 16% forever. */
  function run(h) {
    const ms = Number(h.dataset.figAnim) || 1500;
    h.classList.add('is-running');
    const t0 = performance.now();
    (function frame(now) {
      const p = Math.min(1, (now - t0) / ms);
      h.style.setProperty('--fig-p', String(easeIO(p)));
      if (p < 1) requestAnimationFrame(frame);
      else { h.classList.remove('is-running'); h.classList.add('is-done'); }
    })(t0);
  }
}

/* ---- 2. canvas figures, drawn from the logs --------------------------- */

/* exported for tools/validate-content.js, which draws each figure on a canvas
   that only listens, to find out before the browser does whether it can be */
export const RENDERERS = { series, hotfire, landing, nosecone };
/* these take a pointer: the mount gives them drag-to-orbit and a hover probe
   instead of a replay button */
const INTERACTIVE = new Set(['nosecone']);

/* one source: a CSV with the `#` provenance header assets/data uses, or JSON */
async function load(rel) {
  const res = await fetch(new URL(rel, document.baseURI));
  if (!res.ok) throw new Error(res.status);
  return /\.csv$/i.test(rel) ? parseCsv(await res.text()) : res.json();
}

/* the CSVs in assets/data carry a `#` provenance header before the columns.
   Spreadsheets add a byte order mark and rows of nothing but commas; a blank
   cell is left out of its row, so it reads as missing and not as zero. */
export function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => /[^\s,]/.test(l) && !l.startsWith('#'));
  const head = lines.shift().split(',').map((h) => h.trim());
  return lines.map((l) => {
    const cells = l.split(',');
    const row = {};
    head.forEach((h, i) => { if (cells[i] && cells[i].trim()) row[h] = cells[i]; });
    return row;
  });
}

export function initDataPlots() {
  const hosts = document.querySelectorAll('[data-plot]');
  if (!hosts.length) return;

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      mount(e.target);
    }
  }, { rootMargin: '200px 0px', threshold: 0.01 });
  hosts.forEach((h) => io.observe(h));

  async function mount(host) {
    let spec;
    try { spec = JSON.parse(host.dataset.plot); } catch { return; }
    const draw = RENDERERS[spec.kind];
    if (!draw) return;
    /* a figure may be several runs (the campaign overlays) and may carry the
       test report's own summary alongside the log */
    let data;
    try {
      const got = await Promise.all([].concat(spec.src).map(load));
      data = Array.isArray(spec.src) ? got : got[0];
      if (spec.summary) spec.summary = await load(spec.summary);
    } catch (err) { console.warn('[plots] data failed', spec.src, err); return; }

    const live = INTERACTIVE.has(spec.kind);
    const cv = document.createElement('canvas');
    cv.className = 'fig__canvas';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', host.dataset.plotAlt || '');
    /* stacked panels do not fit 16:9 — the figure carries its own aspect, and
       a phone column gets a taller one so the panels keep their height */
    const asNumber = (a) => {
      const parts = String(a).split('/');
      return parts.length > 1 ? Number(parts[0]) / Number(parts[1]) : Number(a);
    };
    function applyAspect() {
      if (!spec.aspect) return;
      const w = cv.getBoundingClientRect().width || 1;
      const ar = asNumber(spec.aspect);
      cv.style.aspectRatio = String(w < 560 ? Math.max(0.75, ar * 0.6) : ar);
    }
    if (live) {
      cv.classList.add('is-grab');
      cv.tabIndex = 0;
    }
    host.prepend(cv);
    host.classList.add('fig--live');

    const ctx = cv.getContext('2d');
    /* a three-quarter default: side-on reads as a flat elevation and hides
       that the field is wrapped round a body at all */
    const view = { yaw: 0.62, pitch: 0.38, hoverX: null };
    const state = { p: 1, raf: 0, idle: !REDUCE, wake: () => {} };
    const ms = (spec.durationS || 6) * 1000;

    function size() {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(r.width * dpr));
      cv.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: r.width, h: r.height };
    }

    function paint() {
      const { w, h } = size();
      ctx.clearRect(0, 0, w, h);
      draw(ctx, { w, h }, spec, data, state.p, view);
    }

    function play() {
      cancelAnimationFrame(state.raf);
      const t0 = performance.now();
      (function frame(now) {
        state.p = Math.min(1, (now - t0) / ms);
        paint();
        if (state.p < 1) state.raf = requestAnimationFrame(frame);
      })(t0);
    }

    /* the finished figure is drawn first: a missing column or an empty mean
       window throws here, and then the rendered image is what the reader keeps */
    try {
      applyAspect();
      paint();
      if (!REDUCE && !live) { state.p = 0; paint(); }
    } catch (err) {
      console.warn('[plots] cannot draw', spec.src, err);
      cv.remove();
      host.classList.remove('fig--live');
      return;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fig__replay label';
    btn.textContent = live ? 'Reset view' : 'Replay';
    host.append(btn);
    if (live) wireOrbit();
    btn.addEventListener('click', () => {
      view.yaw = 0.62; view.pitch = 0.38; view.hoverX = null;
      state.idle = !REDUCE;
      /* nothing plays by itself under reduced motion, but a press is a request */
      if (live) { paint(); state.wake(); } else play();
    });
    addEventListener('resize', () => { applyAspect(); paint(); }, { passive: true });
    if (!REDUCE && !live) play();

    /* drag to orbit, hover to probe. The idle drift is the ambient layer: it
       runs until the reader takes hold of the body, then never fights them. */
    function wireOrbit() {
      let drag = null;
      const rect = () => cv.getBoundingClientRect();
      cv.addEventListener('pointerdown', (e) => {
        drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
        state.idle = false;
        cv.setPointerCapture(e.pointerId);
        cv.classList.add('is-grabbing');
      });
      cv.addEventListener('pointermove', (e) => {
        const r = rect();
        view.hoverX = e.clientX - r.left;
        if (drag) {
          view.yaw = drag.yaw + (e.clientX - drag.x) * 0.0045;
          view.pitch = Math.max(-1.15, Math.min(1.15, drag.pitch - (e.clientY - drag.y) * 0.0035));
        }
        if (state.p >= 1) paint();
      });
      const up = (e) => {
        drag = null;
        cv.classList.remove('is-grabbing');
        if (e && e.pointerId != null && cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
      };
      cv.addEventListener('pointerup', up);
      cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', () => { view.hoverX = null; if (state.p >= 1) paint(); });
      /* keyboard equivalent, so the figure is not mouse-only */
      cv.addEventListener('keydown', (e) => {
        const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
        if (!k) return;
        e.preventDefault();
        state.idle = false;
        view.yaw += k[0];
        view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + k[1]));
        paint();
      });
      /* the drift runs only while the figure is on screen */
      let last = 0, raf = 0, seen = false;
      function drift(now) {
        raf = 0;
        if (!seen || !state.idle) return;
        view.yaw += (now - last) * 0.00006;
        last = now;
        paint();
        raf = requestAnimationFrame(drift);
      }
      state.wake = () => {
        if (raf || !seen || !state.idle) return;
        last = performance.now();
        raf = requestAnimationFrame(drift);
      };
      new IntersectionObserver(([e]) => { seen = e.isIntersecting; state.wake(); }).observe(cv);
    }
  }
}

/* ---- plot furniture --------------------------------------------------- */

function niceStep(span, target) {
  const raw = span / Math.max(1, target);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

/* as many decimals as the step needs, and never "-0" */
function fmt(v, step) {
  const dp = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return fixed(v, dp);
}
function fixed(v, dp) {
  const s = v.toFixed(dp);
  return Number(s) === 0 ? s.replace('-', '') : s;
}

/* a column by name, or an error that says what is wrong with it. `like` is the
   column it is drawn against. */
function column(d, key, like) {
  const v = d && d[key];
  if (!Array.isArray(v) || !v.some((x) => num(x) != null)) throw new Error(`no numbers in column "${key}"`);
  if (like && v.length !== like.length) throw new Error(`column "${key}" has ${v.length} values where ${like.length} were expected`);
  return v;
}
/* the one the others are drawn against, so no row can do without it */
function axis(d, key) {
  const v = column(d, key);
  if (v.some((x) => num(x) == null)) throw new Error(`"${key}" has a missing value, and every row needs one`);
  return v;
}

/* what an axis needs beside the box for its longest number, which is the first
   or the last one on it */
function axisRoom(ctx, lo, hi, target = 5) {
  const step = niceStep(hi - lo, target);
  ctx.font = SANS_S;
  const wide = (v) => ctx.measureText(fmt(v, step)).width + 12;
  return Math.max(46, wide(Math.ceil(lo / step) * step), wide(Math.floor(hi / step) * step));
}

/* the box every canvas figure draws inside: hairline frame, dead axes, ticks
   outside the data area so nothing overlaps a trace */
function frame(ctx, box, opt) {
  const { x0, y0, x1, y1 } = box;
  /* one panel of a stack draws into a ground the caller already laid */
  if (opt.fill !== false) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, opt.w, opt.h);
  }
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = C.axis;
  ctx.textBaseline = 'middle';

  const xs = niceStep(opt.xmax - opt.xmin, 6);
  ctx.font = SANS_S;
  ctx.textAlign = 'center';
  for (let v = Math.ceil(opt.xmin / xs) * xs; v <= opt.xmax + 1e-9; v += xs) {
    const px = x0 + ((v - opt.xmin) / (opt.xmax - opt.xmin)) * (x1 - x0);
    ctx.beginPath(); ctx.moveTo(px, y0); ctx.lineTo(px, y1); ctx.stroke();
    if (opt.xLabels !== false) ctx.fillText(fmt(v, xs), px, y1 + 12);
  }
  const ys = niceStep(opt.ymax - opt.ymin, opt.yTarget || 5);
  ctx.textAlign = 'right';
  for (let v = Math.ceil(opt.ymin / ys) * ys; v <= opt.ymax + 1e-9; v += ys) {
    const py = y1 - ((v - opt.ymin) / (opt.ymax - opt.ymin)) * (y1 - y0);
    ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x1, py); ctx.stroke();
    ctx.fillText(fmt(v, ys), x0 - 8, py);
  }
  if (opt.y2min != null) {
    const y2s = niceStep(opt.y2max - opt.y2min, 5);
    ctx.textAlign = 'left';
    for (let v = Math.ceil(opt.y2min / y2s) * y2s; v <= opt.y2max + 1e-9; v += y2s) {
      const py = y1 - ((v - opt.y2min) / (opt.y2max - opt.y2min)) * (y1 - y0);
      ctx.fillText(fmt(v, y2s), x1 + 8, py);
    }
  }
  /* left and bottom spines only — the same frame the static figures use */
  ctx.strokeStyle = C.grid;
  ctx.beginPath();
  ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1);
  ctx.stroke();

  ctx.font = SANS;
  ctx.fillStyle = C.axis;
  /* centred: the replay button sits in the right corner */
  if (opt.xLabel) { ctx.textAlign = 'center'; ctx.fillText(opt.xLabel, (x0 + x1) / 2, y1 + 25); }
  if (opt.yLabel) { ctx.textAlign = 'left'; ctx.fillText(opt.yLabel, x0, y0 - 12); }
  if (opt.y2Label) { ctx.textAlign = 'right'; ctx.fillText(opt.y2Label, x1, y0 - 12); }
}

/* a null in the list lifts the pen */
function polyline(ctx, pts, colour, width) {
  if (pts.length < 2) return;
  ctx.beginPath();
  let down = false;
  for (const q of pts) {
    if (q) { if (down) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
    down = !!q;
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/* The first n samples of a channel, as points. A long log is cut into bins and
   each keeps its lowest and its highest sample, so a spike is never thinned
   away; the bins belong to the whole log, so the trace does not shimmer while
   it plays. The odd missing sample is bridged and a longer hole stays open,
   where "longer" allows for a channel logged slower than the rest. */
function trace(t, ys, n, sx, sy, bins = 450) {
  const N = ys.length;
  const size = Math.max(1, Math.ceil(N / bins));
  const valid = ys.reduce((k, v) => k + (num(v) != null ? 1 : 0), 0);
  const hole = size + Math.max(3, N / 50, (4 * N) / Math.max(1, valid));
  const pts = [];
  let prev = -1;
  const add = (j) => {
    if (prev >= 0 && j - prev > hole) pts.push(null);
    pts.push([sx(t[j]), sy(ys[j])]);
    prev = j;
  };
  for (let a = 0; a < n; a += size) {
    let lo = -1, hi = -1;
    for (let j = a; j < Math.min(n, a + size); j++) {
      const v = num(ys[j]);
      if (v == null) continue;
      if (lo < 0 || v < ys[lo]) lo = j;
      if (hi < 0 || v > ys[hi]) hi = j;
    }
    if (lo < 0) continue;
    add(Math.min(lo, hi));
    if (lo !== hi) add(Math.max(lo, hi));
  }
  if (prev < n - 1 && num(ys[n - 1]) != null) add(n - 1);
  return pts;
}

/* ---- renderer: series ------------------------------------------------- */

function series(ctx, size, spec, raw, p) {
  const d = spec.group ? raw[spec.group] : raw;
  if (!d) throw new Error(`no group "${spec.group}" in the file`);
  const X = axis(d, spec.x);
  const defs = spec.series.map((s) => ({ ...s, v: column(d, s.key, X), colour: C[s.color] || C.ink }));
  const right = defs.filter((s) => s.axis === 'right');
  const left = defs.filter((s) => s.axis !== 'right');

  const xmin = X[0], xmax = X[X.length - 1];

  const span = (arr) => spanOf(arr.map((s) => s.v));
  let [lo, hi] = span(left);
  if (spec.hline) { lo = Math.min(lo, spec.hline.value); hi = Math.max(hi, spec.hline.value); }
  const padY = (hi - lo) * 0.08 || 1;
  const ymin = spec.ymin != null ? spec.ymin : lo - padY;
  const ymax = spec.ymax != null ? spec.ymax : hi + padY;
  const [r2lo, r2hi] = right.length ? span(right) : [null, null];
  const y2min = right.length ? Math.min(0, r2lo) : null;
  const y2max = right.length ? r2hi + ((r2hi - y2min) * 0.06 || 1) : null;
  if (!left.some((s) => s.v.some((v) => num(v) != null && v >= ymin && v <= ymax))) {
    throw new Error('ymin and ymax leave out every value on the left axis');
  }

  /* the traces are named in the right margin, outside the second axis if there is one */
  const axisW = right.length ? axisRoom(ctx, y2min, y2max) : 10;
  ctx.font = SANS_S;
  const nameW = Math.min(size.w * 0.3, Math.max(0, ...defs.map((s) => ctx.measureText(s.label || '').width)));
  const pad = { l: axisRoom(ctx, ymin, ymax), r: axisW + (nameW ? nameW + 8 : 6), t: 30, b: 34 };
  const box = { x0: pad.l, y0: pad.t, x1: size.w - pad.r, y1: size.h - pad.b };

  frame(ctx, box, {
    w: size.w, h: size.h, xmin, xmax, ymin, ymax, y2min, y2max,
    xLabel: spec.xLabel, yLabel: spec.yLabel, y2Label: spec.y2Label,
  });

  const sx = (v) => box.x0 + ((v - xmin) / (xmax - xmin)) * (box.x1 - box.x0);
  const sy = (v) => box.y1 - ((v - ymin) / (ymax - ymin)) * (box.y1 - box.y0);
  const sy2 = (v) => box.y1 - ((v - y2min) / (y2max - y2min)) * (box.y1 - box.y0);

  if (spec.hline) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = C.axis;
    ctx.lineWidth = 1;
    const py = sy(spec.hline.value);
    ctx.beginPath(); ctx.moveTo(box.x0, py); ctx.lineTo(box.x1, py); ctx.stroke();
    ctx.restore();
    if (spec.hline.label) {
      ctx.font = SANS_S; ctx.fillStyle = C.axis; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillText(spec.hline.label, box.x0 + 6, sy(spec.hline.value) - 4);
    }
  }

  const n = Math.max(2, Math.round(X.length * p));
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.clip();
  for (const s of defs) {
    polyline(ctx, trace(X, s.v, n, sx, s.axis === 'right' ? sy2 : sy), s.colour, s.axis === 'right' ? 1.1 : 1.6);
  }
  ctx.restore();

  /* direct end-labels rather than a legend box: each name sits level with where
     its trace has got to, moved only as far as it must to clear the next one */
  ctx.font = SANS_S;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const ends = defs.map((s) => {
    const y = (s.axis === 'right' ? sy2 : sy)(held(s.v, n - 1));
    return { txt: s.label, colour: s.colour, y, dot: y };
  });
  for (const e of ends) {
    ctx.fillStyle = e.colour;
    ctx.beginPath(); ctx.arc(sx(X[n - 1]), e.dot, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  for (const e of spread(ends.filter((r) => r.txt), 12, box.y0 + 5, box.y1 - 5)) {
    ctx.fillStyle = e.colour;
    ctx.fillText(e.txt, box.x1 + axisW, e.y, nameW);
  }

  /* the playhead, only while it is moving */
  if (p < 1) {
    const px = sx(X[n - 1]);
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px, box.y0); ctx.lineTo(px, box.y1); ctx.stroke();
  }
}

/* ---- renderer: hotfire ------------------------------------------------ */
/* A DAQ log, replayed. One run gives the stacked detail — thrust, every
   pressure and both mass flows against one time axis, a T+ clock and a live
   readout in mono. Several runs give the overlay: one channel, one trace per
   run, against the design line.

   Panels are grouped by unit rather than hand-listed: whatever columns the log
   carries, everything in bar shares an axis and everything in kg/s shares
   another. The unit comes from the column's name unless `units` in the content
   says otherwise, so a log in newtons has to say so. */

const unitOf = (spec, k) => (spec.units && spec.units[k]) || (k === 'thrust' ? 'kN'
  : /^(pc$|p_)/.test(k) ? 'bar'
    : /^mdot/.test(k) ? 'kg/s'
      : /^tc/.test(k) ? '°C' : '');
const NAME_OF = {
  thrust: 'thrust', pc: 'chamber', p_fuel_inj: 'fuel injector',
  p_fuel_del: 'fuel delivery', p_ox_del: 'ox delivery',
  mdot_fuel: 'fuel', mdot_ox: 'oxidiser',
};
const TRACE = ['ink', 'orange', 'blue', 'teal'];
const DP = { kN: 2, N: 0, bar: 1, 'kg/s': 2, 'g/s': 0, '°C': 0, K: 0 };
const val = (v, u) => fixed(v, DP[u] != null ? DP[u] : 2);
const topOf = (hi, design, room) => Math.max(0, hi, design == null ? 0 : design) * room || 1;

/* the DAQ drops the odd sample: a null is a gap in the trace, never a zero */
function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
/* the latest real sample; before the first one arrives, that first one */
function held(arr, i, real = num) {
  for (let j = i; j >= 0; j--) if (real(arr[j]) != null) return arr[j];
  return arr.find((v) => real(v) != null);
}
function spanOf(arrs) {
  let lo = Infinity, hi = -Infinity;
  for (const a of arrs) for (const x of a) {
    const v = num(x);
    if (v == null) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo === Infinity ? 0 : lo, hi === -Infinity ? 1 : hi];
}

function chanLabel(spec, k) {
  const i = spec.channels ? spec.channels.indexOf(k) : -1;
  const given = i >= 0 && spec.labels ? spec.labels[i] : null;
  /* the unit is already on the panel, so a label carrying it is trimmed */
  return String(given || NAME_OF[k] || k.replace(/_/g, ' '))
    .replace(/\s*(kN|bar|kg\/s|°C)$/, '');
}

export function hotfirePanels(d, spec) {
  const T = axis(d, 't');
  for (const k of spec.channels || []) column(d, k, T);
  const keys = (spec.channels || Object.keys(d))
    .filter((k) => k !== 't' && Array.isArray(d[k]) && d[k].length === T.length && d[k].some((v) => num(v) != null));
  if (!keys.length) throw new Error('no channel is as long as "t"');
  const order = [];
  const groups = new Map();
  for (const k of keys) {
    const u = unitOf(spec, k);
    if (!groups.has(u)) { groups.set(u, []); order.push(u); }
    groups.get(u).push(k);
  }
  return order.map((u) => ({ unit: u, keys: groups.get(u) }));
}

/* the design point only means something on the channel it was set for */
function designFor(spec, keys) {
  if (!spec.design) return null;
  for (const k of keys) if (spec.design[k] != null) return spec.design[k];
  return null;
}

function dashed(ctx, box, py, label) {
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = C.axis;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(box.x0, py); ctx.lineTo(box.x1, py); ctx.stroke();
  ctx.restore();
  if (!label) return;
  ctx.font = SANS_S; ctx.fillStyle = C.axis; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText(label, box.x0 + 6, py - 4);
}

function playhead(ctx, px, y0, y1) {
  ctx.strokeStyle = C.axis;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(px, y0); ctx.lineTo(px, y1); ctx.stroke();
}

/* end labels sit outside the box; four pressures land close together, so they
   are pushed apart before they are drawn and the dot keeps the true value */
function spread(rows, gap, lo, hi) {
  rows.sort((a, b) => a.y - b.y);
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].y - rows[i - 1].y < gap) rows[i].y = rows[i - 1].y + gap;
  }
  const over = rows.length ? rows[rows.length - 1].y - hi : 0;
  if (over > 0) for (const r of rows) r.y -= over;
  /* more names than the height can hold: they start at the top and run on below */
  rows.forEach((r, i) => { r.y = Math.max(r.y, lo + i * gap); });
  return rows;
}

/* the plateau the test report quotes, recomputed from the log: the mean over
   the report's own window. It is what the trace should be labelled with once
   the replay has finished, since the last sample of a burn is zero. */
function meanWindow(d, spec) {
  const w = spec.summary && spec.summary.mean_window_s;
  if (w) return w;
  /* no report window on this log: the middle fifth of it. The window is always
     printed on the figure, whichever one it was. */
  const T = d.t, span = T[T.length - 1] - T[0];
  return [T[0] + span * 0.4, T[0] + span * 0.6];
}
const winText = (w) => `mean ${w[0].toFixed(1)}–${w[1].toFixed(1)} s`;

function meanOver(d, key, win) {
  const T = d.t;
  const [a, b] = win;
  let sum = 0, k = 0;
  for (let i = 0; i < T.length; i++) {
    if (T[i] < a || T[i] > b) continue;
    const v = num(d[key][i]);
    if (v == null) continue;
    sum += v; k += 1;
  }
  if (!k) throw new Error(`"${key}" has no samples between ${a} and ${b} s to average`);
  return sum / k;
}

/* a label that lands on the design line has to clear its own ground, or the
   dashes strike through it */
function labelOnGround(ctx, txt, x, y, align) {
  const w = ctx.measureText(txt).width;
  ctx.fillStyle = C.bg;
  ctx.fillRect(align === 'right' ? x - w - 3 : x - 3, y - 6, w + 6, 12);
}

function hotfire(ctx, size, spec, raw, p) {
  const runs = Array.isArray(raw) ? raw : [raw];
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, size.w, size.h);
  if (runs.length > 1) hotfireOverlay(ctx, size, spec, runs, p);
  else hotfireDetail(ctx, size, spec, runs[0], p);
}

/* every run on one axis: the campaign as one figure */
function hotfireOverlay(ctx, size, spec, runs, p) {
  const key = spec.channel || 'thrust';
  const unit = unitOf(spec, key);
  for (const d of runs) column(d, key, axis(d, 't'));
  let xmin = Infinity, xmax = -Infinity;
  for (const d of runs) {
    xmin = Math.min(xmin, d.t[0]);
    xmax = Math.max(xmax, d.t[d.t.length - 1]);
  }
  const [lo, hi] = spanOf(runs.map((d) => d[key]));
  const design = spec.design ? spec.design[key] : null;
  const ymin = Math.min(0, lo);
  const ymax = topOf(hi, design, 1.12);
  const box = { x0: axisRoom(ctx, ymin, ymax), y0: 30, x1: size.w - 16, y1: size.h - 34 };

  frame(ctx, box, {
    w: size.w, h: size.h, fill: false, xmin, xmax, ymin, ymax,
    xLabel: 't (s)', yLabel: `${NAME_OF[key] || key}${unit ? ` (${unit})` : ''}`,
  });
  const sx = (v) => box.x0 + ((v - xmin) / (xmax - xmin)) * (box.x1 - box.x0);
  const sy = (v) => box.y1 - ((v - ymin) / (ymax - ymin)) * (box.y1 - box.y0);
  if (design != null) dashed(ctx, box, sy(design), `design ${val(design, unit)} ${unit}`);

  const tests = (spec.summary && spec.summary.tests) || [];
  const win = meanWindow(runs[0], spec);
  const settled = p >= 1;
  const ends = [];
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.clip();
  runs.forEach((d, i) => {
    const n = Math.max(2, Math.round(d.t.length * p));
    /* the last run is the one the page is about, so it takes the ink */
    const colour = C[TRACE[(runs.length - 1 - i) % TRACE.length]];
    polyline(ctx, trace(d.t, d[key], n, sx, sy), colour, 1.6);
    /* a burn ends at zero: once it has settled the label belongs on the
       plateau, carrying the mean the test report quotes */
    const v = settled ? meanOver(d, key, win) : held(d[key], n - 1);
    ends.push({
      colour,
      x: settled ? box.x1 : sx(d.t[n - 1]),
      y: sy(v),
      txt: `${(tests[i] && tests[i].label) || `Run ${i + 1}`}  ${val(v, unit)} ${unit}`,
    });
  });
  ctx.restore();

  ctx.font = MONO_S; ctx.textBaseline = 'middle';
  for (const e of spread(ends.map((r) => ({ ...r })), 13, box.y0 + 6, box.y1 - 6)) {
    const right = e.x > box.x1 - 130;
    ctx.textAlign = right ? 'right' : 'left';
    labelOnGround(ctx, e.txt, e.x + (right ? -7 : 7), e.y, right ? 'right' : 'left');
    ctx.fillStyle = e.colour;
    ctx.beginPath(); ctx.arc(e.x, e.y, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(e.txt, e.x + (right ? -7 : 7), e.y);
  }
  if (settled) {
    ctx.fillStyle = C.axis; ctx.textAlign = 'right';
    ctx.fillText(winText(win), box.x1, 15);
  }
  if (p < 1) playhead(ctx, sx(runs[0].t[Math.max(2, Math.round(runs[0].t.length * p)) - 1]), box.y0, box.y1);
}

/* one run, every channel it logged, stacked on a shared time axis */
function hotfireDetail(ctx, size, spec, d, p) {
  const panels = hotfirePanels(d, spec);
  const N = d.t.length;
  const n = Math.max(2, Math.round(N * p));
  const head = 46;
  const gap = 34;
  const ph = (size.h - head - 30 - gap * (panels.length - 1)) / panels.length;
  const yTarget = Math.max(2, Math.min(5, Math.round(ph / 42)));
  for (const panel of panels) {
    const [lo, hi] = spanOf(panel.keys.map((k) => d[k]));
    panel.design = designFor(spec, panel.keys);
    panel.ymin = Math.min(0, lo);
    panel.ymax = topOf(hi, panel.design, 1.14);
  }
  const x0 = Math.max(...panels.map((panel) => axisRoom(ctx, panel.ymin, panel.ymax, yTarget)));
  const x1 = size.w - 92;
  const xmin = d.t[0], xmax = d.t[N - 1];
  const sx = (v) => x0 + ((v - xmin) / (xmax - xmin)) * (x1 - x0);
  const phases = (spec.phases && spec.summary && spec.summary.phases) || [];
  const win = meanWindow(d, spec);
  const settled = p >= 1;
  /* while it plays, the live sample; once it has settled, the window mean */
  const at = (k) => (settled ? meanOver(d, k, win) : held(d[k], n - 1));

  let top = head;
  let first = null, last = null;
  panels.forEach((panel, pi) => {
    const box = { x0, y0: top, x1, y1: top + ph };
    if (!first) first = box;
    last = box;
    const bottom = pi === panels.length - 1;
    const { design, ymin, ymax } = panel;

    frame(ctx, box, {
      w: size.w, h: size.h, fill: false, xmin, xmax, ymin, ymax,
      xLabels: bottom, xLabel: bottom && 't (s)', yLabel: panel.unit, yTarget,
    });
    const sy = (v) => box.y1 - ((v - ymin) / (ymax - ymin)) * (box.y1 - box.y0);

    /* the phases the test report bands, where the content file asks for them */
    if (phases.length) {
      ctx.save();
      ctx.beginPath(); ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.clip();
      phases.forEach((ph2, j) => {
        if (j % 2) return;
        ctx.fillStyle = 'rgba(82, 81, 78, 0.05)';
        ctx.fillRect(sx(ph2.from_s), box.y0, sx(ph2.to_s) - sx(ph2.from_s), box.y1 - box.y0);
      });
      ctx.restore();
      if (pi === 0) {
        ctx.font = SANS_S; ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        for (const ph2 of phases) ctx.fillText(ph2.label, (sx(ph2.from_s) + sx(ph2.to_s)) / 2, box.y0 - 3);
      }
    }
    if (design != null) dashed(ctx, box, sy(design));

    ctx.save();
    ctx.beginPath(); ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.clip();
    panel.keys.forEach((k, i) => {
      polyline(ctx, trace(d.t, d[k], n, sx, sy),
        C[TRACE[i % TRACE.length]], panel.keys.length > 1 ? 1.3 : 1.6);
    });
    ctx.restore();

    const ends = panel.keys.map((k, i) => ({
      colour: C[TRACE[i % TRACE.length]],
      y: sy(at(k)),
      dot: sy(at(k)),
      x: settled ? box.x1 : sx(d.t[n - 1]),
      txt: chanLabel(spec, k),
    }));
    /* the design line is named out here too, clear of the traces */
    if (design != null) ends.push({ colour: C.axis, y: sy(design), txt: `design ${val(design, panel.unit)}` });
    ctx.font = MONO_S; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    for (const e of spread(ends, 12, box.y0 + 5, box.y1 - 5)) {
      ctx.fillStyle = e.colour;
      if (e.dot != null) { ctx.beginPath(); ctx.arc(e.x, e.dot, 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillText(e.txt, x1 + 8, e.y, size.w - x1 - 10);
    }

    top = box.y1 + gap;
  });

  if (p < 1) playhead(ctx, sx(d.t[n - 1]), first.y0, last.y1);

  /* the clock and the live values, in mono */
  const t = d.t[n - 1];
  ctx.font = MONO_S; ctx.textBaseline = 'middle';
  ctx.fillStyle = C.ink; ctx.textAlign = 'left';
  ctx.fillText(settled ? winText(win) : `${t < 0 ? 'T−' : 'T+'}${Math.abs(t).toFixed(2)} s`, x0, 15);
  const live = panels.map((panel) => {
    const k = panel.keys[0];
    return `${chanLabel(spec, k)} ${val(at(k), panel.unit)} ${panel.unit}`;
  });
  /* only from flows the figure is showing, and only once both are running */
  const drawn = panels.flatMap((panel) => panel.keys);
  if (drawn.includes('mdot_fuel') && drawn.includes('mdot_ox')) {
    const mf = at('mdot_fuel');
    if (mf > 0.02 * spanOf([d.mdot_fuel])[1]) live.push(`O/F ${(at('mdot_ox') / mf).toFixed(2)}`);
  }
  /* a phone column cannot hold four channels beside the clock: drop from the
     end until what is left fits, rather than letting it run into the clock */
  const room = size.w - x0 - 24 - ctx.measureText('mean 00.0–00.0 s').width;
  while (live.length > 1 && ctx.measureText(live.join('   ·   ')).width > room) live.pop();
  ctx.fillStyle = C.axis; ctx.textAlign = 'right';
  ctx.fillText(live.join('   ·   '), size.w - 6, 15);
}

/* ---- renderer: landing ------------------------------------------------ */

function landing(ctx, size, _spec, d, p) {
  for (const k of ['x', 'h', 'theta', 'vz', 'T', 'Tcmd']) column(d, k, axis(d, 't'));
  const N = d.t.length;
  const n = Math.max(2, Math.round(N * p));

  /* the samples that say where the vehicle was */
  const placed = [];
  for (let i = 0; i < N; i++) if (num(d.x[i]) != null && num(d.h[i]) != null) placed.push(i);
  if (placed.length < 2) throw new Error('"x" and "h" are never logged in the same row');

  const [xlo, xhi] = spanOf([d.x]);
  const xpad = Math.max(6, (xhi - xlo) * 0.12);
  const xmin = xlo - xpad, xmax = xhi + xpad;
  const ymax = spanOf([d.h])[1] * 1.06, ymin = 0;
  const pad = { l: axisRoom(ctx, ymin, ymax), r: 96, t: 30, b: 34 };
  const box = { x0: pad.l, y0: pad.t, x1: size.w - pad.r, y1: size.h - pad.b };

  frame(ctx, box, {
    w: size.w, h: size.h, xmin, xmax, ymin, ymax,
    xLabel: 'crossrange (m)', yLabel: 'altitude AGL (m)',
  });

  const sx = (v) => box.x0 + ((v - xmin) / (xmax - xmin)) * (box.x1 - box.x0);
  const sy = (v) => box.y1 - ((v - ymin) / (ymax - ymin)) * (box.y1 - box.y0);

  /* the ground, and the pad the run was scored against */
  ctx.strokeStyle = C.axis; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(box.x0, sy(0)); ctx.lineTo(box.x1, sy(0)); ctx.stroke();

  ctx.save();
  ctx.beginPath(); ctx.rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.clip();

  /* As in trace(), a sample or two missing is bridged and a longer hole stays
     open. The vehicle waits where it was last seen. */
  const path = (last, most) => {
    const step = Math.max(1, Math.floor(placed.length / most));
    const hole = Math.max(3, N / 50, (2 * step * N) / placed.length);
    const pts = [];
    let prev = null;
    placed.forEach((i, k) => {
      if (i > last || (i !== last && k % step)) return;
      if (prev != null && i - prev > hole) pts.push(null);
      pts.push([sx(d.x[i]), sy(d.h[i])]);
      prev = i;
    });
    return pts;
  };
  let here = placed[0];
  for (const i of placed) { if (i >= n) break; here = i; }
  const cx = sx(d.x[here]), cy = sy(d.h[here]);

  /* the whole path as a ghost, so the shape of the descent reads at once */
  polyline(ctx, path(placed[placed.length - 1], 700), C.ghost, 1);
  polyline(ctx, path(here, 900), C.ink, 1.6);

  /* the vehicle: a body axis of fixed screen length, tilted by its own theta */
  const theta = held(d.theta, n - 1);
  const th = (theta * Math.PI) / 180;
  const L = 20;
  const ax = Math.sin(th) * L, ay = Math.cos(th) * L;
  ctx.strokeStyle = C.ink; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - ax, cy - ay); ctx.lineTo(cx + ax, cy + ay); ctx.stroke();

  const T = held(d.T, n - 1);
  if (T > 1) {
    const f = Math.min(1, T / spanOf([d.Tcmd])[1]) * 16 + 4;
    ctx.strokeStyle = C.orange; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + ax, cy + ay);
    ctx.lineTo(cx + ax + (ax / L) * f, cy + ay + (ay / L) * f);
    ctx.stroke();
  }
  ctx.restore();

  /* the live readout, in the same mono */
  const mode = d.mode && held(d.mode, n - 1, (v) => v);
  const rows = [
    ['t', `${d.t[n - 1].toFixed(1)} s`],
    ['h', `${d.h[here].toFixed(1)} m`],
    ['v_z', `${held(d.vz, n - 1).toFixed(2)} m/s`],
    ['θ', `${theta.toFixed(2)}°`],
    mode != null && ['mode', String((d.meta && d.meta.modes && d.meta.modes[mode]) || mode)],
  ].filter(Boolean);
  /* once it is down, the values at contact go under them, where no path or
     vehicle can cross. A narrow figure is short, so the lines close up to stay
     above the axis. */
  const live = rows.length;
  if (d.terminal) rows.push(['touchdown', ''], ['v_z', `${d.terminal.vz_ms} m/s`], ['θ', `${d.terminal.theta_deg}°`]);
  const pitch = Math.min(15, (box.y1 - box.y0 - 14) / (rows.length - 0.5));
  ctx.font = MONO_S; ctx.textBaseline = 'middle';
  rows.forEach(([k, v], i) => {
    if (i >= live && p < 1) return;
    const y = box.y0 + 10 + (i < live ? i : i + 0.5) * pitch;
    ctx.fillStyle = C.axis; ctx.textAlign = 'left'; ctx.fillText(k, box.x1 + 10, y);
    ctx.fillStyle = C.ink; ctx.textAlign = 'right'; ctx.fillText(v, size.w - 6, y);
  });
}

/* ---- renderer: nosecone ----------------------------------------------- */
/* A nose as a body of revolution, surface-coloured by the wall Cp the solver
   actually reported. The flow is axisymmetric at alpha = 0, so turning the
   measured profile about the axis gives the whole surface. At an angle that is
   no longer true: do not feed it such a run.
   Drag to orbit, hover to read the station off the surface. Painter's
   algorithm on 2-D canvas: no second WebGL context on a page that already has
   the heat pass. */

const CP_BLUE = [42, 120, 214];
const CP_MID = [243, 241, 237];
const CP_ORANGE = [235, 104, 52];

function cpColour(v, lo, hi) {
  const t = v >= 0 ? (hi ? v / hi : 0) : (lo ? v / lo : 0);
  const k = Math.min(1, Math.max(0, t));
  const to = v >= 0 ? CP_ORANGE : CP_BLUE;
  const r = CP_MID[0] + (to[0] - CP_MID[0]) * k;
  const g = CP_MID[1] + (to[1] - CP_MID[1]) * k;
  const b = CP_MID[2] + (to[2] - CP_MID[2]) * k;
  return [r, g, b];
}

function noseGeometry(data, spec) {
  const xMax = spec.xMax != null ? spec.xMax : 0.6;
  const names = [spec.x || 'x_m', spec.r || 'r_m', spec.c || 'Cp_wall'];
  const rows = [];
  for (const row of data) {
    const [x, r, cp] = names.map((k) => Number(row[k]));
    if ([x, r, cp].every(Number.isFinite) && x <= xMax) rows.push({ x, r, cp });
  }
  if (rows.length < 3) throw new Error(`fewer than 3 rows with ${names.join(', ')} up to x = ${xMax} m`);
  /* one station every few rows keeps the quad count near 2,000 */
  const step = Math.max(1, Math.round(rows.length / 72));
  const st = rows.filter((_, i) => i % step === 0);
  if (st[st.length - 1] !== rows[rows.length - 1]) st.push(rows[rows.length - 1]);
  /* the ramp quotes the extremes of the data, not of the stations drawn */
  let lo = 0, hi = 0;
  for (const s of rows) { if (s.cp < lo) lo = s.cp; if (s.cp > hi) hi = s.cp; }
  if (hi === lo) hi = 1;
  return { st, lo, hi, xMax: st[st.length - 1].x, rMax: Math.max(...st.map((s) => s.r)) };
}

function nosecone(ctx, size, spec, data, p, view) {
  const G = (nosecone.cache && nosecone.cache.data === data)
    ? nosecone.cache.g
    : ((nosecone.cache = { data, g: noseGeometry(data, spec) }).g);
  const { st, lo, hi } = G;
  const SEG = 40;

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, size.w, size.h);

  const stripH = 96;
  const gutter = 92;                       /* the Cp ramp lives here */
  const stage = { w: size.w - gutter, h: size.h - stripH };
  /* the intro eases the body in from a nose-on view to three-quarter */
  const intro = easeIO(Math.min(1, p / 0.7));
  const yaw = (view.yaw != null ? view.yaw : 0) + (1 - intro) * 1.15;
  const pitch = (view.pitch != null ? view.pitch : 0.30) * intro;

  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp_ = Math.cos(pitch), sp = Math.sin(pitch);
  const cxm = G.xMax / 2;
  /* the last one is a body pointing at the reader, tipped forward */
  const scale = Math.min(stage.w / (G.xMax * 1.34), stage.h / (G.rMax * 4.6), stage.h / (G.xMax * 0.5 + G.rMax * 2.5));
  const focal = G.xMax * 2.4;
  const ox = stage.w / 2, oy = stage.h / 2 + 4;

  function project(x, y, z) {
    const X = x - cxm;
    const x1 = X * cy + z * sy;
    const z1 = -X * sy + z * cy;
    const y2 = y * cp_ - z1 * sp;
    const z2 = y * sp + z1 * cp_;
    const f = focal / (focal + z2);
    return [ox + x1 * scale * f, oy - y2 * scale * f, z2];
  }

  const cosT = [], sinT = [];
  for (let j = 0; j <= SEG; j++) {
    const t = (j / SEG) * Math.PI * 2;
    cosT.push(Math.cos(t)); sinT.push(Math.sin(t));
  }
  const grid = st.map((s) => {
    const ring = [];
    for (let j = 0; j <= SEG; j++) ring.push(project(s.x, s.r * cosT[j], s.r * sinT[j]));
    return ring;
  });

  /* light from the upper left, the same direction the site's plates are lit */
  const L = [-0.45, 0.72, 0.53];
  const quads = [];
  for (let i = 0; i < st.length - 1; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
      /* screen-space winding culls the far side without a normal transform. It is
         taken from the diagonals, because at the tip a and b are one point. */
      const area = (c[0] - a[0]) * (d[1] - b[1]) - (d[0] - b[0]) * (c[1] - a[1]);
      if (area >= 0) continue;
      /* the surface normal of a body of revolution is purely radial; rotate it
         into view space and light it. The axial component is negligible on a
         slender nose, so it is left out rather than faked. */
      const rnY = (cosT[j] + cosT[j + 1]) / 2;
      const rnZ = (sinT[j] + sinT[j + 1]) / 2;
      const rz1 = rnZ * cy;
      const ny = rnY * cp_ - rz1 * sp;
      const nzv = rnY * sp + rz1 * cp_;
      const lam = Math.max(0.42, 0.52 + 0.48 * (ny * L[1] + nzv * L[2]));
      const mid = (st[i].cp + st[i + 1].cp) / 2;
      const col = cpColour(mid, lo, hi);
      quads.push({
        z: (a[2] + b[2] + c[2] + d[2]) / 4,
        pts: [a, b, c, d],
        fill: `rgb(${(col[0] * lam) | 0},${(col[1] * lam) | 0},${(col[2] * lam) | 0})`,
      });
    }
  }
  quads.sort((u, v) => v.z - u.z);
  ctx.lineJoin = 'round';      /* the thin triangles at the tip would grow spikes */
  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.pts[0][0], q.pts[0][1]);
    for (let k = 1; k < 4; k++) ctx.lineTo(q.pts[k][0], q.pts[k][1]);
    ctx.closePath();
    ctx.fillStyle = q.fill;
    ctx.strokeStyle = q.fill;
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();          /* closes the sub-pixel seam between quads */
  }

  /* the Cp(x) strip along the bottom, with the hovered station marked */
  const bx0 = 46, bx1 = size.w - 90, by0 = size.h - stripH + 22, by1 = size.h - 22;
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(bx0, by1); ctx.lineTo(bx1, by1); ctx.stroke();
  const sxx = (x) => bx0 + (x / G.xMax) * (bx1 - bx0);
  const syy = (v) => by1 - ((v - lo) / (hi - lo)) * (by1 - by0);
  ctx.beginPath();
  ctx.setLineDash([4, 4]); ctx.strokeStyle = C.grid;
  ctx.moveTo(bx0, syy(0)); ctx.lineTo(bx1, syy(0)); ctx.stroke();
  ctx.setLineDash([]);
  const n = Math.max(2, Math.round(st.length * Math.min(1, p / 0.7)));
  polyline(ctx, st.slice(0, n).map((s) => [sxx(s.x), syy(s.cp)]), C.ink, 1.5);
  ctx.font = SANS_S; ctx.fillStyle = C.axis; ctx.textBaseline = 'middle';
  ctx.textAlign = 'right'; ctx.fillText('Cp', bx0 - 8, syy(0));
  ctx.textAlign = 'left'; ctx.fillText('x (m)', bx1 + 8, by1);

  const hx = view.hoverX;
  if (hx != null) {
    let best = st[0], bd = Infinity;
    for (const s of st) { const d2 = Math.abs(sxx(s.x) - hx); if (d2 < bd) { bd = d2; best = s; } }
    ctx.strokeStyle = C.axis; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sxx(best.x), by0 - 10); ctx.lineTo(sxx(best.x), by1); ctx.stroke();
    ctx.fillStyle = C.ink;
    ctx.beginPath(); ctx.arc(sxx(best.x), syy(best.cp), 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.font = SANS_S; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`x ${(best.x * 1e3).toFixed(0)} mm   r ${(best.r * 1e3).toFixed(1)} mm   Cp ${best.cp >= 0 ? '+' : ''}${best.cp.toFixed(4)}`,
      bx0, by0 - 14);
  }

  /* the ramp, with the real extremes on it */
  const lgx = size.w - 68, lgy0 = 30, lgy1 = stage.h - 20;
  for (let i = 0; i <= 40; i++) {
    const v = hi + (lo - hi) * (i / 40);
    const col = cpColour(v, lo, hi);
    ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
    ctx.fillRect(lgx, lgy0 + ((lgy1 - lgy0) * i) / 41, 12, (lgy1 - lgy0) / 40 + 1);
  }
  ctx.strokeStyle = C.grid; ctx.strokeRect(lgx, lgy0, 12, lgy1 - lgy0);
  ctx.font = SANS_S; ctx.fillStyle = C.axis; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`${hi >= 0 ? '+' : ''}${hi.toFixed(3)}`, lgx + 17, lgy0);
  ctx.fillText('0', lgx + 17, lgy0 + ((lgy1 - lgy0) * hi) / (hi - lo));
  ctx.fillText(lo.toFixed(3), lgx + 17, lgy1);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Cp', lgx, lgy0 - 10);
}
