<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import {
  BookOpen,
  Plus,
  ChevronRight,
  ChevronLeft,
  Search,
  UsersRound,
  Settings,
  PenLine,
  Clock,
  CookingPot,
  BookMarked,
} from "@lucide/vue";
import { client, rpc, type Entry, type Book } from "./api";
import Reader from "./Reader.vue";
import Editor from "./Editor.vue";
import Photo from "./Photo.vue";
import Sharing from "./Sharing.vue";
const screen = ref<
  "login" | "shelf" | "index" | "detail" | "editor" | "share" | "settings"
>("login");
const storageWarning = ref(false);
const email = ref(""),
  error = ref(""),
  busy = ref(false),
  books = ref<Book[]>([]),
  book = ref<Book>(),
  entries = ref<Entry[]>([]),
  entry = ref<Entry>();
const keyword = ref(""),
  category = ref(""),
  newName = ref(""),
  rename = ref(""),
  online = ref(navigator.onLine);
const invite = ref(sessionStorage.getItem("my-cook-book-invite") || "");
const base = location.origin + location.pathname;
const labels = { read: "閲覧のみ", edit: "共同編集", owner: "所有者" };
const active = computed(() => entries.value.filter((r) => !r.deleted));
const latest = computed(() =>
  active.value.find((r) => r.id === entry.value?.id),
);
const categories = computed(() => [
  ...new Set(active.value.map((r) => r.data.category).filter(Boolean)),
]);
const normalize = (s: string) => s.normalize("NFKC").toLowerCase();
const shown = computed(() =>
  active.value.filter(({ data: d }) => {
    const hay = normalize(
      [d.title, ...d.ingredients.map((i) => i.name)].join(" "),
    );
    return (
      (!category.value || d.category === category.value) &&
      normalize(keyword.value)
        .trim()
        .split(/\s+/)
        .every((k) => hay.includes(k))
    );
  }),
);
function top() {
  window.scrollTo(0, 0);
  error.value = "";
}
function reset() {
  book.value = undefined;
  entry.value = undefined;
  entries.value = [];
  keyword.value = category.value = newName.value = rename.value = "";
}
function clear() {
  epoch++;
  reset();
  email.value = "";
  books.value = [];
  screen.value = "login";
  error.value = "";
}
let epoch = 0;
async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await fn();
  } catch (e) {
    const m = (e as Error).message;
    error.value =
      m === "CONFLICT"
        ? "他の人が更新しました。もう一度開いてください。"
        : /^(招待|この料理本|Google アカウント|作成上限|許可|料理本の作成)/.test(
              m,
            )
          ? m
          : "処理を完了できません。接続とログイン状態をご確認ください。";
  } finally {
    busy.value = false;
  }
}
async function login() {
  if (!client) {
    error.value = "Googleログインには管理者による接続設定が必要です。";
    return;
  }
  const { error: e } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: base, queryParams: { prompt: "select_account" } },
  });
  if (e) throw e;
}
function cancelInvite() {
  sessionStorage.removeItem("my-cook-book-invite");
  invite.value = "";
}
async function logout() {
  clear();
  cancelInvite();
  await client?.auth.signOut({ scope: "local" });
  sessionStorage.removeItem("my-cook-book-auth-code-verifier");
  location.replace(base);
}
async function shelf(id?: string, auto = false) {
  books.value = [];
  reset();
  screen.value = "shelf";
  top();
  const generation = ++epoch;
  const list = await rpc<Book[]>("list");
  if (generation !== epoch) return;
  books.value = list;
  if (id || (auto && list.length === 1 && !invite.value))
    await openBook(id || list[0].id);
}
async function openBook(id: string) {
  reset();
  book.value = books.value.find((b) => b.id === id);
  screen.value = "index";
  top();
  await refresh();
  rename.value = book.value?.name || "";
}
async function refresh() {
  if (!book.value) return;
  const generation = ++epoch;
  const b = book.value;
  try {
    const result = await rpc<{
      recipes: Entry[];
      storageWarning: boolean;
      role: Book["role"];
      name: string;
    }>("open", { book: b.id });
    if (epoch !== generation || book.value !== b) return;
    Object.assign(b, { role: result.role, name: result.name });
    storageWarning.value = result.storageWarning;
    entries.value = result.recipes;
    if (
      (entry.value && !latest.value) ||
      (screen.value === "editor" && b.role === "read") ||
      (screen.value === "share" && b.role !== "owner")
    ) {
      entry.value = undefined;
      screen.value = "index";
      error.value = "内容または権限が変更されました。";
    }
  } catch (e) {
    if (
      epoch === generation &&
      (/開けません|認証が必要|Google アカウント|JWT/.test(
        (e as Error).message,
      ) ||
        screen.value === "share")
    ) {
      reset();
      books.value = [];
      screen.value = "shelf";
    }
    throw e;
  }
}
async function accept() {
  const id = await rpc<string>("accept", { token: invite.value });
  cancelInvite();
  await shelf(id);
}
async function create() {
  const id = await rpc<string>("create", { name: newName.value });
  await shelf(id);
}
function detail(r?: Entry) {
  entry.value = r;
  screen.value = r ? "detail" : "index";
  top();
}
function edit(r?: Entry) {
  entry.value = r;
  screen.value = "editor";
  top();
}
function cancelEdit() {
  if (confirm("入力内容を破棄しますか？")) detail(latest.value);
}
async function mutate(action: string, r?: Entry) {
  if (
    action !== "rename" &&
    !confirm(
      (
        {
          leave: "この本から退出しますか？",
          trash: "全員の目次から削除します。30日以内なら復元できます。",
          revert: "全員のレシピを直前の版に戻しますか？",
          restore: "レシピを復元しますか？",
        } as Record<string, string>
      )[action],
    )
  )
    return;
  await rpc(action, {
    book: book.value?.id,
    id: r?.id,
    version: r?.version,
    name: rename.value,
  });
  if (action === "leave") await shelf();
  else {
    await refresh();
    detail(action === "revert" ? latest.value : undefined);
  }
}
async function bootstrap() {
  const url = new URL(location.href);
  const token = url.hash.match(/^#invite=([a-f0-9-]{72})$/)?.[1];
  if (token) {
    invite.value = token;
    sessionStorage.setItem("my-cook-book-invite", token);
  }
  const code = url.searchParams.get("code");
  if (url.hash || url.search) history.replaceState({}, "", base);
  if (!client) return;
  if (code) {
    const { error: e } = await client.auth.exchangeCodeForSession(code);
    if (e) throw e;
  }
  const session = (await client.auth.getSession()).data.session;
  if (session) {
    email.value = session.user.email || "";
    await shelf(undefined, true);
  }
  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") clear();
  });
}
onMounted(() => {
  run(bootstrap);
  const sync = () => {
    if (
      !document.hidden &&
      navigator.onLine &&
      email.value &&
      book.value &&
      !busy.value
    )
      run(refresh);
  };
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("online", () => {
    online.value = true;
    sync();
  });
  window.addEventListener("offline", () => (online.value = false));
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  window.addEventListener("beforeunload", (e) => {
    if (screen.value === "editor") {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  setInterval(() => {
    if (["detail", "share", "settings"].includes(screen.value)) sync();
  }, 45000);
});
</script>
<template>
  <div v-if="!online" class="notice">
    オフラインです。接続後にお試しください。
  </div>
  <div v-if="error" role="alert" class="notice">
    {{ error }} <button @click="error = ''">閉じる</button>
  </div>
  <div v-if="busy" class="progress" role="status">読み込み中…</div>
  <div v-if="screen === 'login'" class="landing">
    <div class="paper">
      <div class="brand"><img src="/icon-192.png" alt="" />わが家の料理帖</div>
      <div class="intro">
        <span class="kicker">MY COOK BOOK</span>
        <h1>いつもの味を、<br />一冊に。</h1>
        <p>
          お気に入りのレシピを写真とともに。<br />家族や友人と、一緒に育てる料理帖。
        </p>
        <p v-if="invite">招待されたアカウントでログインしてください。</p>
        <button class="google" @click="run(login)" :disabled="busy || !online">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76C14.73 18.24 13.48 18.63 12 18.63c-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88z"
            />
            <path
              fill="#EA4335"
              d="M12 5.37c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37z"
            /></svg
          >Googleでログイン
        </button>
        <small>初めての方もこちらから</small>
      </div>
      <footer><BookMarked /> 招待した人だけに共有できます</footer>
    </div>
    <figure>
      <img src="/teriyaki.webp" alt="食卓に並ぶ鶏の照り焼きとごはん" />
      <figcaption>鶏の照り焼き</figcaption>
    </figure>
  </div>
  <main v-else :inert="busy">
    <header v-if="screen !== 'detail' && screen !== 'editor'">
      <div class="brand"><img src="/icon-192.png" alt="" />わが家の料理帖</div>
      <button v-if="screen === 'shelf'" @click="logout">ログアウト</button
      ><button v-else @click="run(() => shelf())"><BookOpen />本棚</button>
    </header>
    <section v-if="screen === 'shelf'" class="page">
      <aside v-if="invite">
        <h3>料理本への招待</h3>
        <p>{{ email }} で参加しますか？</p>
        <button class="primary" @click="run(accept)">参加する</button
        ><button @click="cancelInvite">閉じる</button>
      </aside>
      <h2>本棚</h2>
      <p>{{ email }}</p>
      <button
        class="shelf line"
        v-for="b in books"
        @click="run(() => openBook(b.id))"
      >
        <BookMarked /><b>{{ b.name }}</b
        ><small>{{ labels[b.role] }}</small
        ><ChevronRight />
      </button>
      <form @submit.prevent="run(create)">
        <label
          >{{ books.length ? "新しい料理本" : "最初の料理本を作る"
          }}<input
            required
            maxlength="70"
            v-model.trim="newName"
            placeholder="料理本の名前" /></label
        ><button class="primary"><Plus />料理本を作る</button>
      </form>
      <button @click="run(() => shelf())">更新</button>
    </section>
    <template v-if="book">
      <section v-if="screen === 'index'">
        <aside v-if="storageWarning && book.role === 'owner'">
          全体の写真容量が800 MBに達しました。900 MBで写真の追加を停止します。
        </aside>
        <div class="row">
          <h2>{{ book.name }}</h2>
          <div>
            <button
              v-if="book.role === 'owner'"
              aria-label="共有"
              @click="screen = 'share'"
            >
              <UsersRound /></button
            ><button aria-label="設定" @click="screen = 'settings'">
              <Settings />
            </button>
          </div>
        </div>
        <div class="row">
          <small>{{ labels[book.role] }}　全 {{ active.length }} 品</small
          ><button v-if="book.role !== 'read'" class="primary" @click="edit()">
            <PenLine />レシピを書く
          </button>
        </div>
        <label class="search"
          ><Search /><input
            type="search"
            v-model="keyword"
            placeholder="料理名・材料で探す"
            aria-label="料理名・材料で探す"
        /></label>
        <nav class="cats" v-if="categories.length">
          <button :class="{ on: !category }" @click="category = ''">
            すべて</button
          ><button
            v-for="c in categories"
            :class="{ on: category === c }"
            @click="category = c"
          >
            {{ c }}
          </button>
        </nav>
        <div class="grid">
          <button
            v-for="r in shown"
            :key="r.id"
            class="recipe"
            @click="detail(r)"
          >
            <Photo
              v-if="r.data.thumb || r.data.cover"
              :path="r.data.thumb || r.data.cover"
              :alt="r.data.title"
            />
            <div v-else class="plain">{{ r.data.title }}</div>
            <b>{{ r.data.title }}</b><small
              >{{ r.data.category }} <Clock v-if="r.data.minutes" />{{
                r.data.minutes ? r.data.minutes + "分" : ""
              }}</small
            >
          </button>
        </div>
        <div class="empty" v-if="!shown.length && !busy">
          <CookingPot />
          <h3>
            {{
              active.length ? "見つかりませんでした" : "まだレシピがありません"
            }}
          </h3>
          <button v-if="active.length" @click="keyword = category = ''">
            検索条件を解除
          </button>
        </div>
      </section>
      <section class="page" v-else>
        <button
          v-if="screen === 'settings' || screen === 'share'"
          @click="detail()"
        >
          <ChevronLeft />{{ book.name }}
        </button>
        <Sharing v-if="screen === 'share'" :book="book.id" />
        <template v-if="screen === 'settings'">
          <h2>設定</h2>
          <p>{{ email }}（{{ labels[book.role] }}）</p>
          <template v-if="book.role === 'owner'"
            ><form @submit.prevent="run(() => mutate('rename'))">
              <label
                >料理本の名前<input
                  v-model.trim="rename"
                  required
                  maxlength="70" /></label
              ><button class="primary">変更を保存</button>
            </form>
            <h3>ごみ箱</h3>
            <small>削除から30日間は復元できます。</small>
            <div class="line row" v-for="r in entries.filter((e) => e.deleted)">
              {{ r.data.title
              }}<button @click="run(() => mutate('restore', r))">復元</button>
            </div></template
          >
          <button v-else @click="run(() => mutate('leave'))">
            この本から退出
          </button>
          <h3>ホーム画面に追加</h3>
          <p>
            iPhoneではSafariの共有メニューから、AndroidではChromeのメニューから「ホーム画面に追加」を選択してください。
          </p>
          <button @click="logout">ログアウト</button>
        </template>
        <Reader
          v-if="screen === 'detail' && entry && latest"
          :key="entry.id + entry.version"
          :role="book.role"
          :entry="entry"
          :latest="latest"
          @edit="edit(entry)"
          @back="detail()"
          @reload="detail(latest)"
          @action="(a) => run(() => mutate(a, entry))"
        />
        <Editor
          v-if="screen === 'editor'"
          :book="book.id"
          :entry="entry"
          :latest="latest"
          @cancel="cancelEdit"
          @reload="run(refresh)"
          @saved="
            (id) =>
              run(async () => {
                await refresh();
                detail(active.find((r) => r.id === id));
              })
          "
        /></section
    ></template>
  </main>
</template>
