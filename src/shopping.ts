import { quantity, type Ingredient } from "./amount.ts";
// 家族めも（https://github.com/junia2009/family-memo）へ買い物リストを渡す。
type Source = { title: string; servings: number; ingredients: Ingredient[] };

export function shoppingItems(
  recipe: Source,
  people: number,
  picked: number[],
) {
  return recipe.ingredients.flatMap((i, n) =>
    picked.includes(n)
      ? [`${i.name} ${quantity(i, recipe.servings, people)}`.trim()]
      : [],
  );
}
export function shoppingSource(recipe: Source, people: number) {
  return `${recipe.title}${recipe.servings ? ` ${people}人分` : ""}`;
}
// 直接保存できないときのリンク。# 以降はサーバーに送信されない。
export function shoppingLink(base: string, source: string, items: string[]) {
  const list = { v: 1, title: `${source}の買い物`, items };
  return `${base}#shopping=${encodeURIComponent(JSON.stringify(list))}`;
}

type Value = {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  mapValue?: { fields?: Record<string, Value> };
};
type Doc = {
  name: string;
  createTime: string;
  fields?: Record<string, Value>;
};
const text = (stringValue: string): Value => ({ stringValue });
const int = (n: number): Value => ({ integerValue: String(n) });
const map = (fields: Record<string, Value>): Value => ({
  mapValue: { fields },
});
const itemsOf = (doc: Doc) =>
  Object.values(doc.fields?.items?.mapValue?.fields ?? {}).map(
    (i) => i.mapValue?.fields ?? {},
  );

// 手書きのメモも、題名が買い物なら買い物リストとして扱う
const isShopping = (doc: Doc) =>
  !!doc.fields?.shopping?.booleanValue ||
  /買い?物|買いもの|買う(物|もの)|かいもの/.test(
    doc.fields?.title?.stringValue ?? "",
  );

// 買い残しのあるリストのうち最新のもの。家族めもの findOpenShopping と同じ条件。
export function openList(docs: Doc[]) {
  return docs
    .filter(
      (d) =>
        isShopping(d) &&
        itemsOf(d).some((i) => i.text?.stringValue && !i.done?.booleanValue),
    )
    .sort((a, b) => b.createTime.localeCompare(a.createTime))[0];
}

export type Draft = { memo: string; source: string; items: [string, string][] };

// 家族めも用の更新トークンの保管場所。空文字で消去する
export type RefreshStore = {
  get: () => string | null;
  set: (token: string) => void;
};

