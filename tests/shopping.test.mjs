import assert from "node:assert/strict";
import test from "node:test";
import {
  openList,
  shoppingItems,
  shoppingLink,
  shoppingSource,
} from "../src/shopping.ts";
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
  const source = shoppingSource(recipe, 4);
  const items = shoppingItems(recipe, 4, [2, 0, 3]);
  const link = shoppingLink("https://memo.example/", source, items);
  assert.ok(link.startsWith("https://memo.example/#shopping="));
  assert.deepEqual(read(link), {
    v: 1,
    title: "肉じゃが #1 4人分の買い物",
    items: ["玉ねぎ 2個", "みりん 大さじ2", "塩"],
  });
  assert.equal(shoppingSource({ ...recipe, servings: 0 }, 0), "肉じゃが #1");
});
test("append to the newest list that still has something to buy", () => {
  const list = (name, createTime, ...done) => ({
    name,
    createTime,
    fields: {
      items: {
        mapValue: {
          fields: Object.fromEntries(
            done.map((booleanValue, n) => [
              n,
              {
                mapValue: {
                  fields: {
                    text: { stringValue: "x" },
                    done: { booleanValue },
                  },
                },
              },
            ]),
          ),
        },
      },
    },
  });
  const docs = [
    list("old", "2026-01-01", false),
    list("open", "2026-01-02", true, false),
    list("finished", "2026-01-03", true, true),
  ];
  assert.equal(openList(docs).name, "open");
  assert.equal(openList(docs.slice(2)), undefined);
});
