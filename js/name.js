/* ============================================================================
   name.js — the giant name along the lower edge of the screen.

   It is drawn into the canvas, because the column of cards goes through it: some
   cards stand in front of the letters and some behind them. The same words stand
   in the page, see-through and in the same place. The size is worked out here, from
   the real letters, and given to the stylesheet for them.
   ========================================================================= */

import { NIGHT } from './ground.js';
import { UNIT } from './stage.js';
import { CAPITALS, WIDTHS, measure, type } from './type.js';

const TRACKING = -0.03;

/* One line from margin to margin, with room for the column between the words. Or,
   when `step` is given, a line for each word and that distance between them, in
   font sizes. All else is in CSS pixels. The space below is that of .hero in the
   stylesheet. */
function lay(words, w, h, margin, step) {
  if (step) {
    const set = words.map((x) => measure(x, 75, TRACKING));
    const size = Math.min((w - 2 * margin) / Math.max(...set.map((s) => s.right - s.left)), (0.24 * h) / CAPITALS);
    const foot = h - 0.033 * h;
    return {
      size, width: 75, base: set.map((_, i) => foot - (set.length - 1 - i) * size * step),
      x: set.map((s) => margin - s.left * size), set, gap: null,
    };
  }
  let pick;
  for (const width of WIDTHS) {
    const set = words.map((x) => measure(x, width, TRACKING));
    const gaps = 0.14 * w * (set.length - 1);
    const size = (w - 2 * margin - gaps) / set.reduce((a, s) => a + s.right - s.left, 0);
    pick = { size, width, set };
    if (size * CAPITALS <= 0.3 * h) break;         // a low, wide window gets wider letters, not taller ones
  }
  let x = margin;
  const xs = pick.set.map((s) => { const here = x - s.left * pick.size; x += (s.right - s.left) * pick.size + 0.14 * w; return here; });
  const first = pick.set[0];
  return { ...pick, base: xs.map(() => h - 0.033 * h), x: xs, gap: xs.length > 1 ? margin + (first.right - first.left) * pick.size + 0.07 * w : w * 0.43 };
}

const LETTERS = [`
layout(location = 0) in vec2 aAt;
uniform vec4 uBox;
out vec2 vUv;
void main() { gl_Position = vec4(mix(uBox.xy, uBox.zw, aAt), 0., 1.); vUv = vec2(aAt.x, 1. - aAt.y); }`, `
in vec2 vUv;
uniform sampler2D uName;
uniform vec4 uOnPaper, uOnNight;
uniform float uSmear;            // how far it moved in this frame, as a share of its height
out vec4 color;
${NIGHT}
void main() {
  float a = 0.;
  for (int i = 0; i < 8; i++) a += texture(uName, vUv + vec2(0., uSmear * (float(i) / 7. - .5))).r;
  vec4 c = mix(uOnPaper, uOnNight, night(gl_FragCoord.xy));
  color = vec4(c.rgb, c.a * a / 8.);
}`];

/* `title` is the name in the hero. `sets` are all of its copies in the page. The page gives the
   margin, and says when each word gets a line of its own */
export function fitName(title, sets, w, h) {
  const css = getComputedStyle(title), tall = getComputedStyle(title.firstElementChild).flexBasis === '100%';
  const words = [...title.children].map((s) => s.textContent.trim());
  const now = { ...lay(words, w, h, title.getBoundingClientRect().left, tall && CAPITALS + parseFloat(css.rowGap) / parseFloat(css.fontSize)), w, h, tall };
  sets.forEach((n) => {
    n.style.setProperty('--fit', `${now.size.toFixed(2)}px`);
    n.style.setProperty('--wide', `${now.width}%`);
    now.set.forEach((s, i) => { n.children[i].style.margin = `0 ${(s.right - s.end).toFixed(4)}em 0 ${(-s.left).toFixed(4)}em`; });
  });
  return now;
}

export function createName(stage, title, sets) {
  const { gl } = stage;
  const letters = stage.program(...LETTERS);
  const sheet = gl.createTexture();
  let now = null, box = null, before = 0;

  return {
    programs: [letters],
    fit(w, h) { return now = fitName(title, sets, w, h); },

    /* the letters, at exactly the screen's resolution */
    write() {
      const { dpr } = stage;
      if (!stage.width) return;                      // the canvas is hidden: on paper, or just now in high contrast
      const top = Math.floor((now.base[0] - now.size * 0.8) * dpr), bottom = Math.ceil((now.base.at(-1) + now.size * 0.24) * dpr);
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(now.w * dpr), height: bottom - top });
      const g = c.getContext('2d');
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#fff';
      g.font = type(now.width, now.size * dpr);
      now.set.forEach((s, i) => s.letters.forEach((l, k) => g.fillText(l, (now.x[i] + s.at[k] * now.size) * dpr, now.base[i] * dpr - top)));
      gl.activeTexture(gl.TEXTURE0 + UNIT.name);
      gl.bindTexture(gl.TEXTURE_2D, sheet);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
      box = { top: top / dpr, height: c.height / dpr };
    },

    /* `out`: how far it has dropped out of the screen, 0 to 1. The two colours have a fourth number, for how solid
       they are. True when it moved: then one more picture has to follow, in which it is sharp again */
    draw(view, out, onPaper, onNight) {
      const drop = Math.round(out * (now.h - box.top) * 1.02 * stage.dpr) / stage.dpr, smear = (before - drop) / box.height;
      before = drop;
      if (out >= 1 || (!onPaper[3] && !onNight[3])) return false;
      const Y = (v) => 1 - ((v + drop) / stage.height) * 2;
      letters.use({ ...view.wave, uBox: [-1, Y(box.top + box.height), (now.w / stage.width) * 2 - 1, Y(box.top)], uOnPaper: onPaper, uOnNight: onNight, uSmear: Math.abs(smear) < 0.5 ? smear : 0 });
      letters.unit('uName', UNIT.name);
      stage.square();
      return smear !== 0;
    },
    free() { if (gl.isTexture(sheet)) gl.deleteTexture(sheet); },
  };
}
