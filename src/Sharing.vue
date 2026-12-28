<script setup lang="ts">
import { ref, onMounted } from "vue";
import { rpc, type Person } from "./api";
const props = defineProps<{ book: string }>();
const people = ref<Person[]>([]),
  pending = ref<Person[]>([]),
  mail = ref(""),
  access = ref("read"),
  link = ref(""),
  error = ref(""),
  busy = ref(false),
  copied = ref(false);
async function update(action = "", params = {}) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  link.value = "";
  try {
    if (action) await rpc(action, { book: props.book, ...params });
    const r = await rpc<{ people: Person[]; pending: Person[] }>("members", {
      book: props.book,
    });
    people.value = r.people;
    pending.value = r.pending;
    return true;
  } catch {
    error.value = "処理できません。権限と宛先をご確認ください。";
  } finally {
    busy.value = false;
  }
}
async function invite() {
  const token = crypto.randomUUID() + crypto.randomUUID();
  if (
    await update("invite", { token, email: mail.value, access: access.value })
  ) {
    link.value = location.origin + location.pathname + "#invite=" + token;
    copied.value = false;
    mail.value = "";
    access.value = "read";
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value);
    copied.value = true;
  } catch {
    error.value = "リンクを選択してコピーしてください";
  }
}
function remove(p: Person) {
  if (confirm(p.email + " の共有を解除しますか？"))
    update("remove", { id: p.id });
}
onMounted(() => update());
</script>
<template>
  <h2>この本を共有</h2>
  <form @submit.prevent="invite">
    <fieldset :disabled="busy">
      <label
        >相手のGoogleアカウント<input
          required
          v-model.trim="mail"
          type="email"
          placeholder="name@example.com"
      /></label>
      <label
        >権限<select v-model="access">
          <option value="read">閲覧のみ</option>
          <option value="edit">共同編集</option>
        </select></label
      >
      <p>
        リンクは72時間、1回限り有効です。同じ宛先に再発行すると以前のリンクは無効になります。
      </p>
      <button class="primary">招待リンクを作成</button>
    </fieldset>
  </form>
  <aside v-if="link">
    相手にこのリンクをお送りください。<input
      readonly
      :value="link"
      aria-label="招待リンク"
    /><button @click="copy">
      {{ copied ? "コピーしました" : "コピーする" }}
    </button>
  </aside>
  <p role="alert">{{ error }}</p>
  <h3>参加中</h3>
  <p v-if="!people.length">まだ参加者はいません。</p>
  <div v-for="p in people" class="line">
    {{ p.email }}
    <div class="row">
      <button
        @click="
          update('role', {
            id: p.id,
            access: p.access === 'read' ? 'edit' : 'read',
          })
        "
      >
        {{
          p.access === "read" ? "閲覧のみ → 共同編集" : "共同編集 → 閲覧のみ"
        }}</button
      ><button @click="remove(p)">解除</button>
    </div>
  </div>
  <h3>招待中</h3>
  <div v-for="p in pending" class="line">
    {{ p.email }}（{{ p.access === "edit" ? "共同編集" : "閲覧のみ" }}）
    <div class="row">
      <small>{{ new Date(p.expires!).toLocaleString("ja") }} まで</small
      ><button @click="update('cancel', { id: p.id })">取り消す</button>
    </div>
  </div>
</template>
