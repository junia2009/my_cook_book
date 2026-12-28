import assert from "node:assert/strict";
import test from "node:test";
import { categories, categoryName, usedCategories } from "../src/categories.ts";

test("category options are unique and preserve current names", () => {
  assert.equal(new Set(categories).size, categories.length);
  for (const name of [...categories, "", "家族の定番"])
    assert.equal(categoryName(name), name);
});
test("group equivalent old labels in menu order and keep custom ones", () => {
  const old = [
    "家族の定番",
    "ごはん",
    " ご飯 ",
    "",
    "ﾄﾞﾘﾝｸ",
    "スープ",
    "汁物",
    "主菜",
  ];
  assert.deepEqual(usedCategories(old.map(categoryName)), [
    "ご飯",
    "主菜",
    "汁物",
    "飲み物",
    "家族の定番",
  ]);
});
