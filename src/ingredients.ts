import type { Ingredient } from "./amount.ts";
// 材料の単位とまとまり（A、★、たれ など）。

export const units = [
  { label: "重さ・量", names: ["g", "kg", "ml", "L", "カップ", "合"] },
  { label: "さじ", names: ["大さじ", "小さじ"] },
  {
    label: "数",
    names: [
      "個",
      "本",
      "枚",
      "玉",
      "片",
      "束",
      "袋",
      "パック",
      "缶",
      "丁",
      "切れ",
      "株",
    ],
  },
];
// 数がいらないもの。以前からの書き方に合わせ、分量の欄に保存する
export const wordless = ["少々", "適量", "ひとつまみ", "お好みで"];
export const custom = "custom";
const known = units.flatMap((u) => u.names);

// 保存済みの材料を、選択肢のどれとして表示するか
export function choiceOf(i: Ingredient) {
  if (!i.unit) return wordless.includes(i.amount) ? i.amount : "";
  return known.includes(i.unit) ? i.unit : custom;
}

// まとまりごとに分ける。まとまりのない材料が先。n は元の並びでの番号
export function sections(ingredients: Ingredient[]) {
  const groups = new Map<string, { i: Ingredient; n: number }[]>([["", []]]);
  ingredients.forEach((i, n) => {
    const name = i.group ?? "";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push({ i, n });
  });
  return [...groups]
    .filter(([, items]) => items.length)
    .map(([name, items]) => ({ name, items }));
}

export const heading = (name: string) =>
  /^[A-Za-zＡ-Ｚ]$/.test(name) ? `（${name}）` : name;

export function nextName(used: string[]) {
  return (
    [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((name) => !used.includes(name)) ?? ""
  );
}
