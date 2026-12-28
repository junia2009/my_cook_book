<script setup lang="ts">
import { useId } from "vue";
import type { fold } from "./fold";
defineProps<{
  shape: ReturnType<typeof fold>;
  w: number;
  h: number;
  left: boolean;
  bottom: boolean;
}>();
const id = "curl-" + useId();
</script>
<template>
  <svg
    aria-hidden="true"
    class="curl"
    :width="w"
    :height="h"
    :viewBox="'0 0 ' + w + ' ' + h"
  >
    <defs>
      <linearGradient
        :id="id"
        gradientUnits="userSpaceOnUse"
        :x1="-shape.radius * 1.65"
        x2="0"
        y1="0"
        y2="0"
      >
        <stop stop-color="#eee5d0" />
        <stop offset=".32" stop-color="#f8f1e0" />
        <stop offset=".61" stop-color="#fffdf4" />
        <stop offset=".78" stop-color="#f8f1dc" />
        <stop offset=".94" stop-color="#d9cbaf" />
        <stop offset="1" stop-color="#b9a98b" />
      </linearGradient>
      <linearGradient
        :id="id + '-shadow'"
        gradientUnits="userSpaceOnUse"
        x1="0"
        :x2="shape.radius * 1.35"
        y1="0"
        y2="0"
      >
        <stop stop-color="#301e0f" stop-opacity=".33" />
        <stop offset=".28" stop-color="#422907" stop-opacity=".15" />
        <stop offset="1" stop-color="#422907" stop-opacity="0" />
      </linearGradient>
      <filter
        :id="id + '-soft'"
        x="-60%"
        y="-30%"
        width="220%"
        height="160%"
        color-interpolation-filters="sRGB"
      >
        <feGaussianBlur :stdDeviation="shape.radius * 0.125" />
      </filter>
    </defs>
    <g
      :transform="
        'translate(' +
        (left ? w : 0) +
        ' ' +
        (bottom ? h : 0) +
        ') scale(' +
        (left ? -1 : 1) +
        ' ' +
        (bottom ? -1 : 1) +
        ')'
      "
    >
      <g
        :transform="'translate(' + shape.c + ' 0) rotate(' + shape.angle + ')'"
      >
        <rect
          x="0"
          :y="-w"
          :width="shape.radius * 1.35"
          :height="h + w * 2"
          :fill="'url(#' + id + '-shadow)'"
        />
        <path
          :d="shape.flap"
          :filter="'url(#' + id + '-soft)'"
          fill="none"
          stroke="#35220c"
          :stroke-width="shape.radius * 0.36"
          :stroke-opacity="0.33 * shape.lift"
          stroke-linejoin="round"
        />
        <path
          :d="shape.flap + 'Z'"
          :fill="'url(#' + id + ')'"
          stroke="#b2a48c"
          stroke-width=".65"
        />
        <path
          :d="shape.rim"
          stroke="#866838"
          stroke-opacity=".19"
          stroke-width=".7"
          fill="none"
        />
      </g>
    </g>
  </svg>
</template>
