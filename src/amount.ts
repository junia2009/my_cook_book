export type Ingredient = {
  name: string;
  amount: string;
  unit: string;
  scale: boolean;
};
export function quantity(i: Ingredient, base: number, people: number) {
  const raw = i.amount.trim(),
    match = /^(\d{1,7})(?:\.(\d{1,4})|\/(\d{1,6}))?$/.exec(raw);
  let n = raw,
    fixed = false;
  if (base && people && base !== people) {
    if (i.scale && match && Number(match[3] ?? 1) > 0) {
      let top = Number(match[1] + (match[2] ?? "")) * people,
        bottom = Number(match[3] ?? 10 ** (match[2]?.length ?? 0)) * base;
      let a = top,
        b = bottom;
      while (b) {
        [a, b] = [b, a % b];
      }
      top /= a;
      bottom /= a;
      n = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].includes(bottom)
        ? String(top / bottom)
        : top + "/" + bottom;
    } else fixed = true;
  }
  return (
    (/^[大小]さじ/.test(i.unit) ? i.unit + n : n + i.unit) +
    (fixed ? "（元の分量）" : "")
  );
}
