<script setup lang="ts">
import { ref, onUnmounted } from "vue";
import { Plus, ArrowUp, ArrowDown, X, Camera } from "@lucide/vue";
import { rpc, upload, type Entry, type Recipe } from "./api";
import { categories } from "./categories";
import Print from "./Print.vue";
import Photo from "./Photo.vue";
const props = defineProps<{ book: string; entry?: Entry; latest?: Entry }>();
const emit = defineEmits<{ saved: [id: string]; cancel: []; reload: [] }>();
const ingredient = () => ({ name: "", amount: "", unit: "", scale: true });
const step = () => ({ text: "", photo: "" });
const data = ref<Recipe>(
  props.entry
    ? JSON.parse(JSON.stringify(props.entry.data))
    : {
        title: "",
        category: "",
        minutes: 0,
        servings: 0,
        memo: "",
        cover: "",
        thumb: "",
        ingredients: [ingredient()],
        steps: [step()],
      },
);
// Only this recipe can keep its original free-form category.
const originalCategory = data.value.category;
const legacyCategory = categories.some((c) => c === originalCategory)
  ? ""
  : originalCategory;
const busy = ref(false),
  error = ref("");
const previews = ref<Record<string, string>>({});
onUnmounted(() =>
  Object.values(previews.value).forEach((url) => URL.revokeObjectURL(url)),
);
const key = () => crypto.randomUUID();
const keys = ref(data.value.steps.map(key));
function move(i: number, j: number) {
  const list = data.value.steps;
  list.splice(j, 0, list.splice(i, 1)[0]);
  keys.value.splice(j, 0, keys.value.splice(i, 1)[0]);
}
async function pick(event: Event, i?: number) {
  const el = event.target as HTMLInputElement,
    file = el.files?.[0];
  if (!file) return;
  busy.value = true;
  error.value = "";
  try {
    const path = await upload(file, props.book, i === undefined ? 1280 : 960);
    if (i === undefined) {
      const thumb = await upload(file, props.book, 360);
      data.value.cover = path;
      data.value.thumb = thumb;
    } else data.value.steps[i].photo = path;
    previews.value[path] = URL.createObjectURL(file);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
    el.value = "";
  }
}
async function save() {
  busy.value = true;
  error.value = "";
  try {
    const d = data.value;
    const id = await rpc<string>("save", {
      book: props.book,
      id: props.entry?.id,
      version: props.entry?.version,
      data: { ...d, minutes: Number(d.minutes), servings: Number(d.servings) },
    });
    emit("saved", id);
  } catch (e) {
    error.value =
      (e as Error).message === "CONFLICT"
        ? "他の人が更新しました。入力内容を控えて最新版を開いてください。"
        : "保存できません。入力内容や接続を確認してください。";
    emit("reload");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <form @submit.prevent="save">
    <fieldset :disabled="busy">
      <div class="row edithead">
        <h2>{{ entry ? "レシピを編集" : "レシピを書く" }}</h2>
        <div>
          <button type="button" @click="emit('cancel')">閉じる</button
          ><button class="primary" type="submit">
            {{ busy ? "処理中…" : "保存" }}
          </button>
        </div>
      </div>
      <p class="notice" role="alert" v-if="error">{{ error }}</p>
      <aside v-if="latest && latest.version !== entry?.version">
        他の人が更新しました。入力を控えてから閉じてください。
        <details>
          <summary>最新版を見る</summary>
          <h3>{{ latest.data.title }}</h3>
          <p v-for="i in latest.data.ingredients">
            {{ i.name }} {{ i.amount }}{{ i.unit }}
          </p>
          <p v-for="s in latest.data.steps">{{ s.text }}</p>
          {{ latest.data.memo }}
        </details>
      </aside>
      <section class="basics">
        <label class="titleinput"
          >料理名<input
            v-model.trim="data.title"
            required
            maxlength="100"
            placeholder="例　鶏の照り焼き"
        /></label>
        <div class="upload" :class="{ filled: data.cover }">
          <Print v-if="!data.cover" />
          <img
            v-if="previews[data.cover]"
            :src="previews[data.cover]"
            alt="選択中の完成写真"
          /><Photo v-else-if="data.cover" :path="data.cover" alt="完成写真" />
          <div class="row">
            <label class="picker"
              ><Camera />完成写真を選ぶ<input
                type="file"
                accept="image/*"
                @change="pick($event)"
            /></label>
            <button
              v-if="data.cover"
              type="button"
              @click="data.cover = data.thumb = ''"
            >
              写真を外す
            </button>
          </div>
        </div>
        <label
          >分類
          <select v-model="data.category" aria-label="分類">
            <option value="">未分類</option>
            <option v-for="name in categories" :key="name" :value="name">
              {{ name }}
            </option>
            <option v-if="legacyCategory" :value="legacyCategory">
              {{ legacyCategory }}（以前の分類）
            </option>
          </select>
        </label>
        <div class="pair">
          <label
            >何人分<input
              type="number"
              min="0"
              max="99"
              placeholder="未設定"
              v-model.number="data.servings" /></label
          ><label
            >調理時間（分）<input
              type="number"
              min="0"
              max="9999"
              placeholder="未設定"
              v-model.number="data.minutes"
          /></label>
        </div>
        <small>人数・時間は未設定なら 0 のままで保存できます。</small>
      </section>
      <h3><i>01</i>材料</h3>
      <small>数字・小数・分数（1/2）は人数に合わせて換算します。</small>
      <div class="line" v-for="(i, n) in data.ingredients" :key="n">
        <div class="ingredients">
          <input
            v-model.trim="i.name"
            required
            placeholder="材料名"
            aria-label="材料名"
          /><input
            v-model.trim="i.amount"
            required
            placeholder="分量"
            aria-label="分量"
          /><input v-model.trim="i.unit" placeholder="単位" aria-label="単位" />
        </div>
        <div class="row">
          <label class="check"
            ><input type="checkbox" v-model="i.scale" />人数に合わせる</label
          ><button
            type="button"
            v-if="data.ingredients.length > 1"
            @click="data.ingredients.splice(n, 1)"
          >
            削除
          </button>
        </div>
      </div>
      <button
        type="button"
        v-if="data.ingredients.length < 100"
        @click="data.ingredients.push(ingredient())"
      >
        <Plus />材料を追加
      </button>
      <h3><i>02</i>作り方</h3>
      <div class="line stepinput" v-for="(s, n) in data.steps" :key="keys[n]">
        <div class="row">
          <strong>手順 {{ n + 1 }}</strong>
          <div>
            <button
              type="button"
              v-if="n"
              aria-label="上へ"
              @click="move(n, n - 1)"
            >
              <ArrowUp /></button
            ><button
              type="button"
              v-if="n < data.steps.length - 1"
              aria-label="下へ"
              @click="move(n, n + 1)"
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              v-if="data.steps.length > 1"
              aria-label="手順を削除"
              @click="
                data.steps.splice(n, 1);
                keys.splice(n, 1);
              "
            >
              <X />
            </button>
          </div>
        </div>
        <textarea
          v-model.trim="s.text"
          required
          :aria-label="'手順' + (n + 1)"
          placeholder="作り方を書く"
        ></textarea>
        <img
          v-if="previews[s.photo]"
          :src="previews[s.photo]"
          alt="選択中の手順写真"
        /><Photo v-else-if="s.photo" :path="s.photo" :alt="'手順' + (n + 1)" />
        <div class="row">
          <label class="picker"
            ><Camera />手順の写真<input
              type="file"
              accept="image/*"
              @change="pick($event, n)" /></label
          ><button v-if="s.photo" type="button" @click="s.photo = ''">
            写真を外す
          </button>
        </div>
      </div>
      <button
        type="button"
        v-if="data.steps.length < 60"
        @click="
          keys.push(key());
          data.steps.push(step());
        "
      >
        <Plus />手順を追加
      </button>
      <label
        ><h3><i>03</i>共有メモ</h3>
        <textarea
          v-model="data.memo"
          placeholder="この本の全員に見えます"
        ></textarea>
      </label>

      <button class="primary wide save">
        {{ busy ? "処理中…" : "この料理本に保存" }}
      </button>
    </fieldset>
  </form>
</template>
