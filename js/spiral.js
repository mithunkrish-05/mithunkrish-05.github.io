/* ============================================================================
   spiral.js — the column of cards and the giant name, wherever they appear.

   The opening   the column stands in the gap of the name and turns slowly. Its far
                 half is drawn first, then the letters, then its near half.
   The work      the first screen of scrolling makes it grow, lean and move aside,
                 while the name drops out of the screen. From there on every step
                 brings the next project to the front. The list at the left follows
                 the same number, so the two can't drift apart: it is open where that
                 project belongs, and the corner says what kind of work it is.
   The ending    the name comes back, very pale, behind the ways to get in touch.
                 The night rises over it, and the column takes its place again.
   ========================================================================= */

import { createColumn } from './column.js';
import { createList, createTree } from './lists.js';
import { createName } from './name.js';
import { CAPITALS, FONT } from './type.js';

const DEG = Math.PI / 180;
const ROUND = 2 * Math.PI;
const SPEED = 3 * DEG;                // how fast it turns by itself, in radians a second
const FRONT = -0.05;                  // the angle at which the project in front faces the reader

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const out = (x, n = 3) => 1 - (1 - clamp(x)) ** n;
const mix = (a, b, t) => a + (b - a) * t;

/* the scrolling goes from project to project evenly, the column lingers at each of them */
const linger = (x) => { const k = Math.floor(x); return k + (x - k) - (0.55 * Math.sin(ROUND * (x - k))) / ROUND; };

