import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
test("ownership, invitations, editing, history, photo policy and revocation", async () => {
  const db = new PGlite();
  await db.exec(`create role service_role;create role anon;create role authenticated;create schema auth;create schema storage;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
create table auth.identities(user_id uuid,provider text,identity_data jsonb);
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
create table storage.objects(name text,bucket_id text,metadata jsonb);create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
alter table storage.objects enable row level security;grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;`);
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  }
  const [A, B, C] = Array.from({ length: 3 }, () => crypto.randomUUID());
  for (const id of [A, B, C]) {
    await db.query("insert into auth.users values($1,$2,'{}')", [
      id,
      id + "@test.net",
    ]);
    await db.query(
      "insert into auth.identities select id,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=$1",
      [id],
    );
  }
  await db.query("insert into cookbook.creators values($1)", [A + "@test.net"]);
  const verify = readFileSync("supabase/verify.sql", "utf8");
  const checks = (await db.query(verify)).rows[0];
  for (const [name, ok] of Object.entries(checks)) assert.equal(ok, true, name);
  await db.exec(
    "grant execute on function public.cook_cleanup to authenticated",
  );
  assert.equal((await db.query(verify)).rows[0].cleanup_restricted, false);
  await db.exec(
    "revoke execute on function public.cook_cleanup from authenticated",
  );
  const as = async (id) =>
    db.exec("set role authenticated;set app.uid='" + id + "'");
  let book;
  const call = async (a, p = {}) =>
    (
      await db.query("select public.cook($1,$2) as result", [
        a,
        JSON.stringify({ book, ...p }),
      ])
    ).rows[0].result;
  await as(A);
  book = await call("create", { name: "家族" });
  const privateBook = await call("create", { name: "個人" });
  const token = crypto.randomUUID() + crypto.randomUUID();
  await call("invite", { email: B + "@test.net", access: "read", token });
  await as(C);
  await assert.rejects(call("create", { name: "X" }), /管理者/);
  await assert.rejects(
    db.query("select public.cook_cleanup()"),
    /permission denied/,
  );
  await assert.rejects(call("accept", { token }), /招待/);
  await assert.rejects(call("open"), /開けません/);
  await as(A);
  const revoked = crypto.randomUUID() + crypto.randomUUID();
  await call("invite", {
    email: C + "@test.net",
    access: "edit",
    token: revoked,
  });
  const pending = (await call("members")).pending.find(
    (p) => p.email === C + "@test.net",
  );
  await call("cancel", { id: pending.id });
  await as(C);
  await assert.rejects(call("accept", { token: revoked }), /招待/);
  await as(B);
  assert.equal(await call("accept", { token }), book);
  await assert.rejects(call("accept", { token }), /招待/);
  await assert.rejects(call("open", { book: privateBook }), /開けません/);
  await assert.rejects(call("save"), /許可/);
  await assert.rejects(call("role", { id: B, access: "edit" }), /許可/);
  await as(A);
  await call("role", { id: B, access: "edit" });
  await as(B);
  let cover = await call("reserve");
  await db.exec("reset role");
  await db.query("insert into storage.objects values ($1,'cookbook')", [cover]);
  await as(B);
  const data = {
    title: "鶏",
    cover,
    thumb: "",
    servings: 2,
    minutes: 20,
    memo: "",
    category: "主菜",
    ingredients: [{ name: "鶏肉", amount: "300", unit: "g", scale: true }],
    steps: [{ text: "焼く", photo: "" }],
  };
  let id = await call("save", { data });
  const count = async () =>
    (await db.query("select * from storage.objects")).rows.length;
  assert.equal(await count(), 1);
  await call("save", { id, version: 1, data: { ...data, title: "照り焼き" } });
  await assert.rejects(call("save", { id, data, version: 1 }), /CONFLICT/);
  await assert.rejects(call("trash", { id, version: 2 }), /許可/);
  await as(A);
  await call("revert", { id, version: 2 });
  assert.equal((await call("open")).recipes[0].data.title, "鶏");
  await call("trash", { id, version: 3 });
  await as(B);
  assert.equal(await count(), 0);
  await as(A);
  await call("restore", { id, version: 4 });
  await call("remove", { id: B });
  await as(B);
  assert.equal(await count(), 0);
  await assert.rejects(call("open"), /開けません/);
  await db.exec(
    "reset role;update cookbook.uploads set created=now()-interval '2 days';",
  );
  assert.deepEqual(
    (await db.query("select public.cook_cleanup() as paths")).rows[0].paths,
    [],
  );
  await db.exec("update cookbook.recipes set deleted=now()-interval '31 days'");
  assert.deepEqual(
    (await db.query("select public.cook_cleanup() as paths")).rows[0].paths,
    [cover],
  );
  await db.close();
});
