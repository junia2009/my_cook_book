<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { ShoppingBasket } from "@lucide/vue";
import { quantity } from "./amount";
import { shoppingLink } from "./shopping";
import type { Recipe } from "./api";
const props = defineProps<{ recipe: Recipe; people: number }>();
// 未設定ならボタンを出さない
const memo = import.meta.env.VITE_SHOPPING_MEMO_URL;
const open = ref(false),
  picked = ref<number[]>([]),
  sheet = ref<HTMLDialogElement>();
const all = computed(
  () => picked.value.length === props.recipe.ingredients.length,
);
async function show() {
  picked.value = [];
  open.value = true;
  await nextTick();
  sheet.value?.showModal();
}
function close() {
  sheet.value?.close();
  open.value = false;
}
function toggleAll() {
  picked.value = all.value ? [] : props.recipe.ingredients.map((_, n) => n);
}
function send() {
  window.open(
    shoppingLink(memo, props.recipe, props.people, picked.value),
    "_blank",
    "noopener,noreferrer",
  );
  close();
}
</script>
<template>
  <button
    v-if="memo && recipe.ingredients.length"
    class="shopping-open"
    @click="show"
  >
    <ShoppingBasket />買い物メモを作る
  </button>
  <dialog
    v-if="open"
    ref="sheet"
    class="pantry sheet shopping"
    aria-label="買い物メモを作る"
    @cancel.prevent="close"
    @click.self="close"
  >
    <div class="row">
      <h3>買いたい材料を選ぶ</h3>
      <button @click="close">閉じる</button>
    </div>
    <div class="row">
      <small v-if="recipe.servings">{{ people }}人分</small>
      <button class="pick-all" @click="toggleAll">
        {{ all ? "すべて外す" : "すべて選ぶ" }}
      </button>
    </div>
    <label class="row line check" v-for="(i, n) in recipe.ingredients"
      ><input type="checkbox" v-model="picked" :value="n" /><span>{{
        i.name
      }}</span
      ><b>{{ quantity(i, recipe.servings, people) }}</b></label
    >
    <button class="primary wide" :disabled="!picked.length" @click="send">
      {{
        picked.length ? `${picked.length}品を家族めもに送る` : "家族めもに送る"
      }}
    </button>
    <small>家族めもが開きます。内容を確認して保存してください。</small>
  </dialog>
</template>
