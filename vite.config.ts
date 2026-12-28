import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { randomUUID } from "node:crypto";
let supabaseOrigin = "",
  memoOrigins = "";
export default defineConfig({
  base: "./",
  plugins: [
    vue(),
    {
      name: "shell",
      configResolved(config) {
        const url = config.env.VITE_SUPABASE_URL;
        const key = config.env.VITE_SUPABASE_PUBLISHABLE_KEY;
        if (!url && !key && config.command === "serve") return;
        if (
          !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
          !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
        ) {
          throw new Error(
            "Supabase URL と公開用キーを確認してください。未設定または形式が異なるため処理を停止しました。",
          );
        }
        supabaseOrigin = new URL(url).origin;
        // 家族めもへ直接保存する設定があるときだけ通信を許可する
        if (config.env.VITE_SHOPPING_FIREBASE_KEY)
          memoOrigins =
            " https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com";
      },
      transformIndexHtml(html, ctx) {
        if (ctx.server) return html;
        return html.replace(
          "<head>",
          `<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self' ${supabaseOrigin}${memoOrigins}; form-action 'self'; worker-src 'self'">`,
        );
      },
      generateBundle(_, bundle) {
        const files = Object.keys(bundle)
          .filter((f) => /\.(js|css)$/.test(f))
          .map((f) => "./" + f);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const cacheName='my-cook-book-${randomUUID()}'
const files=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png',...${JSON.stringify(files)}]
const allowed=new Set(files.map(p=>new URL(p,self.registration.scope).href))
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('my-cook-book-')&&n!==cacheName).map(n=>caches.delete(n))))))
self.addEventListener('fetch',e=>{
if(e.request.method==='GET'&&allowed.has(e.request.url))e.respondWith(caches.open(cacheName).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))
})
`,
        });
      },
    },
  ],
});
