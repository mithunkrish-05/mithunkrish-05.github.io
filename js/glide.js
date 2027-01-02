/* ============================================================================
   glide.js — getting from one place of the page to another.

   With a mouse the page glides, and never by more than the wheel asked for. A link
   to another section glides there too, unless it is far away: then a curtain closes
   for a moment, and it opens at the new place. Nothing rushes past that way. With
   reduced motion the page simply is there.

   When the wheel stops, a scene can send the page on to where its things are in place:
   rested() tells it when, and ride() goes there without a halt in between.
   ========================================================================= */

const SOFT = 'cubic-bezier(0.62,0.02,0.16,1)';

export function initGlide() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const curtain = document.getElementById('curtain');
  const rest = (el) => parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  /* Is it a finger that moves the page? The stylesheet lays the skills out for one or for a wheel. That is decided once,
     or a laptop that somebody folds into a tablet would have another skill in front */
  const finger = matchMedia('(pointer: coarse)').matches;
  document.documentElement.classList.toggle('finger', finger);
  let pace = 0, rides = false;                       // how fast the page glides, in pixels a millisecond, and whether that is a ride

  /* An easing for `time` seconds that begins as fast as the page glides now, and is soft from there on */
  function flow(time) {
    const { animate } = glide.lenis, now = pace;
    let start = null;
    return (t) => {
      start ??= Math.min(3, Math.max(0, (now * 1000 * time) / (animate.to - animate.from || 1)));      // more than 3, and it would go too far and come back
      return start * t * (1 - t) ** 2 + t * t * (3 - 2 * t);
    };
  }

  /* Where the window stands is scrollY, but not when somebody has zoomed in on an iPhone. There scrollY is the top of what is
     seen. The window itself, with everything that is fixed to it, is larger and stays where it is, until what is seen gets to
     its edge (WebKit's source: LocalDOMWindow::scrollY, LocalFrameView::rectForFixedPositionLayout). At its left edge, and up to
     45 pixels below its top, offsetTop is 0 all the same (WebPage::updateVisibleContentRects). Then the window is where it
     was before: stood */
  let stood = 0;
  function stands() {
    const { scale, offsetTop, height } = visualViewport, y = scrollY - (scale > 1.01 ? offsetTop : 0), by = y - stood;
    const unsure = scale > 1.01 && !offsetTop && by > 0 && by < 45.5 && document.documentElement.clientHeight - height > 46;
    if (!unsure) stood = y;
    return stood;
  }

  const glide = {
    lenis: null,
    /* where the window stands on the page */
    y: CSS.supports('-webkit-touch-callout', 'none') && window.visualViewport ? stands : () => scrollY,
    /* where the page has to stand to show `el`. The home page's scene knows better: its
       sections stay on the screen for a while, and it puts its own answer here */
    place: (el) => el.getBoundingClientRect().top + scrollY - rest(el),
    to,
    jump(y) {
      if (!glide.lenis) { scrollTo({ top: y, behavior: 'instant' }); return; }
      glide.lenis.resize();                          // the page may have become longer in this very moment
      glide.lenis.scrollTo(y, { immediate: true, force: true });
    },
    /* the curtain has closed, and the page has been brought to `el`, or it stood there already. show.js tells the scenes of it */
    arrived: () => {},
    /* Calls f when the wheel has stopped, while the page still glides. It gets the way the wheel turned, 1 for
       down and -1 for up, and two heights: where the page was, or was going, before that, and where it is going
       now. A finger, or somebody who drags the scrollbar, is left alone */
    rested(f, signal) {
      const { lenis } = glide, goal = () => (lenis ? lenis.targetScroll : scrollY);      // a wheel can also turn where a finger moves the page: a mouse at a tablet
      const first = { capture: true, passive: true, signal };      // before the wheel reaches Lenis, and it goes to a new place
      let way = 0, from = null, rest = 0;
      const forget = () => { clearTimeout(rest); from = null; };
      addEventListener('wheel', (e) => {
        if (!e.deltaY || e.ctrlKey) return;
        const was = from ?? goal();
        forget();
        way = Math.sign(e.deltaY);
        from = was;
        rest = setTimeout(() => { from = null; if (!signal.aborted) f(way, was, goal()); }, 180);
      }, first);
      addEventListener('pointerdown', forget, first);
      addEventListener('keydown', forget, first);
    },
    /* How much of a step can be a slip of the hand, and leads nowhere: a part of it, but less than one notch of a
       wheel. That is 100 pixels in Chrome and about 55 in Firefox, however high the window is, and fewer on a page
       that somebody has zoomed in */
    slip: (part, step) => Math.min(part, 40 / step),
    /* takes a page that still glides on to y instead, without a halt and without a jolt */
    ride(y) {
      if (!glide.lenis) { scrollTo({ top: y, behavior: 'smooth' }); return; }
      const { lenis } = glide, time = Math.min(1.4, 0.55 + (0.85 * Math.abs(y - lenis.animatedScroll)) / innerHeight);
      rides = true;
      lenis.scrollTo(y, { duration: time, easing: flow(time), programmatic: false });      // not programmatic: so the next turn of the wheel counts from y
    },
    /* one frame of the glide: true while the page moves */
    step: () => false,
    /* starts the frames, when something wants to move */
    wake: () => {},
  };

  if (window.Lenis && !calm.matches && !finger) {      // a finger already moves the page itself
    const quick = (t) => 1 - (1 - t) ** 3;           // what the wheel does: at once, and then slower and slower
    const lenis = glide.lenis = new window.Lenis({ duration: 0.95, easing: quick, smoothWheel: true, syncTouch: false });
    addEventListener('wheel', () => { lenis.options.easing = rides ? flow(0.95) : quick; }, { capture: true, passive: true });      // on a ride that would be a leap
    calm.addEventListener('change', () => { lenis.options.smoothWheel = !calm.matches; });
    let raf = 0, last = 0;
    const own = (t) => { raf = 0; if (glide.step(t)) glide.wake(); };
    glide.wake = () => { if (!raf) raf = requestAnimationFrame(own); };
    glide.step = (t) => {
      const was = lenis.animatedScroll;
      lenis.raf(t);
      const moves = lenis.isScrolling === 'smooth';
      pace = moves && t > last ? (lenis.animatedScroll - was) / (t - last) : 0;
      last = t;
      rides &&= moves;
      return moves;
    };
    /* It rests in between, and counts from its last turn: so that starts from nothing again */
    const go = lenis.scrollTo.bind(lenis);
    lenis.scrollTo = (...a) => { if (lenis.isScrolling !== 'smooth') lenis.time = 0; go(...a); glide.wake(); };
  }

  /* A window that gets the focus back gives it to the same link once more. Nobody has moved then,
     so nothing that follows the keyboard may hear of it */
  let left = null;
  addEventListener('blur', (e) => { if (e.target === window) left = document.activeElement; });
  addEventListener('focusin', (e) => { if (e.target === left) e.stopImmediatePropagation(); left = null; }, true);

  /* The height where the page will stand for it, an element or a height. That is never below the end of the page */
  const aim = (where) => Math.max(0, Math.min(typeof where === 'number' ? where : glide.place(where), document.documentElement.scrollHeight - innerHeight));

  /* `to` is an element or a height. link: somebody has chosen it, and then it also counts when the curtain is closing for
     another place. Resolves on arrival */
  function to(where, { time = 1.1, far = 2.2, link = false } = {}) {
    const y = aim(where), way = Math.abs(y - scrollY), el = typeof where === 'number' ? null : where;
    if (link && wish) return through(y, el);
    if (way < 1) { if (el) glide.arrived(el); return Promise.resolve(); }
    if (calm.matches) { glide.jump(y); return Promise.resolve(); }
    if (way > far * innerHeight && curtain) return through(y, el);
    if (glide.lenis) return new Promise((r) => { glide.lenis.scrollTo(y, { duration: time, easing: (t) => 1 - (1 - t) ** 4, onComplete: r }); setTimeout(r, time * 1000 + 300); });
    scrollTo({ top: y, behavior: 'smooth' });
    return new Promise((r) => setTimeout(r, 700));
  }

  /* The curtain has the colour of the place it opens at. wish: where that is. Until it has closed, somebody can think better of
     it and choose another place, and it keeps its colour. If they do that later, it closes once more. Or they go back with the
     browser: then the page is where it belongs already, and there is no wish */
  let closing = null, wish = null;

  /* Where the browser moves the page itself, a glide that is still on its way gives up. It would undo that */
  const giveWay = () => { if (glide.lenis?.isScrolling === 'smooth') { glide.lenis.stop(); glide.lenis.start(); } };
  addEventListener('popstate', () => { wish = null; giveWay(); }, { capture: true });
  addEventListener('keydown', (e) => {
    const ends = ['End', 'Home'].includes(e.key), turns = e.key === ' ' ? !e.target.closest?.('button') : ends || ['PageDown', 'PageUp'].includes(e.key);      // the space bar presses a button
    const other = e.altKey || e.metaKey || (e.shiftKey && e.key !== ' ') || (e.ctrlKey && !ends);      // with these the browser does something else, and hardly ever moves the page
    if (turns && !other && !e.defaultPrevented) giveWay();
  });
  /* The links of Contact have no scene that brings them into place. So the browser does it, often while the page is still on
     its way to the last skill. A page that is on its way to Contact goes on */
  addEventListener('focusin', (e) => {
    const contact = e.target.matches('.contact a:focus-visible') && e.target.closest('.contact');
    if (!contact || (wish ? wish[1] === contact : Math.abs(glide.lenis?.animate.to - aim(contact)) < 1)) return;
    wish = null;
    giveWay();
  });

  async function draw() {
    while (wish) {
      curtain.style.background = wish[1] ? getComputedStyle(wish[1]).getPropertyValue('--ground') : '';
      await curtain.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 380, easing: SOFT, fill: 'forwards' }).finished.catch(() => {});
      if (wish) {
        const [y, el] = wish;
        wish = null;
        glide.jump(el ? glide.place(el) : y);        // asked again: for a finger, skills.js can have made the page longer or shorter meanwhile
        if (el) glide.arrived(el);
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));      // the scene draws the new place first
      await new Promise((r) => setTimeout(r, 60));
      const up = curtain.animate([{ transform: 'scaleY(1)', transformOrigin: 'top' }, { transform: 'scaleY(0)', transformOrigin: 'top' }], { duration: 460, easing: SOFT, fill: 'forwards' });
      await up.finished.catch(() => {});
      curtain.getAnimations().forEach((a) => a.cancel());
      curtain.style.background = '';
    }
    closing = null;
  }
  function through(y, el) {
    wish = [y, el];
    return closing ||= draw();
  }
  return glide;
}
