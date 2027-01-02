/* ============================================================================
   heat.js — the recurring heat-haze pass.

   The distortion technique is adapted from Lucas Bebber's "Animated Heat
   Distortion Effects with WebGL" (Codrops, 2016) —
   https://tympanus.net/codrops/2016/05/03/animated-heat-distortion-effects-webgl/
   https://github.com/lbebber/HeatDistortionEffect  (haze-cooking.frag)

   What is taken from it, because these are the parts that make it read as hot
   air rather than a generic noise wobble:
     - layered sine waves at incommensurate frequencies and speeds, rather than
       one noise field. The beating between 50/66/45 Hz on Y is the organic bit.
     - displacement amplitude expressed in PIXELS (intensity * dpr / resolution),
       so the shimmer is ~3px at any viewport instead of scaling with the canvas.
     - anisotropy: X and Y get different frequencies, speeds and amplitudes.
     - grain added in inverse proportion to luminance (il = 1.0 - colour), so it
       lands in the darks and leaves the plume highlights clean.

   Changed here: the heat mask is procedural rather than a painted texture —
   it rises from the bottom of the frame and is boosted by the luminance of the
   source, so the shimmer concentrates on the actual flame in the footage.
   ========================================================================= */

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;

varying vec2 v_uv;

uniform sampler2D u_src;      /* the video / image */
uniform vec2  u_res;          /* canvas size, device px */
uniform vec2  u_srcres;       /* source intrinsic size */
uniform float u_time;
uniform float u_dpr;
uniform float u_amount;       /* 0..1 master intensity */

const float PI = 3.14159265;

/* Bebber: sin(x * freq + time * (PI/2) * speed) */
float wave(float x, float freq, float speed) {
  return sin(x * freq + u_time * (PI / 2.0) * speed);
}

/* one device pixel, in uv */
vec2 pixel() { return vec2(u_dpr) / u_res; }

/* object-fit: cover, in shader */
vec2 coverUV(vec2 uv, vec2 res, vec2 srcres) {
  float sc = max(res.x / srcres.x, res.y / srcres.y);
  vec2 sz = srcres * sc;
  vec2 off = (res - sz) * 0.5;
  return (uv * res - off) / sz;
}

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 uv = v_uv;
  vec2 flip = vec2(uv.x, 1.0 - uv.y);          /* y-down for the cover math */

  /* ---- heat mask: rises from the bottom, strongest over the bright plume -- */
  vec2 suv0 = coverUV(flip, u_res, u_srcres);
  vec3 probe = texture2D(u_src, clamp(suv0, 0.0, 1.0)).rgb;
  float rise = smoothstep(0.02, 0.92, 1.0 - flip.y);
  /* key on FLAME, not brightness: exhaust is red-dominant, daylight and sky
     are not. Keying on luminance made bright outdoor plates shimmer all over. */
  float ember = clamp((probe.r - probe.b) * 2.6, 0.0, 1.0);
  float hot   = ember * smoothstep(0.12, 0.72, luma(probe));
  float mask  = clamp(rise * (0.10 + 1.15 * hot), 0.0, 1.0) * u_amount;

  /* ---- layered waves (haze-cooking.frag), amplitude in device pixels ------ */
  vec2 w = vec2(
    wave(flip.x - flip.y * 0.7, 55.0, -0.48) + wave(flip.x, 66.0, -0.33),
    wave(flip.y, 50.0, 0.21) + wave(flip.y, 66.0, 0.45) + wave(flip.y, 45.0, 0.25)
  );
  /* a slow second order so the column drifts instead of standing still */
  w.x += wave(flip.y, 9.0, 0.14) * 0.8;
  vec2 amp = vec2(2.1, 3.3) * pixel();          /* ~2px across, ~3px up */
  vec2 off = w * mask * amp;

  vec2 suv = coverUV(flip + off, u_res, u_srcres);

  /* chromatic split proportional to how hard this pixel is being bent */
  float bend = clamp(length(off) / max(length(amp), 1e-5), 0.0, 3.0);
  float ca = bend * pixel().x * 0.55;
  vec3 col;
  col.r = texture2D(u_src, clamp(suv + vec2(ca, 0.0), 0.0, 1.0)).r;
  col.g = texture2D(u_src, clamp(suv, 0.0, 1.0)).g;
  col.b = texture2D(u_src, clamp(suv - vec2(ca, 0.0), 0.0, 1.0)).b;

  /* ---- grain, weighted into the darks (Bebber's il = 1.0 - colour) ------- */
  float n = fract(sin(dot(gl_FragCoord.xy + u_time, vec2(12.9898, 78.233))) * 43758.5453);
  col += (vec3(1.0) - col) * 0.022 * (n - 0.5) * 2.0;

  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function makeTexture(gl, unit) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}

/**
 * createHeat({ canvas, source, amount, onLost })
 *   source : HTMLVideoElement | HTMLImageElement | HTMLCanvasElement, from this
 *            site: a clip on another domain cannot be read by the shader
 *   onLost : called if the browser takes the context away; the canvas is blank
 *            from then on, so the caller puts its fallback back
 * Returns true, or null if WebGL is unavailable: then the caller leaves the
 * clip as it is.
 */
export function createHeat({ canvas, source, amount = 1, onLost = null }) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = n => gl.getUniformLocation(prog, n);
  const u = {
    src: U('u_src'), res: U('u_res'), srcres: U('u_srcres'), time: U('u_time'), dpr: U('u_dpr'), amount: U('u_amount'),
  };

  const texSrc = makeTexture(gl, 0);
  gl.uniform1i(u.src, 0);
  gl.uniform1f(u.amount, amount);

  let dpr = 1, raf = 0, visible = true;
  const t0 = performance.now();

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.dpr, dpr);
  }

  function srcSize() {
    if (source.tagName === 'VIDEO') return [source.videoWidth || 16, source.videoHeight || 9];
    return [source.naturalWidth || source.width || 16, source.naturalHeight || source.height || 9];
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    const ready = source.tagName === 'VIDEO' ? source.readyState >= 2 : source.complete !== false;
    if (!ready) return;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texSrc);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    } catch (e) { return; }

    const [sw, sh] = srcSize();
    gl.uniform2f(u.srcres, sw, sh);
    gl.uniform1f(u.time, (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  raf = requestAnimationFrame(frame);

  /* stop drawing when the plate is off screen — two contexts must not both
     burn a core while parked */
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '120px' });
  io.observe(canvas);

  function stop() {
    cancelAnimationFrame(raf);
    io.disconnect();
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('webglcontextlost', lost);
  }
  function lost() { stop(); if (onLost) onLost(); }
  canvas.addEventListener('webglcontextlost', lost);

  return true;
}
