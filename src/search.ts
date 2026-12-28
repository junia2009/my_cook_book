import type { Entry } from "./api";

export function normalize(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
    .replace(/玉ねぎ|たまねぎ|玉葱/g, "たまねぎ")
    .replace(/じゃが芋|じゃがいも/g, "じゃがいも");
}

export function terms(query: string) {
  return [
    ...new Set(
      normalize(query)
        .split(/[\s,、]+/)
        .filter(Boolean),
    ),
  ];
}

// Keep the original spelling on screen. Count each ingredient once per recipe.
export function indexBook(entries: Entry[]) {
  return entries.map((entry) => {
    const names = new Map<string, string>();
    for (const { name } of entry.data.ingredients) {
      const key = normalize(name);
      if (key && !names.has(key)) names.set(key, name.trim());
    }
    return { entry, names, title: normalize(entry.data.title) };
  });
}
type Row = ReturnType<typeof indexBook>[number];
export function search(
  rows: Row[],
  tokens: string[],
  selected: string[],
  ingredientsOnly: boolean,
  category: string,
) {
  const results: Entry[] = [];
  const matches = new Map<string, string[]>();
  const choices = new Map<
    string,
    { key: string; name: string; count: number }
  >();
  for (const { entry, names, title } of rows) {
    if (category && entry.data.category !== category) continue;
    if (ingredientsOnly && !selected.every((key) => names.has(key))) continue;
    const keys = Array.from(names.keys());
    if (
      !tokens.every(
        (t) =>
          (!ingredientsOnly && title.includes(t)) ||
          keys.some((key) => key.includes(t)),
      )
    )
      continue;
    results.push(entry);
    if (!ingredientsOnly) continue;
    const found: string[] = [];
    for (const [key, name] of names) {
      const hit = tokens.some((t) => key.includes(t));
      if (hit || selected.includes(key)) found.push(name);
      if (selected.includes(key) || (tokens.length && !hit)) continue;
      const choice = choices.get(key);
      if (choice) choice.count++;
      else choices.set(key, { key, name, count: 1 });
    }
    if (found.length) matches.set(entry.id, found);
  }
  return {
    results,
    matches,
    choices: [...choices.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, "ja"),
    ),
  };
}
