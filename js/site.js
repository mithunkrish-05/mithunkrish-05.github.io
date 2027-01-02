/* ============================================================================
   site.js — starts everything.

   Every feature is wrapped in seam(): one broken module must never take the
   page down or leave something hidden for good. html.motion gates every style
   that hides something until it is scrolled to, and it is only set once the
   observer that shows it again is running.
   ========================================================================= */

import { initBar } from './bar.js';
import { initGlide } from './glide.js';
import { initCad } from './cad.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

function seam(name, fn) {
  const failed = (e) => { console.warn(`[seam] ${name} failed:`, e); return null; };
  try {
    const r = fn();
    return r instanceof Promise ? r.catch(failed) : r;
  } catch (e) { return failed(e); }
}

/* ---- reveals: one observer, class-driven, CSS owns the timing ----------- */
function initReveals() {
  const targets = document.querySelectorAll('.rv, .line-mask, .settle');
  if (!targets.length) return;

  let alive = false;
  const io = new IntersectionObserver((entries) => {
    alive = true;
    for (const e of entries) {
      /* 8% of a very long section can be more than a screen ever holds, so that
         one is shown as soon as it arrives. Chrome rounds the ratio, so exactly
         8% can read as a hair less. */
      const long = e.boundingClientRect.height > innerHeight * 4;
      if (!e.isIntersecting || (!long && e.intersectionRatio < 0.079)) continue;
      const el = e.target;
      if (el.dataset.delay) el.style.transitionDelay = `${el.dataset.delay}ms`;
      el.classList.add('in');
      io.unobserve(el);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: [0, 0.08] });

  document.documentElement.classList.add('motion');
  targets.forEach((t) => io.observe(t));

  /* an observer reports as soon as it starts. One that is still silent after
     4s is not coming, so everything is shown. */
  setTimeout(() => { if (!alive) targets.forEach(t => t.classList.add('in')); }, 4000);
}

/* ---- video plays while it is on screen --------------------------------- */
function initInViewVideo() {
  const vids = document.querySelectorAll('video[data-inview]');
  if (!vids.length) return;
  /* nothing plays by itself under reduced motion, but a press is a request */
  if (calm.matches) vids.forEach((v) => { v.controls = true; });
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting) { if (!calm.matches) v.play().catch(() => {}); }
      else v.pause();
    }
  }, { rootMargin: '15% 0px' });
  vids.forEach(v => io.observe(v));
  calm.addEventListener('change', () => { if (calm.matches) vids.forEach((v) => { v.controls = true; v.pause(); }); });
}

/* ---- heat on the hot plates only --------------------------------------- */
/* Discipline: shimmer belongs on fire. Cold hardware, plots and portraits get
   none, which is what stops it reading as a filter applied to everything. */
function initHotPlates(createHeat) {
  if (calm.matches) return;
  let budget = 3;                          /* never open more than 3 contexts */
  for (const plate of document.querySelectorAll('[data-heat]')) {
    const src = plate.querySelector('video, img');
    const canvas = plate.querySelector('canvas.heat');
    if (!src || !canvas) continue;
    const start = () => {
      if (budget <= 0) return;
      budget--;
      /* a figure can have a caption under its clip, so the canvas takes the shape
         of the clip and not of the whole plate */
      if (plate.matches('figure, .cinema--tall')) {
        canvas.style.height = 'auto';
        canvas.style.aspectRatio = `${src.videoWidth || src.naturalWidth} / ${src.videoHeight || src.naturalHeight}`;
      }
      const pass = seam('heat', () => createHeat({
        canvas,
        source: src,
        amount: parseFloat(plate.dataset.heat) || 0.8,
        onLost: () => plate.classList.remove('gl'),
      }));
      /* the pass draws in this same frame, before the clip under it is hidden */
      if (pass) requestAnimationFrame(() => plate.classList.add('gl'));
      else budget++;
    };
    if (src.tagName === 'VIDEO') {
      if (src.readyState >= 2) start();
      else src.addEventListener('loadeddata', start, { once: true });
    } else if (src.complete) start();
    else src.addEventListener('load', start, { once: true });
  }
}

/* ---- the corner of the other pages -------------------------------------- */
/* Has somebody opened this page with a link on that one? The home page names a company both in the opening and in the list
   of work, so for an address in the list it has to be that one: the home page has left a note (initCurtain) */
