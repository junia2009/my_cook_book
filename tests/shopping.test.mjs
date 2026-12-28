import assert from "node:assert/strict";
import test from "node:test";
import { shoppingLink } from "../src/shopping.ts";
const item = (name, amount, unit, scale = true) => ({
  name,
  amount,
  unit,
  scale,
});
const read = (link) => JSON.parse(decodeURIComponent(link.split("=")[1]));
test("send only picked ingredients with adjusted amounts", () => {
  const recipe = {
    title: "肉じゃが #1",
    servings: 2,
    ingredients: [
      item("玉ねぎ", "1", "個"),
      item("牛肉", "150", "g"),
      item("みりん", "1", "大さじ"),
      item("塩", "", ""),
    ],
  };
  const link = shoppingLink("https://memo.example/", recipe, 4, [2, 0, 3]);
  assert.ok(link.startsWith("https://memo.example/#shopping="));
  assert.deepEqual(read(link), {
    v: 1,
    title: "肉じゃが #1 4人分の買い物",
    items: ["玉ねぎ 2個", "みりん 大さじ2", "塩"],
  });
  assert.equal(
    read(shoppingLink("", { ...recipe, servings: 0 }, 0, [0])).title,
    "肉じゃが #1の買い物",
  );
});
