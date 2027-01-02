/* ============================================================================
   type.js — Mona Sans on a canvas: loading it, and measuring words in it.

   The two giant texts, the name and the statement, are drawn by the scene, and
   the same words stand in the page. Both are set from the numbers here, so that
   they lie exactly on top of each other.
   ========================================================================= */

const FAMILY = 'Mona Sans';
export const FONT = `"${FAMILY}", "Helvetica Neue", Arial, sans-serif`;
export const CAPITALS = 0.729;       // height of a capital letter, in font sizes

/* the font's widths, in percent, and the names a canvas knows them by */
const NAMES = new Map([[75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded']]);
export const WIDTHS = [...NAMES.keys()];

const pen = Object.assign(document.createElement('canvas'), { width: 500, height: 300 }).getContext('2d', { willReadFrequently: true });

/* A canvas in Safari ignores the width. There every width becomes a family of its
   own, from the same file. */
const FILE = new URL('../vendor/mona-sans.woff2', import.meta.url);
let families = false;

/* the value for a canvas's `font` */
export const type = (width, size) => (families && width !== 100 ? `400 ${size}px "${FAMILY} ${width}", ${FONT}` : `400 ${NAMES.get(width)} ${size}px ${FONT}`);

export async function loadFont(letters) {
  await Promise.all([75, 100].map((w) => document.fonts.load(type(w, 100), letters)));
  const [narrow, normal] = [75, 100].map((w) => { pen.font = type(w, 200); return pen.measureText(letters).width; });
  if (narrow !== normal) return;
  await Promise.all(WIDTHS.filter((w) => w !== 100).map(async (w) => {
    document.fonts.add(await new FontFace(`${FAMILY} ${w}`, `url("${FILE}")`, { weight: '200 900', stretch: `${w}%` }).load());
  }));
  families = true;
}

/* The edges of a letter's ink. Safari only tells how far it sticks out of its own
   width, so there the letter is drawn, and looked at. */
function ink(letter) {
  const m = pen.measureText(letter);
  if (m.actualBoundingBoxRight !== m.width) return [-m.actualBoundingBoxLeft / 200, m.actualBoundingBoxRight / 200];
  pen.clearRect(0, 0, 500, 300);
  pen.fillText(letter, 100, 200);
  let from = 500, to = 0;
  pen.getImageData(0, 0, 500, 300).data.forEach((v, i) => {
    if (i % 4 === 3 && v > 127) { const x = (i >> 2) % 500; from = Math.min(from, x); to = Math.max(to, x + 1); }
  });
  return from < to ? [(from - 100) / 200, (to - 100) / 200] : [0, m.width / 200];
}

/* One word or line, letter by letter, in font sizes. The page says where they stand, in
   a line that nobody gets to see. A canvas can't: it joins some letters, tt or fi, into
   one narrower sign, and text with tracking has none of those. Draw each of `letters` at
   its own `at`. `left` and `right` are the edges of the ink, `end` is where the next
   letter would stand. */
export function measure(word, width, tracking) {
  const line = Object.assign(document.createElement('div'), { textContent: word });
  line.style.cssText = `position: fixed; visibility: hidden; white-space: pre; font: ${type(width, 1000)}; letter-spacing: ${tracking}em`;
  document.body.append(line);
  const box = line.getBoundingClientRect(), range = document.createRange(), letters = [...word];
  let read = 0;
  const at = letters.map((c) => {
    range.setStart(line.firstChild, read);
    range.setEnd(line.firstChild, read += c.length);
    return (range.getBoundingClientRect().left - box.left) / 1000;
  });
  line.remove();
  pen.font = type(width, 200);
  return { letters, at, left: ink(letters[0])[0], right: at.at(-1) + ink(letters.at(-1))[1], end: box.width / 1000 };
}
