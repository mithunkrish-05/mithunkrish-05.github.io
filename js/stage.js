/* ============================================================================
   stage.js — the WebGL canvas behind the page.

   One canvas stays on screen and every 3D scene draws into it. This file only
   knows the canvas: its size, its shaders, its loop, and what happens when the
   browser takes the graphics card away. show.js says what is drawn, and when.
   ========================================================================= */

/* Every picture has a unit of its own and stays there, so the scenes don't take them
   from each other. Only the statement changes its picture while it draws. All the
   numbers are here. */
export const UNIT = { cards: 0, labels: 1, name: 2, skills: 3, statement: 4, blob: 5, mark: 6 };

/* sharper than this costs a laptop more than anyone sees; a phone has fewer
   pixels to fill, and holds them closer */
export const sharpest = (w, h) => (w * h < 500000 ? 2.5 : 1.5);

/* Some browsers guard against being recognised by answering with noise when a page reads back what it
   has drawn. The scenes find out like that how dark a card is under its name, which way leads into a
   letter, and where the sign is black. So those browsers get the plain page */
function readsBack() {
  const pen = Object.assign(document.createElement('canvas'), { width: 2, height: 2 }).getContext('2d', { willReadFrequently: true });
  pen.fillStyle = '#808080';
  pen.fillRect(0, 0, 2, 2);
  return pen.getImageData(0, 0, 2, 2).data.every((v, i) => Math.abs(v - (i % 4 < 3 ? 128 : 255)) < 16);      // a little is off in many of them, and does no harm
}

