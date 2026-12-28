import { createClient } from "@supabase/supabase-js";
import type { Ingredient } from "./amount";
export type Role = "owner" | "read" | "edit";
export type Book = { id: string; name: string; role: Role };
export type Recipe = {
  title: string;
  category: string;
  minutes: number;
  servings: number;
  cover: string;
  thumb: string;
  memo: string;
  ingredients: Ingredient[];
  steps: { text: string; photo: string }[];
};
export type Entry = {
  id: string;
  version: number;
  data: Recipe;
  previous: Recipe | null;
  author: string;
  changed: string;
  deleted: string | null;
};
export type Person = {
  id: string;
  email: string;
  access: "read" | "edit";
  expires?: string;
};
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (key && !key.startsWith("sb_publishable_"))
  throw Error("公開用キーのみ指定できます");
// Stay signed in on this device until logout. GitHub Pages shares an origin with
// sibling apps, so only host trusted apps there. Google's own token is never stored.
const storageKey = "my-cook-book-auth";
const verifier = (k: string) => k.endsWith("-code-verifier");
const authStorage = {
  getItem: (k: string) =>
    (verifier(k) ? sessionStorage : localStorage).getItem(k),
  setItem(k: string, v: string) {
    if (verifier(k)) return sessionStorage.setItem(k, v);
    if (k === storageKey) {
      const session = JSON.parse(v);
      delete session.provider_token;
      delete session.provider_refresh_token;
      v = JSON.stringify(session);
    }
    localStorage.setItem(k, v);
  },
  removeItem(k: string) {
    localStorage.removeItem(k);
    sessionStorage.removeItem(k);
  },
};
export const client =
  url && key
    ? createClient(url, key, {
        auth: {
          flowType: "pkce",
          storage: authStorage,
          storageKey,
          detectSessionInUrl: false,
        },
        global: {
          fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
        },
      })
    : null;
export const base = location.origin + location.pathname;
export async function login() {
  const { error } = await client!.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: base, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
}
export async function signOut() {
  // Offline sign-out can fail before the library clears its storage.
  try {
    await client?.auth.signOut({ scope: "local" });
  } finally {
    authStorage.removeItem(storageKey);
    authStorage.removeItem(storageKey + "-code-verifier");
  }
}
export async function rpc<T = boolean>(
  action: string,
  args: object = {},
): Promise<T> {
  if (!client) throw Error("接続設定が必要です");
  const { error, data } = await client.rpc("cook", { action, args });
  if (error) throw Error(error.message);
  return data as T;
}
export async function upload(file: File, book: string, size: number) {
  if (!file.type.startsWith("image/") || file.size > 16 * 1024 ** 2)
    throw Error("16MB以下の写真を選んでください");
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas"),
    ratio = Math.min(1, size / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error("画像を変換できません"))),
      "image/jpeg",
      0.84,
    ),
  );
  const { data, error } = await client!.functions.invoke("photo", {
    body: blob,
    headers: { "x-book": book, "Content-Type": "image/jpeg" },
  });
  if (error || !data.path)
    throw Error("写真を保存できません。容量・接続を確認して再度お試しください");
  return data.path as string;
}
