// Shaders GLSL ES 1.00 (rodam em WebGL1 e WebGL2).
// Pipeline: geometria -> downsample -> bokeh -> bright/blur (halation/glow, streak) -> cor/grão.

export const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const HEADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

// 1) Geometria da lente: recorte/zoom (campo de visão), distorção radial
//    (Brown, inversa), aberração cromática lateral.
export const FRAG_GEOMETRY = HEADER + `
uniform sampler2D uSrc;
uniform vec4 uCrop;      // x, y, w, h em uv da fonte (origem baixo-esquerda)
uniform float uAspect;
uniform float uK1;
uniform float uK2;
uniform float uDistScale;
uniform float uCA;
vec2 frameToSrc(vec2 q) {
  vec2 uv = q / vec2(uAspect, 1.0) + 0.5;
  return uCrop.xy + uv * uCrop.zw;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float rn = length(vec2(uAspect, 1.0) * 0.5);
  vec2 ps = p * uDistScale;
  float r = length(ps) / rn;
  float r2 = r * r;
  vec2 q = ps * (1.0 - uK1 * r2 - uK2 * r2 * r2);
  float cr = texture2D(uSrc, frameToSrc(q * (1.0 + uCA))).r;
  float cg = texture2D(uSrc, frameToSrc(q)).g;
  float cb = texture2D(uSrc, frameToSrc(q * (1.0 - uCA))).b;
  gl_FragColor = vec4(cr, cg, cb, 1.0);
}`;

// 2) Downsample com filtro de caixa 4x4 (fonte para bokeh e bloom).
export const FRAG_DOWNSAMPLE = HEADER + `
uniform sampler2D uSrc;
uniform vec2 uSrcTexel;
uniform float uFactor;
uniform float uThreshold;   // < 0 desliga (cópia); >= 0 extrai altas luzes
void main() {
  vec3 acc = vec3(0.0);
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      vec2 o = (vec2(float(x), float(y)) - 1.5) / 4.0 * uFactor;
      acc += texture2D(uSrc, vUv + o * uSrcTexel).rgb;
    }
  }
  vec3 c = acc / 16.0;
  if (uThreshold >= 0.0) {
    float m = max(c.r, max(c.g, c.b));
    c *= smoothstep(uThreshold, min(1.0, uThreshold + 0.25), m);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

// 3) Desfoque de lente (bokeh) com círculo de confusão crescente a partir do
//    ponto de foco. Sem mapa de profundidade: aproximação radial.
//    Formato do disco: oval (anamórfica) e "olho de gato" (swirl) nas bordas.
export const FRAG_BOKEH = HEADER + `
uniform sampler2D uSharp;
uniform sampler2D uSoft;
uniform vec2 uOutSize;
uniform float uAspect;
uniform vec2 uFocus;
uniform float uFocusR;
uniform float uTrans;
uniform float uBlurPx;
uniform float uSqueeze;
uniform float uSwirl;
uniform float uHighlight;
uniform float uSoftFactor;
uniform float uTaps;
const int MAXT = 48;
void main() {
  vec4 sharp = texture2D(uSharp, vUv);
  vec2 asp = vec2(uAspect, 1.0);
  float d = length((vUv - uFocus) * asp) / max(uAspect, 1.0);
  float coc = uBlurPx * smoothstep(uFocusR, uFocusR + uTrans, d);
  if (coc < 0.75) { gl_FragColor = sharp; return; }
  vec2 c = (vUv - 0.5) * asp;
  float rr = length(c) / length(asp * 0.5);
  vec2 dir = rr > 1e-4 ? normalize(c) : vec2(1.0, 0.0);
  vec2 tg = vec2(-dir.y, dir.x);
  float jitter = hash12(gl_FragCoord.xy) * 6.2831853;
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < MAXT; i++) {
    if (float(i) >= uTaps) break;
    float fi = float(i) + 0.5;
    float rad = sqrt(fi / uTaps);
    float a = fi * 2.39996323 + jitter;
    vec2 o = vec2(cos(a), sin(a)) * rad * coc;
    float rc = dot(o, dir) * (1.0 - uSwirl * 0.65 * rr);
    float tc = dot(o, tg);
    o = dir * rc + tg * tc;
    o.x /= uSqueeze;
    vec3 s = texture2D(uSoft, vUv + o / uOutSize).rgb;
    float l = dot(s, LUMA);
    float hl = max(l - 0.55, 0.0) / 0.45;
    float w = 1.0 + uHighlight * 12.0 * hl * hl;
    acc += s * w;
    wsum += w;
  }
  vec3 blurred = acc / wsum;
  float t = smoothstep(0.75, max(uSoftFactor * 1.5, 2.0), coc);
  gl_FragColor = vec4(mix(sharp.rgb, blurred, t), 1.0);
}`;

// 4) Blur gaussiano separável (13 amostras).
export const FRAG_BLUR = HEADER + `
uniform sampler2D uSrc;
uniform vec2 uStep;   // passo em uv
void main() {
  vec3 acc = texture2D(uSrc, vUv).rgb;
  float wsum = 1.0;
  for (int i = 1; i <= 6; i++) {
    float fi = float(i);
    float w = exp(-fi * fi / (2.0 * 2.5 * 2.5));
    acc += (texture2D(uSrc, vUv + uStep * fi).rgb + texture2D(uSrc, vUv - uStep * fi).rgb) * w;
    wsum += 2.0 * w;
  }
  gl_FragColor = vec4(acc / wsum, 1.0);
}`;

// 5) Cor + grão. Ordem física:
//    linear: exposição, vinheta, véu, halation/glow/streak, ruído do sensor
//    estágio do corpo (WB, matriz, curvas, saturação por faixa, split tone)
//    estágio do filme (WB, matriz de crosstalk, P&B, curvas, push, saturação, split)
//    grão modulado pela luminância.
export const FRAG_FINAL = HEADER + `
uniform sampler2D uImg;
uniform sampler2D uBloom;
uniform sampler2D uStreakTex;
uniform sampler2D uLut;      // 256x2: linha 0 corpo, linha 1 filme
uniform float uAspect;
uniform float uExposure;
uniform float uVigStrength;
uniform float uVigFalloff;
uniform float uVeil;
uniform vec3 uHalTint;
uniform float uHalStrength;
uniform float uGlow;
uniform vec3 uStreakTint;
uniform float uStreak;
uniform float uNoiseAmp;
uniform float uNoiseChroma;
uniform float uBodyOn;
uniform vec3 uBodyWB;
uniform mat3 uBodyM;
uniform vec3 uBodySat;
uniform vec3 uBodySplitS;
uniform vec3 uBodySplitH;
uniform float uFilmOn;
uniform vec3 uFilmWB;
uniform mat3 uFilmM;
uniform vec3 uFilmSat;
uniform vec3 uFilmSplitS;
uniform vec3 uFilmSplitH;
uniform float uMono;
uniform vec3 uBwMix;
uniform float uPushC;
uniform float uIntensity;
uniform float uGrainAmp;
uniform float uGrainCell;
uniform float uGrainRough;
uniform float uGrainChroma;
uniform float uSeed;

