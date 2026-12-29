import { SEAL, TEAR_V } from './geometry';

const f = (n: number) => n.toFixed(4);

/** Colours are display-referred end to end, so artwork pixels are not re-graded. */
export const foilVertex = /* glsl */ `
attribute vec2 aEdge;               // x: distance to the torn line, y: torn line height
uniform float uAspect, uInflate, uTear, uTension, uOpen, uCurl, uStrip;
varying vec2 vUv;
varying vec3 vN, vT, vB, vWorld;
varying float vEdge, vSide, vTorn;

const float SEAL = ${f(SEAL)};

// Inflated pouch: flat seals, pillowed centre, sides drawn in where it is fullest
vec3 pouch(vec2 uv, float side, float tearV) {
  float c = 2.0 * uv.x - 1.0;
  float across = pow(max(0.0, 1.0 - pow(abs(c), 2.4)), 0.8);
  float t = clamp((uv.y - SEAL) / (1.0 - 2.0 * SEAL), 0.0, 1.0);
  float along = pow(max(0.0, 1.0 - pow(abs(2.0 * t - 1.0), 3.2)), 0.85);
  float full = along * uInflate;
  vec3 p = vec3((uv.x - 0.5) * uAspect, uv.y - 0.5, 0.0);
  p.x *= 1.0 - 0.03 * full;
  p.z = side * (0.0012 + 0.062 * across * full);

  // Pleats gathered by the crimp, shared by both sheets
  float fromSeal = min(abs(uv.y - SEAL), abs(1.0 - SEAL - uv.y));
  p.z += 0.0035 * sin(uv.x * 47.0 + 2.0 * sin(uv.x * 15.0)) * exp(-fromSeal * 16.0) * across;
  // The sealed ends are never perfectly flat
  p.z += 0.010 * sin(uv.x * 5.2 + uv.y * 3.0) * (1.0 - along);

  // Foil buckles and is pulled up around the tear front
  float d = abs(uv.y - tearV);
  float n = (uv.x - uTear) / 0.10;
  float near = exp(-n * n) * exp(-d * 13.0) * uTension;
  p.y += 0.012 * near;
  p.z += near * (0.022 + 0.010 * sin(uv.x * 70.0 + uv.y * 40.0));
  return p;
}

vec3 bodyShape(vec2 uv, float side, float tearV) {
  vec3 p = pouch(uv, side, tearV);
  // The mouth spreads behind the tear front, leaving the side seams joined
  float c = 2.0 * uv.x - 1.0;
  float d = max(0.0, tearV - uv.y);
  float torn = smoothstep(0.0, 0.16, uTear - uv.x);
  float lip = uOpen * torn * exp(-d * 7.0) * pow(max(0.0, 1.0 - c * c), 0.7);
  float flare = exp(-d * 26.0) * uOpen * torn;
  p.z += side * (0.085 * lip + 0.012 * flare);
  p.y -= (side > 0.0 ? 0.030 : 0.006) * lip;
  p.z += side * 0.006 * flare * sin(uv.x * 38.0);
  p.x *= 1.0 - 0.05 * lip;
  return p;
}

// Isometric bend around a tilted cylinder that travels with the tear front
vec3 stripShape(vec2 uv, float side, float tearV) {
  vec3 p = pouch(uv, side, tearV);
  vec2 tip = vec2((uTear - 0.5) * uAspect, ${f(TEAR_V - 0.5)});
  vec2 n = normalize(vec2(-1.0, -0.34));
  float d = dot(p.xy - tip, n);
  if (d > 0.0) {
    float k = uCurl / uAspect;
    float a = d * k;
    float r = 1.0 / k - p.z;
    p.xy += n * (r * sin(a) - d);
    p.z = 1.0 / k - r * cos(a);
  }
  return p;
}

vec3 shape(vec2 uv, float side, float tearV) {
  return uStrip > 0.5 ? stripShape(uv, side, tearV) : bodyShape(uv, side, tearV);
}

void main() {
  vec2 uv = position.xy;
  float side = position.z;
  float e = 0.004;
  vec3 p = shape(uv, side, aEdge.y);
  float su = uv.x > 0.5 ? -e : e;
  float sv = uv.y > 0.5 ? -e : e;
  vec3 du = (shape(uv + vec2(su, 0.0), side, aEdge.y) - p) / su;
  vec3 dv = (shape(uv + vec2(0.0, sv), side, aEdge.y) - p) / sv;
  mat3 m = mat3(modelMatrix);
  vT = normalize(m * du);
  vB = normalize(m * dv);
  vN = normalize(cross(vT, vB)) * side;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vUv = uv;
  vEdge = aEdge.x;
  vSide = side;
  vTorn = smoothstep(0.0, 0.02, uTear - uv.x);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const foilFragment = /* glsl */ `
