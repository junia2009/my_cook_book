import assert from "node:assert/strict";
import test from "node:test";
import { indexBook, normalize, search, terms } from "../src/search.ts";

const recipes = [
  ["親子丼", "ご飯", "鶏肉", "卵", "玉ねぎ", "卵"],
  ["玉ねぎ風味のスープ", "汁物", "鶏肉", "水"],
  ["サラダ", "副菜", "タマネギ", "トマト"],
  ["焼き物", "副菜", "卵黄", "トマト"],
].map(([title, category, ...names]) => ({
  id: title,
  data: { title, category, ingredients: names.map((name) => ({ name })) },
}));
const rows = indexBook(recipes);
const find = (query, chosen = [], only = true, category = "") =>
  search(rows, terms(query), chosen.map(normalize), only, category);
test("ingredient search ignores title, requires every token and preserves original spelling", () => {
  const f = find("鶏肉　ﾀﾏﾈｷﾞ");
  assert.deepEqual(f.results, [recipes[0]]);
  assert.deepEqual(f.matches.get("親子丼"), ["鶏肉", "玉ねぎ"]);
  assert.deepEqual(find("玉葱、鶏肉", [], false).results, recipes.slice(0, 2));
  assert.deepEqual(find("とまと たまねぎ").results, [recipes[2]]);
  assert.deepEqual(find("玉ねぎ", [], true, "副菜").results, [recipes[2]]);
});
test("counts are per recipe, taps use exact names, input supports partial matches", () => {
  const choices = find("").choices;
  assert.equal(choices.find((c) => c.name === "玉ねぎ").count, 2);
  assert.equal(choices.find((c) => c.name === "卵").count, 1);
  assert.deepEqual(find("", ["卵"]).results, [recipes[0]]);
  assert.equal(find("卵").results.length, 2);
  assert.deepEqual(find("", ["鶏肉", "たまねぎ"]).results, [recipes[0]]);
  assert.deepEqual(find("トマト", ["鶏肉"]).results, []);
});
