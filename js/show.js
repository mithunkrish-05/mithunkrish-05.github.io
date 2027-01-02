/* ============================================================================
   show.js — the home page as one long take.

   One canvas stands behind the whole page. This file reads how far the page has
   been scrolled, works out where the ground turns from light to dark, and asks the
   scenes that are on the screen to draw, from the back to the front. The words of
   the page stay HTML and lie on top.

   A scene is an object. What it can have in it:
     programs     its shaders, compiled before anything is shown
     ready        a promise: the opening waits for it, but never for long
     fit(view)    writes sizes that change the layout of the page
     measure(view)   reads that layout, and sets `from` and `to`: the scroll positions
                  between which the scene is on the screen. Nothing else may read it,
                  because that is slow. A scene can also say here where its own names
                  stand, as long as that moves nothing else
     under(view), liquid(view), draw(view)   draw what lies behind the liquid, the
                  liquid itself, and what lies in front of it. Each answers for how
                  many seconds its picture may stand: 0 for "the next one at once",
                  null for "until something happens"
     leave()      it is off the screen, perhaps in one jump: takes back what it wrote on the page
     place(el)    the scroll position that shows this element, if it is one of its own
     arrived(el)  the page has been brought to this element behind the curtain, or stood there already, or the scenes and the
                  plain page have taken turns
     font()       the font came late: letters on canvases have to be drawn again
     filled       only the statement: from here on the screen is all paper
     calm         true if it also draws, standing still, for reduced motion
     drop()       takes its listeners off, before everything is made anew

   How it ends is a class on <html>, and one always comes:
     gl show    the scenes run, and the sections are laid out for them
     gl         reduced motion: the opening stands still, and the page below is plain
     flat       the plain page: no WebGL, a machine too weak for it, a browser that garbles
                what is drawn (stage.js), colours that the reader has chosen, a window too
                low for the words of the opening, for example at 400 % zoom, or a scene that
                has failed: the console says which
   on is added when the opening is far enough along for the words to appear, past as soon as
   the opening is out of sight, and dark while the middle of the window is. If the opening plays
   at all, opens is there as well, until somebody has scrolled past it.
   ========================================================================= */

import { createStage } from './stage.js';
import { createGround, wave } from './ground.js';
import { loadFont } from './type.js';

const html = document.documentElement;
const rgb = (css) => css.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255);
const isDark = (el) => el.matches('.skills, .state, .foot');

/* makes: a list of functions, each of which gets the stage and returns a scene, or
   null when the page has nothing for it. In the order in which they are drawn.
   plainly(w, h): sizes what the plain page can't size by itself, when no scene does it */
