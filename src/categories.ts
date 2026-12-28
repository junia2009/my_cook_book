// The same vocabulary and order are used by the editor and the book index.
export const categories = [
  "ご飯",
  "パン",
  "麺類",
  "主菜",
  "副菜",
  "サラダ",
  "汁物",
  "鍋料理",
  "ソース・たれ",
  "おやつ",
  "飲み物",
  "その他",
] as const;

const aliases = new Map<string, (typeof categories)[number]>([
  ["ごはん", "ご飯"],
  ["ゴハン", "ご飯"],
  ["ご飯もの", "ご飯"],
  ["ごはんもの", "ご飯"],
  ["めん類", "麺類"],
  ["麺", "麺類"],
  ["めん", "麺類"],
  ["メイン", "主菜"],
  ["メイン料理", "主菜"],
  ["スープ", "汁物"],
  ["汁もの", "汁物"],
  ["鍋", "鍋料理"],
  ["デザート", "おやつ"],
  ["スイーツ", "おやつ"],
  ["お菓子", "おやつ"],
  ["ドリンク", "飲み物"],
  ["飲みもの", "飲み物"],
]);

export function categoryName(raw: string) {
  const name = raw.normalize("NFKC").trim();
  return aliases.get(name) ?? (categories.some((c) => c === name) ? name : raw);
}

export function usedCategories(names: string[]) {
  const used = new Set(names.filter(Boolean));
  const ordered: string[] = categories.filter((c) => used.delete(c));
  return ordered.concat([...used].sort((a, b) => a.localeCompare(b, "ja")));
}