// 本人の Google 認証で家族めもに保存する。閲覧と書き込みの可否は家族めも側のルールが判定する。
export function memoClient(
  key: string,
  project: string,
  pushUrl = "",
  store: RefreshStore = { get: () => null, set: () => {} },
  send = fetch,
) {
  const root = `projects/${project}/databases/(default)/documents`;
  const api = `https://firestore.googleapis.com/v1/${root}`;
  let session: { token: string; uid: string; until: number } | undefined;

  async function call<T>(url: string, body?: object, token?: string) {
    const response = await send(url, {
      method: body ? "POST" : "GET",
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw Error(detail?.error?.status || detail?.error?.message || "FAILED");
    }
    return (await response.json()) as T;
  }

  function remember(token: string, uid: string, refresh: string, sec: string) {
    store.set(refresh);
    const until = Date.now() + (Number(sec) - 60) * 1000;
    return (session = { token, uid, until });
  }

  // 一度つながれば、以後は更新トークンで続ける。Google の認証が使えるのはログイン直後だけ
  async function signIn(google: string) {
    if (session && Date.now() < session.until) return session;
    const saved = store.get();
    if (saved) {
      try {
        const r = await call<Record<string, string>>(
          `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(key)}`,
          { grant_type: "refresh_token", refresh_token: saved },
        );
        return remember(r.id_token, r.user_id, r.refresh_token, r.expires_in);
      } catch (e) {
        // 通信の失敗なら残し、無効になったトークンだけを捨てる
        if (!/^INVALID_ARGUMENT$|TOKEN|USER/.test((e as Error).message))
          throw e;
        store.set("");
      }
    }
    if (!google) throw Error("LOGIN_REQUIRED");
    const r = await call<Record<string, string>>(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(key)}`,
      {
        postBody: new URLSearchParams({
          access_token: google,
          providerId: "google.com",
        }).toString(),
        requestUri: "http://localhost",
        returnSecureToken: true,
        returnIdpCredential: false,
      },
    ).catch((e: Error) => {
      throw /INVALID_IDP_RESPONSE/.test(e.message)
        ? Error("LOGIN_REQUIRED")
        : e;
    });
    if (!r.idToken) throw Error("LOGIN_REQUIRED");
    return remember(r.idToken, r.localId, r.refreshToken, r.expiresIn);
  }

  // 相手の端末への通知。届かなくても保存は成功しているので、失敗は無視する
  function notify(name: string, kind: string, from: string, token: string) {
    if (!pushUrl) return;
    send(pushUrl, {
      method: "POST",
      keepalive: true,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ memo: name.split("/").pop(), kind, from }),
    }).catch(() => {});
  }

  // 同じ draft で再試行しても、項目やメモは二重にならない
  async function save(google: string, draft: Draft, fresh: boolean) {
    const { token, uid } = await signIn(google);
    const profile = await call<Doc>(
      `${api}/userProfiles/${uid}`,
      undefined,
      token,
    );
    const author = profile.fields?.userName;
    if (!author?.stringValue) throw Error("NOT_FOUND");

    const rows = await call<{ document?: Doc }[]>(
      `${api}:runQuery`,
      {
        structuredQuery: {
          from: [{ collectionId: "memos" }],
          select: {
            fields: ["title", "shopping", "items"].map((fieldPath) => ({
              fieldPath,
            })),
          },
          orderBy: [
            { field: { fieldPath: "createdAt" }, direction: "DESCENDING" },
          ],
          limit: 100,
        },
      },
      token,
    );
    const docs = rows.flatMap((r) => (r.document ? [r.document] : []));
    const name = `${root}/memos/${draft.memo}`;
    // 前回の応答だけが届かなかった場合は、作成済みのメモを使う
    const target =
      docs.find((d) => d.name === name) ?? (fresh ? undefined : openList(docs));
    const start = target
      ? Math.max(
          -1,
          ...itemsOf(target).map((i) => Number(i.order?.integerValue ?? 0)),
        ) + 1
      : 0;
    const items = Object.fromEntries(
      draft.items.map(([id, label], n) => [
        id,
        map({
          text: text(label),
          done: { booleanValue: false },
          order: int(start + n),
          from: text(draft.source),
        }),
      ]),
    );
    const now = (fieldPath: string) => ({
      fieldPath,
      setToServerValue: "REQUEST_TIME",
    });
    const readBy = { arrayValue: { values: [author] } };
    const existing = target?.fields?.items?.mapValue?.fields ?? {};
    if (target && draft.items.every(([id]) => id in existing)) {
      const kind = target.name === name ? "created" : "added";
      notify(target.name, kind, author.stringValue, token);
      return kind;
    }
    const write = target
      ? {
          update: {
            name: target.name,
            fields: {
              items: map(items),
              readBy,
              shopping: { booleanValue: true },
            },
          },
          updateMask: {
            fieldPaths: [
              ...draft.items.map(([id]) => `items.\`${id}\``),
              "readBy",
              "shopping",
            ],
          },
          updateTransforms: [now("updatedAt")],
          currentDocument: { exists: true },
        }
      : {
          update: {
            name,
            fields: {
              title: text("買い物リスト"),
              content: text(""),
              shopping: { booleanValue: true },
              items: map(items),
              pinned: { booleanValue: false },
              color: { nullValue: null },
              imageUrls: { arrayValue: {} },
              author,
              deviceId: text("cookbook"),
              readBy,
            },
          },
          updateTransforms: [now("createdAt"), now("updatedAt")],
          currentDocument: { exists: false },
        };
    await call(`${api}:commit`, { writes: [write] }, token);
    const kind = target ? "added" : "created";
    notify(target?.name ?? name, kind, author.stringValue, token);
    return kind;
  }
  function clear() {
    session = undefined;
    store.set("");
  }
  return { save, clear };
}
