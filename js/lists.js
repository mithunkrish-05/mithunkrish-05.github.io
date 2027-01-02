/* ============================================================================
   lists.js — lists that swell around the line that is being read.

   The line in front stands furthest to the right and is the darkest. Its neighbours
   follow half as far, and the space around it opens. The line in front can also be
   somewhere between two of them, so the swelling travels through the list.

   createList   the ways to get in touch
   createTree   the work: every company and society, with its projects below it. Only the
                one that is being read is open, and the others take one line each
   ========================================================================= */

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/* Each of `items` gets two values, which the stylesheet turns into a colour and a place:
   --near, from 0 to 1, and --down, how far the lines above have pushed it */
export function createList(items) {
  const old = items.map(() => '');
  let front = -1;
  return {
    /* active: which line, counted from 0. open: the space it needs below it, in pixels.
       shift: how far the whole list has moved */
    set(active, open = 0, shift = 0) {
      let down = shift;
      items.forEach((el, i) => {
        const near = 2 ** (-((i - active) ** 2)), now = `${near.toFixed(3)} ${down.toFixed(1)}px`;
        if (now !== old[i]) {
          old[i] = now;
          const [n, d] = now.split(' ');
          el.style.setProperty('--near', n);
          el.style.setProperty('--down', d);
        }
        down += open * near * near;
      });
      const now = Math.min(items.length - 1, Math.max(0, Math.round(active)));
      if (now === front) return;
      items[front]?.classList.remove('front');
      items[now].classList.add('front');
      front = now;
    },
    clear() {
      items.forEach((el) => { el.classList.remove('front'); el.style.removeProperty('--near'); el.style.removeProperty('--down'); });
      old.fill('');
      front = -1;
    },
  };
}

/* `list` has a line for every place, .work__place, and after each of them its projects, .work__item, which are also in
   `items`. Every line gets --near and --down as above, and --open: 1 in the place that is being read, 0 in the others.
   What is folded is see-through, and the lines below it move up over it */
export function createTree(list, items) {
  const groups = [];
  for (const el of list.children) {
    if (el.matches('.work__place')) groups.push({ el, role: el.querySelector('.work__role'), own: [], first: 0, last: -1 });
    else if (el.matches('.work__item')) groups.at(-1).own.push(el);
  }
  groups.forEach((g) => { g.first = items.indexOf(g.own[0]); g.last = g.first + g.own.length - 1; });
  const rows = groups.flatMap((g) => [g.el, ...g.own]), high = new Map(), old = new Map();

  function write(el, near, down, open) {
    const now = [near.toFixed(3), `${down.toFixed(1)}px`, open.toFixed(3)], was = old.get(el);
    if (was && now.every((v, i) => v === was[i])) return;
    old.set(el, now);
    ['--near', '--down', '--open'].forEach((name, i) => el.style.setProperty(name, now[i]));
  }
  let front = -1;
  return {
    /* reads how high each line is */
    measure() {
      rows.forEach((el) => high.set(el, el.offsetHeight));
      groups.forEach((g) => { g.room = g.role ? 1.25 * g.role.offsetHeight : 0; });
    },
    /* how high the list is at most, which depends on the place that is open */
    tall: () => groups.reduce((sum, g) => sum + high.get(g.el), 0) + Math.max(...groups.map((g) => g.room + g.own.reduce((sum, el) => sum + high.get(el), 0))),
    /* the place of project number n, as { el, role, first } */
    at: (n) => groups.find((g) => Math.round(n) <= g.last) || groups.at(-1),
    /* active, room and shift as above. all: nothing is folded, for the wheel of a phone, where only the projects are shown */
    set(active, room = 0, shift = 0, all = false) {
      let down = shift;
      for (const g of groups) {
        const away = Math.max(0, g.first - active, active - g.last), open = all ? 1 : smooth(1.15 - 1.3 * away);      // it folds while the next one opens
        const seen = smooth((open - 0.8) / 0.2);      // its words are gone before another line comes to where they were
        write(g.el, 0, down, open);
        if (!all) down += open * g.room;
        g.own.forEach((el, i) => {
          const near = 2 ** (-((g.first + i - active) ** 2));
          write(el, near, down, seen);
          el.style.pointerEvents = seen < 0.5 ? 'none' : '';
          down += room * near * near * open - (1 - open) * high.get(el);
        });
      }
      const now = Math.min(items.length - 1, Math.max(0, Math.round(active)));
      if (now === front) return;
      items[front]?.classList.remove('front');
      items[now].classList.add('front');
      front = now;
    },
    clear() {
      rows.forEach((el) => { el.classList.remove('front'); ['--near', '--down', '--open', 'pointer-events'].forEach((name) => el.style.removeProperty(name)); });
      old.clear();
      front = -1;
    },
  };
}
