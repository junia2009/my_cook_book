import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import jpeg from "npm:jpeg-js@0.4.4";

const origin = Deno.env.get("APP_ORIGIN") || "https://junia2009.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-book",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers });
const url = Deno.env.get("SUPABASE_URL")!;
const maxBytes = 1500000;
async function read(req: Request) {
  if (!req.body || Number(req.headers.get("content-length")) > maxBytes)
    throw Error();
  const buf = new Uint8Array(maxBytes);
  let size = 0;
  for await (const chunk of req.body) {
    if (chunk.length + size > maxBytes) throw Error();
    buf.set(chunk, size);
    size += chunk.length;
  }
  return buf.subarray(0, size);
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST" || !origin) return reply({}, 403);
  const auth = req.headers.get("Authorization") || "";
  const service = createClient(
    url,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const secret = Deno.env.get("CLEANUP_SECRET");
  if (secret && secret.length >= 32 && auth === "Bearer " + secret) {
    const { data: paths, error } = await service.rpc("cook_cleanup");
    if (error) return reply({}, 500);
    if (paths.length) {
      const removed = await service.storage.from("cookbook").remove(paths);
      if (removed.error) return reply({}, 500);
      const ack = await service.rpc("cook_cleanup", { removed: paths });
      if (ack.error) return reply({}, 500);
    }
    return reply({ processed: paths.length });
  }
  if (
    req.headers.get("origin") !== origin ||
    !auth.startsWith("Bearer ") ||
    req.headers.get("content-type") !== "image/jpeg"
  )
    return reply({}, 403);
  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data, error } = await user.auth.getUser(auth.slice(7));
  if (error || !data.user) return reply({}, 401);
  const { data: path, error: denied } = await user.rpc("cook", {
    action: "reserve",
    args: { book: req.headers.get("x-book") },
  });
  if (denied || !path) return reply({}, 403);
  try {
    const raw = jpeg.decode(await read(req), {
      useTArray: true,
      maxResolutionInMP: 2,
      maxMemoryUsageInMB: 48,
      tolerantDecoding: false,
    });
    if (Math.max(raw.width, raw.height) > 1280) return reply({}, 413);
    // Only decoded pixels enter the new file. Do not pass EXIF or comments.
    const bytes = jpeg.encode(
      { width: raw.width, height: raw.height, data: raw.data },
      80,
    ).data;
    if (bytes.length > 524288) return reply({}, 413);
    const saved = await service.storage
      .from("cookbook")
      .upload(path, new Uint8Array(bytes), {
        contentType: "image/jpeg",
        cacheControl: "0",
        upsert: false,
      });
    return saved.error ? reply({}, 500) : reply({ path });
  } catch {
    return reply({}, 400);
  }
});
