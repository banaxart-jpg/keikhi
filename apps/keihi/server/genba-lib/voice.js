// 現場カレンダー (/genba-cal/) の音声指示。
//   画面: マイクで録音 → POST /api/genba-cal/voice (音声 base64 + 録音中に見ていた画面) → GCS に保存・Gemini で文字起こし → genba_voice に「未処理」で入る
//   AI:   genba_voice_list で未処理を読み、予定・ログ・タスクを直したら genba_voice_set で 処理済み / 要確認 と結果を書く
//   画面: GET /api/genba-cal/voice を 30 秒ごとに読み、状態と結果を一覧に出す
// 音声は GCS (genba-voice/<日付>/<id>.<拡張子>)、ここは台帳。消さない。
import crypto from "node:crypto";

export const VOICE_STATUSES = ["未処理", "要確認", "処理済み"];
const MAX_B64 = 26 * 1024 * 1024; // 録音メモ (/api/rec) と同じ上限 (目安 10 分)

const extOf = (mime) => (/mp4|m4a|aac/.test(mime) ? "m4a" : /ogg/.test(mime) ? "ogg" : /wav/.test(mime) ? "wav" : "webm");
const jstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

export function createVoice({ getPool, getStorage, bucket, transcribe }) {
  let ready = null;
  function ensureSchema() {
    if (ready) return ready;
    ready = (async () => {
      const p = getPool();
      await p.query(`
        CREATE TABLE IF NOT EXISTS genba_voice (
          id           TEXT PRIMARY KEY,
          user_name    TEXT NOT NULL,
          email        TEXT,
          started_at   TIMESTAMPTZ NOT NULL,
          duration_sec INTEGER,
          audio_gcs    TEXT,
          mime         TEXT,
          transcript   TEXT,
          context      JSONB NOT NULL DEFAULT '[]'::jsonb,
          status       TEXT NOT NULL DEFAULT '未処理' CHECK (status IN ('未処理','要確認','処理済み')),
          result_text  TEXT,
          processed_by TEXT,
          processed_at TIMESTAMPTZ,
          error        TEXT,
          created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await p.query(`CREATE INDEX IF NOT EXISTS genba_voice_created_idx ON genba_voice (created_at DESC)`);
    })().catch((e) => { ready = null; throw e; });
    return ready;
  }

  async function userName(p, email) {
    const e = String(email || "").toLowerCase();
    try {
      const { rows } = await p.query(`SELECT label FROM genba_owners WHERE email=$1`, [e]);
      if (rows.length) return rows[0].label;
    } catch { /* genba_owners が無い環境 */ }
    return e.split("@")[0] || "不明";
  }

  async function signed(gs) {
    const storage = getStorage();
    if (!gs || !storage) return null;
    const [, , b, ...rest] = gs.split("/");
    const [url] = await storage.bucket(b).file(rest.join("/")).getSignedUrl({ version: "v4", action: "read", expires: Date.now() + 24 * 3600e3 });
    return url;
  }

  const rowOut = (r) => ({
    id: r.id, user: r.user_name, started_at: r.started_at, duration_sec: r.duration_sec, transcript: r.transcript || "",
    context: r.context || [], status: r.status, result: r.result_text || "", processed_by: r.processed_by || undefined,
    processed_at: r.processed_at || undefined, error: r.error || undefined, created_at: r.created_at, updated_at: r.updated_at,
  });

  // ---- 画面 (Firebase 認証の後ろ) ----
  function registerRoutes(app) {
    app.post("/api/genba-cal/voice", async (req, res) => {
      const p = getPool();
      if (!p) return res.status(503).json({ error: "DB not configured" });
      try {
        await ensureSchema();
        const b = req.body || {};
        const audio = String(b.audio || "");
        const mime = String(b.mimeType || "audio/webm").slice(0, 80);
        if (audio.length > MAX_B64) return res.status(413).json({ error: "録音が長すぎます（目安10分以内）" });
        const context = Array.isArray(b.context) ? b.context.map((x) => String(x).slice(0, 300)).slice(0, 200) : [];
        const startedAt = b.started_at ? new Date(b.started_at) : new Date();
        const id = "v" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
        const who = await userName(p, req.user?.email);
        let gcs = null, transcript = null, error = null;
        if (audio) {
          const storage = getStorage();
          if (storage && bucket) {
            const key = `genba-voice/${jstDate(startedAt)}/${id}.${extOf(mime)}`;
            await storage.bucket(bucket).file(key).save(Buffer.from(audio, "base64"), { contentType: mime, resumable: false });
            gcs = `gs://${bucket}/${key}`;
          }
          try { transcript = await transcribe(audio, mime); } catch (e) { error = "文字起こし失敗: " + String(e?.message || e).slice(0, 200); }
        } else error = "音声が空";
        const { rows } = await p.query(
          `INSERT INTO genba_voice (id, user_name, email, started_at, duration_sec, audio_gcs, mime, transcript, context, error)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING *`,
          [id, who, req.user?.email || null, startedAt, b.duration_sec != null ? Math.round(Number(b.duration_sec)) : null, gcs, mime, transcript, JSON.stringify(context), error]);
        res.status(201).json(rowOut(rows[0]));
      } catch (e) {
        console.error("[genba-cal] voice save", e);
        res.status(500).json({ error: String(e?.message || e) });
      }
    });

    app.get("/api/genba-cal/voice", async (req, res) => {
      const p = getPool();
      if (!p) return res.status(503).json({ error: "DB not configured" });
      try {
        await ensureSchema();
        const { rows } = await p.query(`SELECT * FROM genba_voice ORDER BY created_at DESC LIMIT 100`);
        res.json({ at: new Date().toISOString(), voices: rows.map(rowOut) });
      } catch (e) { res.status(500).json({ error: String(e?.message || e) }); }
    });
  }

  // ---- MCP ----
  function tools(by) {
    return [
      {
        name: "genba_voice_list",
        description: "現場カレンダーのマイクで録った音声指示を読む (文字起こし + 録音中に見ていた画面・タップした予定やログ = context)。「音声指示やって」→ status=未処理 で引き、1 件ずつ中身どおりに予定 (BANAX カレンダー)・ログ・タスク (genba_log_*) を直して、genba_voice_set で 処理済み (result に何をしたか 1 行) にする。何を指しているか決まらないものは 要確認 にして result に何が分からないかを書く。context の「n番」は その画面に出ていた番号",
        inputSchema: {
          type: "object",
          properties: {
            status: { type: "string", enum: VOICE_STATUSES, description: "省略で全部 (新しい順)" },
            limit: { type: "number", description: "既定 20、最大 100" },
            with_audio_url: { type: "boolean", description: "true で音声の一時 URL (24 時間) も付ける" },
          },
        },
        handler: async (a) => {
          await ensureSchema();
          const p = getPool();
          const vals = [], where = [];
          if (a.status) { vals.push(String(a.status)); where.push(`status=$${vals.length}`); }
          vals.push(Math.max(1, Math.min(100, Number(a.limit) || 20)));
          const { rows } = await p.query(`SELECT * FROM genba_voice ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT $${vals.length}`, vals);
          const out = [];
          for (const r of rows) {
            const o = rowOut(r);
            if (a.with_audio_url) { try { o.audio_url = await signed(r.audio_gcs); } catch { /* 署名できない環境 */ } }
            out.push(o);
          }
          return { voices: out, hint: out.some((v) => v.status === "未処理") ? "未処理を 1 件ずつ実行 → genba_voice_set(id, status=処理済み, result=やったこと)" : undefined };
        },
      },
      {
        name: "genba_voice_set",
        description: "音声指示の状態と結果を書く。処理済み = やった (result に何をしたか 1 行。画面の音声指示一覧に出る)、要確認 = 何を指しているか分からない等 (result に何を確認したいか)、未処理 に戻すこともできる。transcript を直したいときだけ transcript を渡す",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string" },
            status: { type: "string", enum: VOICE_STATUSES },
            result: { type: "string", description: "画面に出す結果 (1〜2 行)" },
            transcript: { type: "string", description: "文字起こしの訂正 (任意)" },
          },
          required: ["id", "status"],
        },
        handler: async (a) => {
          await ensureSchema();
          if (!VOICE_STATUSES.includes(a.status)) throw new Error("status は " + VOICE_STATUSES.join(" / "));
          const p = getPool();
          const { rows } = await p.query(
            `UPDATE genba_voice SET status=$2, result_text=COALESCE($3, result_text), transcript=COALESCE($4, transcript),
                    processed_by=$5, processed_at=now(), updated_at=now() WHERE id=$1 RETURNING *`,
            [String(a.id), a.status, a.result != null ? String(a.result).slice(0, 500) : null, a.transcript != null ? String(a.transcript) : null, by]);
          if (!rows.length) throw new Error("音声指示が見つからない: " + a.id);
          return { voice: rowOut(rows[0]) };
        },
      },
    ];
  }

  const instructions = [
    "■ 音声指示 (genba_voice_*)。現場カレンダー (/genba-cal/) のマイクで録った指示が 未処理 で溜まる",
    "- 「音声指示やって」「録音見て」→ genba_voice_list(status=未処理) → 古い順に 1 件ずつ、transcript と context (録音中に見ていた画面・タップした予定やログ) から何をどうするかを決めて実行 → genba_voice_set(処理済み, result=やったこと 1 行)",
    "- 指している対象が決まらない・判断が要る → 実行せず genba_voice_set(要確認, result=何を確認したいか)。アプリそのものへの要望 (画面の直し) は実行対象ではないので、要確認 にして result に「アプリの修正依頼」と書き、人に伝える",
  ];

  return { ensureSchema, registerRoutes, tools, instructions };
}
