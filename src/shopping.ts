import { quantity, type Ingredient } from "./amount.ts";
// 家族めもの受け取り形式。# 以降はサーバーに送信されない。
// https://github.com/junia2009/family-memo#他のアプリからの買い物リスト連携
export function shoppingLink(
  base: string,
  recipe: { title: string; servings: number; ingredients: Ingredient[] },
  people: number,
  picked: number[],
) {
  const list = {
    v: 1,
    title: `${recipe.title}${recipe.servings ? ` ${people}人分` : ""}の買い物`,
    items: recipe.ingredients
      .filter((_, n) => picked.includes(n))
      .map((i) => `${i.name} ${quantity(i, recipe.servings, people)}`.trim()),
  };
  return `${base}#shopping=${encodeURIComponent(JSON.stringify(list))}`;
}
