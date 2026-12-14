// 現場カレンダーの画像タブ (genba-lib/cal.js) のテスト。pglite の上で REST をそのまま呼ぶ。
//   PGLITE_PATH=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node apps/keihi/server/genba-lib/cal.test.mjs
import { pathToFileURL } from "node:url";
import { createGenbaCal } from "./cal.js";
const { PGlite } = await import(process.env.PGLITE_PATH ? pathToFileURL(process.env.PGLITE_PATH).href : "@electric-sql/pglite");

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log("PASS", m); } else { fail++; console.log("FAIL", m, x !== undefined ? JSON.stringify(x).slice(0, 600) : ""); } };

const db = new PGlite();
await db.exec(`CREATE TABLE sites (id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, done_at TIMESTAMPTZ)`);
await db.exec(`CREATE TABLE genba_files (id BIGSERIAL PRIMARY KEY, site_id BIGINT, kind TEXT NOT NULL DEFAULT '写真', gcs_url TEXT NOT NULL, filename TEXT, content_type TEXT, bytes BIGINT,
  source_ref TEXT, source JSONB, uploaded_by TEXT NOT NULL, log_id BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), voided_at TIMESTAMPTZ, voided_by TEXT)`);
await db.exec(`INSERT INTO sites (name) VALUES ('勝どき'); INSERT INTO sites (name, done_at) VALUES ('浅草', now())`);
await db.exec(`INSERT INTO genba_files (site_id, kind, gcs_url, filename, content_type, uploaded_by, source, created_at) VALUES
  (1, '写真', 'gs://b/genba/1/a.jpg', 'a.jpg', 'image/jpeg', '小西', '{"at":"2026-12-12","sender":"名取","room":"BANAX 設計部","channel":"LINE"}', '2026-12-14T10:00:00Z'),
  (2, '資料', 'gs://b/genba/2/b.pdf', 'b.pdf', 'application/pdf', '小西', null, '2026-12-13T10:00:00Z'),
  (null, '写真', 'gs://b/x.jpg', 'x.jpg', 'image/jpeg', '小西', null, '2026-12-12T10:00:00Z')`);
await db.exec(`INSERT INTO genba_files (site_id, kind, gcs_url, filename, uploaded_by, voided_at) VALUES (1, '写真', 'gs://b/v.jpg', 'v.jpg', '小西', now())`);

const pool = { query: (sql, vals) => db.query(sql, vals) };
const signedFor = [];
const storage = { bucket: (b) => ({ file: (k) => ({ getSignedUrl: async () => { signedFor.push(b + "/" + k); return ["https://signed/" + b + "/" + k]; } }) }) };
const cal = createGenbaCal({ getPool: () => pool, getStorage: () => storage, secret: "s3cret" });
const routes = {};
cal.registerRoutes({ get: (p, h) => (routes[p] = h) });
const call = async (path, req) => { const r = { code: 200, headers: {} }; const res = {
  status(c) { r.code = c; return this; }, json(b) { r.body = b; return this; }, send(b) { r.body = b; return this; },
  set(k, v) { r.headers[k] = v; return this; }, redirect(c, u) { r.code = c; r.location = u; return this; } }; await routes[path]({ query: {}, params: {}, ...req }, res); return r; };

const l = await call("/api/genba-cal/files", {});
ok(l.code === 200 && l.body.files.length === 3, "一覧: 外したファイルは出ない", l.body);
const a = l.body.files[0];
ok(a.name === "a.jpg" && a.site.name === "勝どき" && a.by === "名取" && a.room === "BANAX 設計部" && a.sent_on === "2026-12-12", "送った人・ルーム・送った日", a);
ok(l.body.files[1].site.done === true && l.body.files[2].site === null, "終わった現場・現場なし");
ok(signedFor.length === 0 && a.url.startsWith("/genba-cal/f/"), "一覧の時点では署名しない");

const t = a.url.split("/").pop();
const r1 = await call("/genba-cal/f/:token", { params: { token: t } });
ok(r1.code === 302 && r1.location === "https://signed/b/genba/1/a.jpg" && /max-age/.test(r1.headers["Cache-Control"]), "短い URL → GCS へ 302", r1);
const bad = await call("/genba-cal/f/:token", { params: { token: t.replace(/.$/, (c) => (c === "A" ? "B" : "A")) } });
ok(bad.code === 403, "署名が違えば 403");
const exp = cal.fileUrl(1).split("/").pop().split(".");
const old = await call("/genba-cal/f/:token", { params: { token: `1.1000.${exp[2]}` } });
ok(old.code === 403, "期限切れ・書き換えは 403");
const other = createGenbaCal({ getPool: () => pool, getStorage: () => storage, secret: "other" });
ok(other.readToken(t) === null, "別の鍵では読めない");
const voided = cal.fileUrl(4).split("/").pop();
const v = await call("/genba-cal/f/:token", { params: { token: voided } });
ok(v.code === 404, "外したファイルは出さない");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
