<script setup lang="ts">
import { ref, computed, watch } from "vue";
import Curl from "./Curl.vue";
import { fold } from "./fold";
import { useSwipe } from "./swipe";
const props = defineProps<{
  position: number;
  total: number;
  keyAt: (n: number) => string | number;
  steps?: boolean;
}>();
const emit = defineEmits<{ change: [n: number] }>();
const deck = ref<HTMLElement>();
const { side, offset, top, turn, reset, sheet } = useSwipe(
  deck,
  !!props.steps,
  (by) =>
    props.position >= 0 &&
    props.position + by >= 0 &&
    props.position + by < props.total,
  (by) => emit("change", props.position + by),
);
const pages = computed(() =>
  side.value ? [props.position, props.position + side.value] : [props.position],
);
const shape = computed(() => {
  const { width, height, tilt } = sheet.value;
  return side.value && offset.value
    ? fold(width, height, offset.value, tilt)
    : null;
});
const clip = computed(() => {
  const f = shape.value;
  if (!f) return;
  const { width, height, y, bottom } = sheet.value;
  const edge = (x: number) => (side.value < 0 ? width - x : x);
  const a = edge(bottom ? f.far : f.c),
    b = edge(bottom ? f.c : f.far);
  const spine = side.value < 0 ? "100%" : "0%";
  return (
    "polygon(" +
    spine +
    " 0," +
    a +
    "px " +
    y +
    "px," +
    b +
    "px " +
    (height + y) +
    "px," +
    spine +
    " " +
    (height + y) +
    "px)"
  );
});
// Cancel if a refresh changes which recipe is under the finger.
watch(
  () =>
    [
      props.position,
      props.total,
      props.keyAt(props.position),
      side.value ? props.keyAt(props.position + side.value) : null,
      side.value,
    ] as const,
  (a, b) => {
    if (
      a[0] !== b[0] ||
      a[1] !== b[1] ||
      a[2] !== b[2] ||
      (a[4] === b[4] && a[3] !== b[3])
    )
      reset();
  },
);
defineExpose({ turn });
</script>
<template>
  <div
    ref="deck"
    class="deck"
    :class="{ turning: offset !== 0, 'step-deck': steps }"
  >
    <div
      v-for="n in pages"
      :key="keyAt(n)"
      class="leaf"
      :inert="n !== position"
      :aria-hidden="n !== position ? true : undefined"
      :class="{ incoming: n !== position }"
      :style="{
        top: n === position ? undefined : top + 'px',
        clipPath: n === position ? clip : undefined,
        visibility: n !== position && !shape ? 'hidden' : undefined,
      }"
    >
      <slot :n="n" :turn="turn" />
    </div>
    <Curl
      v-if="shape"
      :shape="shape"
      :w="sheet.width"
      :h="sheet.height"
      :left="side < 0"
      :bottom="sheet.bottom"
      :style="{
        top: sheet.y + 'px',
        width: sheet.width + 'px',
        height: sheet.height + 'px',
      }"
    />
  </div>
</template>
