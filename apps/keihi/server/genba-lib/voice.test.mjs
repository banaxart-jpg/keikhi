// 音声指示 (genba-lib/voice.js) のテスト。pglite の上で REST と MCP ツールをそのまま呼ぶ。
//   mkdir -p /tmp/pg && (cd /tmp/pg && npm init -y && npm i @electric-sql/pglite)
//   PGLITE_PATH=/tmp/pg/node_modules/@electric-sql/pglite/dist/index.js node apps/keihi/server/genba-lib/voice.test.mjs
import { pathToFileURL } from "node:url";
import { createVoice } from "./voice.js";
const { PGlite } = await import(process.env.PGLITE_PATH ? pathToFileURL(process.env.PGLITE_PATH).href : "@electric-sql/pglite");

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log("PASS", m); } else { fail++; console.log("FAIL", m, x !== undefined ? JSON.stringify(x).slice(0, 600) : ""); } };

const db = new PGlite();
await db.exec(`CREATE TABLE genba_owners (email TEXT PRIMARY KEY, label TEXT NOT NULL)`);
await db.exec(`INSERT INTO genba_owners VALUES ('owner@example.com', '小西')`);
const pool = { query: (sql, vals) => db.query(sql, vals) };
const saved = [];
const storage = { bucket: (b) => ({ file: (k) => ({ save: async (buf, o) => saved.push({ b, k, n: buf.length, o }), getSignedUrl: async () => ["https://signed/" + k] }) }) };
let tcalls = 0;
const voice = createVoice({ getPool: () => pool, getStorage: () => storage, bucket: "bkt", transcribe: async (a, m) => { tcalls++; if (m === "audio/bad") throw new Error("boom"); return "名取の10日に鍵開け入れて"; } });

const routes = {};
voice.registerRoutes({ post: (p, h) => (routes["POST " + p] = h), get: (p, h) => (routes["GET " + p] = h) });
const call = async (key, req) => { let code = 200, body; const res = { status(c) { code = c; return this; }, json(b) { body = b; return this; } }; await routes[key](req, res); return { code, body }; };

const audio = Buffer.from("fake-audio").toString("base64");
const r1 = await call("POST /api/genba-cal/voice", { user: { email: "OWNER@example.com" }, body: { audio, mimeType: "audio/mp4", duration_sec: 12.4, context: ["カレンダー・12/10 日表示", "タップ：予定「現場作業」"], started_at: "2026-12-09T01:00:00Z" } });
ok(r1.code === 201 && r1.body.status === "未処理" && r1.body.user === "小西", "保存: 未処理・名前はメールから", r1);
ok(r1.body.transcript === "名取の10日に鍵開け入れて" && tcalls === 1, "文字起こしが入る");
ok(saved.length === 1 && saved[0].k.startsWith("genba-voice/2026-12-09/") && saved[0].k.endsWith(".m4a") && saved[0].o.contentType === "audio/mp4", "音声は GCS に置く", saved);
ok(r1.body.duration_sec === 12 && r1.body.context.length === 2, "長さと見ていた画面");

const r2 = await call("POST /api/genba-cal/voice", { user: { email: "x@example.com" }, body: { audio, mimeType: "audio/bad" } });
ok(r2.code === 201 && /文字起こし失敗/.test(r2.body.error) && r2.body.user === "x", "文字起こしが失敗しても音声は残る", r2);

const big = await call("POST /api/genba-cal/voice", { user: {}, body: { audio: "a".repeat(27 * 1024 * 1024) } });
ok(big.code === 413, "長すぎる録音は弾く");

const list = await call("GET /api/genba-cal/voice", {});
ok(list.body.voices.length === 2 && list.body.voices[0].id === r2.body.id, "一覧は新しい順", list.body);

const T = Object.fromEntries(voice.tools("小西").map((t) => [t.name, t]));
const l1 = await T.genba_voice_list.handler({ status: "未処理", with_audio_url: true });
ok(l1.voices.length === 2 && l1.voices.find((v) => v.id === r1.body.id).audio_url.startsWith("https://signed/") && l1.hint, "MCP: 未処理を引ける (音声 URL 付き)", l1);
const s1 = await T.genba_voice_set.handler({ id: r1.body.id, status: "処理済み", result: "12/10 9:00 名取「勝どき 鍵開け」を追加" });
ok(s1.voice.status === "処理済み" && s1.voice.processed_by === "小西" && s1.voice.result.includes("鍵開け"), "MCP: 処理済みと結果", s1);
const l2 = await T.genba_voice_list.handler({ status: "未処理" });
ok(l2.voices.length === 1, "処理済みは未処理から外れる");
let threw = false; try { await T.genba_voice_set.handler({ id: "nope", status: "処理済み" }); } catch { threw = true; }
ok(threw, "無い ID はエラー");
threw = false; try { await T.genba_voice_set.handler({ id: r1.body.id, status: "完了" }); } catch { threw = true; }
ok(threw, "知らない状態はエラー");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
