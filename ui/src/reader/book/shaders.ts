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

/** Qué se dibuja: la mesa, el canto de las hojas, la tapa, una página quieta o la que gira. */
export const SURFACE = { table: 0, edge: 1, cover: 2, page: 3, leaf: 4 } as const;

/** Cómo se reparte la luz: entera, en un círculo, tras un cristal, por una ventana o una persiana. */
export const PATTERN = { none: 0, pool: 1, glass: 2, panes: 3, blinds: 4 } as const;

const NOISE = `
float random(vec2 cell) { return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 at) {
  vec2 cell = floor(at), part = fract(at);
  part = part * part * (3.0 - 2.0 * part);
  return mix(mix(random(cell), random(cell + vec2(1, 0)), part.x),
             mix(random(cell + vec2(0, 1)), random(cell + vec2(1, 1)), part.x), part.y);
}`;

/**
 * Luz sobre papel. La luz neutra está calculada para que una página plana salga con
 * los mismos colores que el archivo; lo demás oscurece o tiñe a partir de ahí. El ambiente
 * vive sobre todo en la mesa: en la página se suaviza para poder leer.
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
uniform sampler2D uGrain, uTable;
// La página de la izquierda es la misma hoja vista del revés.
uniform bool uFlipped;

uniform vec3 uLight, uNear, uFar, uShade;
uniform float uStrength, uAmbient, uFocus, uReach, uGain, uKeep, uShadow, uPaper, uGloss, uThrough, uPolish, uTime;
uniform int uPattern;
// Punta de la hoja que gira (x, z) y fuerza de su sombra.
uniform vec3 uTip;
// Centro y mitades del libro sobre la mesa, y su grosor.
uniform vec4 uBook;
uniform float uThick;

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
vec3 back(vec2 uv, float blur) { return face(uBack, uBackArea, uBackCrop, uBackMargin, uv, blur); }
${NOISE}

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

float outside(vec2 at, vec2 halves, float round) {
  vec2 beyond = abs(at) - halves + round;
  return length(max(beyond, 0.0)) + min(max(beyond.x, beyond.y), 0.0) - round;
}

// Parte de la luz que llega a este punto según por dónde ha pasado.
float pattern(vec3 way, float far) {
  if (uPattern == ${PATTERN.none}) return 1.0;
  // Por la altura del punto: al girar, la hoja atraviesa las sombras.
  vec2 at = vPosition.xy - way.xy / max(way.z, 0.3) * vPosition.z;
  if (uPattern == ${PATTERN.pool}) {
    float rim = length((at - uLight.xy * 0.16) * vec2(0.96, 1.08));
    return mix(0.12, 1.0, 1.0 - smoothstep(1.02, 1.42, rim)) * (1.0 + 0.1 * smoothstep(1.0, 0.0, rim));
  }
  if (uPattern == ${PATTERN.glass}) {
    // El cristal reparte la luz en haces que salen de la llama.
    vec2 from = at - uLight.xy;
    float turn = atan(from.y, from.x) * 9.0;
    float beams = noise(vec2(turn, 1.0)) * 0.6 + noise(vec2(turn * 2.7, 5.0)) * 0.4;
    return (1.0 + (beams - 0.5) * 0.75 * smoothstep(0.35, 1.0, far)) * mix(0.55, 1.0, smoothstep(0.42, 0.72, far));
  }
  float lean = uLight.x * 0.16;
  vec2 glass = vec2(at.x + at.y * lean, at.y - at.x * lean * 0.5);
  if (uPattern == ${PATTERN.panes}) {
    vec2 pane = abs(fract(glass * vec2(0.72, 0.8) + vec2(0.31, 0.86)) - 0.5);
    float open = min(smoothstep(0.012, 0.055, 0.5 - pane.x), smoothstep(0.012, 0.055, 0.5 - pane.y));
    // Las ramas de fuera, desenfocadas: grandes a un lado y sueltas en el resto.
    vec2 sway = vec2(sin(uTime * 0.7), cos(uTime * 0.53)) * 0.035;
    float leaves = noise(glass * 3.1 + sway * 2.0) * 0.55 + noise(glass * 7.3 - sway * 5.0 + 9.0) * 0.45;
    float crowd = smoothstep(-0.5, 1.9, glass.x * sign(uLight.x) * -1.0 + glass.y * 0.5) * 0.17;
    open *= mix(0.3, 1.0, smoothstep(0.42, 0.56, leaves + 0.27 - crowd));
    return mix(0.1, 1.0, open);
  }
  float slat = abs(fract(glass.y * 4.6 + 0.2) - 0.5);
  float cord = min(abs(fract(glass.x * 0.52 + 0.1) - 0.5), 0.06);
  return mix(0.08, 1.0, smoothstep(0.17, 0.29, slat) * smoothstep(0.004, 0.016, cord));
}

void main() {
  bool paper = uSurface >= ${SURFACE.page};
  vec3 normal = normalize(vNormal);
  if (dot(normal, vec3(0.0, -0.8, 2.8) - vPosition) < 0.0) normal = -normal;

  vec3 base;
  float corner = 1.0, open = 1.0, polish = 0.0, sheen = 40.0, whole = 1.0;
  if (uSurface == ${SURFACE.table}) {
    vec4 wood = texture(uTable, vPosition.xy * vec2(1.0 / 3.0, 1.0 / 1.5) + 0.5);
    base = linear(wood.rgb);
    polish = wood.a * uPolish;
    // El hueco entre tablas y las vetas inclinan un poco la superficie.
    normal = normalize(normal + vec3(-dFdx(wood.a), -dFdy(wood.a), 0.0) * 0.5);
  } else if (uSurface == ${SURFACE.edge}) {
    base = linear(uSolid) * (0.9 + 0.16 * (abs(vPosition.x) > 1.0 ? noise(vec2(vPosition.y * 3.0, vPosition.x * 900.0)) : 0.5));
  } else if (uSurface == ${SURFACE.cover}) {
    float rim = outside(vPosition.xy - uBook.xy, uBook.zw, 0.022);
    // Las esquinas se recortan con transparencia: con discard, la tarjeta dejaría de saltarse
    // lo que está tapado, y no solo en la tapa.
    whole = clamp(0.5 - rim / max(fwidth(rim), 1e-5), 0.0, 1.0);
    vec2 cloth = vPosition.xy * 210.0;
    base = linear(uSolid) * (0.86 + 0.14 * sin(cloth.x) * sin(cloth.y) + 0.12 * (texture(uGrain, vPosition.xy * 1.7).r - 0.5));
    // El borde redondeado recoge la luz por un lado y la pierde por el otro.
    vec2 away = abs(vPosition.xy - uBook.xy) - uBook.zw;
    vec2 lean = away.x > away.y ? vec2(sign(vPosition.x - uBook.x), 0.0) : vec2(0.0, sign(vPosition.y));
    normal = normalize(vec3(lean * smoothstep(-0.013, 0.0, rim) * 0.95, 1.0));
    polish = 0.35;
    sheen = 18.0;
  }

  vec3 way = normalize(uLight - vPosition);
  float far = length(vPosition.xy - uLight.xy);
  // Una superficie tumbada recibe justo 1; solo cuenta cuánto se aparta de ella.
  float light = min(max(dot(normal, way), 0.0) / max(way.z, 0.25), 1.22);
  if (uFocus > 0.0) {
    float high = uLight.z * uLight.z;
    float fall = pow((high + uReach * uReach) / (high + far * far), paper ? uFocus * 0.5 : uFocus);
    light *= fall < 1.0 ? fall : 1.0 + (paper ? 0.08 : 1.1) * (1.0 - exp(1.0 - fall));
  }
  float shape = pattern(way, far);
  light *= paper ? mix(1.0, shape, uShadow * 0.5) : shape * uGain;
  if (uSurface != ${SURFACE.leaf}) light *= leafShadow();

  if (uSurface == ${SURFACE.table}) {
    // Sombra del libro: larga y difusa hacia el lado contrario, y oscura donde se apoya.
    vec2 shift = way.xy / max(way.z, 0.22) * uThick;
    float soft = 0.025 + length(shift) * 0.9;
    float fallen = 1.0 - smoothstep(-soft * 0.6, soft, outside(vPosition.xy + shift - uBook.xy, uBook.zw, 0.02));
    float gap = max(outside(vPosition.xy - uBook.xy, uBook.zw, 0.02), 0.0);
    light *= 1.0 - fallen * (0.35 + 0.6 * uShadow);
    open = 1.0 - uShadow * (0.6 * exp(-gap * 16.0) + 0.35 * exp(-gap * 3.6));
  } else if (paper) {
    vec2 uv = uFlipped ? vec2(1.0 - vUv.x, vUv.y) : vUv;
    vec2 other = uFlipped ? vUv : vec2(1.0 - vUv.x, vUv.y);
    bool up = gl_FrontFacing || uSurface == ${SURFACE.page};
    base = up ? front(uv, 0.0) : back(other, 0.0);
    // Fibras del papel. Su media es la mitad: no aclaran ni oscurecen la página.
    float grain = texture(uGrain, vUv * vec2(1.6, 3.2 * uBook.w)).r - 0.5;
    base *= 1.0 + uPaper * grain * 0.3;
    // Junto al lomo llega menos luz.
    corner = mix(1.0 - 0.62 * uShadow, 1.0, smoothstep(0.0, 0.2, vUv.x));
    if (uSurface == ${SURFACE.leaf}) {
      // A contraluz se adivina la otra cara.
      vec3 behind = up ? back(other, 4.0) : front(uv, 4.0);
      light += max(dot(-normal, way), 0.0) * 0.22 * dot(behind, vec3(0.33));
    } else if (uThrough > 0.0) {
      base *= mix(vec3(1.0), 0.72 + 0.28 * back(other, 2.0), uThrough);
    }
  }

  // Cerca de la llama la luz es más amarilla; lejos, más roja.
  vec3 tint = mix(uNear, uFar, smoothstep(0.5, 3.0, far));
  float keep = paper || uSurface == ${SURFACE.edge} ? uKeep : 0.0;
  vec3 direct = mix(tint, vec3(1.0), keep) * light;
  vec3 around = mix(uShade, vec3(1.0), keep) * open;
  vec3 lit = base * (uAmbient * around + (1.0 - uAmbient) * direct) * corner;
  // Barniz, tela y papel satinado devuelven un reflejo hacia quien lee.
  float mirror = paper ? uGloss * 0.38 : polish;
  if (mirror > 0.0) {
    vec3 eye = normalize(vec3(0.0, -0.3, 3.0) - vPosition);
    lit += tint * pow(max(dot(normal, normalize(way + eye)), 0.0), paper ? 60.0 : sheen) * mirror * min(light, 1.4);
  }
  lit *= uStrength;
  // Un ruido menor que un tono evita escalones en las sombras suaves.
  float dither = (random(gl_FragCoord.xy) - 0.5) / 255.0;
  color = vec4(pow(max(lit, 0.0), vec3(1.0 / 2.2)) + dither, whole);
}`;

/** Cubre todo el lienzo con un triángulo. */
export const TABLE_VERTEX = `#version 300 es
out vec2 vAt;
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vAt = (at * 0.5 + 0.5) * vec2(3.0, 1.5);
  gl_Position = vec4(at, 0.0, 1.0);
}`;

