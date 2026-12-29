import assert from "node:assert/strict";
import test from "node:test";
import {
  choiceOf,
  custom,
  heading,
  nextName,
  sections,
} from "../src/ingredients.ts";
const item = (name, group, amount = "1", unit = "個") => ({
  name,
  amount,
  unit,
  scale: true,
  ...(group && { group }),
});
test("existing units keep their meaning in the picker", () => {
  const choice = (amount, unit) => choiceOf(item("x", "", amount, unit));
  assert.equal(choice("1/2", "大さじ"), "大さじ");
  assert.equal(choice("少々", ""), "少々");
  assert.equal(choice("3", ""), "");
  assert.equal(choice("1", "かけ"), custom);
  assert.equal(choice("少々", "g"), "g");
});
test("groups keep original positions and put loose ingredients first", () => {
  const list = [item("a", "A"), item("b"), item("c", "たれ"), item("d", "A")];
  assert.deepEqual(
    sections(list).map((g) => [g.name, g.items.map(({ n }) => n)]),
    [
      ["", [1]],
      ["A", [0, 3]],
      ["たれ", [2]],
    ],
  );
  assert.equal(heading("A"), "（A）");
  assert.equal(heading("たれ"), "たれ");
  assert.equal(nextName(["A", "たれ"]), "B");
});