export function createStage(canvas) {
  if (!readsBack()) return null;
  /* no alpha: the ground is painted too, and the page's text blends with it.
     The caveat: where the processor would have to draw it all, the plain page
     is the better one. */
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const stage = { gl, canvas, dpr: 1, width: 0, height: 0 };
  let share = 1, lates = [];        // the share of the full sharpness, see pace()

  /* CSS pixels, and on many screens not a whole number of them. The canvas covers
     the tallest screen a phone can have, so its address bar can slide in and out
     without a new size every time. */
  stage.fit = () => {
    const { width: w, height: h } = canvas.getBoundingClientRect();
    const dpr = Math.min(sharpest(w, h), window.devicePixelRatio || 1) * share;
    if (w === stage.width && h === stage.height && dpr === stage.dpr) return;
    Object.assign(stage, { width: w, height: h, dpr });
    lates = [];
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  };

  /* ---- shaders ---------------------------------------------------------- */
  let parallel = gl.getExtension('KHR_parallel_shader_compile');

  /* each is compiled once, however often the scenes start again */
  const made = new Map();
  stage.program = (vertex, fragment) => {
    const key = vertex + fragment;
    if (!made.has(key)) made.set(key, compile(vertex, fragment));
    return made.get(key);
  };
  function compile(vertex, fragment) {
    const id = gl.createProgram();
    const parts = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, code]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, `#version 300 es\nprecision highp float;\nprecision highp sampler2DArray;\n${code}`);
      gl.compileShader(s);
      gl.attachShader(id, s);
      return s;
    });
    gl.linkProgram(id);

    const places = new Map();
    const at = (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(id, name));
      return places.get(name);
    };
    return {
      id,
      /* asking before the driver has finished would hold up the page */
      done: () => !parallel || gl.getProgramParameter(id, parallel.COMPLETION_STATUS_KHR),
      check() {
        if (gl.getProgramParameter(id, gl.LINK_STATUS) || gl.isContextLost()) return;
        throw new Error(`shader: ${gl.getProgramInfoLog(id)} ${parts.map((s) => gl.getShaderInfoLog(s) || '').join(' ')}`);
      },
      /* { name: number, or list of 2 to 4 numbers, or a 3 x 3 matrix } */
      use(values = {}) {
        gl.useProgram(id);
        for (const [name, v] of Object.entries(values)) {
          if (typeof v === 'number') gl.uniform1f(at(name), v);
          else if (v.length === 9) gl.uniformMatrix3fv(at(name), false, v);
          else gl[`uniform${v.length}fv`](at(name), v);
        }
      },
      unit: (name, n) => gl.uniform1i(at(name), n),
    };
  }

  /* a square from 0 to 1, for everything that is flat */
  let square = null;
  stage.square = () => {
    if (!square) {
      square = gl.createVertexArray();
      gl.bindVertexArray(square);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(square);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };

  stage.compiled = async (programs) => {
    while (!programs.every((p) => p.done()) && !gl.isContextLost()) await new Promise((r) => (document.hidden ? setTimeout(r, 100) : requestAnimationFrame(r)));     // a tab in the background has no frames
    programs.forEach((p) => p.check());
  };

  /* ---- the loop -----------------------------------------------------------
     draw() gets the seconds since the picture before, and answers for how many
     seconds its picture may stand: 0 for "the next one at once", null for "until
     somebody asks". A slow turn looks the same with fewer pictures, and a
     battery lasts longer. */
  let raf = 0, asked = 0, last = 0, due = 0, ratio = window.devicePixelRatio;      // asked: when the browser was asked for its next frame
  stage.before = () => false;       // called for every frame of the screen, drawn or not. True: something moves, so draw this one
  stage.draw = () => null;
  stage.onSize = () => {};          // the canvas wants another size
  stage.onWeak = () => {};          // even the smallest is too much for this machine
  stage.works = false;              // a scene sets this if it has worked something out beside its picture: that time says nothing about the graphics card
  const soon = () => { if (!raf) { raf = requestAnimationFrame(frame); asked = performance.now(); } };
  function frame(now) {
    raf = 0;
    const moving = stage.before(now);
    if (moving) due = 0;
    if (now < due) { soon(); return; }
    const passed = last ? Math.max(0, now - last) : 0;      // never below 0: on a busy phone ask() has drawn a picture after this frame had begun
    if (passed && !stage.works) pace(passed - Math.max(0, due - last));
    stage.works = false;
    if (ratio !== window.devicePixelRatio) { ratio = window.devicePixelRatio; stage.onSize(); }    // another monitor
    const stands = gl.isContextLost() ? null : stage.draw(Math.min(0.05, passed / 1000));    // a tab that was away doesn't jump
    const goes = stands !== null || moving;
    last = goes ? now : 0;
    due = now + (stands || 0) * 1000;
    if (goes) soon();
  }

  /* A graphics card that can't keep up gets fewer pixels, in steps, rather than fewer
     pictures. If a quarter of them is no quicker, the pixels were not the reason (a phone
     that saves power draws only 30 pictures a second, or the computer is busy with something
     else): they come back, and the next try is later, each time after three times as long.
     When all is quick again the sharpness comes back too, and if that was too early, it
     takes longer the next time. The plain page only comes after 4.5 s that were far too
     slow, and after fewer pixels were tried. A picture a second is not a slow card but a
     browser that holds back, because nobody can see the window, or a computer that hangs:
     such a picture doesn't count. late: how many milliseconds a picture came after it was
     wanted */
  let was = 0, from = 1, vain = 0, wait = 5000, up = 0, down = 0, rose = 0, slow = 0;      // was: the longest time since it became slow, 0 while it isn't. from: the share it had then. rose: when the sharpness last came back
  function pace(late) {
    if (late > 900 || lates.push(late) < 16) return;
    const now = lates.sort((x, y) => x - y)[8], all = lates.reduce((x, y) => x + y), t = performance.now(), before = share, least = share < 0.4;
    lates = [];
    if (now <= 26) {
      was = 0;
      if (now < 20 && share < 1 && t > up) { share = Math.min(1, share / 0.7); rose = t; }
    } else if (was && (least || share < 0.6 * from) && now > was * 0.85) {
      share = from;
      was = 0; vain = now; down = t + wait; wait *= 3;
    } else if (!least && (was || (t > down && Math.abs(now - vain) > 0.1 * vain))) {
      if (!was) { from = share; if (rose) wait = t - rose < 4000 ? wait * 3 : 5000; rose = 0; }
      was = Math.max(was, now);
      share *= 0.7;
      up = t + wait;
    }
    slow = now > 70 ? slow + all : 0;
    if (slow > 4500 && (least || vain)) stage.onWeak();
    else if (share !== before) stage.onSize();
  }

  /* a picture that stands still may take as long as it likes */
  stage.sharp = () => { const less = share < 1; if (less) { share = 1; stage.onSize(); } return less; };
  /* In a frame on another page a browser can hold the frames of the screen back for seconds, although somebody is
     scrolling there. Then the picture is drawn at once */
  stage.ask = () => {
    due = 0;
    if (!raf || document.hidden || performance.now() - asked < 200) { soon(); return; }
    cancelAnimationFrame(raf);
    frame(performance.now());
  };
  stage.rest = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };

  /* ---- a lost graphics card --------------------------------------------- */
  stage.onLost = () => {};
  stage.onBack = () => {};
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stage.rest(); stage.onLost(); });
  canvas.addEventListener('webglcontextrestored', () => {
    parallel = gl.getExtension('KHR_parallel_shader_compile');
    stage.width = 0;
    square = null;
    made.clear();
    stage.onBack();
  });

  return stage;
}
