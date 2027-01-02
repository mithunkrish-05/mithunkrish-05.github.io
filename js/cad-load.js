/* ============================================================================
   cad-load.js: fetches a model that tools/convert-model.mjs made, for createView in
   cad-view.js.

     const model = await loadModel(THREE, '../assets/models/my-project/gearbox');
     createView(host, { parts: model.parts, look: dress(LOOKS.paper, model), home });

   `parts` has one entry for each different part: its id, name, material, shape,
   edge lines, and `at`, a matrix for every copy of it. The triangles share their
   points (geometry.index). A part with several colours has a list as `material`,
   and geometry.groups to match.
   Nothing is moved apart yet: explode is all zeros until somebody fills it in.
   What is wrong with the files is thrown as an Error that says what to do.
   ========================================================================= */
class Bad extends Error { constructor(text, stale = false) { super(text); this.name = 'ModelError'; this.stale = stale; } }
const AGAIN = 'Convert the model again and copy both files.';
const need = (ok, text) => { if (!ok) throw new Bad(`${text} ${AGAIN}`); };

export async function loadModel(THREE, folder, { signal } = {}) {
  const base = new URL(`${String(folder).replace(/\/+$/, '')}/`, document.baseURI);
  async function get(name, fresh) {
    let answer; try { answer = await fetch(new URL(name, base), { signal, cache: fresh ? 'reload' : 'default' }); } catch (e) { if (e.name === 'AbortError') throw e; throw new Bad(`${name.replace(/\?.*/, '')} did not arrive. Is the connection down?`); }
    if (!answer.ok) throw new Bad(answer.status === 404 ? `There is no ${name.replace(/\?.*/, '')} in "${folder}".` : `${name.replace(/\?.*/, '')} did not arrive (${answer.status}).`); return answer;
  }
  async function both(fresh) {
    let json; const text = await (await get('model.json', fresh)).text(); try { json = JSON.parse(text); } catch { need(false, 'model.json is not complete.'); }
    return readModel(THREE, json, await (await get(`model.bin?v=${json?.bin?.stamp}`, fresh)).arrayBuffer());
  }
  /* for some minutes after a publish a browser may still have one of the two from before: then both are asked for again, once */
  try { return await both(false); } catch (e) { if (!e.stale) throw e; return both(true); }
}

/* a number for the contents of a block of bytes. tools/convert-model.mjs has the same one */
function stamp(buffer) { const w = new Uint32Array(buffer, 0, buffer.byteLength >> 2); let h = 0x811c9dc5; for (let i = 0; i < w.length; i++) { h = Math.imul(h ^ w[i], 0x01000193); h ^= h >>> 15; } return (h >>> 0).toString(16).padStart(8, '0'); }
const whole = (x, from) => Number.isInteger(x) && x >= from, numbers = (a, ...n) => Array.isArray(a) && n.includes(a.length) && a.every(Number.isFinite), pad = (b) => b + (4 - b % 4) % 4;