/**
 * Material de la mesa, dibujado una sola vez en una textura: calcular las vetas en cada
 * punto de cada fotograma sería caro. El color va en rgb y lo pulido que está, en alfa.
 */
export const TABLE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 color;
uniform int uKind;
${NOISE}
float layers(vec2 at) { return noise(at) * 0.5 + noise(at * 2.1 + 7.0) * 0.3 + noise(at * 4.3 + 3.0) * 0.2; }

vec4 wood(vec3 dark, vec3 light, float boards) {
  float board = floor(vAt.y * boards);
  float across = fract(vAt.y * boards);
  vec2 at = vec2(vAt.x + random(vec2(board, 3.0)) * 9.0, vAt.y + board * 5.0);
  // Los anillos del tronco, cortados a lo largo y torcidos por el crecimiento.
  float drift = layers(vec2(at.x * 0.7, at.y * 3.0)) * 2.2 + layers(vec2(at.x * 2.4, at.y * 9.0)) * 0.35;
  float rings = 0.5 + 0.5 * sin((at.y * 5.0 + drift) * 15.0);
  float fibre = noise(vec2(at.x * 7.0, at.y * 240.0)) * 0.6 + noise(vec2(at.x * 19.0, at.y * 460.0)) * 0.4;
  float pores = smoothstep(0.74, 0.92, noise(vec2(at.x * 17.0, at.y * 330.0 + 40.0)));
  float tone = rings * 0.34 + fibre * 0.36 + layers(at * vec2(0.8, 2.0)) * 0.42 - 0.06;
  tone += (random(vec2(board, 8.0)) - 0.5) * 0.24;
  vec3 mixed = mix(dark, light, clamp(tone, 0.0, 1.0)) * (1.0 - pores * 0.3);
  float seam = smoothstep(0.0, 0.007, min(across, 1.0 - across) / boards);
  return vec4(mixed * mix(0.3, 1.0, seam), (0.45 + 0.35 * fibre) * seam);
}

void main() {
  if (uKind == 0) color = wood(vec3(0.17, 0.098, 0.068), vec3(0.46, 0.3, 0.205), 2.0);
  else if (uKind == 1) color = wood(vec3(0.47, 0.345, 0.225), vec3(0.79, 0.64, 0.455), 3.0);
  else if (uKind == 2) {
    // Paño: fibras cortas en todas direcciones, sin brillo.
    float hair = noise(vAt * vec2(420.0, 160.0)) * 0.4 + noise(vAt * vec2(150.0, 430.0) + 9.0) * 0.4 + layers(vAt * 5.0) * 0.4;
    color = vec4(mix(vec3(0.115, 0.185, 0.18), vec3(0.235, 0.335, 0.32), hair), 0.0);
  } else color = vec4(vec3(0.33, 0.33, 0.345), 0.25);
}`;
