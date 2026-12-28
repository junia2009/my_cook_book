<script setup lang="ts">
import { ref, computed, onUnmounted, nextTick } from "vue";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Clock,
  Utensils,
  BookOpen,
  Sun,
} from "@lucide/vue";
import { useSwipe } from "./swipe";
import { reduced } from "./motion";
import Print from "./Print.vue";
import Photo from "./Photo.vue";
import { quantity } from "./amount";
import type { Entry, Role } from "./api";
const props = defineProps<{
  entry: Entry;
  latest: Entry;
  role: Role;
  position: number;
  total: number;
  saved?: { people: number; checks: number[] };
}>();
const emit = defineEmits<{
  browse: [by: number, people: number, checks: number[]];
  back: [];
  edit: [];
  reload: [];
  action: [name: string];
}>();
const d = computed(() => props.entry.data);
const people = ref(props.saved?.people ?? d.value.servings),
  checks = ref<number[]>(props.saved?.checks ?? []),
  index = ref(-1),
  materials = ref(false);
const wanted = ref(false),
  awake = ref(false),
  hint = ref("");
const forward = ref(true);
const tray = ref<HTMLElement>();
const pageNo = computed(() => (index.value < 0 ? props.position : index.value));
function canMove(by: number) {
  const n = pageNo.value + by;
  return (
    !materials.value &&
    pageNo.value >= 0 &&
    n >= 0 &&
    n < (index.value < 0 ? props.total : d.value.steps.length)
  );
}
function move(by: number) {
  if (!canMove(by)) return;
  if (index.value < 0) emit("browse", by, people.value, checks.value);
  else jump(index.value + by);
}
const { pull, begin, drag, finish, cancel } = useSwipe(canMove, move);
function outside(event: MouseEvent) {
  const box = tray.value?.getBoundingClientRect();
  if (
    box &&
    (event.clientY < box.top ||
      event.clientX < box.left ||
      event.clientX > box.right)
  )
    void closeMaterials();
}
async function showMaterials() {
  materials.value = true;
  await nextTick();
  if (tray.value instanceof HTMLDialogElement) tray.value.showModal();
}
async function closeMaterials() {
  const dialog = tray.value;
  if (dialog instanceof HTMLDialogElement) {
    if (!reduced() && dialog.animate) {
      await dialog
        .animate(
          [
            { translate: "0 0", opacity: 1 },
            { translate: "0 24px", opacity: 0 },
          ],
          { duration: 145, easing: "ease-in", fill: "forwards" },
        )
        .finished.catch(() => {});
    }
    dialog.close();
  }
  materials.value = false;
}
let lock: WakeLockSentinel | undefined;
async function light() {
  if (!wanted.value || document.hidden || lock) return;
  try {
    const l = await navigator.wakeLock.request("screen");
    if (!wanted.value || lock) {
      await l.release();
      return;
    }
    lock = l;
    awake.value = true;
    hint.value = "";
    l.addEventListener("release", () => {
      if (l === lock) {
        awake.value = false;
        lock = undefined;
        hint.value = "端末の設定で解除されました";
      }
    });
  } catch {
    hint.value = "この端末では点灯を維持できません";
    wanted.value = false;
  }
}
function release() {
  wanted.value = false;
  awake.value = false;
  hint.value = "";
  void lock?.release();
  lock = undefined;
}
function end() {
  index.value = -1;
  release();
  materials.value = false;
  people.value = d.value.servings;
  checks.value = [];
  nextTick(() => window.scrollTo(0, 0));
}
function jump(n: number) {
  forward.value = n > index.value;
  index.value = n;
  materials.value = false;
  nextTick(() => window.scrollTo(0, 0));
}
document.addEventListener("visibilitychange", light);
onUnmounted(() => {
  release();
  document.removeEventListener("visibilitychange", light);
});
function exit() {
  if (confirm("調理を終了してチェックをリセットしますか？")) end();
}
</script>
<template>
  <div
    class="reader"
    @touchstart.passive="begin"
    @touchmove.passive="drag"
    @touchend.passive="finish"
    @touchcancel="cancel"
  >
    <span
      v-if="pull"
      aria-hidden="true"
      class="leaf-tab"
      :class="{ left: pull < 0 }"
      :style="{
        opacity: 0.45 + 0.55 * Math.abs(pull),
        transform:
          'translateX(' + (1 - Math.abs(pull)) * Math.sign(pull) * 40 + '%)',
      }"
    >
      <ChevronLeft v-if="pull < 0" />{{ pageNo + 1 + Math.sign(pull)
      }}<ChevronRight v-if="pull > 0" />
    </span>
    <aside v-if="latest.version !== entry.version">
      新しい版があります。<button @click="emit('reload')">最新版を開く</button>
    </aside>
    <template v-if="index < 0">
      <div class="row reader-head">
        <button @click="emit('back')"><ChevronLeft />目次</button>
        <nav v-if="total > 1 && position >= 0" aria-label="レシピの移動">
          <button
            aria-label="前のレシピ"
            :disabled="!canMove(-1)"
            @click="move(-1)"
          >
            <ChevronLeft />
          </button>
          <span aria-live="polite">{{ position + 1 }} / {{ total }}</span>
          <button
            aria-label="次のレシピ"
            :disabled="!canMove(1)"
            @click="move(1)"
          >
            <ChevronRight />
          </button>
        </nav>
        <button
          v-if="role !== 'read'"
          class="edit-recipe"
          @click="emit('edit')"
        >
          編集
        </button>
      </div>
      <div class="spread">
        <div class="front" :class="{ 'with-photo': !!d.cover }">
          <Photo v-if="d.cover" :path="d.cover" :alt="d.title" /><Print
            v-else
          />
        </div>
        <div class="description">
          <span class="rubric">{{ d.category }}</span>
          <h2>{{ d.title }}</h2>
          <p class="meta">
            <template v-if="d.minutes"><Clock />{{ d.minutes }}分</template
            ><span v-if="d.servings">{{ d.servings }}人分</span
            ><span>全{{ d.steps.length }}工程</span>
          </p>
          <small
            >{{ entry.author }}　{{
              new Date(entry.changed).toLocaleDateString("ja")
            }}
            更新</small
          >
          <button class="primary wide" @click="jump(0)">
            <Utensils />作り始める
          </button>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="row">
        <strong>{{ d.title }}</strong><button @click="exit">終了</button>
      </div>
      <div class="cookprogress">
        <b
          >手順 {{ index + 1 }} <small> / {{ d.steps.length }}</small></b
        >
        <progress :value="index + 1" :max="d.steps.length" />
      </div>
      <button
        class="light"
        :aria-pressed="awake"
        @click="wanted ? release() : ((wanted = true), light())"
      >
        <Sun />{{ awake ? "点灯を解除" : "画面を点けたまま" }}</button
      ><small>{{ hint }}</small>
      <p v-if="people !== d.servings">
        材料は<span class="measure" :key="people">{{ people }}人分</span
        >。手順は元の{{ d.servings }}人分です。
      </p>
      <div
        :key="index"
        class="instruction-page"
        :class="{ previous: !forward }"
        aria-live="polite"
      >
        <Photo
          v-if="d.steps[index].photo"
          :path="d.steps[index].photo"
          :alt="'手順' + (index + 1)"
        />
        <p class="instruction">{{ d.steps[index].text }}</p>
      </div>
      <nav class="controls">
        <button :disabled="!index" @click="jump(index - 1)">
          <ChevronLeft />前へ</button
        ><button @click="showMaterials"><BookOpen />材料</button
        ><button
          class="primary"
          @click="index === d.steps.length - 1 ? end() : jump(index + 1)"
        >
          {{ index === d.steps.length - 1 ? "完了" : "次へ" }}<ChevronRight />
        </button>
      </nav>
    </template>
    <component
      :is="materials ? 'dialog' : 'section'"
      ref="tray"
      v-if="index < 0 || materials"
      aria-label="材料"
      class="pantry"
      :class="{ sheet: materials }"
      @cancel.prevent="closeMaterials"
      @click.self="materials && outside($event)"
    >
      <div class="row">
        <h3>
          材料 <small>{{ checks.length }} / {{ d.ingredients.length }}</small>
        </h3>
        <button v-if="materials" @click="closeMaterials">手順に戻る</button>
      </div>
      <div v-if="d.servings" class="row portions">
        <div>
          <button
            aria-label="人数を減らす"
            :disabled="people <= 1"
            @click="people--"
          >
            <Minus />
          </button>
          <span class="measure" :key="people">{{ people }}人分</span>
          <button
            aria-label="人数を増やす"
            :disabled="people >= 99"
            @click="people++"
          >
            <Plus />
          </button>
        </div>
        <button v-if="people !== d.servings" @click="people = d.servings">
          元に戻す
        </button>
      </div>
      <small v-if="people !== d.servings"
        >材料のみ換算中。手順は元の{{ d.servings }}人分です。</small
      >
      <label class="row line check" v-for="(i, n) in d.ingredients"
        ><input type="checkbox" v-model="checks" :value="n" /><span>{{
          i.name
        }}</span
        ><b :key="people" class="measure">{{
          quantity(i, d.servings, people)
        }}</b></label
      >
    </component>
    <template v-if="index < 0">
      <div class="steps">
        <h3>作り方</h3>
        <section v-for="(s, n) in d.steps" class="line step">
          <Photo v-if="s.photo" :path="s.photo" :alt="'手順' + (n + 1)" />
          <p>
            <strong>{{ n + 1 }}</strong>{{ s.text }}
          </p>
        </section>
      </div>
      <aside class="memo" v-if="d.memo">
        <b>共有メモ</b>
        <p>{{ d.memo }}</p>
      </aside>
      <template v-if="role === 'owner'">
        <details v-if="entry.previous">
          <summary>直前の版と比較する</summary>
          <h3>{{ entry.previous.title }}</h3>
          <Photo
            v-if="entry.previous.cover"
            :path="entry.previous.cover"
            alt="以前の写真"
          />
          <p>
            {{ entry.previous.category }}　{{ entry.previous.servings }}人分　{{
              entry.previous.minutes
            }}分
          </p>
          <p v-for="i in entry.previous.ingredients">
            {{ i.name }}　{{ i.amount }}{{ i.unit }}
          </p>
          <section v-for="s in entry.previous.steps">
            <Photo v-if="s.photo" :path="s.photo" alt="以前の手順" />
            <p>{{ s.text }}</p>
          </section>
          <p>{{ entry.previous.memo }}</p>
          <button @click="emit('action', 'revert')">この版に戻す</button>
        </details>
        <button class="danger" @click="emit('action', 'trash')">
          ごみ箱へ移動
        </button>
      </template>
    </template>
  </div>
</template>
