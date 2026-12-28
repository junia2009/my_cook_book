import { onMounted, onBeforeUnmount, ref, type Ref } from "vue";
import { reduced } from "./motion";

// Measure the visible sheet once per gesture, independent of document length.
export function useSwipe(
  deck: Ref<HTMLElement | undefined>,
  steps: boolean,
  canMove: (by: number) => boolean,
  commit: (by: number) => void,
) {
  const offset = ref(0),
    side = ref(0),
    top = ref(0);
  const sheet = ref({ width: 1, height: 1, y: 0, bottom: true, tilt: 1 });
  const controller = new AbortController();
  let width = 1,
    frame = 0;
  let start:
    | {
        x: number;
        y: number;
        last: number;
        tilt: number;
        time: number;
        velocity: number;
      }
    | undefined;
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    start = undefined;
    side.value = offset.value = top.value = 0;
  }
  function measure(y?: number) {
    const rect = deck.value!.getBoundingClientRect();
    width = rect.width || 1;
    const skip = Math.max(0, -rect.top);
    top.value = steps ? 0 : skip;
    const height = Math.max(
      1,
      Math.min(rect.height - skip, innerHeight - Math.max(0, rect.top)),
    );
    const anchor =
      y === undefined
        ? 0.9
        : Math.min(1, Math.max(0, (y - Math.max(0, rect.top)) / height));
    sheet.value = {
      width,
      height,
      y: skip,
      bottom: anchor >= 0.5,
      tilt: 0.7 + 0.6 * Math.abs(anchor - 0.5),
    };
  }
  function settle(by: number, velocity = 0) {
    const from = offset.value,
      to = -by * width;
    const distance = Math.abs(to - from);
    const end = () => {
      reset();
      if (by && canMove(by)) commit(by);
    };
    if (reduced() || distance < 1) {
      end();
      return;
    }
    const duration = Math.max(
      130,
      Math.min(
        by ? 400 : 255,
        135 + (270 * distance) / width - 35 * Math.abs(velocity),
      ),
    );
    // Hermite interpolation: match release speed, brake without overshoot.
    const slope = Math.min(
      2.9,
      Math.max(0, (velocity * duration) / (to - from)),
    );
    const now = performance.now();
    function tick(t: number) {
      const p = Math.max(0, (t - now) / duration);
      if (p >= 1) {
        end();
        return;
      }
      offset.value =
        from +
        (to - from) * (p * p * (3 - 2 * p) + slope * p * (1 - p) * (1 - p));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function turn(by: number) {
    if (frame || start || !canMove(by)) return;
    measure();
    side.value = by;
    settle(by);
  }
  function cancel() {
    if (!start) return;
    start = undefined;
    settle(0);
  }
  function begin(e: TouchEvent) {
    if (frame) return;
    if (e.touches.length !== 1) {
      cancel();
      return;
    }
    const el = e.target as Element;
    if (!steps && el.closest(".cooking")) return;
    if (
      (window.visualViewport?.scale ?? 1) > 1.01 ||
      el.closest(
        "button,input,summary,label,a,dialog,details,select,textarea,[contenteditable]",
      ) ||
      getSelection()?.type === "Range"
    )
      return;
    const { clientX: x, clientY: y } = e.touches[0];
    if (x < 28 || x > innerWidth - 28) return;
    measure(y);
    start = {
      x,
      y,
      tilt: sheet.value.tilt,
      last: x,
      time: e.timeStamp,
      velocity: 0,
    };
  }
  function drag(e: TouchEvent) {
    if (!start) return;
    if (e.touches.length !== 1) return cancel();
    const x = e.touches[0].clientX,
      dx = x - start.x,
      dy = e.touches[0].clientY - start.y;
    if (!side.value && Math.hypot(dx, dy) < 9) return;
    if (Math.abs(dx) < 1.55 * Math.abs(dy)) return cancel();
    const dt = e.timeStamp - start.time;
    if (dt > 0) start.velocity = (x - start.last) / dt;
    start.last = x;
    start.time = e.timeStamp;
    if (reduced()) return;
    const sign = sheet.value.bottom ? -1 : 1;
    sheet.value.tilt = Math.min(
      1.12,
      Math.max(0.48, start.tilt + (sign * dy) / sheet.value.height),
    );
    const by = -Math.sign(dx);
    side.value = by && canMove(by) ? by : 0;
    offset.value = side.value
      ? Math.sign(dx) * Math.min(width, Math.abs(dx))
      : Math.sign(dx) * Math.min(22, Math.sqrt(Math.abs(dx)) * 1.6);
  }
  function finish(e: TouchEvent) {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x,
      dy = e.changedTouches[0].clientY - start.y;
    const v = e.timeStamp - start.time < 90 ? start.velocity : 0;
    start = undefined;
    const by = -Math.sign(dx),
      distance = Math.abs(dx);
    const pass =
      !e.touches.length &&
      distance > 1.55 * Math.abs(dy) &&
      canMove(by) &&
      (distance >= Math.min(115, width * 0.26) ||
        (distance >= 38 && -by * v > 0.48)) &&
      by * v < 0.45;
    if (pass) side.value = by;
    settle(pass ? by : 0, v);
  }
  onMounted(() => {
    const el = steps
      ? deck.value!.closest<HTMLElement>(".reader")!
      : deck.value!;
    const opts = { passive: true, signal: controller.signal };
    el.addEventListener("touchstart", begin, opts);
    el.addEventListener("touchmove", drag, opts);
    el.addEventListener("touchend", finish, opts);
    el.addEventListener("touchcancel", cancel, opts);
    window.addEventListener("resize", reset, opts);
  });
  onBeforeUnmount(() => {
    controller.abort();
    reset();
  });
  return { offset, side, top, turn, reset, sheet };
}
