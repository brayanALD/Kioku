import { expect, test } from "vitest";
import { zoneAt } from "./gestures";

test("los lados pasan página y el centro no", () => {
  const page = { left: 100, width: 1000 };
  expect([110, 440, 460, 600, 740, 760, 1090].map((x) => zoneAt(x, page))).toEqual([-1, -1, 0, 0, 0, 1, 1]);
});
