import { PALETTES } from "@/lib/ripple/palettes";

export type RippleLive = {
  viscosity: number;
  intensity: number;
  paletteIndex: number;
  clearRequested: boolean;
  reducedMotion: boolean;
};

export type RippleEngine = {
  start: () => void;
  destroy: () => void;
};

const STEP = 1 / 120;
const MAX_STEPS = 4;
const MAX_DROPS = 32;

const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const SIM = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uState;
uniform vec2 uSimSize;
uniform float uViscosity;
uniform float uPacked;
uniform float uClear;
uniform int uDropCount;
uniform vec4 uDrops[${MAX_DROPS}];

vec2 encode16(float f) {
  float v = clamp(f, 0.0, 254.0 / 255.0);
  vec2 enc = vec2(1.0, 255.0) * v;
  enc = fract(enc);
  enc -= enc.yy * vec2(1.0 / 255.0, 0.0);
  return enc;
}

vec4 encodeState(float h, float vel) {
  if (uPacked > 0.5) {
    float hn = clamp(h / 2.4 + 0.5, 0.0, 1.0);
    float vn = clamp(vel / 2.4 + 0.5, 0.0, 1.0);
    return vec4(encode16(hn), encode16(vn));
  }
  return vec4(h, vel, 0.0, 1.0);
}

vec2 fetchHV(ivec2 c) {
  ivec2 size = ivec2(uSimSize);
  c = clamp(c, ivec2(0), size - 1);
  vec4 t = texelFetch(uState, c, 0);
  if (uPacked > 0.5) {
    float hn = dot(t.rg, vec2(1.0, 1.0 / 255.0));
    float vn = dot(t.ba, vec2(1.0, 1.0 / 255.0));
    return vec2((hn - 0.5) * 2.4, (vn - 0.5) * 2.4);
  }
  return t.rg;
}

