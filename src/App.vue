<script setup lang="ts">
import { watch, ref, computed, onMounted, nextTick } from "vue";
import {
  BookOpen,
  LayoutGrid,
  List,
  RefreshCw,
  ArrowRight,
  Plus,
  ChevronRight,
  ChevronLeft,
  Search,
  Carrot,
  X,
  UsersRound,
  Settings,
  PenLine,
  Clock,
} from "@lucide/vue";
import { client, rpc, type Entry, type Book } from "./api";
import { setGoogleToken } from "./family";
import { turn, stopTurn, reduced } from "./motion";
import { indexBook, search, terms, normalize } from "./search";
import { quantity } from "./amount";
import Print from "./Print.vue";
import Pager from "./Pager.vue";
import Reader from "./Reader.vue";
import { categoryName, usedCategories } from "./categories";
import Editor from "./Editor.vue";
import Photo from "./Photo.vue";
import Sharing from "./Sharing.vue";
const screen = ref<
  | "arrival"
  | "login"
  | "shelf"
  | "index"
  | "detail"
  | "editor"
  | "share"
  | "settings"
>("arrival");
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
const compact = ref(false);
const sort = ref("recent");
const latest = computed(() =>
  active.value.find((r) => r.id === entry.value?.id),
);
const categories = computed(() =>
  usedCategories(active.value.map((r) => r.data.category)),
);
const numberTag = (i: number) => String(i + 1).padStart(2, "0");
const ingredientsOnly = ref(false);
const selected = ref<{ key: string; name: string }[]>([]);
const indexed = computed(() => indexBook(active.value));
const tokens = computed(() => terms(keyword.value));
const found = computed(() =>
  search(
    indexed.value,
    tokens.value,
    selected.value.map((v) => v.key),
    ingredientsOnly.value,
    category.value,
  ),
);
function clearSearch() {
  keyword.value = category.value = "";
  selected.value = [];
}
function addIngredient(key: string, name: string) {
  selected.value.push({ key, name });
  keyword.value = keyword.value
    .split(/[\s,、，]+/)
    .filter((term) => term && !key.includes(normalize(term)))
    .join(" ");
}
function changeSearch() {
  ingredientsOnly.value = !ingredientsOnly.value;
  selected.value = [];
}
const shown = computed(() =>
  [...found.value.results].sort((a, b) =>
    sort.value === "title"
      ? a.data.title.localeCompare(b.data.title, "ja")
      : sort.value === "time"
        ? (a.data.minutes || Infinity) - (b.data.minutes || Infinity)
        : 0,
  ),
);
let indexY = 0,
  shelfY = 0,
  tabsX = 0;
