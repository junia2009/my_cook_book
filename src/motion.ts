import { nextTick } from "vue";

export const reduced = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;
// Keep type on its final baseline. A live page also lets a photo finish
// loading during the reveal without freezing a snapshot of the placeholder.
const reading = new Set<Animation>();
function revealRecipe(contents: boolean) {
  const page = document.querySelector("main > section");
  if (!page?.animate) return;
  function reveal(el: Element | null, frames: Keyframe[], duration: number) {
    if (!el) return;
    const animation = el.animate(frames, {
      duration,
      easing: "cubic-bezier(.22,.68,.24,1)",
    });
    reading.add(animation);
    const done = () => reading.delete(animation);
    animation.finished.then(done, done);
  }
  if (contents) {
    reveal(page, [{ opacity: 0.56 }, { opacity: 1 }], 145);
    return;
  }
  reveal(
    page.querySelector(".front"),
    [
      { opacity: 0.68, clipPath: "inset(0 0 5% 0)" },
      { opacity: 1, clipPath: "inset(0 0 0% 0)" },
    ],
    235,
  );
  reveal(
    page.querySelector(".description"),
    [{ opacity: 0.38 }, { opacity: 1 }],
    165,
  );
  for (const el of page.querySelectorAll(".pantry, .steps"))
    reveal(el, [{ opacity: 0.18 }, { opacity: 1 }], 210);
}
let serial = 0;
let current: ViewTransition | undefined;
export function stopTurn() {
  serial++;
  for (const animation of reading) animation.cancel();
  reading.clear();
  current?.skipTransition();
  current = undefined;
  delete document.documentElement.dataset.turn;
}

// Snapshot only a completed page. Never hold the browser transition open for I/O.
export async function turn(
  direction: "forward" | "back" | "layout" | "read" | "contents",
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
  if (direction === "read" || direction === "contents") {
    await apply();
    if (ticket === serial && !reduced() && !document.hidden)
      revealRecipe(direction === "contents");
    return;
  }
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
