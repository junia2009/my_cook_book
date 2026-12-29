<script setup lang="ts">
import { watch, ref, computed, onUnmounted, nextTick } from "vue";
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
import Pager from "./Pager.vue";
import { reduced } from "./motion";
import Print from "./Print.vue";
import Photo from "./Photo.vue";
import Shopping from "./Shopping.vue";
import { quantity } from "./amount";
import { heading, sections } from "./ingredients";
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
  browse: [by: number];
  progress: [people: number, checks: number[]];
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
const stepsPager = ref<{ turn: (by: number) => void }>();
watch([people, checks], ([p, c]) => emit("progress", p, c));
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
  if (canMove(by)) emit("browse", by);
}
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
  index.value = n;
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
  <div class="reader" :class="{ cooking: index >= 0 }">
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
      <Pager
        ref="stepsPager"
        steps
        :position="index"
        :total="d.steps.length"
        :key-at="(n) => n"
        @change="jump"
        v-slot="{ n }"
      >
        <article class="cook-sheet">
          <div class="cook-heading">
            <strong>{{ d.title }}</strong>
            <button
              class="light"
              :aria-label="awake ? '点灯を解除' : '画面を点けたまま'"
              :aria-pressed="awake"
              @click="wanted ? release() : ((wanted = true), light())"
            >
              <Sun /><span>{{
                awake ? "点灯を解除" : "画面を点けたまま"
              }}</span>
            </button>
            <button @click="exit">終了</button>
          </div>
          <small v-if="hint">{{ hint }}</small>
          <div class="instruction-page" aria-live="polite">
            <div class="step-context before" v-if="n > 0">
              <span>前の手順</span>
              <p>{{ d.steps[n - 1].text }}</p>
            </div>
            <div class="current-step">
              <div class="step-count">
                手順 <b>{{ String(n + 1).padStart(2, "0") }}</b><span
                  >/ {{ String(d.steps.length).padStart(2, "0") }}</span
                >
              </div>
              <Photo
                v-if="d.steps[n].photo"
                :path="d.steps[n].photo"
                :alt="'手順' + (n + 1)"
              />
              <p
                class="instruction"
                :class="{ brief: d.steps[n].text.length <= 24 }"
              >
                {{ d.steps[n].text }}
              </p>
            </div>
            <div class="step-context after" v-if="n + 1 < d.steps.length">
              <span>次の手順</span>
              <p>{{ d.steps[n + 1].text }}</p>
            </div>
          </div>
          <progress
            aria-label="調理の進み具合"
            :value="n + 1"
            :max="d.steps.length"
          />
        </article>
      </Pager>
      <nav class="controls">
        <button :disabled="!index" @click="stepsPager?.turn(-1)">
          <ChevronLeft />前へ</button
        ><button @click="showMaterials"><BookOpen />材料</button
        ><button
          class="primary"
          @click="index === d.steps.length - 1 ? end() : stepsPager?.turn(1)"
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
      <div
        v-for="g in sections(d.ingredients)"
        :key="g.name"
        :class="{ bundle: g.name }"
        :role="g.name ? 'group' : undefined"
        :aria-label="g.name || undefined"
      >
        <h4 v-if="g.name">{{ heading(g.name) }}</h4>
        <label class="row line check" v-for="{ i, n } in g.items" :key="n"
          ><input type="checkbox" v-model="checks" :value="n" /><span>{{
            i.name
          }}</span
          ><b :key="people" class="measure">{{
            quantity(i, d.servings, people)
          }}</b></label
        >
      </div>
    </component>
    <template v-if="index < 0">
      <Shopping :recipe="d" :people="people" />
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
            {{ heading(i.group ?? "") }} {{ i.name }}　{{ i.amount
            }}{{ i.unit }}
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
