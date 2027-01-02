/* ============================================================================
   about.js — the text about the person, which darkens word by word as one scrolls,
   the small pictures inside it, and the sign that builds itself on its right.

   In a wide window the text and the sign stay where they are for a while, and the
   scroll goes into the words. In a narrow one nothing stops: a line darkens on its way
   up through the middle of the screen, and the sign comes further down.

   The words are the page's own. Where the stylesheet turns them white over the black
   liquid, the pictures between them would turn too. So there their places stay empty,
   and copies of them lie on top, in a layer that moves with the text.
   ========================================================================= */

import { createMark, stageAt } from './mark.js';

const FRONT = 19;                     // how many letters are on their way at the same time: three or four words
const CALM = 1.5;                     // the first paragraph gets this much more of the scroll for every letter
const DONE = 0.95;                    // where on the way the last word is dark
const LEAN = 0.16;                    // how far the light on the sign follows the pointer, at most

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };

/* Every word gets a span of its own, once. The spaces between them stay as they are, and so does what
   is bold or a link: that counts as one word. A piece of text stays one thing for a screen reader: with
   role="text" the one of an iPhone doesn't stop at every word. Answers with [{ el, n }], n being the
   number of words before it */
const span = (className, ...inside) => { const el = Object.assign(document.createElement('span'), { className }); el.append(...inside); return el; };
function split(paragraph) {
  for (const node of [paragraph, ...paragraph.querySelectorAll('.about__one')]) {
    for (const part of [...node.childNodes]) {
      if (part.nodeType !== Node.TEXT_NODE || !part.data.trim()) continue;
      const words = span('words', ...part.data.split(/(\s+)/).filter(Boolean).map((t) => (t.trim() ? span('word', t) : t)));
      words.setAttribute('role', 'text');
      part.replaceWith(words);
    }
  }
  const found = [];
  let n = 0;
  const look = (node) => node.childNodes.forEach((part) => {
    if (part.nodeType === Node.TEXT_NODE) n++;
    else if (part.matches('.words, .about__one')) look(part);
    else {
      part.classList.add('word');
      found.push({ el: part, n });
      if (!part.matches('span')) n += (part.textContent.match(/\s+/g) || []).length;
    }
  });
  look(paragraph);
  return found;
}

