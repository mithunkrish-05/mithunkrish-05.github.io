/* ============================================================================
   cad-figure.js: a model on a page. Joins the view (cad-view.js) to what stands
   round it in the HTML. Each of these may be missing: the still picture, the
   hint, the buttons.

     <figure class="cad" data-look="paper">
       <img class="cad__still" src="still.webp" alt="...">
       <p class="cad__hint" aria-hidden="true"></p>
       <div class="cad__bar">
         <button class="cad__go" type="button">Explode</button>
         <button class="cad__reset" type="button">Reset view</button>
         <button class="cad__full" type="button">Full screen</button>
       </div>
     </figure>

     const figure = showModel(host, { parts, look: LOOKS.paper, home: { yaw: -0.6, pitch: 0.3 }, label: '3D model of a gearbox' });
     figure.view          what createView gave. null where the model can't be shown
     figure.wear(LOOKS.studio, () => { host.dataset.look = 'studio'; })      another look, the function when it is there
   ========================================================================= */
import { createView } from './cad-view.js';

const SAY = {
  mouse: 'Drag to turn, scroll to zoom after a click', touch: 'Swipe sideways to turn, pinch to zoom', keys: 'Arrow keys turn, + and - zoom, 0 goes back',
  locked: 'Click the model, then scroll to zoom', leave: 'Move off the model, or press Esc, to scroll the page', tap: 'Tap a part to see its name',
  slow: 'This device is too slow for the 3D model', lost: 'The 3D picture was lost. Reload the page to get it back', off: 'This browser can\'t show the 3D model',
};

export function showModel(host, { look, ...options }) {
  const find = (s) => host.querySelector(s), hint = find('.cad__hint'), go = find('.cad__go'), full = find('.cad__full'), tag = host.appendChild(Object.assign(document.createElement('span'), { className: 'cad__name' })); tag.setAttribute('aria-hidden', 'true');
  const finger = matchMedia('(hover: none)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)'); let view = null, copy = null, first = finger ? SAY.touch : SAY.mouse, trouble = '', slow = false, gone = 0, missing = 0, told = false, finish = null;

  /* the hint shows until the model is used for the first time, and for a moment when somebody needs to know something else. A trouble stays */
  const say = (text, ms) => { if (!hint) return; clearTimeout(gone); text = trouble || text; hint.textContent = text || hint.textContent; hint.classList.toggle('on', !!text); if (ms && !trouble) gone = setTimeout(() => say(first), ms); };
  host.addEventListener('cad:used', () => { first = ''; say(''); }, { once: true }); host.addEventListener('cad:locked', () => say(SAY.locked, 1800));

  /* the model can't be shown: the still picture stands there, the buttons go, and one line says why, also to a screen reader. Without a reason all is well again */
  function cant(why) {
    clearTimeout(missing); if (!why && !trouble) return; trouble = why && (SAY[why] || SAY.off); host.classList.toggle('cad--off', !!why);
    if (hint) { hint.setAttribute('role', 'status'); hint.setAttribute('aria-hidden', String(!why)); } say(first); if (why && document.fullscreenElement === host) document.exitFullscreen().catch(() => {});
  }
  function off(why) { console.warn('[cad]', why); slow ||= why === 'slow'; view?.destroy(); view = null; cant(why); }
  host.addEventListener('cad:failed', (e) => off(e.detail));

  /* the graphics card has dropped the picture. It is back after a few seconds, or not at all */
  let had = null; host.addEventListener('cad:lost', () => { had = host.contains(document.activeElement) && document.activeElement; finish?.(0); missing = setTimeout(() => cant('lost'), 8000); });
  host.addEventListener('cad:restored', () => cant('')); host.addEventListener('cad:ready', () => { if (had && document.activeElement === document.body) had.focus({ preventScroll: true }); had = null; });      // the button that had the focus was hidden meanwhile

  function make(more) {
    if (slow) return off('slow');                       // a machine need not prove it again for every look
    try { view = createView(host, { reduce: calm.matches, ...options, look, ...more }); } catch (e) { return off(e); }
    cant(''); const { canvas } = view; if (go) { go.hidden = !view.moves; go.textContent = 'Explode'; }
    canvas.addEventListener('wheel', () => { if (told || document.fullscreenElement || !host.classList.contains('cad--armed') || view.goal.zoom <= 1) return; told = true; say(SAY.leave, 2600); }, { passive: true });
    canvas.addEventListener('focus', () => { if (canvas.matches(':focus-visible')) say(SAY.keys); }); canvas.addEventListener('blur', () => say(first));
  }
  calm.addEventListener('change', () => { if (view) view.reduce = calm.matches; });

  host.addEventListener('cad:apart', ({ detail: apart }) => { if (go) go.textContent = apart ? 'Assemble' : 'Explode'; if (apart && finger && !told) { told = true; say(SAY.tap, 4000); } }); go?.addEventListener('click', () => view?.explode()); find('.cad__reset')?.addEventListener('click', () => view?.reset());
  if (full) {
    full.hidden = !(host.requestFullscreen && document.fullscreenEnabled);      // an iPhone has no full screen for anything but video, and a frame has none unless its page allows it
    full.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : host.requestFullscreen())?.catch(() => {}));
    document.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement === host ? 'Leave full screen' : 'Full screen'; });
  }

  host.addEventListener('cad:part', ({ detail: d }) => {
    tag.classList.toggle('on', !!d); if (!d) { tag.style.left = ''; return; } const b = host.getBoundingClientRect(), n = d.part.at.length; tag.textContent = d.part.name + (n > 1 ? ` ×${n}` : '');
    tag.style.left = d.x - b.left + 'px'; tag.style.top = d.y - b.top + 'px'; tag.classList.toggle('left', d.x + tag.offsetWidth + 30 > innerWidth);
  });

  /* Another look needs another view, which takes about a second. Until then a copy of the old picture stands on top, and then fades away over the new one. Direction, zoom and exploded state go over, and buttons that were there stay */
  function wear(next, there) {
    look = next; const old = view, was = old && { ...old.goal, t: old.apart ? 1 : 0, turned: old.turned }; tag.classList.remove('on'); host.classList.toggle('cad--change', host.matches('.cad--ready, .cad--change'));
    if (host.classList.contains('cad--live')) { copy?.remove(); copy = Object.assign(document.createElement('canvas'), { className: 'cad__copy', width: old.canvas.width, height: old.canvas.height }); old.redraw(); copy.getContext('2d').drawImage(old.canvas, 0, 0); old.canvas.after(copy); }
    if (!copy) there?.();      // nothing is drawn yet: the still picture stays, already in the new look
    old?.destroy(); make(copy ? { still: null } : {}); if (was) view?.set(was);
    const end = finish = (ms) => { if (finish !== end) return; const c = copy; copy = null; if (c) { there?.(); c.classList.add('gone'); } setTimeout(() => { c?.remove(); if (finish === end) host.classList.remove('cad--change'); }, c ? ms : 0); };      // unless yet another look has been chosen meanwhile
    view ? view.ready.then((ok) => end(ok ? 400 : 0)) : end(0);
  }

  say(first); make(); return { get view() { return view; }, wear };
}
