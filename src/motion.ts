import { nextTick } from "vue";

export const reduced = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;
let serial = 0;
let current: ViewTransition | undefined;
export function stopTurn() {
  serial++;
  current?.skipTransition();
  current = undefined;
  delete document.documentElement.dataset.turn;
}

// Snapshot only a completed page. Never hold the browser transition open for I/O.
export async function turn(
  direction: "forward" | "back" | "layout",
  change: () => void,
  y?: number,
) {
  stopTurn();
  const root = document.documentElement;
  root.dataset.navigated = "true";
  const ticket = serial;
  const apply = async () => {
    if (ticket !== serial) return;
    change();
    await nextTick();
    if (ticket === serial && y !== undefined) window.scrollTo(0, y);
  };
  if (reduced() || !document.startViewTransition || document.hidden) {
    await apply();
    if (!reduced() && !document.hidden)
      document
        .querySelector(
          direction === "layout" ? ".gallery,.listing" : "main>section",
        )
        ?.animate(
          [
            {
              opacity: 0.65,
              translate: direction === "back" ? "-8px 0" : "8px 0",
            },
            { opacity: 1, translate: "0 0" },
          ],
          { duration: 175, easing: "ease-out" },
        );
    return;
  }
  root.dataset.turn = direction;
  const transition = document.startViewTransition(apply);
  current = transition;
  transition.ready.catch(() => {}); // Browsers may skip snapshots, e.g. on tab switch.
  transition.finished.finally(() => {
    if (current === transition) {
      current = undefined;
      delete root.dataset.turn;
    }
  });
  await transition.updateCallbackDone;
}