export function createAbout(stage) {
  const section = document.querySelector('.about'), text = section && section.querySelector('.about__text');
  if (!text || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const off = new AbortController(), listen = { passive: true, signal: off.signal };
  const figure = section.querySelector('.mark'), square = figure && figure.querySelector('svg');
  const mark = square && createMark(stage, square);

  /* the first three words of every paragraph are dark from the start */
  const words = [...text.querySelectorAll(':scope > p')].flatMap((p, i) => split(p).map((w) => (
    { ...w, begins: !i, first: w.n < 3, letters: (w.el.textContent.length || 3) + 1, calm: i ? 1 : CALM, from: 0, to: 1, seen: -1, copy: null })));
  const facts = [...text.querySelectorAll('.facts li')].map((el) => ({ el, from: 0, to: 1, drawn: -1 }));
  const pictures = words.filter((w) => w.el.matches('img'));

  /* ---- the copies of the pictures --------------------------------------------- */
  const layer = Object.assign(document.createElement('div'), { className: 'about__pics' });
  layer.setAttribute('aria-hidden', 'true');
  if (pictures.length) text.after(layer);

  /* puts every copy where its picture is. It is made when the picture has loaded, and fades in */
  function lay() {
    const box = text.getBoundingClientRect(), places = pictures.map((p) => p.el.getBoundingClientRect());
    pictures.forEach((p, i) => {
      const r = places[i];
      p.wide = r.width;
      if (!p.copy && p.el.complete && p.el.naturalWidth) {
        p.copy = Object.assign(p.el.cloneNode(), { className: '', alt: '', loading: 'eager' });
        layer.append(p.copy);
        p.copy.animate([{ opacity: 0 }, {}], 350);
      }
      if (p.copy) Object.assign(p.copy.style, { left: `${r.left - box.left}px`, top: `${r.top - box.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    });
  }
  pictures.forEach((p) => p.el.addEventListener('load', () => {
    const { wide } = p;
    lay();
    if (Math.abs(p.wide - wide) > 0.5) stage.onSize();       // its size was not known before, so everything after it has moved
  }, listen));

  /* What takes a moment is done once the opening is over, bit by bit while nothing else happens. Safari
     doesn't say when that is, so there it gets a hundredth of a second now and then */
  const idle = window.requestIdleCallback || ((f) => setTimeout(() => { const end = performance.now() + 8; f({ timeRemaining: () => end - performance.now() }); }, 60));
  const goOn = (rest) => { if (!off.signal.aborted && !mark.prepare(() => rest.timeRemaining() < 3)) idle(goOn); };
  const later = setTimeout(() => {
    pictures.forEach((p) => { p.el.loading = 'eager'; });
    if (mark) idle(goOn);
  }, 5000);

  /* ---- the light on the sign -------------------------------------------------- */
  let pointer = null, light = [0, 0], shines = false;
  if (mark) addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer = [e.clientX, e.clientY];
    if (shines && scrollY >= scene.from && scrollY <= scene.to) stage.ask();
  }, listen);

  /* ---- where everything is, and when -------------------------------------------- */
  let read = null, build, named = 0;
  const scene = {
    programs: mark ? mark.programs : [],
    from: 0, to: 0,

    /* the stylesheet works out the length of the section from the height of the text */
    fit({ narrow }) {
      const { height } = text.getBoundingClientRect(), tall = `${Math.ceil(height)}px`;
      if (section.style.getPropertyValue('--tall') !== tall) section.style.setProperty('--tall', tall);
      layer.style.height = narrow ? '' : `${height}px`;      // as high as the text, so that the page takes both along at the same moment
    },

    measure(view) {
      const { h, narrow, y } = view;
      const all = section.getBoundingClientRect(), box = text.getBoundingClientRect(), css = getComputedStyle(text);
      const start = all.top + y, end = all.bottom + y;
      scene.from = start - view.height;
      scene.to = end;
      /* The text comes up with the page. In a wide window it stays at `stop`, for `way`, until the page takes it along */
      const comes = start + parseFloat(getComputedStyle(section).paddingTop), stop = parseFloat(css.top), way = end - box.height - stop - start;

      /* how far down a word is. Along a line it goes down by one row, so that the words of a line come one after another */
      const row = parseFloat(css.lineHeight);
      const down = ({ el }) => { const r = el.getClientRects()[0] || box; return r.top - box.top + ((r.left - box.left) / box.width) * row; };
      if (narrow) {
        /* a word darkens when it has come up to the middle */
        words.forEach((w) => {
          w.from = comes + down(w) - 0.52 * h;
          w.to = w.from + row;
        });
        read = null;
      } else {
        /* every word gets its share of what is left of the way */
        let from = start - 0.05 * h, left = FRONT + words.reduce((a, w) => a + (w.first ? 0 : w.letters * w.calm), 0);
        words.forEach((w) => {
          if (w.first) return;
          const at = down(w);
          /* A text that is taller than the window moves up meanwhile. The lines that leave it are dark by the time
             they have come to the middle, the first ones a little later, and none before it can be read */
          if (at + stop < 0.16 * h) from = Math.min(from, comes + at - Math.min(0.5 * h, 0.3 * h + at / 4));
          w.from = from = Math.max(from, comes + at - 0.85 * h);
          const share = (start + DONE * way - from) / left;
          w.to = from + FRONT * w.calm * share;
          from += w.letters * w.calm * share;
          left -= w.letters * w.calm;
        });
        /* a link to the section leads to where the first paragraph is dark, but never past its first line */
        read = Math.max(start, ...words.filter((w) => w.begins && !w.first).map((w) => w.to));
        if (stop < 0.1 * h) read = Math.min(read, comes - 0.12 * h);
      }
      /* the portrait is dark when the text has come to its place */
      words.forEach((w) => { if (w.first) [w.from, w.to] = w.el.matches('.about__face') ? [comes - h, comes - (narrow ? 0.5 : 0.3) * h] : [-2, -1]; });
      facts.forEach((f, i) => {
        const seen = comes + f.el.getBoundingClientRect().top - box.top - (narrow ? 0.76 : 0.92) * h;
        f.from = narrow ? seen : Math.max(seen, start + way * (0.64 + 0.07 * i));
        f.to = f.from + (narrow ? 0.25 * h : 0.16 * way);
      });

      if (mark) {
        const r = square.getBoundingClientRect(), rest = parseFloat(getComputedStyle(figure).top);
        const at = narrow ? r.top + y : start + rest;
        build = { left: r.left, side: r.width, comes: at, stop: narrow ? -Infinity : rest, free: narrow ? Infinity : end - figure.offsetHeight };
        /* in a narrow window it begins when more than half of the square can be seen */
        [build.from, build.to] = narrow ? [at + 0.55 * r.width - h, at + r.width / 2 - 0.32 * h] : [start - 0.06 * h, start + way];
      }
      lay();
    },

    draw(view) {
      const { y } = view;
      for (const w of words) {
        const seen = Math.round(smooth((y - w.from) / (w.to - w.from)) * 40) / 40;
        if (seen === w.seen) continue;
        w.seen = seen;
        w.el.style.setProperty('--seen', seen);
        if (w.copy) w.copy.style.setProperty('--seen', seen);
      }
      for (const f of facts) {
        const drawn = Math.round(smooth((y - f.from) / (f.to - f.from)) * 200) / 200;
        if (drawn !== f.drawn) { f.drawn = drawn; f.el.style.setProperty('--drawn', drawn); }
      }
      return mark && drawMark(view) ? 0 : null;
    },

    place: (el) => (el === section ? read : null),

    drop() { off.abort(); clearTimeout(later); layer.remove(); if (mark) mark.free(); },
  };

  function drawMark(view) {
    const { y } = view, p = clamp((y - build.from) / (build.to - build.from)), name = stageAt(p);
    if (name !== named) { named = name; figure.dataset.stage = name; }
    /* it comes up with the page, stays at `stop`, and at `free` the page takes it along */
    const top = Math.min(Math.max(build.comes - y, build.stop), build.free - y);
    shines = mark.glossy(p) && top + build.side > 0;
    if (top > view.height || top + build.side < 0) return false;

    let busy = false;
    if (pointer && shines) {
      const to = [(pointer[0] - build.left - build.side / 2) / (view.width / 2), (top + build.side / 2 - pointer[1]) / (view.h / 2)].map((v) => LEAN * Math.max(-1, Math.min(1, v)));
      const near = 1 - Math.exp(-view.step * 7);
      light = light.map((v, i) => v + (to[i] - v) * near);
      busy = Math.hypot(to[0] - light[0], to[1] - light[1]) > 0.002;
    }
    stage.works = mark.draw(view, [build.left, top, build.side], p, light);
    return stage.works || busy;
  }
  return scene;
}