vec3 toLin(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
vec3 toDisp(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}
vec3 lut(vec3 v, float row) {
  v = clamp(v, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0;
  return vec3(texture2D(uLut, vec2(v.r, row)).r,
              texture2D(uLut, vec2(v.g, row)).g,
              texture2D(uLut, vec2(v.b, row)).b);
}
vec3 bands(float l) {
  float s = 1.0 - smoothstep(0.05, 0.45, l);
  float h = smoothstep(0.55, 0.95, l);
  return vec3(s, max(0.0, 1.0 - s - h), h);
}
vec3 tone(vec3 v, vec3 sat, vec3 splitS, vec3 splitH) {
  float l = dot(v, LUMA);
  vec3 w = bands(l);
  float k = dot(w, sat);
  v = vec3(l) + (v - vec3(l)) * k;
  return v + splitS * w.x + splitH * w.z;
}
float tri(vec2 p) { return hash12(p) + hash12(p + vec2(17.17, 3.71)) - 1.0; }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = tri(i);
  float b = tri(i + vec2(1.0, 0.0));
  float c = tri(i + vec2(0.0, 1.0));
  float d = tri(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float grainField(vec2 px, float off) {
  vec2 p = px / uGrainCell + off;
  float n = vnoise(p) + uGrainRough * vnoise(p * 2.0 + 31.7);
  return n / (0.303 * sqrt(1.0 + uGrainRough * uGrainRough));
}

void main() {
  vec3 c = texture2D(uImg, vUv).rgb;
  vec3 lin = toLin(c) * exp2(uExposure);

  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(p) / length(vec2(uAspect, 1.0) * 0.5);
  lin *= 1.0 - uVigStrength * pow(r, uVigFalloff);
  lin = lin * (1.0 - uVeil) + uVeil * 0.18;

  vec3 bloom = toLin(texture2D(uBloom, vUv).rgb);
  lin += bloom * (uHalTint * uHalStrength + vec3(uGlow));
  lin += toLin(texture2D(uStreakTex, vUv).rgb) * uStreakTint * uStreak;

  vec3 base = toDisp(lin);

  if (uNoiseAmp > 0.0) {
    vec2 q = gl_FragCoord.xy + uSeed * 13.0;
    float nl = tri(q);
    vec3 nc = vec3(tri(q + 101.0), tri(q + 203.0), tri(q + 307.0));
    lin += (vec3(nl) + (nc - vec3(nl)) * uNoiseChroma) * uNoiseAmp * sqrt(max(lin, 0.0) + 0.003);
  }

  vec3 v = toDisp(lin);
  if (uBodyOn > 0.5) {
    vec3 l2 = max(uBodyM * (lin * uBodyWB), 0.0);
    v = lut(toDisp(l2), 0.25);
    v = tone(v, uBodySat, uBodySplitS, uBodySplitH);
  }
  if (uFilmOn > 0.5) {
    vec3 l3 = max(uFilmM * (toLin(clamp(v, 0.0, 1.0)) * uFilmWB), 0.0);
    if (uMono > 0.5) l3 = vec3(dot(l3, uBwMix));
    v = lut(toDisp(l3), 0.75);
    v = mix(v, smoothstep(0.0, 1.0, v), clamp(uPushC - 1.0, -1.0, 1.0) * 2.0);
    v = tone(v, uFilmSat, uFilmSplitS, uFilmSplitH);
  }
  v = mix(base, v, uIntensity);

  if (uGrainAmp > 0.0) {
    float l = clamp(dot(v, LUMA), 0.0, 1.0);
    float mask = mix(1.0, 4.0 * l * (1.0 - l), 0.65);
    vec2 px = gl_FragCoord.xy - 0.5;
    float off = uSeed * 7.31;
    float gl = grainField(px, off);
    vec3 g = vec3(gl);
    if (uGrainChroma > 0.0) {
      vec3 gc = vec3(grainField(px, off + 53.1), grainField(px, off + 97.3), grainField(px, off + 151.7));
      g = mix(g, gc, uGrainChroma);
    }
    v += g * uGrainAmp * mask * uIntensity;
  }
  gl_FragColor = vec4(clamp(v, 0.0, 1.0), 1.0);
}`;