export async function initShow(glide, makes, plainly = () => {}) {
  const canvas = document.querySelector('.stage');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const chosen = matchMedia('(forced-colors: active)');        // high contrast: the stylesheet shows no canvas then
  const narrow = matchMedia('(max-width: 59.99rem)');
  const sections = [...document.querySelectorAll('main > section, .foot')];
  const words = [...document.querySelectorAll('.name, .state__text')].map((el) => el.textContent).join('');
  const text = document.querySelector('.hero__text');

  /* Loaded again, a browser goes back to the height where somebody was. The page it does that on is laid out for the
     scenes, and the plain one is much shorter, so that one remembers its own place */
  let back = 0;
  try { if (performance.getEntriesByType('navigation')[0]?.type !== 'navigate') back = +sessionStorage.plain || 0; } catch { /* not allowed */ }
  const note = () => {
    try {
      sessionStorage.plain = html.classList.contains('flat') ? scrollY : '';
      sessionStorage.dark = html.classList.contains('dark') ? '1' : '';      // and whoever was in a dark part finds it dark at once: the script in the head of the page reads this
    } catch { /* not allowed */ }
  };
  addEventListener('pagehide', note);
  document.addEventListener('visibilitychange', () => { if (document.hidden) note(); });      // a phone that needs the room throws a page away without a word

  const roomy = html.classList.contains('finger') ? 3 : '';      // the panel with the experience, see tight()
  const settle = (...states) => { html.classList.remove('js', 'gl', 'flat', 'show', 'dark'); html.classList.add(...states, 'on'); };
  const plain = () => {
    dispatchEvent(new Event('plain'));               // the script in the head of the page leads to the part that the address names, if the browser stood there
    keepPlace(() => { shown = false; scenes.forEach((s) => s.drop?.()); html.dataset.places = roomy; settle('flat'); });
    if (back) glide.jump(back);
    back = 0;
  };
  const failed = (e) => { console.warn('[show]', e); plain(); };
  const alone = () => { const h = parseFloat(getComputedStyle(text).minHeight); if (h) plainly(html.clientWidth, h); };      // 0: on paper

  /* the scene waits 2.5 s for the font. If it comes later than that, everything is measured again */
  const font = loadFont(words).catch((e) => console.warn('[show] no font:', e));
  const soon = Promise.race([font, new Promise((r) => setTimeout(r, 2500))]);

  let ground, scenes = [], here = [], shown = false, scrolled = 0, low = null;      // low: the size of the window, if it was too low
  let kept = null, stood = 0;                        // what was being read when the scenes and the plain page last took turns, and where the page stood then
  const stage = createStage(canvas);
  if (!stage) {
    await soon;
    alone(); plain();
    font.then(alone);
    addEventListener('resize', alone, { passive: true });
    return null;
  }
  const { gl } = stage;

  const view = {
    paper: null, night: null, ink: null,             // colours, 0 to 1
    width: 0, height: 0, dpr: 1,                     // the canvas, in CSS pixels, and how many of its own there are to one
    h: 0,                                            // the screen the page is laid out for. On a phone the canvas is taller
    y: 0, time: 0, step: 0,                          // scrolled so far; seconds since the start, and since the picture before
    start: 0,                                        // how far that is where the page begins. skills.js moves it, for a finger
    edge: 0, sides: [0, 0],                          // how far down the window the ground turns, and what lies above and below that: 0 for paper, 1 for night
    wave: null,                                      // the same for night() in ground.js
    opened: 0,                                       // seconds since the opening began. 99: there was none
    narrow: false,                                   // one column, as in the stylesheet
    calm: false,                                     // reduced motion
    fill: 0,                                         // how far the statement's letter has filled the screen, 0 to 1
    rises: null,                                     // how far the statement is below its place, in pixels, if skills.js lets it come in, and not the page
  };

  /* ---- where the ground turns ------------------------------------------- */
  let turns = [], marks = [];                        // marks: where each section began, and how long it was, when it was last measured
  function measure() {
    const { h, width, y } = view, was = shown && y > 0 && marks.findLast((m) => m.top <= y);
    stage.fit();
    const css = getComputedStyle(document.body), dark = getComputedStyle(document.querySelector('.foot'));
    Object.assign(view, {
      paper: rgb(css.backgroundColor), ink: rgb(css.color), night: rgb(colour(dark.getPropertyValue('--night'))),
      width: stage.width, height: stage.height, dpr: stage.dpr, narrow: narrow.matches, calm: still.matches,
      h: parseFloat(getComputedStyle(text).minHeight), y: Math.max(0, glide.y()),
      start: html.classList.contains('show') ? parseFloat(getComputedStyle(sections[0]).getPropertyValue('--shift')) || 0 : 0,
    });
    scenes.forEach((s) => s.fit?.(view));            // first everything that changes the layout, then what reads it
    if (tight()) { low = [innerWidth, innerHeight]; plain(); return; }
    scenes.forEach((s) => s.measure(view));
    turns = [];
    let side = 0;
    for (const [i, el] of sections.entries()) {
      const now = isDark(el) ? 1 : 0;
      /* the statement flies into a letter until that has filled the screen. What it leaves is paper, whatever comes next */
      const filled = sections[i - 1]?.matches('.state') && scenes.find((s) => s.filled)?.filled;
      if (filled) { turns.push({ at: filled, sides: [0, 0] }); side = 0; }
      if (now === side) continue;
      turns.push({ top: el.getBoundingClientRect().top + scrollY, sides: [side, now] });
      side = now;
    }
    marks = sections.map((el) => { const r = el.getBoundingClientRect(); return { el, top: r.top + scrollY, long: r.height }; });
    /* in a window of another size every section is longer or shorter. What was on the screen stays on it */
    if (was && (h !== view.h || width !== view.width)) {
      const now = marks.find((m) => m.el === was.el);
      glide.jump(now.top + ((y - was.top) / was.long) * now.long);
      view.y = Math.max(0, glide.y());
    }
    known = size();
    stage.ask();
  }
  let known = '';                                    // the sizes it was measured for
  const size = () => [html.clientWidth, document.body.offsetHeight, canvas.clientHeight, getComputedStyle(text).minHeight, devicePixelRatio].join();
  /* Is the window too low for the words of the opening? Then the panel with the experience gets smaller. 3 is for a finger: there
     the names stand further apart. Nothing is left out at 3 and without a number, 2 is without the single projects, 1 without the
     headings as well, and 0 is no panel at all, which is only right where the work below names them too. The plain page has room
     for all of it again */
  function tight() {
    const name = text.querySelector('.name'), room = 0.985 * parseFloat(getComputedStyle(text).minHeight);
    for (const n of new Set([roomy, '', 2, 1, ...(document.querySelector('.work') ? [0] : [])])) {
      html.dataset.places = n;
      if (name.getBoundingClientRect().bottom - text.getBoundingClientRect().top <= room) return false;      // both anew: a browser may move the page when the opening gets shorter
    }
    html.dataset.places = roomy;
    return true;
  }
  function resized() {
    if (shown && size() === known) return;             // only the address bar of a phone has moved, or the measuring itself has made the page longer
    if (shown) { measure(); if (shown) stage.draw(0); return; }        // a new size wipes the canvas, and this frame's drawing is already done
    if (!html.classList.contains('flat')) return;
    alone();
    if (low && (innerWidth > low[0] || innerHeight > low[1]) && !tight()) begin().catch(failed);
  }
  function colour(value) {
    const el = Object.assign(document.createElement('i'), { hidden: true });
    el.style.color = value;
    document.body.append(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  }
  function groundAt(y) {
    let sides = [0, 0], edge = 0;
    for (const t of turns) {
      if (t.at !== undefined) { if (y >= t.at) { sides = t.sides; edge = 0; } }
      else if (t.top - y < view.height - 0.6) { sides = t.sides; edge = t.top - y < 0.6 ? 0 : t.top - y; }      // the page stops at whole pixels, and a section may begin at a part of one
    }
    return [edge, edge > 0 ? sides : [sides[1], sides[1]]];
  }

  /* ---- one picture ------------------------------------------------------ */
  stage.before = (now) => glide.step(now);           // the page moves first, and the picture follows in the same frame
  /* a scene that fails must not leave an empty screen behind */
  stage.draw = (step) => { try { return picture(step); } catch (e) { failed(e); return null; } };
  function picture(step) {
    if (!shown) return null;                         // something can ask before everything is ready
    view.step = step;
    view.y = Math.max(0, glide.y());
    const past = (view.y - view.start) / view.h;     // how many screens
    if (!view.calm) { view.time += step; view.opened += step * (past > 0.02 ? 3 : 1); }      // somebody goes on already: then the opening hurries up
    const [edge, sides] = groundAt(view.y);
    view.edge = edge; view.sides = sides; view.rises = null;
    view.wave = wave(edge, sides, view.time, view);
    if (!html.classList.contains('on') && (view.opened > silent || past > 0.02)) html.classList.add('on');

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    ground.draw(view);
    const now = scenes.filter((s) => view.y >= s.from && view.y <= s.to);
    here.forEach((s) => { if (!now.includes(s)) s.leave?.(); });
    here = now;
    /* while the page is scrolled one picture follows the other, so that stage.js can tell whether this computer keeps up */
    const waves = sides[0] !== sides[1] && edge > 0 && edge < view.height && !view.calm;      // at 6 pixels a second, so 45 pictures are enough for them
    const stands = [performance.now() - scrolled < 150 ? 0 : waves ? 0.022 : null];
    for (const part of ['under', 'liquid', 'draw']) for (const s of here) if (s[part]) stands.push(s[part](view));
    html.classList.toggle('past', past >= 1);
    if (past >= 1) html.classList.remove('opens');
    html.classList.toggle('dark', !!sides[edge < view.h / 2 ? 1 : 0]);      // the middle of the window
    const next = stands.filter((s) => s !== null && s !== undefined);
    if (view.calm && !next.length && stage.sharp()) return stage.draw(0);
    return next.length ? Math.min(...next) : null;
  }

  /* ---- starting, and starting again ------------------------------------- */
  async function build() {
    ground = createGround(stage);
    scenes.forEach((s) => s.drop?.());
    here = [];
    scenes = [];
    /* If one of them fails, all of this does, and the page is plain: laid out for a scene that isn't there, its section would stay empty */
    for (const make of makes) {
      for (const s of [make(stage, glide) || []].flat()) {
        if (s.calm || !still.matches) scenes.push(s);
        else s.drop?.();                             // not with reduced motion
      }
    }
    await Promise.all([stage.compiled([ground, ...scenes].flatMap((s) => s.programs || [])), soon]);
  }

  let first = true, silent = 1.35;              // silent: for how many seconds the opening has the screen to itself
  async function begin() {
    const read = shown ? reading() : undefined, y = scrollY;      // while the scenes still know where everything is. With high contrast they don't: there the page is laid out anew already
    shown = false;
    low = null;
    if (chosen.matches) { await soon; alone(); return plain(); }
    const calm = still.matches;
    const near = (px) => scrollY > 0 && scrollY + innerHeight > html.scrollHeight - px, last = near(2);      // last: somebody is at the very end of the page
    const late = first && performance.now() > 1500;              // a slow line: the pictures wouldn't come in time anyway
    const enough = new Promise((r) => setTimeout(r, late ? 0 : 1200));
    await build();
    if (!html.classList.contains('flat')) keepPlace(() => html.classList.toggle('show', !still.matches), Math.abs(scrollY - y) < 2 ? read : undefined);      // somebody can have moved on meanwhile
    measure();
    if (low) return;
    await Promise.race([Promise.all(scenes.map((s) => s.ready)), enough]);
    if (document.hidden) {
      /* opened in a background tab: the opening waits until somebody looks */
      await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
      if (!html.classList.contains('flat')) html.classList.add('js');
    } else if (late || performance.now() > 2000) silent = 0;     // people have waited long enough for the words
    if (gl.isContextLost()) return plain();          // it is on show already, but the scenes have been measured since
    if (still.matches !== calm || chosen.matches) return begin();      // somebody has switched one of them meanwhile
    /* The plain page has been on show already, or somebody is further down, or comes back to a page that the browser has not kept:
       no opening, only the scene */
    const fresh = html.classList.contains('js') && scrollY < 0.02 * view.h && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward';
    if (!fresh || still.matches) view.opened = 99;
    keepPlace(() => {
      html.classList.remove('js', 'flat', 'past');
      html.classList.add('gl');
      html.classList.toggle('show', !still.matches);
      html.classList.toggle('opens', !view.opened);
      if (view.opened) html.classList.add('on');
    });
    shown = true;
    back = 0;
    measure();
    if (low) return;
    if (kept && Math.abs(scrollY - stood) < 0.1 * view.h) {      // only now is it known where its place is. Somebody who has moved on meanwhile isn't brought back
      glide.jump(glide.place(kept));
      for (const s of scenes) s.arrived?.(kept);
    }
    kept = null;
    if (last && near(0.1 * view.h)) glide.jump(html.scrollHeight);      // when the font comes, a line can break in another place, and for that moment the page may be too short to stand there
    /* an address with a # in it: the browser has gone to the place where that part of the page would be without the scenes */
    const goal = first && document.getElementById(location.hash.slice(1));
    if (goal && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
      glide.jump(glide.place(goal));
      /* The list sticks to the window, so Safari, which goes there once more when the page is loaded again, would end up further down each time */
      if (goal.matches('.work__item')) history.replaceState(history.state, '', location.pathname);
    }
    first = false;
    stage.draw(0);
    stage.ask();
  }

  /* the plain page is much shorter than the scenes: when one turns into the other,
     the section that is being read stays, and in it the project or the skill */
  function keepPlace(change, read = reading()) {
    const before = html.classList.contains('show');
    change();
    if (before === html.classList.contains('show')) return;
    kept = read;
    if (!kept) return;
    glide.jump(glide.place(kept.closest('main > section, .foot')));      // on the plain page some of them stick to the window. Seen from here they are all in their own places
    glide.jump(glide.place(kept));
    stood = scrollY;
  }
  /* null at the very top. Where several stick to the window, the last one lies on top of the others: that is the one to be seen */
  function reading() {
    if (kept && Math.abs(scrollY - stood) < 2) return kept;      // nobody has moved since
    const at = scrollY > 0 && sections.findLast((el) => el.getBoundingClientRect().top <= innerHeight * 0.5), away = (el) => Math.abs(glide.place(el) - scrollY);
    return at ? [...at.querySelectorAll('.work__item, .skill')].reduce((a, b) => (away(b) <= (a ? away(a) + 1 : Infinity) ? b : a), null) || at : null;      // 1: a browser rounds the place of the page
  }

  stage.onSize = () => { if (shown) measure(); };
  stage.onWeak = plain;
  stage.onLost = plain;
  stage.onBack = () => begin().catch(failed);
  glide.wake = ((own) => () => (shown ? stage.ask() : own()))(glide.wake);
  glide.place = ((own) => (el) => {
    for (const s of shown ? scenes : []) { const y = s.place?.(el); if (y !== undefined && y !== null) return y; }
    return own(el);
  })(glide.place);
  glide.arrived = (el) => { if (shown) for (const s of scenes) s.arrived?.(el); };
  font.then(() => {
    scenes.forEach((s) => s.font?.());               // also in a tab that nobody has looked at yet: there they have been measured, but not shown
    if (shown) measure(); else if (html.classList.contains('flat')) alone();
  });
  new ResizeObserver(resized).observe(document.body);
  /* The window as well: this comes before the next picture, while view.y still is the old place. A shorter
     page has already moved the scroll position up to its own end */
  addEventListener('resize', resized);
  addEventListener('scroll', () => {
    if (!shown) return;
    scrolled = performance.now();
    if (view.opened < 4 && scrollY > view.h) view.opened = 99;
    stage.ask();
  }, { passive: true });
  still.addEventListener('change', () => { view.opened = 99; if (shown) begin().catch(failed); });
  chosen.addEventListener('change', () => { view.opened = 99; if (shown || !chosen.matches) begin().catch(failed); });

  try { await begin(); } catch (e) { plain(); throw e; }
  return stage;
}
