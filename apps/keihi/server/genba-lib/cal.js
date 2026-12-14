// 現場カレンダー (/genba-cal/) の画像タブ: genba_files (LINE 等から上がった写真・図面・資料) を一覧で返す。
//   GET /api/genba-cal/files            … 一覧 (Firebase 認証の後ろ)。画像の URL は下の短い URL
//   GET /genba-cal/f/<id>.<期限>.<署名> … 認証なし。署名を確かめて GCS の一時 URL (1 時間) へ 302
// <img> にはログインのトークンを付けられないので、一覧の時点では署名せず (250 枚を毎回署名すると遅い)、
// 見えた画像だけがこの URL を通って、その場で GCS に署名する。URL 自体は INTERNAL_TICK_SECRET の HMAC で守る。
import crypto from "node:crypto";

const DAY = 86400e3;

export function createGenbaCal({ getPool, getStorage, secret }) {
  const sig = (s) => crypto.createHmac("sha256", secret).update("genba-cal-file:" + s).digest("base64url").slice(0, 22);
  // 期限は日の切れ目に揃える (同じ日のうちは URL が変わらず、端末のキャッシュが効く)
  function fileUrl(id) {
    const exp = Math.ceil((Date.now() + 7 * DAY) / DAY) * DAY / 1000;
    const body = `${Number(id)}.${exp}`;
    return `/genba-cal/f/${body}.${sig(body)}`;
  }
  function readToken(t) {
    const [id, exp, s] = String(t || "").split(".");
    if (!id || !exp || !s || !secret) return null;
    if (sig(`${id}.${exp}`) !== s || Number(exp) * 1000 < Date.now()) return null;
    return Number(id);
  }

  function rowOut(r) {
    const src = r.source || {};
    return {
      id: Number(r.id), kind: r.kind, name: r.filename || "", content_type: r.content_type || "",
      bytes: r.bytes != null ? Number(r.bytes) : undefined,
      site: r.site_id ? { id: Number(r.site_id), name: r.site_name, done: !!r.site_done } : null,
      by: src.sender || r.uploaded_by, room: src.room || undefined, channel: src.channel || undefined,
      sent_on: src.at ? String(src.at).slice(0, 10) : undefined,   // 送られた日 (LINE の日付)。無ければ created_at
      log_id: r.log_id ? Number(r.log_id) : undefined, created_at: r.created_at, url: fileUrl(r.id),
    };
  }

  function registerRoutes(app) {
    // 一覧 (Firebase 認証の後ろ = /api)
    app.get("/api/genba-cal/files", async (req, res) => {
      const p = getPool();
      if (!p) return res.status(503).json({ error: "DB not configured" });
      if (!secret) return res.status(503).json({ error: "INTERNAL_TICK_SECRET が未設定" });
      try {
        const limit = Math.max(1, Math.min(2000, Number(req.query.limit) || 1000));
        const { rows } = await p.query(
          `SELECT f.id, f.kind, f.filename, f.content_type, f.bytes, f.site_id, f.uploaded_by, f.source, f.log_id, f.created_at,
                  s.name AS site_name, (s.done_at IS NOT NULL) AS site_done
             FROM genba_files f LEFT JOIN sites s ON s.id = f.site_id
            WHERE f.voided_at IS NULL
            ORDER BY f.created_at DESC LIMIT $1`, [limit]);
        res.json({ at: new Date().toISOString(), files: rows.map(rowOut) });
      } catch (e) {
        console.error("[genba-cal] files", e);
        res.status(500).json({ error: String(e?.message || e) });
      }
    });

    // 中身 (認証なし・署名付きの短い URL) → GCS の一時 URL へ
    app.get("/genba-cal/f/:token", async (req, res) => {
      const id = readToken(req.params.token);
      if (!id) return res.status(403).send("forbidden");
      const p = getPool(), storage = getStorage();
      if (!p || !storage) return res.status(503).send("not configured");
      try {
        const { rows } = await p.query(`SELECT gcs_url FROM genba_files WHERE id=$1 AND voided_at IS NULL`, [id]);
        if (!rows.length) return res.status(404).send("not found");
        const [, , bucket, ...rest] = rows[0].gcs_url.split("/");
        const [url] = await storage.bucket(bucket).file(rest.join("/")).getSignedUrl({ version: "v2", action: "read", expires: Date.now() + 3600e3 });
        res.set("Cache-Control", "private, max-age=3000");
        res.redirect(302, url);
      } catch (e) {
        console.error("[genba-cal] file", e);
        res.status(500).send("error");
      }
    });
  }

  return { registerRoutes, fileUrl, readToken };
}