function cameFrom(address) {
  const ref = document.referrer ? new URL(document.referrer, location.href) : null, to = new URL(address, location.href);
  if (!ref || ref.origin !== location.origin || ref.pathname !== to.pathname) return false;
  if (!to.hash) return true;
  try { return sessionStorage.list === location.pathname; } catch { return false; }      // not allowed
}
/* On a project's page it leads to the company or society that the project belongs to. Whoever came from the list of work
   gets the way back to that instead, to the same place in it */
function initCorner() {
  const a = document.querySelector('.bar__at[data-list]');
  if (!a || !cameFrom(a.dataset.list)) return;
  a.href = a.dataset.list;
  a.textContent = a.dataset.says;
}

/* ---- route change: the page dims out, never a hard cut ----------------- */
function initCurtain() {
  const c = document.getElementById('curtain');
  if (!c) return;

  /* The last thing a departing page does is fill the curtain forwards. A page
     restored from the back-forward cache comes back with that animation still
     applied, so pressing Back landed on a page hidden under an opaque panel —
     a blank off-white screen with working scroll. Clear it on every pageshow. */
  let leaves = -1e4;                                 // when somebody has followed a link last
  addEventListener('pageshow', () => { leaves = -1e4; for (const a of c.getAnimations()) a.cancel(); });

  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;

    /* for the corner of the page that opens now: does somebody come from the list of work? */
    if (document.body.classList.contains('home')) try { sessionStorage.list = a.closest('.work') ? url.pathname : ''; } catch { /* not allowed */ }
    /* When somebody comes back here, Safari would go to the part that the address names, and not to where they have been */
    if (location.hash) history.replaceState(history.state, '', location.pathname);

    /* A back link that really came from the page it points at goes back through
       history, so the index returns at the offset it was left at instead of
       stacking a second entry that traps the browser's own Back button. */
    const rewind = a.hasAttribute('data-back') && history.length > 1 && cameFrom(a.href);
    const go = () => {
      if (!rewind) { location.href = a.href; return; }
      history.back();
      /* a page opened in a new tab has the same referrer and nothing behind it,
         and then back() does nothing at all */
      const stuck = setTimeout(() => { location.href = a.href; }, 600);
      addEventListener('pagehide', () => clearTimeout(stuck), { once: true });
    };
    /* reduced motion gets no curtain, so the only reason to take the click is
       the rewind; every other link is left to the browser */
    if (calm.matches && !rewind) return;

    e.preventDefault();
    /* Already on its way: a second click must not open the curtain again, or go back by two pages. On a phone one tap can
       become two (skills.js) */
    if (performance.now() - leaves < 2000) return;
    leaves = performance.now();
    if (calm.matches) { go(); return; }
    c.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
      { duration: 420, easing: 'cubic-bezier(0.62,0.02,0.16,1)', fill: 'forwards' });
    /* if the navigation never lands, lift the curtain rather than sit on white */
    const stall = setTimeout(() => {
      c.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0)' }],
        { duration: 300, easing: 'cubic-bezier(0.62,0.02,0.16,1)', fill: 'forwards' });
    }, 2000);
    addEventListener('pagehide', () => clearTimeout(stall), { once: true });
    setTimeout(go, 330);
  });
}

/* ---- boot -------------------------------------------------------------- */
/* Safari starts a module before the stylesheets are in, and most features measure
   the page. The others have them by now, and don't wait. */
function styled() {
  const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')].filter((l) => !l.sheet);
  return Promise.race([Promise.all(sheets.map((l) => new Promise((r) => { l.addEventListener('load', r); l.addEventListener('error', r); }))), new Promise((r) => setTimeout(r, 3000))]);
}

async function boot() {
  await styled();
  seam('reveals', initReveals);
  const glide = seam('glide', initGlide);
  seam('bar', () => initBar(glide));
  seam('corner', initCorner);
  seam('inview-video', initInViewVideo);
  seam('curtain', initCurtain);
  seam('cad', initCad);
  /* what only some pages have is only loaded there */
  const has = (what) => document.querySelector(what);
  if (has('[data-heat]')) seam('hot-plates', async () => initHotPlates((await import('./heat.js')).createHeat));
  if (has('[data-fig-anim], [data-plot]')) {
    seam('figures', () => import('./plots.js').then(({ initFigAnim, initDataPlots }) => {
      seam('fig-anim', initFigAnim);
      seam('data-plots', initDataPlots);
    }));
  }
  if (has('.stage')) seam('show', async () => (await import('./home.js')).initHome(glide)).then((ok) => { if (!ok) dispatchEvent(new Event('plain')); });      // the script in the head of the page knows how
}

if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
else boot();