void main() {
  if (uClear > 0.5) {
    fragColor = encodeState(0.0, 0.0);
    return;
  }

  ivec2 tc = ivec2(gl_FragCoord.xy);
  vec2 center = fetchHV(tc);
  float hL = fetchHV(tc + ivec2(-1, 0)).x;
  float hR = fetchHV(tc + ivec2(1, 0)).x;
  float hU = fetchHV(tc + ivec2(0, 1)).x;
  float hD = fetchHV(tc + ivec2(0, -1)).x;
  float hC = center.x;
  float vC = center.y;

  float damp = mix(0.9985, 0.972, clamp(uViscosity, 0.0, 1.0));
  float hPrev = hC - vC;
  float hNext = ((hL + hR + hU + hD) * 0.5 - hPrev) * damp;
  float avg = (hL + hR + hU + hD) * 0.25;
  hNext = mix(hNext, avg, clamp(uViscosity, 0.0, 1.0) * 0.08);

  vec2 uv = gl_FragCoord.xy / uSimSize;
${Array.from({ length: MAX_DROPS }, (_, i) => `  if (uDropCount > ${i}) {
    vec2 d${i} = (uv - uDrops[${i}].xy) * uSimSize;
    float r${i} = max(uDrops[${i}].w, 1.0);
    hNext += uDrops[${i}].z * exp(-dot(d${i}, d${i}) / (r${i} * r${i}));
  }`).join("\n")}

  float vNext = hNext - hC;
  float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float sponge = smoothstep(0.0, 0.055, edge);
  hNext *= mix(0.9, 1.0, sponge);
  vNext *= mix(0.82, 1.0, sponge);

  hNext = clamp(hNext, -1.15, 1.15);
  vNext = clamp(vNext, -1.15, 1.15);
  if (hNext != hNext) hNext = 0.0;
  if (vNext != vNext) vNext = 0.0;
  fragColor = encodeState(hNext, vNext);
}
`;

const DISPLAY = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uState;
uniform vec2 uSimSize;
uniform float uTime;
uniform float uPacked;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uSpec;

float decodeH(ivec2 c) {
  ivec2 size = ivec2(uSimSize);
  c = clamp(c, ivec2(0), size - 1);
  vec4 t = texelFetch(uState, c, 0);
  if (uPacked > 0.5) {
    float hn = dot(t.rg, vec2(1.0, 1.0 / 255.0));
    return (hn - 0.5) * 2.4;
  }
  return t.r;
}

float sampleH(vec2 uv) {
  vec2 p = uv * uSimSize - 0.5;
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float h00 = decodeH(i);
  float h10 = decodeH(i + ivec2(1, 0));
  float h01 = decodeH(i + ivec2(0, 1));
  float h11 = decodeH(i + ivec2(1, 1));
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}

void main() {
  vec2 uv = vUv;
  vec2 texel = 1.0 / uSimSize;
  float h = sampleH(uv);
  float hL = sampleH(uv - vec2(texel.x, 0.0));
  float hR = sampleH(uv + vec2(texel.x, 0.0));
  float hD = sampleH(uv - vec2(0.0, texel.y));
  float hU = sampleH(uv + vec2(0.0, texel.y));
  float dx = hR - hL;
  float dy = hU - hD;

  float wobble = sin(uv.x * 5.5 + uTime * 0.18) * 0.012;
  vec3 N = normalize(vec3((-dx + wobble) * 16.0, 1.0, -dy * 16.0));
  vec3 V = vec3(0.0, 1.0, 0.15);
  vec3 L = normalize(vec3(0.42 + 0.08 * sin(uTime * 0.17), 0.86, 0.26 * cos(uTime * 0.13)));
  float diff = clamp(dot(N, L), 0.0, 1.0);
  vec3 H = normalize(L + normalize(V));
  float spec = pow(clamp(dot(N, H), 0.0, 1.0), 64.0);
  float fres = pow(1.0 - clamp(dot(N, normalize(V)), 0.0, 1.0), 3.0);

  float lift = smoothstep(0.0, 1.0, uv.y);
  vec3 col = mix(uDeep, uMid, lift * 0.92);
  col = mix(col, uDeep * 0.62, smoothstep(0.02, -0.28, h));
  col = mix(col, uShallow, smoothstep(0.03, 0.34, h));
  col *= 0.7 + 0.42 * diff;
  col += uSpec * spec * 0.85;
  col = mix(col, uSpec, fres * 0.32);

  float slope = length(vec2(dx, dy));
  float foam = smoothstep(0.16, 0.5, abs(h)) * smoothstep(0.02, 0.18, slope);
  col = mix(col, uFoam, foam * 0.72);

  vec2 ruv = uv + vec2(dx, -dy) * 1.8;
  float ca = sin(ruv.x * 52.0 + uTime * 0.65) + sin(ruv.y * 44.0 - uTime * 0.5 + ruv.x * 10.0);
  ca = smoothstep(-0.15, 1.45, ca);
  col += uShallow * ca * 0.045;
  col += uSpec * lift * 0.035;

  vec2 p = uv * 2.0 - 1.0;
  float vig = smoothstep(1.28, 0.28, dot(p, p));
  col *= mix(0.78, 1.0, vig);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer };

type Point = { x: number; y: number };

type Trail = { points: Point[]; tap: boolean; ended: boolean };

function must<T>(value: T | null, message: string): T {
  if (value === null) throw new Error(message);
  return value;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string, name: string): WebGLShader {
  const shader = must(gl.createShader(type), `无法创建着色器 ${name}`);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "";
    gl.deleteShader(shader);
    throw new Error(`${name} 编译失败: ${log}`);
  }
  return shader;
}

function link(gl: WebGL2RenderingContext, vs: WebGLShader, fs: WebGLShader, name: string): WebGLProgram {
  const program = must(gl.createProgram(), `无法创建程序 ${name}`);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.bindAttribLocation(program, 1, "aUv");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? "";
    gl.deleteProgram(program);
    throw new Error(`${name} 链接失败: ${log}`);
  }
  return program;
}

function makeTarget(gl: WebGL2RenderingContext, w: number, h: number, packed: boolean): Target {
  const tex = must(gl.createTexture(), "无法创建纹理");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (packed) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = must(gl.createFramebuffer(), "无法创建帧缓冲");
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    throw new Error(`帧缓冲不完整 (${status})`);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo };
}

function pointsAlong(pts: Point[], count: number): Point[] {
  const lens = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    lens.push(lens[i - 1] + Math.hypot(dx, dy));
  }
  const total = lens[lens.length - 1] ?? 0;
  const out: Point[] = [];
  for (let k = 0; k < count; k++) {
    const target = ((k + 0.5) / count) * total;
    let i = 1;
    while (i < lens.length - 1 && (lens[i] ?? 0) < target) i += 1;
    const start = lens[i - 1] ?? 0;
    const end = lens[i] ?? start;
    const span = end - start;
    const t = span <= 0.0001 ? 0 : (target - start) / span;
    const a = pts[i - 1];
    const b = pts[i];
    if (!a || !b) continue;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function requireContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const base: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  };
  const context =
    canvas.getContext("webgl2", { ...base, powerPreference: "high-performance" }) ??
    canvas.getContext("webgl2", base);
  if (!context) throw new Error("当前浏览器不支持 WebGL2，无法显示水面。");
  return context;
}

export function createRippleEngine(canvas: HTMLCanvasElement, live: RippleLive): RippleEngine {
  const gl = requireContext(canvas);

  const floatOK = Boolean(gl.getExtension("EXT_color_buffer_float"));
  let packed = !floatOK;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT, "顶点");
  const sim = link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, SIM, "模拟"), "模拟");
  const display = link(gl, vs, compile(gl, gl.FRAGMENT_SHADER, DISPLAY, "绘制"), "绘制");

  const buffer = must(gl.createBuffer(), "无法创建缓冲");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 0, 0, 3, -1, 2, 0, -1, 3, 0, 2]),
    gl.STATIC_DRAW,
  );
  const vao = must(gl.createVertexArray(), "无法创建顶点数组");
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
  gl.bindVertexArray(null);

  const simLoc = {
    state: gl.getUniformLocation(sim, "uState"),
    simSize: gl.getUniformLocation(sim, "uSimSize"),
    viscosity: gl.getUniformLocation(sim, "uViscosity"),
    packed: gl.getUniformLocation(sim, "uPacked"),
    clear: gl.getUniformLocation(sim, "uClear"),
    dropCount: gl.getUniformLocation(sim, "uDropCount"),
    drops: gl.getUniformLocation(sim, "uDrops"),
  };
  const viewLoc = {
    state: gl.getUniformLocation(display, "uState"),
    simSize: gl.getUniformLocation(display, "uSimSize"),
    time: gl.getUniformLocation(display, "uTime"),
    packed: gl.getUniformLocation(display, "uPacked"),
    deep: gl.getUniformLocation(display, "uDeep"),
    mid: gl.getUniformLocation(display, "uMid"),
    shallow: gl.getUniformLocation(display, "uShallow"),
    foam: gl.getUniformLocation(display, "uFoam"),
    spec: gl.getUniformLocation(display, "uSpec"),
  };

  let targets: [Target, Target] | null = null;
  let read = 0;
  let simW = 0;
  let simH = 0;
  let didSeed = false;
  let dropCount = 0;
  const dropData = new Float32Array(MAX_DROPS * 4);
  const pointers = new Map<number, Trail>();
  let acc = 0;
  let last = performance.now();
  let raf = 0;
  let running = false;
  let destroyed = false;

  function alloc(w: number, h: number, usePacked: boolean): [Target, Target] {
    return [makeTarget(gl!, w, h, usePacked), makeTarget(gl!, w, h, usePacked)];
  }

  function ensureSize(): boolean {
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    if (cssW < 2 || cssH < 2) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bufW = Math.max(1, Math.round(cssW * dpr));
    const bufH = Math.max(1, Math.round(cssH * dpr));
    const maxSide = 560;
    const longSide = Math.max(cssW, cssH);
    const simScale = Math.min(1, maxSide / longSide);
    const nextW = Math.max(64, Math.round(cssW * simScale));
    const nextH = Math.max(64, Math.round(cssH * simScale));
    if (canvas.width !== bufW) canvas.width = bufW;
    if (canvas.height !== bufH) canvas.height = bufH;
    if (targets && nextW === simW && nextH === simH) return true;

    if (targets) {
      for (const target of targets) {
        gl!.deleteFramebuffer(target.fbo);
        gl!.deleteTexture(target.tex);
      }
    }
    try {
      targets = alloc(nextW, nextH, packed);
    } catch {
      packed = true;
      canvas.dataset.gl = "packed";
      targets = alloc(nextW, nextH, true);
    }
    simW = nextW;
    simH = nextH;
    read = 0;
    step(true);
    step(true);
    return true;
  }

  function step(clear: boolean): void {
    if (!targets) return;
    const write = 1 - read;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[write].fbo);
    gl.viewport(0, 0, simW, simH);
    gl.useProgram(sim);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets[read].tex);
    gl.uniform1i(simLoc.state, 0);
    gl.uniform2f(simLoc.simSize, simW, simH);
    gl.uniform1f(simLoc.viscosity, live.viscosity);
    gl.uniform1f(simLoc.packed, packed ? 1 : 0);
    gl.uniform1f(simLoc.clear, clear ? 1 : 0);
    gl.uniform1i(simLoc.dropCount, clear ? 0 : dropCount);
    if (!clear && dropCount > 0) gl.uniform4fv(simLoc.drops, dropData);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    read = write;
  }

  function draw(): void {
    if (!targets) return;
    const palette = PALETTES[live.paletteIndex] ?? PALETTES[0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(display);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targets[read].tex);
    gl.uniform1i(viewLoc.state, 0);
    gl.uniform2f(viewLoc.simSize, simW, simH);
    gl.uniform1f(viewLoc.time, live.reducedMotion ? 0 : performance.now() * 0.001);
    gl.uniform1f(viewLoc.packed, packed ? 1 : 0);
    gl.uniform3f(viewLoc.deep, palette.deep[0], palette.deep[1], palette.deep[2]);
    gl.uniform3f(viewLoc.mid, palette.mid[0], palette.mid[1], palette.mid[2]);
    gl.uniform3f(viewLoc.shallow, palette.shallow[0], palette.shallow[1], palette.shallow[2]);
    gl.uniform3f(viewLoc.foam, palette.foam[0], palette.foam[1], palette.foam[2]);
    gl.uniform3f(viewLoc.spec, palette.spec[0], palette.spec[1], palette.spec[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function writeDrop(slot: number, uvx: number, uvy: number, amp: number, radius: number): void {
    const o = slot * 4;
    dropData[o] = uvx;
    dropData[o + 1] = uvy;
    dropData[o + 2] = amp;
    dropData[o + 3] = radius;
  }

  function consume(cssW: number, cssH: number): void {
    const intensity = Math.min(1, Math.max(0, live.intensity));
    const tapAmp = -(0.16 + intensity * 0.78);
    const cssRadius = 18 + intensity * 40;
    const simRadius = cssRadius * (simW / cssW);
    let slot = 0;

    const pushCss = (x: number, y: number, amp: number, radius: number) => {
      if (slot >= MAX_DROPS) return;
      writeDrop(
        slot,
        Math.min(1, Math.max(0, x / cssW)),
        Math.min(1, Math.max(0, 1 - y / cssH)),
        amp,
        radius,
      );
      slot += 1;
    };

    if (!didSeed && pointers.size === 0) {
      const base = Math.min(simW, simH) * 0.055;
      writeDrop(slot++, 0.34, 0.73, -0.7, base);
      writeDrop(slot++, 0.66, 0.62, -0.42, base * 0.7);
      writeDrop(slot++, 0.5, 0.84, -0.5, base * 0.82);
    }
    didSeed = true;

    for (const trail of pointers.values()) {
      if (slot >= MAX_DROPS) break;
      if (trail.tap && trail.points.length === 1) {
        const point = trail.points[0];
        if (point) pushCss(point.x, point.y, tapAmp, simRadius);
        trail.tap = false;
        continue;
      }
      const pts = trail.points;
      if (pts.length < 2) continue;
      let total = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        if (!a || !b) continue;
        total += Math.hypot(b.x - a.x, b.y - a.y);
      }
      const last = pts[pts.length - 1];
      if (!last || total < 1) {
        if (last) trail.points = [last];
        continue;
      }
      const spacing = cssRadius * 0.45;
      const room = MAX_DROPS - slot;
      const wanted = Math.max(1, Math.ceil(total / spacing));
      const count = Math.min(room, wanted);
      const step = total / count;
      const mag = Math.min(Math.abs(tapAmp), Math.abs(tapAmp) * 0.5 * (step / spacing));
      const rad = Math.min(simRadius * 2.5, Math.max(simRadius, step * 0.7 * (simW / cssW)));
      for (const point of pointsAlong(pts, count)) pushCss(point.x, point.y, -mag, rad);
      trail.points = [last];
    }

    for (const [id, trail] of pointers) {
      if (trail.ended) pointers.delete(id);
    }
    dropCount = slot;
  }

  function frame(now: number): void {
    if (!running || destroyed) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!gl.isContextLost() && ensureSize()) {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (live.clearRequested) {
        live.clearRequested = false;
        for (const trail of pointers.values()) {
          const lastPoint = trail.points[trail.points.length - 1];
          trail.points = lastPoint ? [lastPoint] : [];
          trail.tap = false;
        }
        dropCount = 0;
        step(true);
        step(true);
        acc = 0;
      } else {
        acc += dt;
        let steps = 0;
        while (acc >= STEP && steps < MAX_STEPS) {
          if (steps === 0) consume(cssW, cssH);
          else dropCount = 0;
          step(false);
          acc -= STEP;
          steps += 1;
        }
      }
      draw();
      canvas.dataset.ready = "1";
    }
    raf = requestAnimationFrame(frame);
  }

  function toLocal(ev: PointerEvent, rect: DOMRect): Point {
    return {
      x: Math.min(rect.width, Math.max(0, ev.clientX - rect.left)),
      y: Math.min(rect.height, Math.max(0, ev.clientY - rect.top)),
    };
  }

  function onDown(ev: PointerEvent): void {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    const rect = canvas.getBoundingClientRect();
    pointers.set(ev.pointerId, { points: [toLocal(ev, rect)], tap: true, ended: false });
  }

  function onMove(ev: PointerEvent): void {
    const trail = pointers.get(ev.pointerId);
    if (!trail || trail.ended) return;
    if (ev.pointerType === "mouse" && ev.buttons === 0) {
      trail.ended = true;
      return;
    }
    ev.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const list = ev.getCoalescedEvents?.() ?? [];
    const events = list.length > 0 ? list : [ev];
    for (const item of events) {
      const point = toLocal(item, rect);
      const prev = trail.points[trail.points.length - 1];
      if (prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 0.5) continue;
      trail.tap = false;
      trail.points.push(point);
      if (trail.points.length > 120) trail.points.splice(1, 1);
    }
  }

  function onUp(ev: PointerEvent): void {
    const trail = pointers.get(ev.pointerId);
    if (!trail || trail.ended) return;
    trail.ended = true;
  }

  function onContext(ev: Event): void {
    ev.preventDefault();
  }

  function onVisibility(): void {
    if (!running || destroyed) return;
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      return;
    }
    if (raf === 0) {
      last = performance.now();
      acc = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  canvas.addEventListener("pointerdown", onDown, { passive: false });
  canvas.addEventListener("pointermove", onMove, { passive: false });
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("lostpointercapture", onUp);
  canvas.addEventListener("contextmenu", onContext);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  document.addEventListener("visibilitychange", onVisibility);
  canvas.dataset.gl = packed ? "packed" : "float";

  return {
    start() {
      if (running || destroyed) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    destroy() {
      destroyed = true;
      running = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("lostpointercapture", onUp);
      canvas.removeEventListener("contextmenu", onContext);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("visibilitychange", onVisibility);
      if (targets) {
        for (const target of targets) {
          gl.deleteFramebuffer(target.fbo);
          gl.deleteTexture(target.tex);
        }
        targets = null;
      }
      gl.deleteProgram(sim);
      gl.deleteProgram(display);
      gl.deleteShader(vs);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
    },
  };
}
