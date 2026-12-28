import { ref } from "vue";
import { reduced } from "./motion";

export function useSwipe(
  canMove: (by: number) => boolean,
  move: (by: number) => void,
) {
  const pull = ref(0);
  let start: { x: number; y: number; time: number } | undefined;
  const limit = () => Math.min(96, innerWidth * 0.19);
  function cancel() {
    start = undefined;
    pull.value = 0;
  }
  function begin(e: TouchEvent) {
    cancel();
    if (
      e.touches.length !== 1 ||
      (window.visualViewport?.scale ?? 1) > 1.01 ||
      (e.target as Element).closest(
        "button,input,summary,label,a,dialog,details,select,textarea,[contenteditable]",
      ) ||
      window.getSelection()?.type === "Range"
    )
      return;
    const { clientX: x, clientY: y } = e.touches[0];
    if (x < 28 || x > innerWidth - 28) return;
    start = { x, y, time: e.timeStamp };
  }
  function drag(e: TouchEvent) {
    if (!start) return;
    if (e.touches.length !== 1) return cancel();
    const dx = e.touches[0].clientX - start.x,
      dy = e.touches[0].clientY - start.y;
    if (Math.hypot(dx, dy) < 10) {
      pull.value = 0;
      return;
    }
    if (Math.abs(dx) < 1.55 * Math.abs(dy)) return cancel();
    const by = -Math.sign(dx);
    pull.value = canMove(by)
      ? by * (reduced() ? 1 : Math.min(1, Math.abs(dx) / limit()))
      : 0;
  }
  function finish(e: TouchEvent) {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x,
      dy = e.changedTouches[0].clientY - start.y;
    const distance = Math.abs(dx),
      elapsed = e.timeStamp - start.time;
    const by = -Math.sign(dx);
    const commit =
      !e.touches.length &&
      distance > 1.55 * Math.abs(dy) &&
      (distance >= limit() || (distance >= 38 && distance > elapsed * 0.48));
    cancel();
    if (commit && canMove(by)) move(by);
  }
  return { pull, begin, drag, finish, cancel };
}
