'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { Mesh, Program, Renderer, Triangle } from 'ogl';

const MAX_COLORS = 8;

const DEFAULT_COLORS = [
  '#faf5ea',
  '#9ae0be',
  '#fce8c5',
  '#f9b560',
  '#f37f40',
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const parsed = /^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(full);
  if (!parsed) return [0.98, 0.96, 0.92];
  return [
    parseInt(parsed[1], 16) / 255,
    parseInt(parsed[2], 16) / 255,
    parseInt(parsed[3], 16) / 255,
  ];
}

function packColors(colors: string[], lightMode: boolean): { list: [number, number, number][]; count: number } {
  const raw = colors.length >= 2 ? colors.slice(0, MAX_COLORS) : DEFAULT_COLORS;
  const ordered = lightMode ? ['#ffffff', ...raw.slice(1).reverse()] : raw;
  const list: [number, number, number][] = [];
  for (let i = 0; i < MAX_COLORS; i++) {
    list.push(hexToRgb(ordered[Math.min(i, ordered.length - 1)]));
  }
  return { list, count: ordered.length };
}

const vertex = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Flowing grainy gradient inspired by reactbits.dev/backgrounds/grainient:
// multi-stop palette, domain-warped silk waves, satin fold shading, fine film
// grain, gentle cursor stir, and a mathematically seamless periodic loop.
const fragment = `#version 300 es
precision highp float;

uniform vec2 iResolution;
uniform float uPhase; // 0 .. 2*PI seamless loop phase
uniform float uFrame; // monotonic frame counter for subtle film grain
uniform vec3 uColor0;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
uniform vec3 uColor4;
uniform vec3 uColor5;
uniform vec3 uColor6;
uniform vec3 uColor7;
uniform int uColorCount;
uniform int uType; // 0 = linear, 1 = radial
uniform float uAngle;
uniform float uBands;
uniform float uSoftness;
uniform float uFlow;
uniform float uScale;
uniform float uSilk;
uniform float uGrainAmount;
uniform float uGrainSize;
uniform int uGrainAnimated;
uniform float uContrast;
uniform float uSaturation;
uniform float uVariation;
uniform vec2 uPointer;
uniform vec2 uPointerVel;
uniform float uStir;
uniform vec2 uSwirlPos;
uniform float uSwirlStrength;

out vec4 fragColor;

const float TAU = 6.28318530718;

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

// Smooth gradient noise (Perlin-style) for organic silk folds.
float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Circular phase-orbit FBM: every octave returns to its exact origin after 2*PI.
float periodicFbm(vec2 p, float phase, float seed) {
  float value = 0.0;
  float amp = 0.54;
  float freq = 1.0;
  for (int i = 0; i < 3; i++) {
    float harmonic = float(i + 1);
    float a = phase * harmonic + seed * 1.7 + float(i) * 2.0943951;
    vec2 orbit = vec2(cos(a), sin(a)) * (0.42 / harmonic);
    value += amp * gnoise(p * freq + orbit + vec2(seed * 3.1, -seed * 2.3));
    p = rot2(0.58) * p;
    freq *= 1.95;
    amp *= 0.5;
  }
  return value;
}

vec3 colorAt(int i) {
  if (i <= 0) return uColor0;
  if (i == 1) return uColor1;
  if (i == 2) return uColor2;
  if (i == 3) return uColor3;
  if (i == 4) return uColor4;
  if (i == 5) return uColor5;
  if (i == 6) return uColor6;
  return uColor7;
}

vec3 samplePalette(float t, float softness) {
  float n = float(max(uColorCount - 1, 1));
  float scaled = clamp(t, 0.0, 1.0) * n;
  int idx = int(floor(scaled));
  int nextIdx = min(idx + 1, uColorCount - 1);
  float f = fract(scaled);
  // Softness controls how smooth vs posterized each color transition is.
  float halfW = mix(0.06, 0.5, clamp(softness, 0.0, 1.0));
  float blend = smoothstep(0.5 - halfW, 0.5 + halfW, f);
  return mix(colorAt(idx), colorAt(nextIdx), blend);
}

// Compute the warped scalar gradient coordinate and silk fold slope.
float evalField(vec2 uv, float ratio, float phase) {
  vec2 p = uv - 0.5;
  p.x *= ratio;

  // Interactive cursor stir + gentle click swirl.
  if (uStir > 0.001) {
    vec2 ptr = uPointer - 0.5;
    ptr.x *= ratio;
    vec2 dp = p - ptr;
    float d2 = dot(dp, dp);
    float influence = exp(-d2 * 4.5);
    p -= uPointerVel * influence * 0.22 * uStir;
    p = ptr + rot2(influence * length(uPointerVel) * 0.65 * uStir) * dp;
  }
  if (abs(uSwirlStrength) > 0.001) {
    vec2 sp = uSwirlPos - 0.5;
    sp.x *= ratio;
    vec2 ds = p - sp;
    float swirl = exp(-dot(ds, ds) * 5.0) * uSwirlStrength;
    p = sp + rot2(swirl) * ds;
  }

  vec2 q = p * max(uScale, 0.15);

  // Two-pass periodic domain warp for sweeping, marble-silk ribbons.
  float w1 = periodicFbm(q * 1.15, phase, uVariation);
  float w2 = periodicFbm(q * 1.15 + vec2(3.4, -2.1) + w1 * 0.65, phase, uVariation + 1.37);
  vec2 flowOffset = vec2(w1, w2) * (0.42 * uFlow);

  // Subtle harmonic wave undulation locked to the exact loop period.
  flowOffset.x += 0.08 * uFlow * sin(q.y * 2.6 + phase);
  flowOffset.y += 0.08 * uFlow * cos(q.x * 2.2 - phase);

  vec2 warped = p + flowOffset;

  float baseCoord;
  if (uType == 1) {
    // Radial: highlight sits in the center.
    baseCoord = 1.0 - clamp(length(warped) * 1.15, 0.0, 1.0);
  } else {
    // Linear: CSS-style angle (0 = bottom-to-top, 90 = left-to-right).
    float rad = radians(uAngle);
    vec2 dir = vec2(sin(rad), cos(rad));
    baseCoord = dot(warped, dir) * 0.68 + 0.5;
  }

  // Bands: mirror-repeat cleanly back and forth so edges stay seamless,
  // with a gentle periodic tide so the whole silk ribbon glides and loops.
  float banded = (baseCoord + 0.14 * sin(phase)) * max(uBands, 0.25);
  float pingPong = 1.0 - abs(mod(banded, 2.0) - 1.0);
  return clamp(pingPong, 0.0, 1.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  float ratio = iResolution.x / max(iResolution.y, 1.0);

  float field = evalField(uv, ratio, uPhase);
  vec3 col = samplePalette(field, uSoftness);

  // Satin silk shading along the flowing wave folds using screen-space
  // derivatives instead of re-evaluating the domain-warped FBM twice per pixel.
  if (uSilk > 0.001) {
    float eps = 0.008;
    float fx = dFdx(field) * (eps * iResolution.x);
    float fy = dFdy(field) * (eps * iResolution.y);
    vec3 normal = normalize(vec3(-fx * 18.0, -fy * 18.0, 1.0));
    vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.75));
    float sheen = clamp(dot(normal, lightDir), 0.0, 1.0);
    float spec = pow(sheen, 4.0) - 0.32;
    // Brighten crests with warm sunlit ivory, subtly deepen troughs without mud.
    col += vec3(1.0, 0.985, 0.95) * (spec * 0.26 * uSilk);
  }

  // Contrast & saturation polish.
  col = (col - 0.5) * uContrast + 0.5;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);

  // Tactile film grain (optionally gently animated).
  if (uGrainAmount > 0.0001) {
    vec2 gCoord = floor(gl_FragCoord.xy / max(uGrainSize, 0.5));
    float tSeed = uGrainAnimated == 1 ? mod(uFrame, 97.0) * 0.137 : 0.0;
    float n1 = fract(sin(dot(gCoord + tSeed, vec2(12.9898, 78.233))) * 43758.5453);
    float n2 = fract(sin(dot(gCoord - tSeed * 0.7, vec2(39.346, 11.135))) * 24634.6345);
    // Triangular distribution feels like organic silver-halide film grain.
    float grain = (n1 + n2 - 1.0);
    col += grain * uGrainAmount * 0.72;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export interface GrainientProps {
  /** Two to eight hex colors, from base to highlight. */
  colors?: string[];
  type?: 'linear' | 'radial';
  /** Direction of linear gradient in degrees (0 = bottom-to-top, 90 = left-to-right). */
  angle?: number;
  bands?: number;
  softness?: number;
  flow?: number;
  scale?: number;
  /** Speed multiplier for the seamless wave loop. */
  speed?: number;
  /** Exact seamless loop period in seconds at speed = 1. */
  loopDuration?: number;
  silk?: number;
  grainAmount?: number;
  grainSize?: number;
  grainAnimated?: boolean;
  contrast?: number;
  saturation?: number;
  variation?: number;
  interactive?: boolean;
  stir?: number;
  clickSwirl?: boolean;
  lightMode?: boolean;
  dpr?: number;
  /** Extra height above the hero, as a fraction of its height (for overscroll). */
  bleedTop?: number;
  className?: string;
  style?: CSSProperties;
}

export default function Grainient({
  colors = DEFAULT_COLORS,
  type = 'linear',
  angle = 52,
  bands = 1.25,
  softness = 0.92,
  flow = 1.05,
  scale = 1.0,
  speed = 1.0,
  loopDuration = 16,
  silk = 0.34,
  grainAmount = 0.065,
  grainSize = 1.25,
  grainAnimated = true,
  contrast = 1.04,
  saturation = 1.08,
  variation = 0.2,
  interactive = true,
  stir = 0.75,
  clickSwirl = true,
  lightMode = false,
  dpr,
  bleedTop = 0,
  className,
  style,
}: GrainientProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const configRef = useRef({
    colors,
    type,
    angle,
    bands,
    softness,
    flow,
    scale,
    speed,
    loopDuration,
    silk,
    grainAmount,
    grainSize,
    grainAnimated,
    contrast,
    saturation,
    variation,
    interactive,
    stir,
    clickSwirl,
    lightMode,
    dpr,
    bleedTop,
  });

  useEffect(() => {
    configRef.current = {
      colors,
      type,
      angle,
      bands,
      softness,
      flow,
      scale,
      speed,
      loopDuration,
      silk,
      grainAmount,
      grainSize,
      grainAnimated,
      contrast,
      saturation,
      variation,
      interactive,
      stir,
      clickSwirl,
      lightMode,
      dpr,
      bleedTop,
    };
  }, [
    colors,
    type,
    angle,
    bands,
    softness,
    flow,
    scale,
    speed,
    loopDuration,
    silk,
    grainAmount,
    grainSize,
    grainAnimated,
    contrast,
    saturation,
    variation,
    interactive,
    stir,
    clickSwirl,
    lightMode,
    dpr,
    bleedTop,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initial = configRef.current;
    let renderer: Renderer;
    try {
      const targetDpr = initial.dpr ?? Math.min(window.devicePixelRatio || 1, 1);
      renderer = new Renderer({
        webgl: 2,
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        autoClear: false,
        dpr: targetDpr,
      });
    } catch {
      return; // CSS fallback in .hero::before handles non-WebGL environments.
    }

    const gl = renderer.gl;
    if (!gl) return;

    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    container.appendChild(canvas);

    const packed = packColors(initial.colors, initial.lightMode);
    const program = new Program(gl, {
      vertex,
      fragment,
      uniforms: {
        iResolution: { value: new Float32Array([1, 1]) },
        uPhase: { value: 0 },
        uFrame: { value: 0 },
        uColor0: { value: new Float32Array(packed.list[0]) },
        uColor1: { value: new Float32Array(packed.list[1]) },
        uColor2: { value: new Float32Array(packed.list[2]) },
        uColor3: { value: new Float32Array(packed.list[3]) },
        uColor4: { value: new Float32Array(packed.list[4]) },
        uColor5: { value: new Float32Array(packed.list[5]) },
        uColor6: { value: new Float32Array(packed.list[6]) },
        uColor7: { value: new Float32Array(packed.list[7]) },
        uColorCount: { value: packed.count },
        uType: { value: initial.type === 'radial' ? 1 : 0 },
        uAngle: { value: initial.angle },
        uBands: { value: initial.bands },
        uSoftness: { value: initial.softness },
        uFlow: { value: initial.flow },
        uScale: { value: initial.scale },
        uSilk: { value: initial.silk },
        uGrainAmount: { value: initial.grainAmount },
        uGrainSize: { value: initial.grainSize },
        uGrainAnimated: { value: initial.grainAnimated ? 1 : 0 },
        uContrast: { value: initial.contrast },
        uSaturation: { value: initial.saturation },
        uVariation: { value: initial.variation },
        uPointer: { value: new Float32Array([0.5, 0.5]) },
        uPointerVel: { value: new Float32Array([0, 0]) },
        uStir: { value: initial.interactive ? initial.stir : 0 },
        uSwirlPos: { value: new Float32Array([0.5, 0.5]) },
        uSwirlStrength: { value: 0 },
      },
    });

    const geometry = new Triangle(gl);
    const mesh = new Mesh(gl, { geometry, program });
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const render = () => renderer.render({ scene: mesh });

    const setSize = () => {
      const cfg = configRef.current;
      const { width, height } = container.getBoundingClientRect();
      const maxDpr = cfg.dpr ?? Math.min(window.devicePixelRatio || 1, 1);
      renderer.dpr = Math.min(maxDpr, 960 / Math.max(1, width));
      renderer.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
      const res = program.uniforms.iResolution.value as Float32Array;
      res[0] = gl.drawingBufferWidth;
      res[1] = gl.drawingBufferHeight / (1 + cfg.bleedTop);
      render();
    };

    const resizeObserver = new ResizeObserver(setSize);
    resizeObserver.observe(container);
    setSize();

    // Smooth cursor stir state (passive window listeners so pointer-events stay none).
    let targetX = 0.5;
    let targetY = 0.5;
    let smoothX = 0.5;
    let smoothY = 0.5;
    let velX = 0;
    let velY = 0;
    let swirlStrength = 0;
    let hasPointer = false;

    const toLocalUv = (clientX: number, clientY: number): [number, number] | null => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const x = (clientX - rect.left) / rect.width;
      // Map visible hero height (accounting for bleedTop above the frame).
      const visibleTop = rect.top + rect.height * (configRef.current.bleedTop / (1 + configRef.current.bleedTop));
      const visibleHeight = rect.height / (1 + configRef.current.bleedTop);
      const y = 1 - (clientY - visibleTop) / Math.max(1, visibleHeight);
      if (x < -0.1 || x > 1.1 || y < -0.1 || y > 1.1) return null;
      return [x, y];
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!visible || !configRef.current.interactive || motion.matches) return;
      const uv = toLocalUv(event.clientX, event.clientY);
      if (!uv) return;
      if (!hasPointer) {
        smoothX = uv[0];
        smoothY = uv[1];
        hasPointer = true;
      }
      targetX = uv[0];
      targetY = uv[1];
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!visible || !configRef.current.interactive || !configRef.current.clickSwirl || motion.matches) return;
      const uv = toLocalUv(event.clientX, event.clientY);
      if (!uv) return;
      const sp = program.uniforms.uSwirlPos.value as Float32Array;
      sp[0] = uv[0];
      sp[1] = uv[1];
      swirlStrength = 0.9;
    };

    let raf = 0;
    let visible = true;
    let previousNow = 0;
    let elapsed = 0;
    let grainTick = 0;
    let grainClock = 0;
    const FRAME_INTERVAL_MS = 1000 / 30;

    const loop = (now: number) => {
      if (previousNow && now - previousNow < FRAME_INTERVAL_MS - 1) {
        raf = requestAnimationFrame(loop);
        return;
      }
      if (!previousNow) previousNow = now;
      const dt = Math.min(0.05, (now - previousNow) / 1000);
      previousNow = now;

      const cfg = configRef.current;
      const period = Math.max(2, cfg.loopDuration);
      elapsed = (elapsed + dt * cfg.speed) % period;
      const phase = (elapsed / period) * Math.PI * 2;

      // Update film grain at ~14fps so it feels like 16mm film, not harsh static.
      grainClock += dt;
      if (grainClock >= 1 / 14) {
        grainTick = (grainTick + 1) % 97;
        grainClock = 0;
      }

      // Spring-damped cursor stir velocity.
      const dx = targetX - smoothX;
      const dy = targetY - smoothY;
      smoothX += dx * Math.min(1, dt * 6);
      smoothY += dy * Math.min(1, dt * 6);
      velX = velX * Math.exp(-dt * 4.2) + dx * 2.2;
      velY = velY * Math.exp(-dt * 4.2) + dy * 2.2;
      swirlStrength *= Math.exp(-dt * 2.2);

      program.uniforms.uPhase.value = phase;
      program.uniforms.uFrame.value = grainTick;
      const ptr = program.uniforms.uPointer.value as Float32Array;
      ptr[0] = smoothX;
      ptr[1] = smoothY;
      const pv = program.uniforms.uPointerVel.value as Float32Array;
      pv[0] = Math.max(-1.2, Math.min(1.2, velX));
      pv[1] = Math.max(-1.2, Math.min(1.2, velY));
      program.uniforms.uSwirlStrength.value = swirlStrength;

      render();
      raf = requestAnimationFrame(loop);
    };

    const syncPlayback = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      previousNow = 0;
      if (motion.matches) {
        program.uniforms.uPhase.value = 0;
        program.uniforms.uSwirlStrength.value = 0;
        render();
      } else if (visible && !document.hidden) {
        raf = requestAnimationFrame(loop);
      }
    };

    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    });
    intersectionObserver.observe(container);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    motion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    syncPlayback();

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      motion.removeEventListener('change', syncPlayback);
      document.removeEventListener('visibilitychange', syncPlayback);
      geometry.remove();
      program.remove();
      canvas.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  return <div ref={containerRef} aria-hidden="true" className={className} style={style} />;
}
