import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { randomUUID } from "node:crypto";
export default defineConfig({
  base: "./",
  plugins: [
    vue(),
    {
      name: "shell",
      generateBundle(_, bundle) {
        const files = Object.keys(bundle)
          .filter((f) => /\.(js|css)$/.test(f))
          .map((f) => "./" + f);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const cacheName='cook-${randomUUID()}'
const files=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./teriyaki.webp',...${JSON.stringify(files)}]
const allowed=new Set(files.map(p=>new URL(p,self.registration.scope).href))
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('cook-')&&n!==cacheName).map(n=>caches.delete(n))))))
self.addEventListener('fetch',e=>{
if(e.request.method==='GET'&&allowed.has(e.request.url))e.respondWith(caches.open(cacheName).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))
})
`,
        });
      },
    },
  ],
});