uniform sampler2D uArt, uFoil;
uniform vec3 uBackColor, uGlowColor;
uniform float uAspect, uTime, uOpacity, uInner, uSheen;
varying vec2 vUv;
varying vec3 vN, vT, vB, vWorld;
varying float vEdge, vSide, vTorn;

const float SEAL = ${f(SEAL)};

float band(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }

// Procedural photo studio: tall softboxes, a top light and one slow travelling highlight
float studio(vec3 r, float t) {
  float s = r.x + 0.28 * r.y;
  float l = 0.85 * band(s, -0.52, 0.13) + 0.38 * band(s, -0.20, 0.05);
  l += 0.70 * band(s, 0.62, 0.16);
  l += 0.45 * band(r.y, 0.62, 0.20);
  l += 0.55 * band(s, 1.5 * sin(t * 0.42), 0.10) * uSheen;
  return l;
}

void main() {
  vec4 art = texture2D(uArt, vUv);  // premultiplied
  if (art.a < 0.02) discard;
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vN);
  bool inside = dot(N, V) < 0.0;

  vec4 foil = texture2D(uFoil, vUv);
  vec2 g = (foil.xy * 2.0 - 1.0);

  // Crimped seals: fine vertical ribs
  float top = smoothstep(1.0 - SEAL, 1.0 - SEAL + 0.004, vUv.y);
  float bottom = 1.0 - smoothstep(SEAL - 0.004, SEAL, vUv.y);
  float seal = max(top, bottom);
  float rib = vUv.x * uAspect * 6.2832 * 105.0;
  g *= 1.0 - 0.6 * seal;
  g.x += seal * 0.42 * cos(rib);
  float groove = band(vUv.y, SEAL, 0.0035) + band(vUv.y, 1.0 - SEAL, 0.0035);

  vec3 n = normalize(N - (normalize(vT) * g.x + normalize(vB) * g.y) * vSide * 0.85);
  if (inside) n = -n;

  vec3 R = reflect(-V, n);
  float light = studio(R, uTime);
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  float diffuse = clamp(dot(n, normalize(vec3(-0.35, 0.55, 0.85))), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 3.0);

  vec3 base = art.rgb / art.a;
  if (vSide < 0.0) base = uBackColor;
  vec3 col;
  if (inside) {
    // Bare aluminium lining, lit by the light inside the packet
    vec3 silver = vec3(0.60, 0.61, 0.64) * (0.45 + 0.6 * diffuse) + light * 0.45;
    float depth = exp(-vEdge * 5.0);
    col = silver * (0.45 + 0.55 * depth);
    col += uGlowColor * uInner * (0.55 + 0.6 * (1.0 - depth));
  } else {
    // Highlights are screened, never added: pale artwork keeps its detail and hue
    col = base * (0.64 + 0.38 * diffuse);
    float lum = dot(base, vec3(0.30, 0.59, 0.11));
    float shine = 1.0 - exp(-light * 1.1);
    col += base * (1.0 - col) * shine * 0.75;
    float gloss = shine * (0.30 + 0.35 * fres) * mix(1.0, 0.62, lum);
    col += (vec3(1.0, 0.985, 0.96) - col) * gloss;
    col *= 1.0 - 0.10 * seal * (0.5 - 0.5 * sin(rib)) - 0.22 * groove;
    // Light leaking through and over the lip
    col += uGlowColor * uInner * vTorn * exp(-vEdge * 22.0) * 0.40;
  }
  // Raw torn edge: ink stretched away, bright metal showing
  float raw = (1.0 - smoothstep(0.0022, 0.0052, vEdge + 0.0015 * sin(vUv.x * 260.0))) * vTorn;
  col = mix(col, vec3(0.93, 0.92, 0.90) * (0.75 + 0.35 * diffuse), raw);

  float a = art.a * uOpacity;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * a, a);
}
`;

export const planeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const cardFragment = /* glsl */ `
uniform sampler2D uArt;
uniform float uOpacity, uShine, uAspect;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(uArt, vUv);
  if (c.a < 0.01) discard;
  // One glint while the image arrives; off-screen (no colour change) once it has settled
  float s = (vUv.x - 0.5) + (vUv.y - 0.5) * 0.45 / uAspect + 0.5;
  float d = (s - uShine) / 0.07;
  c.rgb += c.a * 0.42 * exp(-d * d);
  gl_FragColor = c * uOpacity;
}
`;

export const shadowFragment = /* glsl */ `
uniform float uOpacity, uSoft;
uniform vec2 uHalf;      // half size of the caster as a fraction of the plane
varying vec2 vUv;
void main() {
  vec2 d = abs(vUv - 0.5) - uHalf;
  float o = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float a = 1.0 - smoothstep(-uSoft, uSoft, o);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uOpacity);
}
`;

/**
 * Dark backdrop: zero alpha with premultiplied blending = additive, over the page as well.
 * Light backdrop (uPaint = 1): added light would be invisible, so colour is painted instead.
 */
export const raysFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uTime, uRays, uCone, uBurst, uBurstOpacity, uPaint;
varying vec2 vUv;
float ray(float a, float f, float s) { return 0.5 + 0.5 * sin(a * f + s); }
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float a = atan(p.x, p.y);          // 0 = straight up
  float t = uTime * 0.25;
  float k = ray(a, 9.0, t) * ray(a, 17.0, -t * 1.6 + 1.3) + 0.7 * ray(a, 31.0, t * 0.8) * ray(a, 13.0, -t);
  float shaft = exp(-pow(a / 0.62, 2.0)) * smoothstep(-0.02, 0.05, p.y);
  float shape = mix(1.0, shaft, uCone);
  float fall = pow(max(0.0, 1.0 - r), 2.2);
  float soft = exp(-r * r * 14.0);
  float l = uRays * shape * (k * fall * 0.75 + soft * 0.55);
  float ring = exp(-pow((r - uBurst) / (0.02 + 0.10 * uBurst), 2.0));
  l += uBurstOpacity * (0.45 * ring + 0.8 * exp(-r * r / (0.004 + 0.10 * uBurst)));
  l *= smoothstep(1.0, 0.75, r);
  float a_ = 1.0 - exp(-l * 1.3);
  gl_FragColor = uPaint > 0.5
    ? vec4(uColor * a_, a_)
    : vec4(uColor * l + vec3(1.0) * l * l * 0.18, 0.0);
}
`;

