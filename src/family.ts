import { memoClient } from "./shopping";
// 家族めもとの接続。Google のトークンはメモリだけに置き、保存しない。
// 一度保存に成功した端末には、家族めも用の更新トークンをログアウトまで残す。
const key = import.meta.env.VITE_SHOPPING_FIREBASE_KEY,
  project = import.meta.env.VITE_SHOPPING_FIREBASE_PROJECT;
let google = "";
// 通知の送信役は家族めものリポジトリにある（supabase/functions/push。公開 URL の slug は bright-responder）
const pushUrl = new URL(
  "/functions/v1/bright-responder",
  import.meta.env.VITE_SUPABASE_URL || location.origin,
).href;
const storageKey = "my-cook-book-memo";
const store = {
  get: () => localStorage.getItem(storageKey),
  set: (token: string) =>
    token
      ? localStorage.setItem(storageKey, token)
      : localStorage.removeItem(storageKey),
};
const memo =
  key && project ? memoClient(key, project, pushUrl, store) : undefined;
export const memoUrl: string = import.meta.env.VITE_SHOPPING_MEMO_URL ?? "";
export const direct = !!memo;
// ログイン直後に呼ぶ。別のアカウントの接続が残らないよう、前の分は必ず捨てる
export function setGoogleToken(token?: string | null) {
  google = token ?? "";
  memo?.clear();
}
export async function saveToMemo(...args: Tail<Parameters<Save>>) {
  if (!memo) throw Error("UNAUTHENTICATED");
  return memo.save(google, ...args);
}
type Save = ReturnType<typeof memoClient>["save"];
type Tail<T extends unknown[]> = T extends [unknown, ...infer R] ? R : never;
