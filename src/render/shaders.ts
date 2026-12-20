// GLSL shared by the scene materials. All scene materials are GLSL3 and write
// two targets:
//   location 0  colour.rgb + outline weight in .a
//   location 1  info: octahedral view normal (xy), view depth (z), id (w)

export const GLSL_GLOBALS = /* glsl */ `
uniform float uTime;
uniform float uPlanetR;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
uniform vec3 uShadeTint;
uniform vec3 uSkyTint;
uniform float uSunVis;
uniform float uHighlight;
uniform float uNight;
uniform sampler3D uNoise;
uniform sampler2D uPalette;
uniform sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform float uShadowOn;
uniform float uShadowBias;
uniform vec3 uCloudOffset;
uniform float uCloudCover;
uniform float uCloudShadow;
uniform float uCloudScale;
uniform vec3 uHeadPos;
uniform vec3 uHeadDir;
uniform float uHeadOn;
uniform vec3 uHeadColor;
uniform vec3 uWind;
uniform float uObjSalt;
`;

export const GLSL_OCT = /* glsl */ `
vec2 octEncode(vec3 n) {
  n /= (abs(n.x) + abs(n.y) + abs(n.z));
  vec2 p = n.xy;
  if (n.z < 0.0) p = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return p;
}
vec3 octDecode(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.y += n.y >= 0.0 ? -t : t;
  return normalize(n);
}
`;

export const GLSL_LIGHTING = /* glsl */ `
float sampleShadow(vec3 wp, vec3 n, float ndl) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 off = n * (0.03 + 0.09 * (1.0 - clamp(abs(ndl), 0.0, 1.0)));
  vec4 sc = uShadowMatrix * vec4(wp + off, 1.0);
  vec3 c = sc.xyz;
  if (c.x <= 0.001 || c.x >= 0.999 || c.y <= 0.001 || c.y >= 0.999 || c.z >= 1.0) return 1.0;
  float t = uShadowTexel;
  float z = c.z - uShadowBias;
  float s = texture(uShadowMap, vec3(c.xy + vec2(-0.7, -0.4) * t, z))
          + texture(uShadowMap, vec3(c.xy + vec2( 0.4, -0.7) * t, z))
          + texture(uShadowMap, vec3(c.xy + vec2(-0.4,  0.7) * t, z))
          + texture(uShadowMap, vec3(c.xy + vec2( 0.7,  0.4) * t, z));
  s *= 0.25;
  float edge = max(abs(c.x - 0.5), abs(c.y - 0.5)) * 2.0;
  return mix(s, 1.0, smoothstep(0.82, 0.98, edge));
}

float cloudShadow(vec3 wp) {
  vec3 up = normalize(wp);
  float rise = max(dot(up, uSunDir), 0.2);
  vec3 q = wp + uSunDir * (70.0 / rise);
  float c = texture(uNoise, normalize(q) * uCloudScale + uCloudOffset).a;
  float m = smoothstep(uCloudCover - 0.035, uCloudCover + 0.035, c);
  return 1.0 - m * uCloudShadow;
}

vec3 headlight(vec3 wp, vec3 N) {
  if (uHeadOn <= 0.001) return vec3(0.0);
  vec3 d = wp - uHeadPos;
  float dist = length(d);
  vec3 dn = d / max(dist, 1e-3);
  float cone = smoothstep(0.80, 0.93, dot(dn, uHeadDir));
  float fall = clamp(1.0 - dist / 48.0, 0.0, 1.0);
  float lam = clamp(dot(N, -dn) * 0.7 + 0.3, 0.0, 1.0);
  float v = cone * fall * fall * lam;
  v = smoothstep(0.03, 0.07, v) * 0.5 + smoothstep(0.25, 0.32, v) * 0.5;
  return uHeadColor * v * uHeadOn;
}

// The ink look: explicit lit and shadow colours, 2-3 soft steps, painterly
// breakup of the terminator, cast and cloud shadows, hue-shifted shadows.
vec3 inkShade(vec3 N, vec3 wp, vec3 litCol, vec3 shadeCol, vec4 params, vec3 glowCol) {
  float ndl = dot(N, uSunDir);
  vec4 nz = texture(uNoise, wp * 0.043);
  float paint = (nz.r - 0.5) * params.y;
  float l = ndl + params.x + paint * 0.5;
  float sh = sampleShadow(wp, N, ndl);
  sh = smoothstep(0.2, 0.8, sh + paint * 0.3);
  float cl = cloudShadow(wp);
  float direct = smoothstep(-0.05, 0.05, l);
  float lit = direct * sh * cl * uSunVis;

  vec3 up = normalize(wp);
  float skyFacing = dot(N, up) * 0.5 + 0.5;
  vec3 sCol = shadeCol * uShadeTint * mix(0.9, 1.05, skyFacing);
  vec3 lCol = litCol * uSunTint;
  vec3 col = mix(sCol, lCol, lit);
  float hi = smoothstep(0.6, 0.68, l + paint * 0.25) * lit;
  col = mix(col, lCol * uHighlight, hi * 0.65);

  // painted patches: crisp tonal blotches, like dabs of a slightly different mix
  float blot = smoothstep(0.52, 0.545, nz.r) - smoothstep(0.30, 0.325, nz.b) * 0.6;
  col *= 1.0 + blot * 0.055 * params.y;
  col = mix(col, col * vec3(1.03, 1.0, 0.96), smoothstep(0.58, 0.6, nz.g) * params.y * 0.6);

  col += litCol * headlight(wp, N);
  col = mix(col, glowCol, params.w * uNight);
  return col;
}
`;

