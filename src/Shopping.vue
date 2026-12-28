<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { ShoppingBasket } from "@lucide/vue";
import { quantity } from "./amount";
import { shoppingItems, shoppingLink, shoppingSource } from "./shopping";
import { direct, memoUrl, saveToMemo } from "./family";
import { login, type Recipe } from "./api";
const props = defineProps<{ recipe: Recipe; people: number }>();
const open = ref(false),
  picked = ref<number[]>([]),
  fresh = ref(false),
  state = ref<"pick" | "saving" | "added" | "created" | "failed" | "login">(
    "pick",
  ),
  sheet = ref<HTMLDialogElement>();
const all = computed(
  () => picked.value.length === props.recipe.ingredients.length,
);
// 再試行で二重に登録しないよう、開いてから閉じるまで同じ ID を使う
let memo = "",
  ids: string[] = [];
async function show() {
  picked.value = [];
  fresh.value = false;
  state.value = "pick";
  memo = crypto.randomUUID();
  ids = props.recipe.ingredients.map(() => crypto.randomUUID());
  open.value = true;
  await nextTick();
  sheet.value?.showModal();
}
function close() {
  if (state.value === "saving") return;
  sheet.value?.close();
  open.value = false;
}
function toggleAll() {
  picked.value = all.value ? [] : props.recipe.ingredients.map((_, n) => n);
}
function openMemo() {
  window.open(
    shoppingLink(
      memoUrl,
      shoppingSource(props.recipe, props.people),
      shoppingItems(props.recipe, props.people, picked.value),
    ),
    "_blank",
    "noopener,noreferrer",
  );
  close();
}
async function save() {
  if (!direct) return openMemo();
  const order = [...picked.value].sort((a, b) => a - b);
  const labels = shoppingItems(props.recipe, props.people, order);
  state.value = "saving";
  try {
    state.value = await saveToMemo(
      {
        memo,
        source: shoppingSource(props.recipe, props.people),
        items: order.map((n, i) => [ids[n], labels[i]]),
      },
      fresh.value,
    );
  } catch (e) {
    state.value =
      (e as Error).message === "LOGIN_REQUIRED" ? "login" : "failed";
  }
}
function relogin() {
  login().catch(() => (state.value = "failed"));
}
</script>
<template>
  <button
    v-if="memoUrl && recipe.ingredients.length"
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
      <button :disabled="state === 'saving'" @click="close">閉じる</button>
    </div>
    <div v-if="state === 'added' || state === 'created'" role="status">
      <p>
        {{
          state === "added"
            ? `今の買い物リストに${picked.length}品を追加しました。`
            : `新しい買い物リストに${picked.length}品を保存しました。`
        }}
      </p>
      <button class="primary wide" @click="close">レシピに戻る</button>
    </div>
    <template v-else>
      <fieldset :disabled="state !== 'pick'">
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
        <label v-if="direct" class="row check fresh"
          ><input type="checkbox" v-model="fresh" /><span
            >買い残しがあっても新しいリストにする</span
          ></label
        >
      </fieldset>
      <template v-if="state === 'login'">
        <p role="alert">
          家族めもにつなぐため、もう一度だけ Google
          でログインしてください。ログイン後に保存すれば、次からは不要です。
        </p>
        <button class="primary wide" @click="relogin">
          Googleでログインし直す
        </button>
        <button class="shopping-open" @click="openMemo">
          家族めもを開いて保存
        </button>
      </template>
      <template v-else-if="state === 'failed'">
        <p role="alert">
          保存を確認できませんでした。もう一度試すか、家族めもを開いて保存してください。
        </p>
        <button class="primary wide" @click="save">もう一度試す</button>
        <button class="shopping-open" @click="openMemo">
          家族めもを開いて保存
        </button>
      </template>
      <template v-else>
        <button
          class="primary wide"
          :disabled="!picked.length || state === 'saving'"
          @click="save"
        >
          {{
            state === "saving"
              ? "保存しています"
              : (picked.length ? `${picked.length}品を` : "") +
                (direct ? "家族めもに保存" : "家族めもに送る")
          }}
        </button>
        <small>{{
          direct
            ? "買い残しのあるリストがあれば、そこに追加します。"
            : "家族めもが開きます。内容を確認して保存してください。"
        }}</small>
      </template>
    </template>
  </dialog>
</template>