/** Burst motion is evaluated on the GPU from a single 0-1 life value. */
export const burstVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uLife, uPx, uTime;
varying float vA, vStar;
void main() {
  float born = aSeed.w * 0.30;
  float t = clamp((uLife - born) / (0.70 - 0.25 * aSeed.z), 0.0, 1.0);
  float ang = (aSeed.x - 0.5) * 2.3;
  float speed = 2.2 + 5.6 * aSeed.y;
  float travel = (1.0 - exp(-3.2 * t)) * speed;
  vec3 p = vec3(sin(ang) * travel + (aSeed.z - 0.5) * 2.2, cos(ang) * travel - 3.0 * t * t, 0.4 + (aSeed.w - 0.3) * 2.6);
  p.x += 0.16 * sin(uTime * 2.0 + aSeed.x * 40.0) * t;
  vStar = step(0.68, aSeed.z);
  float tw = 0.65 + 0.35 * sin(uTime * 9.0 + aSeed.y * 60.0);
  vA = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.4) * tw;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = vA <= 0.0 ? 0.0 : uPx * (0.05 + 0.10 * aSeed.w + 0.22 * vStar) * (0.5 + 0.5 * vA);
  gl_Position = projectionMatrix * mv;
}
`;

/** Occasional glints on and around the sealed packet. */
export const sparkleVertex = /* glsl */ `
attribute vec4 aSeed;
uniform float uPx, uTime, uAmount;
uniform vec2 uArea;
varying float vA, vStar;
void main() {
  float period = 3.2 + 3.0 * aSeed.z;
  float c = uTime / period + aSeed.w;
  float cycle = floor(c);
  float t = fract(c);
  float hx = fract(sin(cycle * 12.99 + aSeed.x * 78.2) * 43758.5);
  float hy = fract(sin(cycle * 39.35 + aSeed.y * 11.1) * 24634.6);
  vA = uAmount * smoothstep(0.0, 0.09, t) * (1.0 - smoothstep(0.10, 0.26, t));
  vStar = 1.0;
  vec3 p = vec3((hx - 0.5) * uArea.x, (hy - 0.5) * uArea.y + 0.15 * t, 0.7);
  gl_PointSize = vA <= 0.0 ? 0.0 : uPx * (0.24 + 0.34 * aSeed.z) * (0.4 + 0.6 * vA);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

export const pointFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uPaint;
varying float vA, vStar;
void main() {
  if (vA <= 0.001) discard;
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float r = length(p);
  float dot_ = exp(-r * r * 7.0);
  float star = exp(-abs(p.x) * 15.0) * exp(-abs(p.y) * 3.0) + exp(-abs(p.y) * 15.0) * exp(-abs(p.x) * 3.0);
  star += 0.7 * exp(-r * r * 40.0);
  float l = mix(dot_, star, vStar) * smoothstep(1.0, 0.7, r) * vA;
  float a = clamp(l * 1.2, 0.0, 1.0);
  gl_FragColor = uPaint > 0.5
    ? vec4(uColor * a, a)
    : vec4(mix(uColor, vec3(1.0), clamp(l * 0.6, 0.0, 1.0)) * l, 0.0);
}
`;
