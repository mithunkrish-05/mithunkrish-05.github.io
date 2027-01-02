/* ============================================================================
   ground.js — what everything stands on: light paper, dark night, and the wave
   between them.

   A dark section rises over a light one, and its upper edge is a slow, shallow
   wave. One function decides for every pixel on which side of it that pixel is,
   night(). The ground asks it, and so does whatever has to look different on the
   dark: the name, the liquid, the cards. So all of them turn at the same edge.
   ========================================================================= */

/* uWave: height of the edge in canvas pixels from the bottom, how far the wave swings,
   where in its swing it is, and how much of the screen's width one pixel is.
   uSides: what lies above the edge and what below it, 0 for paper and 1 for night. */
export const NIGHT = `
uniform vec4 uWave;
uniform vec2 uSides;
float night(vec2 p) {
  float x = p.x * uWave.w;
  float edge = uWave.x + uWave.y * (.62 * sin(x * 4.1 + uWave.z) + .38 * sin(x * 8.3 - uWave.z * .73 + 1.9));
  return mix(uSides.x, uSides.y, clamp(edge - p.y + .5, 0., 1.));
}`;

/* the values for it. `edge` in CSS pixels from the top of the canvas */
export function wave(edge, sides, time, { width, height, h, dpr }) {
  const near = Math.min(1, Math.max(0, Math.min(edge, h - edge) / (0.16 * h)));      // flat where it comes in and where it leaves
  return { uWave: [(height - edge) * dpr, 0.013 * h * dpr * near, time * 0.55, 1 / (width * dpr)], uSides: sides };
}

const GROUND = [`
layout(location = 0) in vec2 aAt;
void main() { gl_Position = vec4(aAt * 2. - 1., 0., 1.); }`, `
uniform vec3 uPaper, uNight;
out vec4 color;
${NIGHT}
void main() { color = vec4(mix(uPaper, uNight, night(gl_FragCoord.xy)), 1.); }`];

export function createGround(stage) {
  const { gl } = stage;
  const both = stage.program(...GROUND);
  return {
    programs: [both],
    draw(view) {
      const { uWave: [edge, swing], uSides: [above, below] } = view.wave;
      const plain = above === below || edge + swing < 0 ? above : edge - swing > gl.drawingBufferHeight ? below : null;
      if (plain !== null) {
        gl.clearColor(...(plain ? view.night : view.paper), 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      gl.disable(gl.BLEND);
      both.use({ ...view.wave, uPaper: view.paper, uNight: view.night });
      stage.square();
      gl.enable(gl.BLEND);
    },
  };
}
