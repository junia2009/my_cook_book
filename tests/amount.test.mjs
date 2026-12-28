import assert from "node:assert/strict";
import test from "node:test";
import { quantity } from "../src/amount.ts";
test("adjust only numeric ingredients, always from original", () => {
  const q = (amount, unit, people = 3) =>
    quantity({ name: "", amount, unit, scale: true }, 2, people);
  assert.equal(q("1/2", "大さじ"), "大さじ3/4");
  assert.equal(q("300", "g"), "450g");
  assert.equal(q("1", "個"), "1.5個");
  assert.equal(q("適当", ""), "適当");
  assert.equal(
    quantity({ name: "水", amount: "100", unit: "ml", scale: false }, 1, 2),
    "100ml",
  );
  assert.equal(q("少々", ""), "少々");
  assert.equal(q("1/2", "大さじ", 2), "大さじ1/2");
  assert.equal(q("1/0", ""), "1/0");
  assert.equal(q("0.1", "g"), "0.15g");
});
