/* cad-looks.js: what each look of the 3D viewer is made of. Colours are linear light, not screen values.
   dir: where a lamp stands, seen from the model (x right, y up, z towards you). size: half its width and height.
   A lamp marked `flag` replaces what is behind it: that is how a black card makes a dark edge on bright metal. */
const metals = {
  'aluminium-blasted': { base: [0.60, 0.61, 0.625], metal: 1, rough: 0.42, grain: [0.3, 0.05] }, 'steel-polished': { base: [0.66, 0.67, 0.68], metal: 1, rough: 0.14, turned: 0.05 }, 'steel-ground': { base: [0.50, 0.51, 0.52], metal: 1, rough: 0.24, turned: 0.10 },
  brass: { base: [0.80, 0.56, 0.20], metal: 1, rough: 0.24, turned: 0.08 }, bronze: { base: [0.66, 0.36, 0.17], metal: 1, rough: 0.30, turned: 0.08 }, chrome: { base: [0.80, 0.81, 0.82], metal: 1, rough: 0.05 },
  rubber: { base: [0.018, 0.018, 0.018], metal: 0, rough: 0.7 }, 'anodised-graphite': { base: [0.058, 0.064, 0.076], metal: 1, rough: 0.38, grain: [0.25, 0.04] }, titanium: { base: [0.40, 0.365, 0.33], metal: 1, rough: 0.28, turned: 0.10 }, 'black-oxide': { base: [0.035, 0.035, 0.038], metal: 1, rough: 0.36 },
};
export const LOOKS = {
  paper: {
    exposure: 1.06, contrast: 0.35, bounce: 0.16, studio: 1.8, drift: 0.02,
    materials: { ...metals, 'aluminium-blasted': { base: [0.62, 0.63, 0.645], metal: 1, rough: 0.36, grain: [0.22, 0.03] }, 'steel-ground': { base: [0.52, 0.53, 0.54], metal: 1, rough: 0.22, turned: 0.12 }, titanium: { base: [0.47, 0.445, 0.42], metal: 1, rough: 0.25, turned: 0.12 }, brass: { base: [0.80, 0.57, 0.22], metal: 1, rough: 0.22, turned: 0.10 }, bronze: { base: [0.63, 0.37, 0.20], metal: 1, rough: 0.26, turned: 0.10 }, 'anodised-graphite': { base: [0.055, 0.060, 0.069], metal: 1, rough: 0.34, grain: [0.22, 0.03] }, 'black-oxide': { base: [0.042, 0.042, 0.045], metal: 1, rough: 0.33 } },
    sky: { top: [0.50, 0.52, 0.56], mid: [0.10, 0.10, 0.104], low: [0.74, 0.72, 0.69], curve: 0.7 },
    key: { dir: [-0.12, 0.90, 0.40], up: [0, 0, -1], size: [1.05, 0.34], soft: 0.08, power: 2.7, color: [1, 0.99, 0.97] },
    panels: [ { dir: [-0.42, 0.10, -1], size: [0.42, 0.26], soft: 0.22, power: 2.0 }, { dir: [-1, 0.10, 0.75], size: [0.40, 0.26], soft: 0.22, power: 1.7 }, { dir: [0.45, 0.10, -1], size: [0.40, 0.26], soft: 0.22, power: 1.7 }, { dir: [0.9, 0.10, 0.9], size: [0.36, 0.26], soft: 0.22, power: 1.8 } ],
    floor: { tint: [0.10, 0.085, 0.07], strength: 0.80, key: 0.5, curve: 1.45, spread: 0.92, reach: 1.3, near: 0.55 }, edges: { light: [0.02, 0.02, 0.02, 0.20], dark: [0.22, 0.22, 0.24, 0.14] },
  },
  studio: {
    exposure: 1.05, contrast: 0.3, bounce: 0.12, studio: 1.8,
    materials: { ...metals,
      'aluminium-blasted': { base: [0.74, 0.745, 0.755], metal: 1, rough: 0.28 }, 'steel-ground': { base: [0.56, 0.57, 0.58], metal: 1, rough: 0.22, turned: 0.09 }, 'anodised-graphite': { base: [0.075, 0.081, 0.093], metal: 1, rough: 0.32 },
      'black-oxide': { base: [0.055, 0.055, 0.06], metal: 1, rough: 0.30 }, rubber: { base: [0.03, 0.03, 0.03], metal: 0, rough: 0.55 }, titanium: { base: [0.46, 0.42, 0.375], metal: 1, rough: 0.26, turned: 0.10 } },
    mirror: { strength: 0.34, depth: 0.8, blur: 0.09, stretch: 0.8 }, backdrop: { from: [0.290, 0.288, 0.278], to: [0.067, 0.067, 0.075], shape: [0.5, 0.53, 0.5, 0.47] },      // a pool of light that has run out before the edge. `to` is #111113, --night in classic.css
    sky: { top: [0.12, 0.124, 0.132], mid: [0.055, 0.055, 0.057], low: [0.02, 0.0195, 0.019], curve: 0.6 },
    key: { dir: [-0.30, 0.92, 0.30], size: [0.95, 0.55], soft: 0.28, power: 1.7, fade: 0.45, color: [1, 0.985, 0.96] },
    panels: [
      { dir: [-0.12, 0.95, 0.30], up: [1, 0, 0], size: [0.07, 1.1], soft: 0.04, power: 5, color: [1, 0.99, 0.97] },
      { dir: [1, 0.15, -0.25], size: [0.14, 1.0], soft: 0.08, power: 3.2, color: [0.86, 0.93, 1] }, { dir: [-1, 0.12, 0.15], size: [0.11, 0.9], soft: 0.08, power: 2.0, color: [1, 0.95, 0.9] },
      { dir: [-0.48, 0.10, -0.87], size: [0.26, 0.16], soft: 0.14, power: 1.5, color: [1, 0.97, 0.94] }, { dir: [0.48, 0.10, -0.87], size: [0.26, 0.16], soft: 0.14, power: 1.4, color: [0.94, 0.97, 1] },
      { dir: [-0.66, 0.10, 0.74], size: [0.26, 0.16], soft: 0.14, power: 1.2, color: [1, 0.97, 0.94] }, { dir: [0.66, 0.10, 0.74], size: [0.26, 0.16], soft: 0.14, power: 1.2, color: [0.94, 0.97, 1] },
      { dir: [0.25, -0.55, 0.80], size: [1.1, 0.24], soft: 0.25, power: 0.6 } ],
    floor: { tint: [0, 0, 0], strength: 0.85, key: 0.45 }, edges: { light: [0, 0, 0, 0.16], dark: [0.30, 0.30, 0.32, 0.07] },
  },
  viewport: {   // the CATIA window on its best day: blue-grey run, clear part colours, satin metal, thin dark edges
    exposure: 1.05, contrast: 0.2, bounce: 0.2, studio: 2.6, backdrop: { from: [0.38, 0.44, 0.56], to: [0.75, 0.79, 0.85], shape: [0.5, 1, 0, 1] },
    materials: {
      'aluminium-blasted': { base: [0.55, 0.575, 0.68], metal: 0.9, rough: 0.38 }, 'steel-polished': { base: [0.66, 0.68, 0.72], metal: 1, rough: 0.20 }, 'steel-ground': { base: [0.37, 0.395, 0.43], metal: 0.95, rough: 0.28 },
      brass: { base: [0.80, 0.56, 0.16], metal: 0.9, rough: 0.28 }, bronze: { base: [0.70, 0.35, 0.14], metal: 0.9, rough: 0.32 }, chrome: { base: [0.80, 0.81, 0.84], metal: 1, rough: 0.09 },
      rubber: { base: [0.02, 0.02, 0.024], metal: 0, rough: 0.6 }, 'anodised-graphite': { base: [0.066, 0.120, 0.245], metal: 0.9, rough: 0.36 }, titanium: { base: [0.43, 0.385, 0.32], metal: 0.9, rough: 0.34 }, 'black-oxide': { base: [0.05, 0.05, 0.057], metal: 0.85, rough: 0.34 },
    },
    sky: { top: [0.62, 0.66, 0.74], mid: [0.15, 0.16, 0.185], low: [0.36, 0.38, 0.43], curve: 0.75 },
    key: { dir: [-0.62, 0.72, 0.42], size: [0.62, 0.42], soft: 0.1, power: 3.2, color: [1, 1, 1] },
    panels: [ { dir: [0.95, 0.25, 0.25], size: [0.22, 0.75], soft: 0.08, power: 2.2, color: [0.94, 0.97, 1] }, { dir: [-0.75, 0.12, -0.65], size: [0.30, 0.55], soft: 0.16, power: 1.3 }, { dir: [0.15, 0.0, 1], size: [0.5, 0.22], soft: 0.2, power: 0.05, flag: true }, { dir: [0.52, 0.78, 0.34], size: [0.40, 0.24], soft: 0.12, power: 2.2 } ],
    floor: { tint: [0.03, 0.045, 0.085], strength: 0.86, key: 0.42 }, edges: { light: [0, 0, 0.004, 0.85], dark: [0, 0, 0, 0.9], outline: 0.92 },
  },
};
