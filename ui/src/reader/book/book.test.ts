import { describe, expect, test } from "vitest";
import type { PageSize } from "../../engine";
import { binding, LAYERS } from "./binding";
import { Detail } from "./detail";
import {
  camera,
  leafReach,
  mirrored,
  project,
  SEGMENTS,
  sheet,
  turningSheet,
  viewDistance,
  type Profile,
} from "./geometry";
import { grain, GRAIN_SIZE } from "./grain";
import { defaultLook, LOOK_RANGES, parseLook } from "./look";
import { closedCover, cropOf, imageArea, openings, pagesOf, usualHeight, type Face } from "./pages";
import { PageTurn } from "./turn";

const point = (profile: Profile, index: number) => [profile[index * 4] ?? 0, profile[index * 4 + 1] ?? 0] as const;

describe("forma de la hoja", () => {
  test("se dobla sin estirarse", () => {
    for (const turned of [0, 0.2, 0.5, 0.8, 1]) {
      const { bottom } = turningSheet(turned, 0.6, 1);
      let length = 0;
      for (let index = 1; index <= SEGMENTS; index++) {
        const [a, b] = [point(bottom, index - 1), point(bottom, index)];
        length += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      // Al tocar la mesa se aplana un poco, nunca se alarga.
      expect(length).toBeGreaterThan(0.93);
      expect(length).toBeLessThan(1.001);
    }
  });

  test("va de un lado al otro y nunca atraviesa la mesa", () => {
    const edge = (turned: number) => point(turningSheet(turned, 0, 1).top, SEGMENTS);
    expect(edge(0)[0]).toBeGreaterThan(0.95);
    expect(edge(1)[0]).toBeLessThan(-0.95);
    expect(edge(0.5)[1]).toBeGreaterThan(0.6);
    for (let turned = 0; turned <= 1; turned += 0.05) {
      const { top, bottom } = turningSheet(turned, -1, 1);
      for (const profile of [top, bottom]) {
        for (let index = 0; index <= SEGMENTS; index++) expect(point(profile, index)[1]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test("lo que tapa la hoja pasa de un lado al otro, sin estar en los dos", () => {
    const reach = (turned: number) => leafReach(turningSheet(turned, 0.5, 1));
    expect(reach(0)).toEqual([0, expect.closeTo(1, 1)]);
    expect(reach(1)).toEqual([expect.closeTo(1, 1), 0]);
    let before = 0;
    for (let turned = 0; turned <= 1; turned += 0.05) {
      const [left, right] = reach(turned);
      expect(Math.min(left, right)).toBe(0);
      expect(left).toBeGreaterThanOrEqual(before);
      before = left;
    }
  });

  test("sin curva es plana, y el espejo cambia de lado", () => {
    const flat = sheet({});
    expect(point(flat, SEGMENTS)).toEqual([expect.closeTo(1), 0]);
    expect(point(mirrored(flat), SEGMENTS)[0]).toBeCloseTo(-1);
  });
});

describe("cámara", () => {
  test("el libro abierto cabe y queda centrado con cualquier ventana", () => {
    for (const viewRatio of [0.6, 1, 1.78, 3.5]) {
      for (const tilt of [0, 15, 38]) {
        for (const pageHeight of [1.3, 1.5, 1.9]) {
          const matrix = camera({ viewRatio, pageHeight, tilt, left: 1, right: 1 });
          const corners = [-1, 1].flatMap((x) =>
            [-1, 1].map((y) => project(matrix, [x, (y * pageHeight) / 2, 0])),
          );
          const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
          expect(Math.max(...xs, ...ys)).toBeLessThan(0.96);
          expect(Math.min(...xs, ...ys)).toBeGreaterThan(-0.96);
          expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 4);
          expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0, 4);
          // Aprovecha todo el alto o todo el ancho.
          expect(Math.max(...xs, ...ys)).toBeGreaterThan(0.95);
        }
      }
    }
  });

  test("la portada cerrada se centra sin cambiar de tamaño", () => {
    const base = { viewRatio: 1.78, pageHeight: 1.5, tilt: 0 };
    const [open, closed] = [camera({ ...base, left: 1, right: 1 }), camera({ ...base, left: 0, right: 1 })];
    const width = (matrix: Float32Array) => project(matrix, [1, 0, 0])[0] - project(matrix, [0, 0, 0])[0];
    expect(width(closed)).toBeCloseTo(width(open), 4);
    expect(project(closed, [0.5, 0, 0])[0]).toBeCloseTo(0, 4);
  });

  test("con el panel abierto, el libro se centra en lo que queda libre", () => {
    const base = { pageHeight: 1.5, tilt: 0, left: 1, right: 1 };
    const matrix = camera({ ...base, viewRatio: 1.2, reserved: 0.25 });
    const [left, right] = [project(matrix, [-1, 0, 0])[0], project(matrix, [1, 0, 0])[0]];
    expect((left + right) / 2).toBeCloseTo(-0.25, 4);
    expect(right).toBeLessThan(0.5);
  });

  test("el zoom amplía y el desplazamiento mueve", () => {
    const base = { viewRatio: 1.78, pageHeight: 1.5, tilt: 0, left: 1, right: 1 };
    const [one, two] = [camera(base), camera({ ...base, zoom: 2, pan: [0.5, 0] })];
    expect(project(two, [1, 0, 0])[0]).toBeCloseTo(project(one, [1, 0, 0])[0] * 2 + 0.5, 4);
  });
});

describe("encuadernación", () => {
  test("el canto y la tapa se ven en cualquier grosor, y caben en la pantalla", () => {
    let before = 0;
    for (const pageCount of [24, 136, 368, 1449]) {
      for (const [viewRatio, pageHeight] of [[1.6, 1.5], [0.9, 1.5], [2.2, 1.4]] as const) {
        const view = { viewRatio, pageHeight, tilt: 0 };
        const book = binding(pageCount, pageHeight, viewDistance(view));
        const matrix = camera({ ...view, left: 1, right: 1 });
        // La hoja quieta termina algo por encima de la mesa.
        const page = project(matrix, [0.995, 0, 0.0215])[0];
        const last = book.layer(LAYERS, 1);
        const edge = project(matrix, [last.width, 0, -last.depth])[0];
        const cover = project(matrix, [book.board, book.halfHeight, -book.beneath]);
        expect(edge).toBeGreaterThan(page);
        expect(cover[0]).toBeGreaterThan(edge);
        expect(cover[1]).toBeGreaterThan(project(matrix, [0, pageHeight / 2, 0.0215])[1]);
        expect(Math.max(...cover)).toBeLessThan(1);
      }
      // Un tomo grueso enseña más canto que una grapa.
      const { width, depth } = binding(pageCount, 1.5, 2.5).layer(LAYERS, 1);
      const seen = width / (1 + depth / 2.5);
      expect(seen).toBeGreaterThanOrEqual(before);
      before = seen;
    }
  });
});

describe("páginas del libro", () => {
  const tall: PageSize = [1000, 1500];
  const wide: PageSize = [2000, 1500];

  test("portada cerrada, parejas y contraportada", () => {
    const pages = openings([[0], [1, 2], [3]], [tall, tall, tall, tall], false);
    expect(pages.map(({ left, right }) => [left?.page, right?.page])).toEqual([
      [undefined, 0],
      [1, 2],
      [3, undefined],
    ]);
  });

  test("en manga se abre al revés", () => {
    const pages = openings([[0], [1, 2], [3]], [], true);
    expect(pages.map(({ left, right }) => [left?.page, right?.page])).toEqual([
      [0, undefined],
      [2, 1],
      [undefined, 3],
    ]);
  });

  test("una apaisada ocupa las dos caras y una suelta deja papel en blanco", () => {
    const pages = openings([[0], [1], [2], [3, 4]], [tall, tall, wide, tall, tall], false);
    expect(pages[1]).toEqual({ left: { page: 1, part: "whole" }, right: { page: null, part: "whole" } });
    expect(pages[2]).toEqual({ left: { page: 2, part: "left" }, right: { page: 2, part: "right" } });
    expect(pagesOf(pages[1])).toEqual([1]);
    expect(pagesOf(pages[2])).toEqual([2]);
    expect(pagesOf(undefined)).toEqual([]);
  });

  test("de una cubierta desplegada, el libro cerrado enseña la tapa", () => {
    const jacket: PageSize = [2100, 1500];
    const place = (face: Face | null | undefined) => {
      const [start, width] = cropOf(face ?? { part: "whole" });
      return [start, start + width].map((at) => Math.round(at * 100));
    };
    const western = closedCover([jacket, tall, tall], false);
    expect(western).toMatchObject({ left: null, right: { page: 0, part: "right" } });
    expect(place(western?.right)).toEqual([52, 100]);
    // Sin el lomo, encaja justo en su cara.
    expect(imageArea(jacket, western?.right ?? { part: "whole" }, 1.5)).toEqual([0, 0, 1, 1]);
    // En un manga, la tapa está al otro lado.
    const manga = closedCover([jacket, tall, tall], true);
    expect(manga?.right).toBeNull();
    expect(place(manga?.left)).toEqual([0, 48]);
    // Con solapas, está entre una de ellas y el lomo.
    expect(place(closedCover([[3500, 1500], tall, tall], true)?.left)).toEqual([19, 48]);
    expect(place(closedCover([[3500, 1500], tall, tall], false)?.right)).toEqual([52, 81]);

    expect(closedCover([tall, tall, tall], false)).toBeNull();
    expect(closedCover([jacket, wide, wide, wide], false), "álbum apaisado").toBeNull();
    expect(closedCover([[6000, 1500], tall, tall], false), "un desplegable no es una cubierta").toBeNull();
    expect(closedCover([jacket], false)).toBeNull();
    expect(closedCover([], false)).toBeNull();
  });

  test("proporción habitual y encaje de la imagen", () => {
    expect(usualHeight([tall, wide, [1000, 1400], tall, null])).toBe(1.5);
    expect(usualHeight([])).toBeNull();
    expect(imageArea(tall, { part: "whole" }, 1.48)).toEqual([0, 0, 1, 1]);
    expect(imageArea([1000, 1000], { part: "whole" }, 1.5)).toEqual([0, expect.closeTo(1 / 6), 1, expect.closeTo(2 / 3)]);
    expect(imageArea([1000, 3000], { part: "whole" }, 1.5)).toEqual([0.25, 0, 0.5, 1]);
    expect(imageArea(wide, { part: "left" }, 1.5)).toEqual([0, 0, 1, 1]);
  });
});

test("el grano del papel no aclara ni oscurece y encaja al repetirse", () => {
  const values = grain();
  expect(values.reduce((sum, value) => sum + value, 0) / values.length).toBeCloseTo(127.5, 0);
  const at = (x: number, y: number) => values[y * GRAIN_SIZE + x] ?? 0;
  const jump = (a: number, b: number) =>
    Array.from({ length: GRAIN_SIZE }, (_, y) => Math.abs(at(a, y) - at(b, y))).reduce((sum, step) => sum + step, 0);
  expect(jump(GRAIN_SIZE - 1, 0)).toBeLessThan(jump(100, 101) * 1.5);
});

describe("paso de hoja", () => {
  test("gira sola y termina en su sitio", () => {
    const turn = new PageTurn(4);
    turn.turnTo(5, 1000, 800);
    expect(turn.target).toBe(5);
    expect(turn.update(1400)).toBe(true);
    expect(turn.leaf).toMatchObject({ from: 4, to: 5, progress: expect.closeTo(0.5) });
    expect(turn.update(1800)).toBe(false);
    expect([turn.shown, turn.leaf]).toEqual([5, null]);
  });

  test("con prisa no se acumulan hojas", () => {
    const turn = new PageTurn(0);
    turn.turnTo(1, 0, 800);
    turn.update(100);
    turn.turnTo(2, 100, 800);
    expect(turn.leaf).toMatchObject({ from: 1, to: 2 });
    expect(turn.update(500)).toBe(false);
    expect(turn.shown).toBe(2);
  });

  test("arrepentirse a medias devuelve la hoja", () => {
    const turn = new PageTurn(3);
    turn.turnTo(4, 0, 800);
    turn.update(400);
    turn.turnTo(3, 400, 800);
    expect(turn.target).toBe(3);
    turn.update(2000);
    expect([turn.shown, turn.leaf]).toEqual([3, null]);
  });

  test("arrastrar: poco la devuelve, bastante la pasa", () => {
    const turn = new PageTurn(3);
    turn.grab(4, 0.5);
    turn.drag(0.1);
    expect(turn.held).toBe(true);
    expect(turn.release(0, 800)).toBe(3);
    turn.update(1000);
    turn.grab(4, 0.5);
    turn.drag(7);
    turn.drag(0.4);
    // Mientras se sujeta, nada más la mueve.
    turn.turnTo(9, 0, 800);
    expect(turn.release(0, 800)).toBe(4);
    turn.update(1000);
    expect([turn.shown, turn.leaf]).toEqual([4, null]);
  });
});

test("el aspecto guardado tolera datos dañados", () => {
  const initial = defaultLook();
  expect(parseLook(null)).toEqual(initial);
  expect(parseLook({ light: "láser", strength: "alto", tilt: 900, angle: Number.NaN, thickness: 1 })).toEqual({
    ...initial,
    tilt: LOOK_RANGES.tilt[1],
  });
  const own = { ...initial, light: "candle" as const, shadow: 10, thickness: false };
  expect(parseLook(JSON.parse(JSON.stringify(own)))).toEqual(own);
  // Así se llamaba la luz de día.
  expect(parseLook({ ...own, light: "window" }).light).toBe("day");
});

describe("detalle mientras el libro se mueve", () => {
  const turn = (ms: number) => Array.from({ length: 40 }, () => ms);

  test("no baja si va fluido ni por un tirón suelto", () => {
    const detail = new Detail();
    detail.learn(turn(16.7));
    detail.learn([...turn(14), 80, 90, 100]);
    detail.learn([50, 50, 50]);
    expect(detail.scale).toBe(1);
  });

  test("baja lo justo hasta que va fluido", () => {
    const detail = new Detail();
    detail.learn(turn(40));
    expect(detail.scale).toBe(0.75);
    detail.learn(turn(26));
    expect(detail.scale).toBe(0.56);
    detail.learn(turn(17));
    expect(detail.scale).toBe(0.56);
  });

  test("si bajarlo no sirve de nada, vuelve y no insiste", () => {
    const detail = new Detail();
    for (let count = 0; count < 5; count++) detail.learn(turn(33.3));
    expect(detail.scale).toBe(1);
  });
});
