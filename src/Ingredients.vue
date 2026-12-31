<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { Menu, Plus } from "@lucide/vue";
import type { Ingredient } from "./amount";
import { useSort } from "./sort";
import {
  choiceOf,
  custom,
  heading,
  nextName,
  sections,
  units,
  wordless,
} from "./ingredients";
const model = defineModel<Ingredient[]>({ required: true });
// group は groups の id。0 はまとまりなし
type Row = Omit<Ingredient, "group"> & {
  id: number;
  group: number;
  choice: string;
};
let last = 0;
const groups = ref<{ id: number; name: string }[]>([]);
const rows = ref<Row[]>(
  sections(model.value).flatMap(({ name, items }) => {
    const group = name ? ++last : 0;
    if (group) groups.value.push({ id: group, name });
    return items.map(({ i }) => {
      const choice = choiceOf(i);
      const amount = wordless.includes(choice) ? "" : i.amount;
      return { ...i, amount, id: ++last, group, choice };
    });
  }),
);
const list = ref<HTMLElement>();
const inGroup = (id: number) => rows.value.filter((r) => r.group === id);
const noAmount = (r: Row) => wordless.includes(r.choice);

watch(
  [rows, groups],
  () => {
    model.value = [{ id: 0, name: "" }, ...groups.value].flatMap((g) =>
      inGroup(g.id).map((r) => ({
        name: r.name,
        amount: noAmount(r) ? r.choice : r.amount,
        unit: noAmount(r) ? "" : r.choice === custom ? r.unit : r.choice,
        scale: r.scale,
        ...(g.name && { group: g.name }),
      })),
    );
  },
  { deep: true },
);

async function add(group: number) {
  const id = ++last;
  rows.value.push({
    id,
    group,
    name: "",
    amount: "",
    unit: "",
    scale: true,
    choice: "",
  });
  await nextTick();
  list.value?.querySelector<HTMLInputElement>(`[data-row="${id}"]`)?.focus();
}
function addGroup() {
  const id = ++last;
  groups.value.push({ id, name: nextName(groups.value.map((g) => g.name)) });
  return id;
}
function assign(row: Row, value: string) {
  row.group = value === "new" ? addGroup() : Number(value);
}
// 枠だけを外し、中の材料は残す
function ungroup(id: number) {
  for (const row of inGroup(id)) row.group = 0;
  groups.value = groups.value.filter((g) => g.id !== id);
}
const { dragging, offset, drop, start } = useSort((id, { group, before }) => {
  const row = rows.value.find((r) => r.id === id);
  if (!row) return;
  const rest = rows.value.filter((r) => r !== row);
  const at = rest.findIndex((r) => r.id === before);
  row.group = group;
  rest.splice(at < 0 ? rest.length : at, 0, row);
  rows.value = rest;
});
// 矢印キーでも1つずつ動かせる。端まで来たら隣のまとまりへ移る
async function step(row: Row, by: 1 | -1) {
  const order = [0, ...groups.value.map((g) => g.id)];
  const peers = inGroup(row.group),
    at = peers.indexOf(row) + by;
  const rest = rows.value.filter((r) => r !== row);
  if (peers[at]) {
    rest.splice(rest.indexOf(peers[at]) + (by > 0 ? 1 : 0), 0, row);
  } else {
    const group = order[order.indexOf(row.group) + by];
    if (group === undefined) return;
    row.group = group;
    if (by > 0) rest.unshift(row);
    else rest.push(row);
  }
  rows.value = rest;
  await nextTick();
  gripOf(row.id)?.focus();
}
const gripOf = (id: number) =>
  list.value?.querySelector<HTMLElement>(`[data-item="${id}"] .grip`);
function setChoice(row: Row, value: string) {
  row.choice = value;
  if (value === custom) row.unit = "";
}
const value = (e: Event) => (e.target as HTMLSelectElement).value;
</script>
<template>
  <div ref="list" class="foods">
    <small v-if="rows.length > 1"
      >左の ≡ を長押しすると、順番やまとまりを変えられます。</small
    >
    <component
      :is="g.id ? 'fieldset' : 'div'"
      v-for="g in [{ id: 0, name: '' }, ...groups]"
      :key="g.id"
      :data-group="g.id"
      :class="{
        bundle: g.id,
        'drop-end': drop && drop.group === g.id && !drop.before,
      }"
      :aria-label="g.id ? `まとまり ${g.name}` : undefined"
    >
      <div v-if="g.id" class="row bundle-name">
        <label
          >まとまりの名前<input
            v-model.trim="g.name"
            required
            maxlength="20"
            placeholder="A、★、たれ など" /></label
        ><button type="button" @click="ungroup(g.id)">枠を外す</button>
      </div>
      <div
        class="line"
        v-for="r in inGroup(g.id)"
        :key="r.id"
        :data-item="r.id"
        :class="{
          dragging: dragging === r.id,
          'drop-before': drop?.before === r.id,
        }"
        :style="
          dragging === r.id
            ? { transform: `translateY(${offset}px)` }
            : undefined
        "
      >
        <div class="ingredients">
          <button
            type="button"
            class="grip"
            :aria-label="`${r.name || '材料'}を並べ替え`"
            title="長押しして移動"
            @pointerdown="start($event, r.id, list)"
            @keydown.up.prevent="step(r, -1)"
            @keydown.down.prevent="step(r, 1)"
            @contextmenu.prevent
          >
            <Menu />
          </button>
          <input
            v-model.trim="r.name"
            :data-row="r.id"
            required
            placeholder="材料名"
            aria-label="材料名"
          /><input
            v-if="noAmount(r)"
            disabled
            aria-label="分量"
            placeholder="―"
          /><input
            v-else
            v-model.trim="r.amount"
            required
            placeholder="分量"
            aria-label="分量"
          /><select
            :value="r.choice"
            aria-label="単位"
            @change="setChoice(r, value($event))"
          >
            <option value="">単位なし</option>
            <optgroup v-for="u in units" :key="u.label" :label="u.label">
              <option v-for="name in u.names" :key="name">{{ name }}</option>
            </optgroup>
            <optgroup label="数がいらないもの">
              <option v-for="name in wordless" :key="name">{{ name }}</option>
            </optgroup>
            <option :value="custom">自分で入力</option>
          </select>
          <input
            v-if="r.choice === custom"
            v-model.trim="r.unit"
            class="custom-unit"
            required
            placeholder="単位を入力　例　かけ"
            aria-label="単位を入力"
          />
        </div>
        <div class="row">
          <label v-if="!noAmount(r)" class="check"
            ><input type="checkbox" v-model="r.scale" />人数に合わせる</label
          ><span class="row-tools"
            ><select
              :value="r.group"
              aria-label="まとまり"
              @change="assign(r, value($event))"
            >
              <option :value="0">まとまりなし</option>
              <option v-for="o in groups" :key="o.id" :value="o.id">
                {{ heading(o.name) || "（名前なし）" }}
              </option>
              <option value="new">＋ 新しいまとまり</option></select
            ><button
              type="button"
              v-if="rows.length > 1"
              @click="rows = rows.filter((x) => x.id !== r.id)"
            >
              削除
            </button></span
          >
        </div>
      </div>
      <button
        type="button"
        class="add"
        v-if="rows.length < 100"
        @click="add(g.id)"
      >
        <Plus />{{ g.id ? `${g.name || "ここ"}に材料を追加` : "材料を追加" }}
      </button>
    </component>
    <button type="button" class="add" @click="addGroup">
      <Plus />まとまりを追加
    </button>
  </div>
</template>
