import { it, expect } from "vitest";
import { mix, risk } from "./field";
import type { Grid } from "./model";

// Artificial boundaries exercise the API contract independently of production limits.
const rules: Grid["rules"] = [
  [
    [2, 3, 3],
    [6, 4, 4],
  ],
  [[5, 3, 4]],
  [[5, 3, 4]],
];
it("classifies physical values after interpolation and honors strict boundaries", () => {
  expect(risk(mix(0, 6, 0.5), 0, 0, rules)).toBe(3);
  expect(risk(0, 5, 0, rules)).toBe(3);
  expect(risk(0, 5.01, 0, rules)).toBe(4);
});
it("keeps holes unknown unless No Travel dominates", () => {
  expect(risk(NaN, 1, 1, rules)).toBeNaN();
  expect(risk(6, NaN, 1, rules)).toBe(4);
  expect(mix(2, NaN, 0)).toEqual(2);
  expect(mix(2, NaN, 0.2)).toBeNaN();
});