// ---------------------------------------------------------------------------
// Ink material
// ---------------------------------------------------------------------------
export const INK_VERT = /* glsl */ `
${GLSL_GLOBALS}
in float aPal;
in float aObj;
#ifdef TERRAIN
in vec4 aB0;
in vec4 aB1;
out vec4 vB0;
out vec4 vB1;
#endif
uniform float uSway;
out vec3 vWorldPos;
out vec3 vNormalW;
out float vDepth;
flat out vec3 vLit;
flat out vec3 vShade;
flat out vec3 vGlow;
flat out vec4 vParams;
flat out float vId;

void main() {
  vec4 lp = vec4(position, 1.0);
  vec3 ln = normal;
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp;
  ln = mat3(instanceMatrix) * ln;
#endif
  vec4 wp = modelMatrix * lp;
#ifdef SWAY
  float h = max(position.y, 0.0);
  float ph = dot(wp.xyz, vec3(0.21, 0.17, 0.23));
  float s = sin(uTime * 1.7 + ph) * 0.6 + sin(uTime * 2.9 + ph * 1.9) * 0.3;
  wp.xyz += uWind * s * uSway * h * h;
#endif
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * ln);
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;

  int pi = int(aPal + 0.5);
  vec3 lit = texelFetch(uPalette, ivec2(pi, 0), 0).rgb;
  vec3 sh = texelFetch(uPalette, ivec2(pi, 1), 0).rgb;
  vec4 pr = texelFetch(uPalette, ivec2(pi, 2), 0);
  vec3 gl = texelFetch(uPalette, ivec2(pi, 3), 0).rgb;
#ifdef USE_INSTANCING_COLOR
  lit *= instanceColor;
  sh *= instanceColor;
#endif
  vLit = lit;
  vShade = sh;
  vGlow = gl;
  vParams = vec4(pr.x * 2.0 - 1.0, pr.y, pr.z, pr.w);
  float obj = aObj;
#ifdef USE_INSTANCING
  obj += float(gl_InstanceID) * 0.1372;
#endif
  vId = (floor(fract(aPal * 0.0731 + obj * 0.6180339 + uObjSalt) * 1022.0) + 1.0) / 1024.0;
#ifdef TERRAIN
  vB0 = aB0;
  vB1 = aB1;
#endif
}
`;

export const INK_FRAG = /* glsl */ `
${GLSL_GLOBALS}
${GLSL_OCT}
${GLSL_LIGHTING}
layout(location = 0) out vec4 gColor;
layout(location = 1) out vec4 gInfo;
in vec3 vWorldPos;
in vec3 vNormalW;
in float vDepth;
flat in vec3 vLit;
flat in vec3 vShade;
flat in vec3 vGlow;
flat in vec4 vParams;
flat in float vId;
#ifdef TERRAIN
in vec4 vB0;
in vec4 vB1;
uniform float uBiomePal[8];
#endif

void main() {
  vec3 N = normalize(vNormalW);
#ifdef DOUBLE_SIDED
  if (!gl_FrontFacing) N = -N;
#endif
  vec3 litC = vLit, shC = vShade, glC = vGlow;
  vec4 params = vParams;
#ifdef TERRAIN
  // pick the dominant biome with a noise-perturbed vote: crisp painted edges
  vec4 nA = texture(uNoise, vWorldPos * 0.031);
  vec4 nB = texture(uNoise, vWorldPos * 0.083 + 0.37);
  float jit = (nA.r - 0.5) * 0.55 + (nB.g - 0.5) * 0.3;
  float w[8];
  w[0] = vB0.x + jit; w[1] = vB0.y - jit; w[2] = vB0.z + jit * 0.7; w[3] = vB0.w - jit * 0.8;
  w[4] = vB1.x + jit * 0.5; w[5] = vB1.y + (nB.b - 0.5) * 0.6; w[6] = vB1.z - jit * 0.6; w[7] = vB1.w + jit;
  int k = 0; float best = w[0];
  for (int i = 1; i < 8; i++) { if (w[i] > best) { best = w[i]; k = i; } }
  int pi = int(uBiomePal[k] + 0.5);
  litC = texelFetch(uPalette, ivec2(pi, 0), 0).rgb;
  shC = texelFetch(uPalette, ivec2(pi, 1), 0).rgb;
  glC = litC;
  vec4 pr = texelFetch(uPalette, ivec2(pi, 2), 0);
  params = vec4(pr.x * 2.0 - 1.0, pr.y, pr.z, 0.0);
  float tid = (float(k) + 1.0) / 1024.0;
#endif
  vec3 col = inkShade(N, vWorldPos, litC, shC, params, glC);
  gColor = vec4(col, params.z);
  vec3 nV = normalize((viewMatrix * vec4(N, 0.0)).xyz);
#ifdef TERRAIN
  gInfo = vec4(octEncode(nV), vDepth, 0.5 + tid * 0.0);
#else
  gInfo = vec4(octEncode(nV), vDepth, vId);
#endif
}
`;

// Depth-only material for the sun shadow map.
export const DEPTH_VERT = /* glsl */ `
void main() {
  vec4 lp = vec4(position, 1.0);
#ifdef USE_INSTANCING
  lp = instanceMatrix * lp;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * lp;
}
`;
export const DEPTH_FRAG = /* glsl */ `
layout(location = 0) out vec4 o;
void main() { o = vec4(1.0); }
`;
