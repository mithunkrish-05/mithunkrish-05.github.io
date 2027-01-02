/* ============================================================================
   bar.js — the header: which section is being read, and getting to another one.

   <html data-at> says where the reader is. The stylesheet takes the rest from
   there; only the label under the name is set here, because it rolls.
   ========================================================================= */

export function initBar(glide) {
  const html = document.documentElement;
  const label = document.querySelector('.home .bar__at');
  const links = [...document.querySelectorAll('.bar__nav a')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 59.99rem)');
  if (!label) return;

  /* a section without an id, such as the statement, belongs to the one before it. Right after the hero it counts */
  const places = [...document.querySelectorAll('main > section[id], .hero + .state')].map((el) => ({ el, key: el.classList[0], says: el.dataset.at || '' }));
  const foot = document.querySelector('.foot');
  let now = '';

  function say(words) {
    const old = label.querySelector('i:last-child');
    if (old && old.textContent === words) return;
    const line = document.createElement('i');
    line.textContent = words;
    if (!old || calm.matches || !words || !old.textContent) { label.replaceChildren(line); return; }
    label.replaceChildren(old, line);
    const roll = { duration: 420, easing: 'cubic-bezier(.6, 0, .2, 1)', fill: 'forwards' };
    old.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], roll);
    line.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], roll).onfinish = () => {
      if (line === label.lastElementChild) { label.replaceChildren(line); line.getAnimations().forEach((a) => a.cancel()); }
    };
  }

  /* A section takes over when its top comes up to the middle of the window. The scenes turn the statement
     into the ground of the next section, so behind it there is no edge to see: there the first words count,
     as soon as they come in. On a phone the menu comes back with Contact: not before the sign has left */
  const top = (el) => el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
  const after = (el, name) => html.classList.contains('show') && el.previousElementSibling?.matches(name);
  const line = (el) => innerHeight * (after(el, '.state') ? 0.75 : after(el, '.about') && narrow.matches ? 0.1 : 0.45);
  function look() {
    waiting = false;
    const here = places.findLast(({ el }) => top(el) <= line(el)) || places[0];
    const at = foot && foot.getBoundingClientRect().top < innerHeight * 0.2 ? 'foot' : here.key;
    if (at === now) return;
    now = at;
    html.dataset.at = at;
    links.forEach((a) => { if (a.hash === `#${here.el.id}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (here.says || at === 'state') say(here.says);
  }
  /* js/spiral.js knows which project is being read, and so which kind of work it is */
  document.addEventListener('kind', (e) => {
    const work = places.find(({ key }) => key === 'work');
    if (!work) return;
    work.says = e.detail;
    if (now === 'work') say(work.says);
  });
  let waiting = false;
  const soon = () => { if (!waiting) { waiting = true; requestAnimationFrame(look); } };
  addEventListener('scroll', soon, { passive: true });
  addEventListener('resize', soon, { passive: true });
  look();

  /* links on the page go there the way glide.js decides, and the keyboard goes along */
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
    const to = a && glide && document.getElementById(a.hash.slice(1));
    if (!to || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    const hash = a.hash === '#top' ? '' : a.hash;
    if (hash !== location.hash) history.pushState(null, '', hash || location.pathname);      // before the page moves: what is left behind keeps the place where it stands now
    glide.to(a.hash === '#top' ? 0 : to, { link: true });
    to.setAttribute('tabindex', '-1');
    to.focus({ preventScroll: true });
  });
  /* back and forward between two of them */
  addEventListener('popstate', () => {
    const to = document.getElementById(location.hash.slice(1));
    if (to && glide) requestAnimationFrame(() => glide.jump(glide.place(to)));
  });
}
