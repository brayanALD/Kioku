import { SEGMENTS } from "./geometry";

const POINTS = SEGMENTS + 1;

/** Une los perfiles inferior y superior de una hoja: cada vértice sabe su tramo y su borde. */
export const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
uniform mat4 uCamera;
uniform vec4 uTop[${POINTS}], uBottom[${POINTS}];
uniform float uHeight;
out vec2 vUv;
out vec3 vPosition, vNormal;

void main() {
  vec4 profile = mix(uBottom[int(corner.x)], uTop[int(corner.x)], corner.y);
  vPosition = vec3(profile.x, (corner.y - 0.5) * uHeight, profile.y);
  vNormal = vec3(profile.z, 0.0, profile.w);
  vUv = vec2(corner.x / ${SEGMENTS}.0, 1.0 - corner.y);
  gl_Position = uCamera * vec4(vPosition, 1.0);
}`;

/** Qué se dibuja: la mesa, un color liso, una página quieta o la hoja que gira. */
export const SURFACE = { table: 0, solid: 1, page: 2, leaf: 3 } as const;

/**
 * Luz sobre papel. La luz neutra está calculada para que una página plana salga con
 * los mismos colores que el archivo; lo demás oscurece o tiñe a partir de ahí.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vPosition, vNormal;
out vec4 color;

uniform int uSurface;
uniform vec3 uSolid;
// Cara de delante y de detrás: zona que ocupa la imagen y qué parte de ella se ve.
uniform sampler2D uFront, uBack;
uniform vec4 uFrontArea, uBackArea;
uniform vec2 uFrontCrop, uBackCrop;
// Color de los márgenes: arriba o a la izquierda, y abajo o a la derecha.
uniform vec3 uFrontMargin[2], uBackMargin[2];
uniform sampler2D uGrain;
// La página de la izquierda es la misma hoja vista del revés.
uniform bool uFlipped;

uniform vec3 uLight, uLightColor;
uniform float uStrength, uAmbient, uFocus, uWindow, uKeep, uShadow, uPaper, uGloss;
// Punta de la hoja que gira (x, z) y fuerza de su sombra.
uniform vec3 uTip;
// Centro y mitades del libro sobre la mesa.
uniform vec4 uBook;

const vec3 PAPER = vec3(0.955, 0.945, 0.925);

vec3 linear(vec3 srgb) { return pow(srgb, vec3(2.2)); }

vec3 face(sampler2D image, vec4 area, vec2 crop, vec3 margin[2], vec2 uv, float blur) {
  if (area.z <= 0.0) return linear(PAPER);
  vec2 at = (uv - area.xy) / area.zw;
  // Se lee siempre: dentro de una condición, la tarjeta no sabría qué copia usar.
  vec3 inside = texture(image, vec2(crop.x + clamp(at.x, 0.0, 1.0) * crop.y, clamp(at.y, 0.0, 1.0)), blur).rgb;
  if (any(lessThan(at, vec2(0.0)))) inside = margin[0];
  if (any(greaterThan(at, vec2(1.0)))) inside = margin[1];
  return linear(inside);
}
vec3 front(vec2 uv, float blur) { return face(uFront, uFrontArea, uFrontCrop, uFrontMargin, uv, blur); }
vec3 back(vec2 uv, float blur) { return face(uBack, uBackArea, uBackCrop, uBackMargin, vec2(1.0 - uv.x, uv.y), blur); }

float random(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }

// La hoja levantada tapa la luz: se mira si corta el camino hasta ella.
float leafShadow() {
  if (uTip.z <= 0.0) return 1.0;
  vec2 way = uLight.xz - vPosition.xz;
  float cross = uTip.x * way.y - uTip.y * way.x;
  if (abs(cross) < 1e-4) return 1.0;
  float along = (vPosition.x * way.y - vPosition.z * way.x) / cross;
  float reach = (vPosition.x * uTip.y - vPosition.z * uTip.x) / cross;
  if (reach < 0.01 || reach > 1.0) return 1.0;
  float blur = 0.05 + reach * 0.4;
  return 1.0 - uTip.z * smoothstep(-0.02, blur * 0.5, along) * (1.0 - smoothstep(1.0 - blur * 0.6, 1.0 + blur * 0.5, along));
}

void main() {
  vec3 normal = normalize(vNormal);
  if (dot(normal, vec3(0.0, -0.8, 2.8) - vPosition) < 0.0) normal = -normal;
  vec3 way = normalize(uLight - vPosition);
  // Una superficie tumbada recibe justo 1; solo cuenta cuánto se aparta de ella.
  float light = min(max(dot(normal, way), 0.0) / max(way.z, 0.25), 1.22);

  float far = length(vPosition.xy - uLight.xy * 0.55);
  light *= mix(1.0, exp(-far * far * 0.62) * 1.25, uFocus);
  if (uWindow > 0.5) {
    vec2 glass = vPosition.xy + way.xy * (1.35 / max(way.z, 0.2));
    vec2 bar = abs(fract(glass * vec2(0.92, 0.8) + vec2(0.18, 0.4)) - 0.5);
    light *= mix(0.34, 1.1, min(smoothstep(0.05, 0.12, bar.x), smoothstep(0.05, 0.12, bar.y)));
  }
  if (uSurface != ${SURFACE.leaf}) light *= leafShadow();

  vec3 base;
  float corner = 1.0;
  if (uSurface == ${SURFACE.table}) {
    base = vec3(0.05, 0.049, 0.054);
    vec2 beyond = abs(vPosition.xy - uBook.xy) - uBook.zw;
    float gap = length(max(beyond, 0.0)) + min(max(beyond.x, beyond.y), 0.0);
    corner = mix(1.0 - 0.72 * uShadow, 1.0, smoothstep(-0.02, 0.42, gap));
  } else if (uSurface == ${SURFACE.solid}) {
    base = linear(uSolid);
  } else {
    vec2 uv = uFlipped ? vec2(1.0 - vUv.x, vUv.y) : vUv;
    bool up = gl_FrontFacing || uSurface == ${SURFACE.page};
    base = up ? front(uv, 0.0) : back(vUv, 0.0);
    // Fibras del papel. Su media es la mitad: no aclaran ni oscurecen la página.
    float grain = texture(uGrain, vUv * vec2(1.6, 1.6 * 2.0 * (uBook.w - 0.03))).r - 0.5;
    base *= 1.0 + uPaper * grain * 0.3;
    // Junto al lomo llega menos luz.
    corner = mix(1.0 - 0.62 * uShadow, 1.0, smoothstep(0.0, 0.2, vUv.x));
    if (uSurface == ${SURFACE.leaf}) {
      // A contraluz se adivina la otra cara.
      vec3 other = up ? back(vUv, 4.0) : front(vUv, 4.0);
      light += max(dot(-normal, way), 0.0) * 0.22 * dot(other, vec3(0.33));
    }
  }
  vec3 tint = mix(uLightColor, vec3(1.0), uKeep);
  vec3 lit = base * (uAmbient + (1.0 - uAmbient) * light) * tint * corner * uStrength;
  // El papel satinado devuelve un reflejo donde la luz rebota hacia quien lee.
  if (uGloss > 0.0 && uSurface >= ${SURFACE.page}) {
    vec3 eye = normalize(vec3(0.0, -0.3, 3.0) - vPosition);
    float mirror = pow(max(dot(normal, normalize(way + eye)), 0.0), 60.0);
    lit += uLightColor * mirror * uGloss * 0.38 * min(light, 1.0) * uStrength;
  }
  // Un ruido menor que un tono evita escalones en las sombras suaves.
  float dither = (random(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(pow(lit, vec3(1.0 / 2.2)) + dither, 1.0);
}`;
