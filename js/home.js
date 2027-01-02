/* ============================================================================
   home.js — the scenes of the home page, in the order in which they are drawn.
   ========================================================================= */

import { initShow } from './show.js';
import { fitName } from './name.js';
import { createSkills } from './skills.js';
import { createStatement } from './statement.js';
import { createAbout } from './about.js';
import { createLiquid } from './liquid.js';
import { createSpiral } from './spiral.js';

const names = () => [...document.querySelectorAll('.name')];

export const initHome = (glide) => initShow(glide, [
  createSkills,
  createStatement,
  createAbout,
  createLiquid,
  createSpiral,
], (w, h) => fitName(names()[0], names(), w, h));
