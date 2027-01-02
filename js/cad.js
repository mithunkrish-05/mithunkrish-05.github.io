/* ============================================================================
   cad.js — a CAD model on a project page: to turn, to zoom, to take apart.

   The page has a still picture of the model and three buttons (model() in
   tools/templates.js). three.js, the viewer and the model are only fetched when
   the figure comes near the window. Where the model can't be shown the still
   picture stays, and one line says why.

     cad-figure.js   one model with its hint, its buttons and the names of its parts
     cad-view.js     the drawing: light, movement, mouse, touch and keys
     cad-load.js     reads the two files that tools/convert-model.mjs writes
     cad-looks.js    the three looks

   Which part goes where is in view.json, which site/lab/editor.html saves.
   ========================================================================= */

export function initCad() {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); showCad(e.target); }
  }, { rootMargin: '600px 0px' });
  for (const host of document.querySelectorAll('[data-cad]')) io.observe(host);
}

/* site/lab/model.html uses this too, to try another look */
export async function showCad(host) {
  const { src, view } = JSON.parse(host.dataset.cad);
  try {
    const [THREE, { arrange }, { showModel }, { loadModel, dress }, { LOOKS }] = await Promise.all([
      import('../vendor/three.module.min.js'), import('./cad-view.js'), import('./cad-figure.js'), import('./cad-load.js'), import('./cad-looks.js')]);
    const [model, plan] = await Promise.all([
      loadModel(THREE, src.replace(/\/[^/]*$/, '')),
      view ? fetch(view).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null]);
    const worn = (name) => dress(LOOKS[name] || LOOKS.paper, model);
    const figure = showModel(host, {
      parts: arrange(model.parts, plan), look: worn(host.dataset.look), axis: plan?.axis,
      home: plan?.home || { yaw: -0.6, pitch: 0.3 }, apart: plan?.apart,
      label: `3D model: ${host.querySelector('.cad__still')?.alt || 'a part to turn'}`,
    });
    return { figure, wear: (name) => figure.wear(worn(name), () => { host.dataset.look = name; }) };
  } catch (e) {
    console.warn('[cad]', e);
    host.classList.add('cad--off');
    const hint = host.querySelector('.cad__hint');
    if (hint) { hint.textContent = 'The 3D model did not load'; hint.classList.add('on'); }
    return null;
  }
}