const opening = ref("");
const waiting = ref(false);
const loadError = ref(false);
const tabs = ref<HTMLElement>();
function rememberIndex() {
  if (screen.value !== "index") return;
  indexY = scrollY;
  tabsX = tabs.value?.scrollLeft || 0;
}
function top() {
  window.scrollTo(0, 0);
  error.value = "";
}
function reset() {
  indexY = tabsX = 0;
  book.value = undefined;
  entry.value = undefined;
  entries.value = [];
  clearSearch();
  ingredientsOnly.value = false;
  newName.value = rename.value = "";
}
function clear() {
  setGoogleToken();
  epoch++;
  stopTurn();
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
  const timer = setTimeout(() => (waiting.value = true), 300);
  error.value = "";
  try {
    await fn();
  } catch (e) {
    if (screen.value === "arrival") {
      if (email.value) {
        loadError.value = true;
        return;
      }
      screen.value = "login";
      error.value = "ログインを完了できませんでした。もう一度お試しください。";
      return;
    }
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
    clearTimeout(timer);
    waiting.value = false;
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
type Contents = {
  recipes: Entry[];
  storageWarning: boolean;
  role: Book["role"];
  name: string;
};
function fillBook(b: Book, result: Contents) {
  Object.assign(b, { role: result.role, name: result.name });
  storageWarning.value = result.storageWarning;
  // Normalize only the loaded copy. No bulk updates to saved recipes.
  for (const recipe of result.recipes)
    recipe.data.category = categoryName(recipe.data.category ?? "");
  entries.value = result.recipes;
}
async function shelf(id?: string, auto = false) {
  loadError.value = false;
  const generation = ++epoch;
  const list = await rpc<Book[]>("list");
  if (generation !== epoch) return;
  const target =
    id || (auto && list.length === 1 && !invite.value ? list[0].id : undefined);
  if (target && list.some((b) => b.id === target)) {
    await openBook(target, list);
    return;
  }
  const commit = () => {
    if (generation !== epoch) return;
    reset();
    books.value = list;
    screen.value = "shelf";
  };
  if (screen.value === "arrival" || screen.value === "shelf") {
    commit();
    top();
  } else await turn("back", commit, shelfY);
}
async function openBook(id: string, list = books.value) {
  const b = list.find((item) => item.id === id);
  if (!b) return;
  const generation = ++epoch;
  if (screen.value === "shelf") {
    shelfY = scrollY;
    opening.value = id;
  }
  try {
    const result = await rpc<Contents>("open", { book: id });
    if (generation !== epoch) return;
    const commit = () => {
      if (generation !== epoch) return;
      reset();
      books.value = list;
      fillBook(b, result);
      book.value = b;
      rename.value = b.name;
      screen.value = "index";
    };
    if (screen.value === "arrival") {
      commit();
      top();
    } else await turn("forward", commit, 0);
  } finally {
    opening.value = "";
  }
}
async function refresh() {
  if (!book.value) return;
  const generation = ++epoch;
  const b = book.value;
  try {
    const result = await rpc<Contents>("open", { book: b.id });
    if (epoch !== generation || book.value !== b) return;
    fillBook(b, result);
    if (category.value && !categories.value.includes(category.value))
      category.value = "";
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
const position = computed(() =>
  shown.value.findIndex((r) => r.id === entry.value?.id),
);
const portions = new Map<string, { people: number; checks: number[] }>();
watch(screen, (value) => {
  if (value !== "detail") portions.clear();
});
function pageEntry(n: number) {
  return n === position.value ? entry.value! : shown.value[n];
}
function pageKey(n: number) {
  const r = pageEntry(n);
  return r ? r.id + ":" + r.version : "";
}
function browse(n: number) {
  if (busy.value || !shown.value[n]) return;
  stopTurn();
  entry.value = shown.value[n];
  error.value = "";
  nextTick(() => window.scrollTo(0, 0));
}
function detail(r?: Entry) {
  rememberIndex();
  const source = book.value;
  return turn(
    r ? "read" : screen.value === "detail" ? "contents" : "back",
    () => {
      if (
        !source ||
        book.value !== source ||
        (r && !active.value.some((item) => item.id === r.id))
      )
        return;
      entry.value = r;
      screen.value = r ? "detail" : "index";
      error.value = "";
      if (!r)
        nextTick(() => {
          if (tabs.value) tabs.value.scrollLeft = tabsX;
        });
    },
    r ? 0 : indexY,
  );
}
function edit(r?: Entry) {
  rememberIndex();
  const source = book.value;
  void turn(
    "forward",
    () => {
      if (
        !source ||
        book.value !== source ||
        (r && !active.value.some((item) => item.id === r.id))
      )
        return;
      entry.value = r;
      screen.value = "editor";
      error.value = "";
    },
    0,
  );
}
function panel(name: "share" | "settings") {
  rememberIndex();
  void turn(
    "forward",
    () => {
      if (book.value) screen.value = name;
    },
    0,
  );
}
function filter(c: string, event: MouseEvent) {
  const button = event.currentTarget as HTMLElement;
  if (category.value !== c)
    void turn("layout", () => {
      category.value = c;
    });
  button.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: reduced() ? "instant" : "smooth",
  });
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
  if (!client) {
    screen.value = "login";
    return;
  }
  if (code) {
    const { data, error: e } = await client.auth.exchangeCodeForSession(code);
    if (e) throw e;
    setGoogleToken(data.session.provider_token);
  }
  const session = (await client.auth.getSession()).data.session;
  client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") clear();
  });
  if (session) {
    email.value = session.user.email || "";
    await shelf(undefined, true);
  } else screen.value = "login";
}
onMounted(() => {
  run(bootstrap);
  let syncing = false;
  const sync = async () => {
    if (
      !document.hidden &&
      navigator.onLine &&
      email.value &&
      book.value &&
      !busy.value &&
      !syncing
    ) {
      syncing = true;
      try {
        await refresh();
      } catch {
        if (!book.value)
          error.value = "料理本を開けません。権限をご確認ください。";
      } finally {
        syncing = false;
      }
    }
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
  <div
    v-if="waiting && screen !== 'arrival'"
    class="progress"
    role="status"
    aria-label="読み込み中"
  ></div>
  <section v-if="screen === 'arrival'" class="arrival" role="status">
    <div class="folio" aria-hidden="true"><i></i><i></i><i></i></div>
    <template v-if="loadError">
      <p>料理本を読み込めませんでした。</p>
      <button class="primary" @click="run(() => shelf(undefined, true))">
        もう一度開く
      </button>
      <button @click="logout">ログアウト</button></template
    >
    <span v-else>料理帖を開いています</span>
  </section>
  <div v-else-if="screen === 'login'" class="landing">
    <div class="binding">
      <div class="bookface">
        <span class="volume">家 庭 料 理</span>
        <h1>わが家の料理帖</h1>
        <Print /><span class="imprint">MY COOK BOOK</span>
      </div>
    </div>
    <div class="intro">
      <h2>いつもの味を、<br />一冊に。</h2>
      <p>家族や友人と、写真で残す料理の記録。</p>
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
  </div>
  <main v-else :inert="busy" :class="screen">
    <header v-if="screen !== 'detail' && screen !== 'editor'">
      <div class="brand"><span class="seal">食</span>わが家の料理帖</div>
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
      <div class="row shelfTitle">
        <h2>
          本棚 <small>{{ books.length }}冊</small>
        </h2>
        <button aria-label="更新" @click="run(() => shelf())">
          <RefreshCw />
        </button>
      </div>
      <div class="library" v-if="books.length">
        <button
          class="binding"
          v-for="(b, i) in books"
          :key="b.id"
          :class="{ opening: opening === b.id }"
          @click="run(() => openBook(b.id))"
        >
          <span class="bookface"
            ><span class="volume">第 {{ numberTag(i) }} 帖</span
            ><b>{{ b.name }}</b
            ><Print :variant="i % 3" /><span class="imprint">{{
              labels[b.role]
            }}</span></span
          >
        </button>
      </div>
      <form class="create" @submit.prevent="run(create)">
        <Print v-if="!books.length" />

        <label
          >{{ books.length ? "新しい料理本" : "最初の料理本を作る"
          }}<input
            required
            maxlength="70"
            v-model.trim="newName"
            placeholder="料理本の名前" /></label
        ><button class="primary"><Plus />料理本を作る</button>
      </form>
      <small class="identity">{{ email }}</small>
    </section>
    <template v-if="book">
      <section v-if="screen === 'index'">
        <aside v-if="storageWarning && book.role === 'owner'">
          全体の写真容量が800 MBに達しました。900 MBで写真の追加を停止します。
        </aside>

        <div class="jacket">
          <div>
            <span class="imprint"
              >第
              {{ numberTag(books.findIndex((b) => b.id === book?.id)) }} 帖　
              /　全 {{ active.length }} 品</span
            >
            <h2>{{ book.name }}</h2>
            <div class="manage">
              <span>{{ labels[book.role] }}</span><button
                v-if="book.role === 'owner'"
                aria-label="共有"
                @click="panel('share')"
              >
                <UsersRound />共有</button
              ><button aria-label="設定" @click="panel('settings')">
                <Settings />設定
              </button>
            </div>
          </div>
          <Print :variant="books.findIndex((b) => b.id === book?.id) % 3" />
        </div>
        <div class="tools">
          <label class="search"
            ><Search /><input
              type="search"
              v-model="keyword"
              :placeholder="
                ingredientsOnly ? '例　鶏肉 玉ねぎ' : '料理名・材料で探す'
              "
              :aria-label="
                ingredientsOnly ? '材料名で探す' : '料理名・材料で探す'
              "
          /></label>
          <button
            v-if="book.role !== 'read'"
            class="primary write"
            @click="edit()"
          >
            <PenLine />レシピを書く
          </button>
        </div>
        <div v-if="active.length" class="ingredient-switch">
          <button
            aria-controls="ingredient-index"
            :aria-expanded="ingredientsOnly"
            @click="changeSearch"
          >
            <Carrot />材料から探す<ChevronRight />
          </button>
          <button
            v-if="selected.length || keyword || category"
            @click="clearSearch"
          >
            条件をクリア
          </button>
        </div>
        <section
          id="ingredient-index"
          v-if="ingredientsOnly && active.length"
          aria-label="材料の索引"
        >
          <p>
            選んだ材料をすべて使う料理を表示します。入力はスペースで区切れます。
          </p>
          <div class="chosen-food" v-if="selected.length">
            <button
              v-for="(item, i) in selected"
              :key="item.key"
              :aria-label="item.name + 'を外す'"
              @click="selected.splice(i, 1)"
            >
              {{ item.name }}<X />
            </button>
          </div>
          <div class="food-list" v-if="found.choices.length">
            <button
              v-for="item in found.choices"
              :key="item.key"
              :aria-label="item.name + 'を選ぶ'"
              @click="addIngredient(item.key, item.name)"
            >
              <span>{{ item.name }}</span><small>{{ item.count }}品</small>
            </button>
          </div>
        </section>
        <nav ref="tabs" class="cats" aria-label="分類" v-if="categories.length">
          <button :aria-pressed="category === ''" @click="filter('', $event)">
            すべて
          </button>
          <button
            v-for="c in categories"
            :key="c"
            :aria-pressed="category === c"
            @click="filter(c, $event)"
          >
            {{ c }}
          </button>
        </nav>
        <div class="contents" v-if="active.length">
          <h3>
            {{ keyword || category || selected.length ? "検索結果" : "目次" }}
            <small aria-live="polite">{{ shown.length }}品</small>
          </h3>
          <select v-model="sort" aria-label="並び順">
            <option value="recent">更新順</option>
            <option value="title">名前順</option>
            <option value="time">時間が短い順</option>
          </select>
          <button
            aria-label="写真表示"
            :aria-pressed="!compact"
            @click="compact && turn('layout', () => (compact = false))"
          >
            <LayoutGrid />
          </button>
          <button
            aria-label="一覧表示"
            :aria-pressed="compact"
            @click="!compact && turn('layout', () => (compact = true))"
          >
            <List />
          </button>
        </div>
        <div :class="compact ? 'listing' : 'gallery'">
          <button
            v-for="(r, i) in shown"
            :key="r.id"
            class="recipe"
            :class="{
              illustrated: !r.data.cover && !r.data.thumb,
            }"
            @click="detail(r)"
          >
            <span class="picture" aria-hidden="true">
              <Photo
                v-if="r.data.thumb || r.data.cover"
                :path="
                  (!i && !compact && r.data.cover) ||
                  r.data.thumb ||
                  r.data.cover
                "
                alt=""
              />
              <span v-else class="slip">
                <span v-for="item in r.data.ingredients.slice(0, 3)"
                  ><span>{{ item.name }}</span
                  ><span>{{
                    quantity(item, r.data.servings, r.data.servings)
                  }}</span></span
                >
              </span>
            </span>
            <span class="caption">
              <span class="rubric"
                ><i>{{ numberTag(i) }}</i> {{ r.data.category }}</span
              >
              <b>{{ r.data.title }}</b>
              <span v-if="found.matches.has(r.id)" class="matched-food">{{
                found.matches.get(r.id)?.join("、")
              }}</span>
              <span v-else class="summary"
                >{{
                  r.data.ingredients
                    .slice(0, 4)
                    .map((v) => v.name)
                    .join("、")
                }}{{ r.data.ingredients.length > 4 ? " ほか" : "" }}</span
              >
              <small
                ><template v-if="r.data.minutes"
                  ><Clock />{{ r.data.minutes }}分</template
                ><template v-if="r.data.servings"
                  >　{{ r.data.servings }}人分</template
                ></small
              >
              <span class="readmore">レシピを開く <ArrowRight /></span
            ></span>
            <ChevronRight class="next" />
          </button>
        </div>
        <div class="empty" v-if="!shown.length && !busy">
          <Print :variant="active.length ? 1 : 2" />
          <h3>
            {{
              active.length
                ? "見つかりませんでした"
                : "最初の一品を、この本に。"
            }}
          </h3>
          <button v-if="active.length" @click="clearSearch">
            検索条件を解除
          </button>
          <p v-else>
            {{
              book.role === "read"
                ? "まだレシピがありません。"
                : "「レシピを書く」から追加できます。"
            }}
          </p>
        </div>
      </section>
      <section class="page" v-else>
        <div v-if="screen === 'editor'" class="editorbook">
          <BookOpen />{{ book.name }}
        </div>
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
        <Pager
          v-if="screen === 'detail' && entry && latest"
          :position="position"
          :total="shown.length"
          :key-at="pageKey"
          @change="browse"
          v-slot="{ n, turn: flip }"
        >
          <Reader
            :role="book.role"
            :entry="pageEntry(n)"
            :latest="n === position ? latest : pageEntry(n)"
            :position="n"
            :total="shown.length"
            :saved="portions.get(pageKey(n))"
            @progress="
              (people, checks) => portions.set(pageKey(n), { people, checks })
            "
            @browse="flip"
            @edit="edit(entry)"
            @back="detail()"
            @reload="detail(latest)"
            @action="(a) => run(() => mutate(a, entry))"
          />
        </Pager>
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
                await detail(active.find((r) => r.id === id));
              })
          "
        /></section
    ></template>
  </main>
</template>
