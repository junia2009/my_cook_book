<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { useSwipe } from "./swipe";
const props = defineProps<{
  position: number;
  total: number;
  keyAt: (n: number) => string | number;
  steps?: boolean;
}>();
const emit = defineEmits<{ change: [n: number] }>();
const deck = ref<HTMLElement>();
const { side, offset, top, turn, reset } = useSwipe(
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
        transform:
          offset || side
            ? 'translate3d(calc(' +
              (n - position) * 100 +
              '% + ' +
              offset +
              'px),0,0)'
            : undefined,
      }"
    >
      <slot :n="n" :turn="turn" />
    </div>
  </div>
</template>
