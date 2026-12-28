// Work in coordinates measured from the lifted corner. Both the DOM clip
// and the paper's reverse face share the same crease x = c + k*y.
export function fold(w: number, h: number, travel: number, tilt: number) {
  const p = Math.min(1, Math.abs(travel) / w);
  const lift = Math.sin(Math.PI * p);
  const skew =
    Math.min(w * 0.47, h * 0.5) * (1 - Math.abs(1 - 2 * p) ** 3) * tilt;
  const c = w * (1 - 0.73 * p - 0.27 * p ** 4) - skew * 0.46;
  const k = skew / h,
    L = Math.hypot(1, k);
  const reach = k ? Math.min(h, (w - c) / k) : h;
  const radius = Math.min(105, w * 0.235) * Math.sqrt(lift);
  // Rotate into the crease frame. u measures distance into the lifted
  // sheet, v runs down the spine. Foreshorten the bend nearest the crease.
  function point(x: number, y: number) {
    const u = Math.max(0, (x - c - k * y) / L),
      v = (k * (x - c) + y) / L;
    const back =
      0.88 * u - 0.54 * radius * (1 - Math.exp(-u / Math.max(0.1, radius)));
    return (-back).toFixed(2) + " " + v.toFixed(2);
  }
  function line(x1: number, y1: number, x2: number, y2: number, count: number) {
    let path = "";
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      path += "L" + point(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
    }
    return path;
  }
  function outline(edge: number) {
    const end = k ? Math.min(reach, (edge - c) / k) : h;
    if (end <= 0) return "";
    return (
      "M0 0" +
      line(c, 0, edge, 0, 16) +
      line(edge, 0, edge, end, 24) +
      line(edge, end, c + k * end, end, 16)
    );
  }
  const flap = outline(w);
  return {
    c,
    angle: (-Math.atan(k) * 180) / Math.PI,
    radius,
    lift,
    flap,
    rim: outline(w - 10),
    far: c + skew,
  };
}
