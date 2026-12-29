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
  let mark = { shopping: { booleanValue: true } };
  const list = (name, createTime, ...done) => ({
    name,
    createTime,
    fields: {
      ...mark,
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
  // 手書きのメモは、題名が買い物で、未チェックの項目があるものだけ
  const titled = (title, ...done) => {
    mark = { title: { stringValue: title } };
    return list(title, "2026-02-01", ...done);
  };
  for (const title of ["買い物", "年末の買物", "買うもの"])
    assert.equal(openList([...docs, titled(title, false)]).name, title);
  for (const doc of [
    titled("旅行", false),
    titled("買い物"),
    titled("買い物", true),
  ])
    assert.equal(openList([...docs, doc]).name, "open");
});
