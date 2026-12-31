import { onUnmounted, ref } from "vue";
// 長押しで行を並べ替える。離すまで並びは変えず、入る場所だけを線で示す。
// 区切りは data-group、行は data-item を付けた要素。

const hold = 180,
  slop = 8,
  edge = 90;
export type Drop = { group: number; before?: number };

export function useSort(move: (id: number, to: Drop) => void) {
  const dragging = ref(0),
    offset = ref(0),
    drop = ref<Drop>();
  let stop = () => {};

  function target(root: HTMLElement, y: number): Drop {
    const groups = [...root.querySelectorAll<HTMLElement>("[data-group]")];
    const group =
      groups.filter((g) => g.getBoundingClientRect().top <= y).pop() ??
      groups[0];
    const next = [...group.querySelectorAll<HTMLElement>("[data-item]")].find(
      (row) => {
        const { top, height } = row.getBoundingClientRect();
        return (
          Number(row.dataset.item) !== dragging.value && top + height / 2 > y
        );
      },
    );
    return {
      group: Number(group.dataset.group),
      before: next && Number(next.dataset.item),
    };
  }

  function start(event: PointerEvent, id: number, root?: HTMLElement) {
    if (!root || event.button || !event.isPrimary) return;
    stop();
    const grip = event.currentTarget as HTMLElement,
      from = event.clientY,
      control = new AbortController(),
      { signal } = control;
    let y = from,
      scrolled = 0,
      frame = 0;
    grip.setPointerCapture(event.pointerId);
    const timer = setTimeout(() => {
      dragging.value = id;
      follow();
    }, hold);
    function follow() {
      // 画面の端に近づいたら送る
      const by =
        y < edge ? y - edge : Math.max(0, y - (window.innerHeight - edge));
      if (by) {
        const before = window.scrollY;
        window.scrollBy(0, by / 6);
        scrolled += window.scrollY - before;
      }
      offset.value = y - from + scrolled;
      drop.value = target(root!, y);
      frame = requestAnimationFrame(follow);
    }
    stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      control.abort();
      dragging.value = offset.value = 0;
      drop.value = undefined;
      stop = () => {};
    };
    grip.addEventListener(
      "pointermove",
      (e) => {
        y = e.clientY;
        if (!dragging.value && Math.abs(y - from) > slop) stop();
      },
      { signal },
    );
    grip.addEventListener(
      "pointerup",
      () => {
        const to = dragging.value ? target(root, y) : undefined;
        stop();
        if (to) move(id, to);
      },
      { signal },
    );
    for (const name of ["pointercancel", "lostpointercapture"])
      grip.addEventListener(name, () => stop(), { signal });
  }
  onUnmounted(() => stop());
  return { dragging, offset, drop, start };
}