export function createSpiral(stage, glide) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [hero, work, contact, foot] = ['.hero', '.work', '.contact', '.foot'].map((s) => document.querySelector(s));
  const text = hero.querySelector('.hero__text'), intro = hero.querySelector('.hero__intro'), panel = hero.querySelector('.places');
  const names = work && work.querySelector('.work__list'), ways = contact && contact.querySelector('.contact__list'), last = foot.querySelector('.foot__text');
  const items = [...document.querySelectorAll('.work__item')], links = items.map((li) => li.querySelector('a'));

  /* a project without a picture has a place in the list, and none in the column */
  const cards = links.flatMap((a, item) => {
    const img = a.querySelector('img');
    return img ? [{ item, label: a.dataset.label || '', src: img.currentSrc || img.src, shape: parseFloat(getComputedStyle(items[item]).getPropertyValue('--ar')) || 1.5 }] : [];
  });
  const name = createName(stage, hero.querySelector('.name'), [...document.querySelectorAll('.name')]);
  const column = cards.length ? createColumn(stage, cards) : null;
  const list = names && createTree(names, items), lines = createList(ways ? [...ways.children] : []);
  /* On a phone the list is a wheel, which has no room for the companies and societies: there the one that is being read stands in
     the corner. The keyboard and a screen reader find all of them in the list itself, where the stylesheet hides them only from sight */
  const corner = Object.assign(document.createElement('li'), { className: 'work__now', ariaHidden: 'true' });
  names?.append(corner);

  /* how far the cards have travelled when project n is in front. After the last one the
     first one comes again */
  function stop(n) {
    const round = Math.floor(n / items.length), i = n - round * items.length, own = cards.findIndex((c) => c.item === i);
    if (own >= 0) return column.place(own + round * cards.length);
    const next = cards.filter((c) => c.item < i).length + round * cards.length;
    return (column.place(next - 1) + column.place(next)) / 2;
  }
  const at = (n) => { const k = Math.floor(n); return mix(stop(k), stop(k + 1), n - k); };

  /* ---- where the column stands ------------------------------------------ */
  let lay = null, still, large;       // the name's layout, and the column beside it and in the work
  let crossed = false;                // the column stands behind the intro, and dissolves there
  /* how far the cards have travelled by themselves, at the top of the page and at its end.
     Standing still, the lowest card has to leave the last letter of the first word free */
  let gone = calm ? 0.26 : 0, later = 0;

  function poses(view) {
    const { width: w, height: H, h, dpr, narrow } = view, up = (y) => 0.5 - y / h, { tall } = lay;
    const radius = Math.min(0.2386, ((tall ? 0.22 : 0.145) * w) / h), roll = 3.9 * DEG, y = 0.0536;
    /* the axis leans, so it is aimed at the gap at the height of the letters. On a phone the
       name has two lines, and the column stands to the right of the first */
    const x = ((tall ? 0.765 * w : lay.gap) - w / 2) / h - Math.tan(roll) * (y - up(lay.base[0] - lay.size * CAPITALS * 0.5));

    /* the intro has the room left of the column. Where that is too little, on
       a phone, the column dissolves into the paper just below the intro. */
    const room = w / 2 + (x + (y - 0.5) * Math.tan(roll) - 1.13 * radius) * h;
    style(text, '--room', `${Math.round(room)}px`);
    const page = text.getBoundingClientRect(), box = intro.getBoundingClientRect(), foot = box.bottom - page.top;
    const high = (y) => (H - y) * dpr, never = [-9 * H, -8 * H], clear = [9 * H * dpr, 10 * H * dpr];
    crossed = tall || box.right - page.left > room;
    still = column.endAt(
      { x, y, radius, pitch: 22.1 * DEG, roll, top: 0.62, mist: [...(crossed ? [high(foot + 0.14 * h), high(foot - 0.01 * h)] : clear), ...never] },
      up(lay.base[0] - lay.size * CAPITALS * 0.3),
    );

    /* In the work it is as large as the window lets it be, beside the list. On a phone the
       navigation lies above it and the list below, and there it goes into the mist. In an upright
       window it leans over the upper left corner: there it goes into the mist below the header, and
       the names stand in the lower half (the stylesheet says the same) */
    const upright = matchMedia('(min-width: 60rem) and (max-aspect-ratio: 20/17)').matches;
    large = {
      x: ((narrow ? 0.02 : 0.0574) * w) / h, y: narrow ? 0.085 : 0.006, radius: narrow ? Math.min(0.34, (0.56 * w) / h) : Math.min(0.4026, (0.27 * w) / h),
      pitch: 13.1 * DEG, roll: (narrow ? 13 : 19) * DEG, bottom: -1.15, top: 1.15,
      mist: narrow ? [high(0.26 * h), high(0.15 * h), high(0.76 * h), high(0.62 * h)] : [...(upright ? [high(0.2 * h), high(0.09 * h)] : clear), ...never],
    };
    /* the names have the room left of it, at a quarter of the height, where most of them stand. In an upright window they begin in the middle */
    const free = w / 2 + (large.x + (large.y - (upright ? 0 : 0.25)) * Math.tan(large.roll) - 1.2 * large.radius) * h;
    if (names) style(names, '--room', `${Math.round(free - page.left - 0.024 * w)}px`);
  }

  /* Which copy of the first project comes to the front: the nearest one, up or down. And how far
     round: less than one turn, always the same way */
  let copy = 0, rounds = 0;
  function choose() {
    const from = still.along + gone;
    copy = Math.round((from + 1 - at(0)) / column.loop) * column.loop;
    rounds = Math.ceil((from + still.turn - at(0) - copy - FRONT - 0.6) / ROUND) * ROUND;
  }

  /* t: from the opening, 0, to the work, 1. active: the number of the project in front */
  function pose(t, active) {
    const from = still.along + gone;
    if (t <= 0) return { ...still, along: from };
    const to = at(active) + copy, s = t >= 1 ? { ...large } : Object.fromEntries(['x', 'y', 'radius', 'pitch', 'roll', 'bottom', 'top'].map((key) => [key, mix(still[key], large[key], t)]));
    s.along = mix(from, to, t);
    s.turn = mix(from + still.turn, to + FRONT + rounds, t) - s.along;
    s.mist = large.mist.map((v, i) => mix(still.mist[i], v, crossed ? smooth((t - 0.35) / 0.5) : t));      // not before the intro is gone
    return s;
  }

  /* ---- the words of the page -------------------------------------------- */
  const kept = new Map();
  function style(el, prop, value) {
    const own = kept.get(el) || {};
    if (own[prop] === value) return;
    kept.set(el, { ...own, [prop]: value });
    if (value === null) el.style.removeProperty(prop); else el.style.setProperty(prop, value);
  }
  /* it fades with the scrolling, and not in its own time. Hardly seen, it can't be clicked either.
     Whole again, the stylesheet decides */
  function fade(el, seen, lift = 0) {
    if (!el) return;
    style(el, 'transition', seen < 1 ? 'none' : null);
    style(el, 'opacity', seen < 1 ? seen.toFixed(3) : null);
    style(el, 'translate', lift ? `0 ${lift.toFixed(1)}px` : null);
    style(el, 'pointer-events', seen < 0.5 ? 'none' : null);
  }

  /* ---- what the layout says --------------------------------------------- */
  let view = null, place = null, shown = null;      // shown: the pose in the last picture, for finding the card under the pointer
  function sizes(now) {
    view = now;
    const { h } = view;
    name.write();
    if (column) { poses(view); column.label(FONT); }
    const box = (el) => { const r = el ? el.getBoundingClientRect() : { top: Infinity, height: 0 }; return [r.top + scrollY, r.height]; };
    const [top, high] = work ? box(work) : [h, 0], [from, long] = box(contact);
    place = { work: view.start + h, end: top + high, step: work ? parseFloat(getComputedStyle(work).getPropertyValue('--step')) * h : 1, contact: from, pinned: Math.max(1, long - box(ways)[1]), foot: box(foot)[0] };
    if (items.length) {
      if (!calm) settled();
      place.open = 0.92 * parseFloat(getComputedStyle(names).fontSize);
      place.rows = items.map((li) => li.offsetTop);
      list.measure();
      place.over = view.narrow ? 0 : Math.max(0, names.children[0].offsetTop + list.tall() + place.open + 0.03 * h - h);      // more names than the window has room for
      names.classList.toggle('long', place.over > 0);
    }
  }
  /* In front a name is bolder, and so wider. One that needs another line there gets it from the start, or the names below
     would jump as it comes and goes. The 0.05em are for Chrome: for where to break after a hyphen, it still counts the
     kerning with the letter that goes to the next line. In ems, because somebody can make only the text larger, and the page
     doesn't hear of that */
  function settled() {
    const words = links.map((a) => a.querySelector('.work__t')), line = document.createRange();
    style(words[0], 'max-width', '1em');
    const em = parseFloat(getComputedStyle(words[0]).maxWidth);      // not the font size: where somebody has set a smallest one, Chrome says that, and an em is less
    const high = (near) => { links.forEach((a) => a.style.setProperty('--near', near)); return words.map((t) => t.offsetHeight); };
    words.forEach((t) => style(t, 'max-width', null));
    const rest = high(0), front = high(1), wide = words.map((t) => { line.selectNodeContents(t); return Math.ceil(line.getBoundingClientRect().width); });
    links.forEach((a) => a.style.removeProperty('--near'));
    words.forEach((t, i) => { if (front[i] > rest[i]) style(t, 'max-width', `${(wide[i] / em + 0.05).toFixed(3)}em`); });
  }
  /* on a phone the list is a wheel: the name in front stays where it is, and the others pass */
  function shift(n) {
    if (!view.narrow) return -place.over * clamp(n / Math.max(1, items.length - 1));
    const k = Math.floor(n), rows = place.rows;
    return rows[0] - mix(rows[k], rows[Math.min(k + 1, rows.length - 1)], n - k);
  }
  /* which project a line of the list stands for. A company or society stands for its first one */
  function row(node) {
    const i = items.findIndex((li) => li.contains(node));
    if (i >= 0) return i;
    const line = (node.closest ? node : node.parentElement).closest('.work__place');
    return line ? items.indexOf(line.nextElementSibling) : -1;
  }
  /* Whose work is being read? js/bar.js writes the kind into its corner */
  let said = null;
  function tell(g) {
    if (said === g) return;
    said = g;
    document.dispatchEvent(new CustomEvent('kind', { detail: g.el.dataset.kind }));
    const a = g.el.querySelector('a').cloneNode(true);
    a.tabIndex = -1;
    if (g.role) a.append(g.role.cloneNode(true));
    corner.replaceChildren(a);
    names.querySelectorAll('.work__place').forEach((el) => el.classList.toggle('read', el === g.el));
  }

  /* ---- the opening and the work ----------------------------------------- */
  let chosen = false;
  const opening = {
    calm: true, programs: [...name.programs, ...(column ? column.programs : [])], from: 0, to: 0,
    ready: column ? column.ready(4) : null,
    fit(now) { lay = name.fit(now.width, now.h); if (column) poses(now); },      // it also says how wide the intro may be
    measure(now) { sizes(now); opening.to = now.calm ? now.h : place.end; },
    draw() {
      const { step, h, y } = view, o = view.opened, t = view.calm ? 0 : clamp((y - view.start) / h), grown = smooth((t - 0.06) / 0.86);
      const active = linger(Math.max(0, (y - place.work) / place.step)), night = view.sides[0] ? 1 : view.sides[1] ? clamp((h - view.edge) / h) : 0;
      const next = (y + h - place.end) / h;          // how far the section after the work has come up. Below 0 the list still stands

      /* the experience lifts and goes first, then the intro makes way for the list */
      const lift = clamp(t / 0.2);
      if (!view.calm) {
        fade(panel, 1 - smooth(lift), -0.09 * h * lift);
        fade(intro, 1 - smooth((t - (crossed ? 0.08 : 0.34)) / 0.18));
        fade(names, Math.min(smooth((t - 0.5) / 0.25), 1 - smooth(Math.max(night / 0.42, 1 + next / 0.15))));
        if (items.length) {
          const n = Math.min(items.length - 1, active);
          list.set(n, place.open, shift(n), view.narrow);
          tell(list.at(n));
        }
      }

      if (night === 1) { shown = null; return null; }          // all dark: nothing of it can be seen any more

      /* the name comes up in the opening, and drops out as the column grows. Without projects the next words come sooner */
      const dropped = Math.max(1 - out((o - 0.35) / 1.25, 5), (work ? clamp((t - 0.08) / 0.42) : clamp(t / 0.2)) ** 1.8);
      let moved = false;
      const letters = () => { moved = name.draw(view, dropped, [...view.ink, 1], [...view.paper, 1]); };
      if (!column) { letters(); return moved || o < 1.7 ? 0 : null; }

      if (!view.calm) gone += step * SPEED * (1 - smooth(t / 0.12));
      if (t <= 0 || !chosen) { choose(); chosen = true; }
      shown = pose(grown, active);
      if (o < 2.4) shown.turn -= 1.5 * (1 - out(o / 2.4, 4));
      /* where no night rises over the work, it leaves with the page */
      if (!night) shown.y += Math.max(0, y + h - place.end) / h;
      const busy = column.arrange(shown, step, o > 2.6 ? null : (u) => {
        const p = clamp((o - 0.85 * clamp(u)) / 1.5), e = out(p, 3);
        return { open: smooth(p * 1.25), lift: e, wide: 0.34 + 0.66 * e, turn: -1.2 * (1 - out(p, 4)), low: -0.02 + (u - 0.5) * 0.3 };
      });
      const look = { focus: grown, seen: night || view.calm ? 1 : 1 - smooth(next / 0.35) };      // with no night to cover it, it goes before the next words come
      column.far(view, shown, look);
      letters();
      column.near(view, shown, look);
      if (look.seen < 0.5) shown = null;             // not to be clicked any more

      if (view.calm) return busy ? 0 : null;
      return busy || moved || o < 4 ? 0 : t < 0.12 ? 0.022 : null;
    },
    place(el) {
      if (calm) return null;                         // the plain page below knows where its cards are
      const i = items.findIndex((li) => li === el || li.contains(el));
      return i >= 0 ? place.work + i * place.step : null;
    },
    drop() {
      if (said) document.dispatchEvent(new CustomEvent('kind', { detail: work.dataset.at }));      // the plain page shows all of it at once
      ears.abort();
      column?.free();
      name.free();
      list?.clear(); lines.clear();
      corner.remove();
      kept.forEach((own, el) => Object.keys(own).forEach((prop) => el.style.removeProperty(prop)));
      document.body.style.cursor = '';
    },
  };

  /* ---- the ending ------------------------------------------------------- */
  const ending = {
    from: Infinity, to: Infinity,
    measure({ h }) { ending.from = Math.max(0.2 * h, Math.min(place.contact, place.foot) - h); },      // with nothing in between, not before the name of the opening has gone
    leave() { style(last, 'opacity', null); style(last, 'pointer-events', null); },
    draw() {
      const { y, h, step } = view, dark = clamp((y + h - place.foot + 1) / h);      // the page ends at a whole pixel, and the foot may begin at a part of one
      if (ways) lines.set(clamp((y - place.contact) / place.pinned) * (ways.children.length - 1));
      const said = smooth((dark - 0.82) / 0.16);
      style(last, 'opacity', said.toFixed(3));
      style(last, 'pointer-events', said > 0.5 ? 'auto' : null);
      const pale = contact ? smooth((y - place.contact + 0.6 * h) / (0.5 * h)) : 1;
      const letters = () => name.draw(view, 0, [...view.ink, 0.075 * pale], [...view.paper, dark ? 1 : 0]);      // the white one belongs to the foot, and not to another dark section that is just leaving
      if (!column || !dark) { letters(); shown = null; return null; }
      /* the column comes in from the right, at first as pale as a memory */
      later += step * SPEED;
      shown = { ...still, x: still.x + ((lay.tall ? 0.3 : 0.9) * (1 - dark) ** 1.35 * view.width) / h, along: still.along + later };
      const busy = column.arrange(shown, step, null), seen = smooth((dark - 0.08) / 0.8), look = { seen, both: 1, soft: 3 * (1 - seen) };
      column.far(view, shown, look);
      letters();
      column.near(view, shown, look);
      return busy ? 0 : 0.022;
    },
  };

  /* ---- hands on --------------------------------------------------------- */
  const ears = new AbortController(), on = (el, type, fn) => el.addEventListener(type, fn, { signal: ears.signal, passive: type !== 'keydown' });
  const to = (n) => glide.to(n < 0 ? 0 : place.work + n * place.step, { time: 1 + 0.12 * Math.abs(n - now()), far: 9 });
  const now = () => (place ? (scrollY - place.work) / place.step : -1);

  /* the cards are only painted, so for a place that has no link the column is asked */
  function under(e) {
    if (!column || !shown || !(e.target instanceof Element) || e.target.closest('a, button') || !e.target.closest('.hero, .work, .foot')) return null;
    const card = column.hit(e.clientX, e.clientY, view, shown);
    return card === null ? null : cards[card].item;
  }
  /* a link of the hero is still there when the work has covered it */
  on(hero, 'focusin', (e) => { if (e.target.matches('a:focus-visible') && scrollY > 0.1 * innerHeight) glide.to(0); });
  if (!calm) {
    const press = (e) => {
      const i = String(getSelection()) ? null : under(e);
      if (i === null) return;
      /* the project in front opens, any other one comes to the front */
      if (Math.abs(now() - i) < 0.3) links[i].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
      else if (scrollY > place.end) glide.to(items[i]);
      else to(i);
    };
    /* A card is only painted. An iPhone says nothing of a tap on a place where only the page listens, so for a finger the sections do */
    if (column) for (const el of document.documentElement.classList.contains('finger') ? [hero, work, foot] : [document]) on(el, 'click', press);
    let point = null, mouse = null, rest = 0;
    const hand = (e) => { document.body.style.cursor = under(e) === null ? '' : 'pointer'; };
    on(document, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (!point) requestAnimationFrame(() => { hand(point); point = null; });
      point = mouse = e;
    });
    /* the wheel moves the cards and not the mouse. So once the page stands, what lies under it now counts */
    on(window, 'scroll', () => {
      clearTimeout(rest);
      if (mouse) rest = setTimeout(() => {
        const { clientX, clientY } = mouse;
        if (!ears.signal.aborted) hand({ clientX, clientY, target: document.elementFromPoint(clientX, clientY) });
      }, 120);
    });

    /* the keyboard: what it reaches comes to the front, and up and down go from project to project */
    if (names) on(names, 'focusin', (e) => {
      const i = row(e.target);
      if (i >= 0 && e.target.matches(':focus-visible') && Math.abs(now() - i) > 0.02) to(i);
    });
    on(foot, 'focusin', (e) => { if (e.target.matches('a:focus-visible')) glide.to(foot); });
    /* and so does what a search in the page has found */
    on(document, 'selectionchange', () => {
      const s = getSelection(), i = s.isCollapsed || !names?.contains(s.anchorNode) ? -1 : row(s.anchorNode);
      if (i >= 0 && Math.abs(now() - i) > 0.5 && !names.matches(':active')) to(i);
    });
    on(window, 'keydown', (e) => {
      const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!way || !items.length || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const n = way > 0 ? Math.max(0, Math.floor(now() + 0.02) + 1) : Math.max(-1, Math.ceil(now() - 0.02) - 1);
      if (n >= items.length || (way < 0 && scrollY <= 0) || now() > items.length - 0.98) return;
      e.preventDefault();
      to(n);
    });

    /* the wheel has stopped between two projects: on to the next one. From the opening it is on to the first, or back */
    if (items.length) glide.rested((way, from, to) => {
      const t = (to - view.start) / view.h, n = (to - place.work) / place.step, first = glide.slip(0.05, view.h), slip = glide.slip(0.12, place.step);
      if (t < 1) { if (t > 0 && (way > 0 ? t > first : t < 1 - first)) glide.ride(way > 0 ? place.work : view.start); return; }
      if (n < items.length - 1) glide.ride(place.work + (way > 0 ? Math.ceil(n - slip) : Math.floor(n + slip)) * place.step);
    }, ears.signal);
  }
  return calm ? [opening] : [opening, ending];
}