/* the contents of both files -> { parts, materials } */
export function readModel(THREE, json, buffer) {
  need(json?.format === 'cad-model', 'model.json was not made by the converter.'); if (json.version !== 1) throw new Bad(`model.json has version ${json.version} and this page reads version 1. ${AGAIN}`);
  const { shapes, parts, materials } = json; need(Array.isArray(shapes) && Array.isArray(parts) && shapes.length && parts.length && materials && typeof materials === 'object', 'model.json is damaged.');
  if (buffer.byteLength !== json.bin?.bytes || stamp(buffer) !== json.bin?.stamp) throw new Bad(`model.json and model.bin do not belong together: one of them is old or was cut off. ${AGAIN}`, true);
  for (const [k, m] of Object.entries(materials)) need(numbers(m?.base, 3) && Number.isFinite(m.metal) && Number.isFinite(m.rough), `The colour "${k}" in model.json is damaged.`);

  let at = 0;
  const made = shapes.map((s, k) => {
    const what = `Shape ${k + 1} in model.json is damaged.`; need(numbers(s?.box, 6) && whole(s.points, 3) && whole(s.triangles, 1) && whole(s.edges, 0) && Array.isArray(s.groups) && s.groups.every((g) => whole(g, 1)) && s.groups.reduce((a, b) => a + b, 0) === s.triangles, what);
    const n = s.points, List = n <= 255 ? Uint8Array : n <= 65535 ? Uint16Array : Uint32Array, size = List.BYTES_PER_ELEMENT, take = (Kind, count) => { need(at + count * Kind.BYTES_PER_ELEMENT <= buffer.byteLength, what); const a = new Kind(buffer, at, count); at += pad(count * Kind.BYTES_PER_ELEMENT); return a; };
    const p = take(Uint16Array, n * 3), q = take(Int16Array, n * 2), index = take(List, s.triangles * 3), ends = take(List, s.edges * 2), position = new Float32Array(n * 3), normal = new Float32Array(n * 3), step = [0, 1, 2].map((c) => (s.box[c + 3] - s.box[c]) / 65535);
    for (let i = 0; i < n * 3; i++) position[i] = s.box[i % 3] + p[i] * step[i % 3];
    for (let i = 0; i < n; i++) { let x = q[i * 2] / 32767, y = q[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]; const l = Math.hypot(x, y, z); normal[i * 3] = x / l; normal[i * 3 + 1] = y / l; normal[i * 3 + 2] = z / l; }
    for (const list of [index, ends]) for (let i = 0; i < list.length; i++) if (list[i] >= n) need(false, what);
    const edges = new Float32Array(ends.length * 3); for (let i = 0; i < ends.length; i++) for (let c = 0; c < 3; c++) edges[i * 3 + c] = position[ends[i] * 3 + c];
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(position, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3)); geometry.setIndex(new THREE.BufferAttribute(size === 1 ? Uint16Array.from(index) : index, 1));
    if (s.groups.length > 1) s.groups.reduce((from, count, i) => { geometry.addGroup(from, count * 3, i); return from + count * 3; }, 0);
    return { geometry, edges, colours: s.groups.length };
  });
  need(at === buffer.byteLength, 'model.json does not describe all of model.bin.');

  const ids = new Set(), one = new THREE.Vector3(1, 1, 1), mirrored = new THREE.Vector3(-1, 1, 1);
  return { materials, parts: parts.map((p, k) => {
    const what = `Part ${k + 1}${typeof p?.name === 'string' ? `, "${p.name}",` : ''} in model.json is damaged.`; need(typeof p?.id === 'string' && p.id && !ids.has(p.id) && typeof p.name === 'string' && whole(p.shape, 0) && p.shape < made.length && Array.isArray(p.at) && p.at.length && p.at.every((a) => numbers(a, 3, 7, 8)), what); ids.add(p.id);
    const { geometry, edges, colours } = made[p.shape], names = [p.material].flat(); need(names.length === colours && names.every((m) => typeof m === 'string'), what);
    const place = ([x, y, z, a = 0, b = 0, c = 0, w = 1, side = 1]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(a, b, c, w).normalize(), side < 0 ? mirrored : one);
    return { id: p.id, name: p.name, material: p.material, geometry, at: p.at.map(place), edges, explode: { to: [0, 0, 0], radial: 0, order: 0 } };
  }) };
}

/* a look with the colours of the model in it. Where the materials of a look have one finish and differ only in colour, the model's get that finish too.
   In model.json a part can also be given a material of the look by its name, such as "steel" */
export function dress(look, { parts = [], materials = {} }) {
  const own = Object.values(look.materials || {}), one = own.length > 1 && ['metal', 'rough', 'turned'].every((k) => own.every((m) => m[k] === own[0][k]));
  const all = { ...look.materials, ...Object.fromEntries(Object.entries(materials).map(([k, m]) => [k, one ? { ...own[0], base: m.base } : m])) };
  for (const p of parts) for (const m of [p.material].flat()) if (!Object.hasOwn(all, m)) throw new Bad(`"${p.name}" has the colour "${m}", and there is none with that name. Correct it in model.json.`);
  return { ...look, materials: all };
}
