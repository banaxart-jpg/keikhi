// 現場カレンダーのデータ層。
// 今はプロトタイプのサンプルデータ (12/8〜12/19) をそのまま返すダミー。
// あとで API (GET /genba/changes?since=…, POST /genba/voice) に差し替えるときは
// このファイルの export (loadInitial / pollChanges / uploadVoice / markSeen) の中身だけ変える。
// 画面 (app.js) はこの形のデータだけを前提にしている。

// ---- マスタ ----
export const SITES = {
  IR: { n: "入谷", c: "#2f6fd6" }, GZ: { n: "銀座", c: "#a0522d" }, KD: { n: "勝どき", c: "#2e9e5b" },
  IC: { n: "いちご", c: "#e0559a" }, EB: { n: "恵比寿", c: "#b08a2e" }, MT: { n: "満竹華庵", c: "#8b5cf6" },
  SM: { n: "ソラマチ", c: "#22a6c8" },
};
export const WHO = {
  k: { n: "小西", c: "var(--pk)" }, n: { n: "名取", c: "var(--pn)" }, s: { n: "職人・業者", c: "var(--ps)" },
  c: { n: "会社", c: "var(--pc)" }, u: { n: "担当未定", c: "var(--warnline)" },
};
export const TYPES = {
  line: { l: "LINE", i: "chat", c: "#06c755" }, call: { l: "通話", i: "call", c: "#0284c7" },
  dec: { l: "決定", i: "gavel", c: "#7c3aed" }, prog: { l: "進捗", i: "trending_up", c: "#64748b" },
  res: { l: "解決", i: "task_alt", c: "#059669" },
};
export const CRAFTS = ["リッキーさん", "まちゃさん", "上地さんチーム", "清人さん", "浦部さん"];

// ダミーの「今日」。サンプルデータに合わせて 2026-12-11 固定 (実データに差し替えたら本当の今日)。
export const TODAY = "2026-12-11";
// 「前回から変わったこと」の見出しに出す、前回見た時刻 (ダミー)
export const LAST_SEEN_LABEL = "小西　12/8 9:12 に見てから";

const D = (d) => `2026-12-${String(d).padStart(2, "0")}`;
const MD = (s) => { const [m, d] = s.split("/").map(Number); return `2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };

// ---- 予定 ----  date / who / m (開始分) / end (終了分) / t (表示用の時刻) / site / place / title / memo / craft
//                 kind:'arr' (入荷) / tent (仮) / isNew / chg / del (それぞれ {why}) / dec (関連する決定の ID)
const E = [
  { id: "e1", d: 9, who: "k", m: 480, end: 600, t: "朝", site: "KD", title: "コーキング・鏡", memo: "朝から勝どき。終わり次第入谷へ" },
  { id: "e2", d: 9, who: "k", m: 720, end: 810, t: "12:00", site: "IR", title: "名取と合流・鍵渡し", memo: "勝どきの鍵を名取へ渡す", dec: "l2" },
  { id: "e3", d: 9, who: "n", m: 540, end: 720, t: "9:00", site: "IC", title: "解体立会い", chg: { lab: "担当 ", f: "小西", to: "名取", why: "12/8 17:01 決定（通話）" }, dec: "l1" },
  { id: "e4", d: 9, who: "n", m: 780, end: 1020, t: "13:00", site: "IR", title: "入谷で作業" },
  { id: "e5", d: 9, who: "k", m: 600, t: "10:00", title: "まちゃさんに鍵渡し", place: "東五反田", del: { why: "12/8 17:00 決定：鍵は入谷で名取へ渡す" }, dec: "l2" },
  { id: "e6", d: 10, who: "k", m: null, t: "終日", site: "SM", title: "取付の準備" },
  { id: "e7", d: 10, who: "k", m: null, t: "終日", site: "IC", title: "材料の準備" },
  { id: "e8", d: 10, who: "n", m: 1050, end: 1110, t: "17:30", title: "個人面談" },
  { id: "e8a", d: 10, who: "n", m: 690, end: 1020, t: "11:30", site: "IR", title: "現場作業" },
  { id: "e8b", d: 10, who: "k", m: 720, end: 900, t: "12:00", site: "IR", title: "現場作業" },
  { id: "e9", d: 10, who: "s", m: null, t: "終日", site: "KD", title: "まちゃさん クロス", craft: "まちゃさん", memo: "名取が立会い" },
  { id: "e10", d: 10, who: "c", kind: "arr", title: "熱線センサ操作ユニット" },
  { id: "e11", d: 11, who: "k", m: 540, end: 690, t: "9:00", site: "SM", title: "ディスプレイ取付", memo: "貴建の大工と" },
  { id: "e12", d: 11, who: "k", m: 720, t: "12:00", site: "MT", title: "地下ドア取付", tent: 1, isNew: { why: "12/8 AIチャットで追加" }, memo: "14:00の保健所検査より前に取付" },
  { id: "e13", d: 11, who: "k", m: 900, end: 960, t: "15:00", site: "IC", title: "材料買い出し", isNew: { why: "12/8 15:23 通話（小西 ⇄ 名取）" }, memo: "買い出しのあと会社で金物", dec: "c3" },
  { id: "e13b", d: 11, who: "k", m: 960, end: 1050, t: "16:00", place: "会社", title: "会社で金物", dec: "c3" },
  { id: "e14", d: 11, who: "k", m: 1080, end: 1200, t: "18:00", title: "DDDレセプション", tent: 1, chg: { lab: "", f: "確定", to: "仮", why: "12/8 AIチャット" } },
  { id: "e15", d: 11, who: "n", m: 600, end: 720, t: "10:00", site: "IR", title: "フィルム立会い" },
  { id: "e16", d: 11, who: "n", m: 780, end: 1020, t: "13:00", site: "KD", place: "会社", title: "会社で鍵回収" },
  { id: "e17", d: 11, who: "s", m: 600, t: "10:00", site: "IR", title: "リッキーさん フィルム", craft: "リッキーさん" },
  { id: "e18", d: 11, who: "c", m: 840, t: "14:00", site: "MT", title: "保健所検査" },
  { id: "e19", d: 11, who: "c", kind: "arr", title: "棚受け金具" },
  { id: "e20", d: 12, who: "k", m: 510, t: "8:30", site: "IC", title: "大工初日" },
  { id: "e21", d: 12, who: "k", m: 660, t: "11:00", site: "EB", title: "浦部さん現調" },
  { id: "e22", d: 12, who: "k", m: 780, t: "13:00", site: "IC", title: "城戸さん什器受取" },
  { id: "e23", d: 12, who: "s", m: null, t: "12–13日", site: "IC", title: "上地さんチーム 大工", craft: "上地さんチーム" },
  { id: "e24", d: 12, who: "s", m: 780, t: "午後", site: "KD", title: "浦部さん エアコンカバー", craft: "浦部さん" },
  { id: "e25", d: 13, who: "s", m: null, t: "12–13日", site: "IC", title: "上地さんチーム 大工", craft: "上地さんチーム" },
  { id: "e26", d: 13, who: "k", m: null, t: "終日", site: "GZ", title: "銀座へ荷物運び", isNew: { why: "12/8 タスク「銀座へ荷物を運ぶ」から" } },
  { id: "e27", d: 14, who: "k", m: 570, t: "9:30", title: "八潮でアクリル受取", tent: 1 },
  { id: "e28", d: 14, who: "k", m: null, t: "終日", site: "GZ", title: "サイン・暖簾・アクリル", dec: "l4" },
  { id: "e29", d: 14, who: "n", m: null, t: "終日", site: "GZ", title: "サイン・暖簾・アクリル", dec: "l4" },
  { id: "e30", d: 14, who: "s", m: null, t: "終日", site: "GZ", title: "リッキーさん シート", craft: "リッキーさん" },
  { id: "e31", d: 14, who: "s", m: null, t: "14–18日", site: "IC", title: "清人さん 塗装", craft: "清人さん", chg: { lab: "", f: "16日", to: "14日", why: "12/8 15:20 決定（通話）" }, dec: "l8" },
  { id: "e32", d: 14, who: "u", m: null, t: "朝", site: "IC", title: "清人さん初日の立会い" },
  { id: "e33", d: 15, who: "c", m: null, t: "終日", site: "GZ", title: "荻野屋オープン" },
  { id: "e34", d: 15, who: "s", m: null, t: "14–18日", site: "IC", title: "清人さん 塗装", craft: "清人さん" },
  { id: "e35", d: 16, who: "s", m: null, t: "14–18日", site: "IC", title: "清人さん 塗装", craft: "清人さん" },
  { id: "e36", d: 17, who: "s", m: null, t: "14–18日", site: "IC", title: "清人さん 塗装", craft: "清人さん" },
  { id: "e37", d: 18, who: "s", m: null, t: "14–18日", site: "IC", title: "清人さん 塗装", craft: "清人さん" },
  { id: "e38", d: 19, who: "c", m: null, t: "終日", site: "IC", title: "工事完了" },
].map(({ d, ...e }) => ({ ...e, date: D(d) }));

// ---- 現場ログ (連絡 = call / line、記録 = dec / prog / res) ----  新しい順
const L = [
  { id: "l1", time: "17:01", type: "dec", site: "IC", text: "9日の解体は名取が立会い、小西は朝から勝どき", who: "小西", src: "通話", call: "c1", isNew: 1 },
  { id: "l2", time: "17:00", type: "dec", site: "KD", text: "鍵は9日入谷で合流時に名取へ渡す", prev: "東五反田でまちゃさんに渡す", who: "小西", src: "AIチャット", isNew: 1 },
  { id: "c1", time: "16:56", type: "call", a: "小西", b: "上地さん（貴建）", mins: 3, text: "14日の阿部さんの空き・大阪の人員", isNew: 1,
    pts: ["14日に阿部さんが空いているか確認", "大阪の人員の手配状況", "久保木さんは14日は別現場で不可の見込み", "14日昼ごろ改めて電話する"],
    res: [{ lab: "進捗", site: "GZ", text: "久保木さんは14日は別現場で不可の見込み", go: "l3" }, { lab: "次やること", text: "14日昼ごろ上地さんに阿部さん空くか電話", sub: "タスク・12/14・5分", tab: "task" }, { lab: "決定", site: "IC", text: "9日の解体は名取が立会い", go: "l1" }] },
  { id: "l3", time: "16:56", type: "prog", site: "GZ", text: "久保木さんは14日は別現場で不可の見込み", who: "小西", src: "通話", call: "c1", isNew: 1 },
  { id: "c2", time: "15:50", type: "call", a: "小西", b: "リッキーさん", mins: 6, text: "荻野屋の作業時間と大阪の人員", isNew: 1,
    pts: ["荻野屋（銀座）の作業できる時間帯を確認", "大阪から来る人員の人数と日程", "14日のアクリル取付は小西・名取で行う", "久保木さんの夜作業は保留"],
    res: [{ lab: "決定", site: "GZ", text: "アクリルは14日小西・名取、久保木さん夜は保留", go: "l4" }] },
  { id: "l4", time: "15:50", type: "dec", site: "GZ", text: "アクリルは14日小西・名取、久保木さん夜は保留", who: "小西", src: "AIチャット", isNew: 1 },
  { id: "l5", time: "15:45", type: "prog", site: "GZ", text: "14日の作業届を森本さんへ送付", who: "AI", src: "メール", isNew: 1 },
  { id: "n1", time: "15:30", type: "line", a: "小西", b: "山田さん", text: "勝どきトイレまわりの写真と対応", isNew: 1,
    pts: ["村井さんが撮った写真7枚を山田さんへ送った", "トイレ詰まりの対応は山田さん側で行う"],
    res: [{ lab: "進捗", site: "KD", text: "山田さんへ村井さんの写真7枚を送付", go: "l6" }, { lab: "解決", site: "KD", text: "トイレ詰まりは山田さん側で対応", go: "l9" }] },
  { id: "l6", time: "15:30", type: "prog", site: "KD", text: "山田さんへ村井さんの写真7枚を送付", who: "小西", src: "LINE", line: "LINE・山田さん・15:30", call: "n1", isNew: 1 },
  { id: "c3", time: "15:23", type: "call", a: "小西", b: "名取", mins: 19, text: "勝どき工事と10〜12日の資材搬入",
    pts: ["勝どき工事の段取り", "10〜12日の資材搬入の順番", "11日 15:00 にいちごの材料を買い出し、会社で金物"],
    res: [{ lab: "予定に追加", site: "IC", text: "11日 15:00 材料買い出し→会社で金物", ev: "e13" }] },
  { id: "l8", time: "15:20", type: "dec", site: "IC", text: "清人さんは14日から", prev: "16〜18日", who: "小西", src: "通話", call: "c4" },
  { id: "c4", time: "15:00", type: "call", a: "小西", b: "横山さん", est: 1, mins: 20, text: "勝どき・銀座などの残工事と日程",
    pts: ["勝どき・銀座の残工事を確認", "いちごの塗装日程", "清人さんの塗装は14日から（前：16〜18日）"],
    res: [{ lab: "決定", site: "IC", text: "清人さんは14日から", go: "l8" }] },
  { id: "l9", time: "14:44", type: "res", site: "KD", text: "トイレ詰まりは山田さん側で対応", who: "小西", src: "AIチャット" },
].map((r) => ({ ...r, date: "2026-12-08" }));

// ---- タスク ----  sec: over 期限切れ / due 期限あり / asap なるはや / wait 待ち / done 前回から完了
//                  who: k / n / both / ai / ex、cat: 専門の種類、p: 相手、due: 期限 (ISO)、dueText: 待ちの期限表示、since: いつから (ISO)
const TL = [
  { sec: "over", who: "both", t: "工事請負契約書を作る", site: "EB", since: "11/30", dur: "30分" },
  { sec: "over", who: "both", t: "見積に看板装飾費用", site: "GZ", since: "11/11", dur: "30分" },
  { sec: "over", who: "n", cat: "経理", t: "11月分の請求書を発行", since: "12/5", dur: "60分" },
  { sec: "over", who: "both", t: "冷凍冷蔵庫の寸法がギリギリ", site: "EB", since: "11/18", dur: "20分" },
  { sec: "due", who: "both", t: "地下ドアを保健所前に取付", site: "MT", due: 11, dur: "90分", isNew: 1 },
  { sec: "due", who: "n", cat: "ネット注文", t: "清人さん用の塗料をネット注文", site: "IC", due: 11, dur: "10分" },
  { sec: "due", who: "k", cat: "運転・運び", t: "銀座へ荷物を運ぶ", site: "GZ", due: 13, dur: "90分", isNew: 1 },
  { sec: "due", who: "both", t: "上地さんに阿部さん空くか電話", site: "GZ", due: 14, dur: "5分" },
  { sec: "asap", who: "k", cat: "運転・運び", t: "勝どきへ工具・材料を運ぶ", site: "KD", since: "12/7", dur: "60分" },
  { sec: "asap", who: "both", t: "排気ファンの手配を平野さんへ", site: "EB", since: "12/2", dur: "5分" },
  { sec: "asap", who: "n", cat: "ネット注文", t: "暖簾のフックをネット注文", site: "GZ", since: "12/9", dur: "10分" },
  { sec: "asap", who: "both", t: "14日の入り時間を辰巳さんへ", site: "GZ", since: "12/8", dur: "5分" },
  { sec: "asap", who: "n", cat: "経理", t: "現場ごとの立替をまとめる", since: "12/8", dur: "30分" },
  { sec: "wait", who: "both", p: "横山さん", t: "いちご什器図面", site: "IC" },
  { sec: "wait", who: "both", p: "リッキーさん", t: "シートの納期", site: "GZ" },
  { sec: "wait", who: "both", p: "平居さん", t: "トイレまわりの位置をマスキング", dueText: "12/9まで" },
  { sec: "wait", who: "both", p: "森本さん", t: "14日の作業届の返信", site: "GZ" },
  { sec: "done", who: "both", t: "アクリル取付を誰がやるか決める", site: "GZ" },
  { sec: "done", who: "k", cat: "運転・運び", t: "東五反田でまちゃさんに鍵渡し", site: "KD" },
  { sec: "due", who: "ai", t: "作業届の控えを整理", site: "GZ", due: 13, dur: "5分" },
  { sec: "wait", who: "ai", p: "山田さん", t: "トイレ詰まりの対応報告", site: "KD" },
  { sec: "done", who: "ai", t: "14日の作業届を森本さんへ送付", site: "GZ" },
  { sec: "over", who: "ex", p: "平居さん", t: "トイレまわりの位置をマスキング", site: "KD", since: "12/9" },
  { sec: "due", who: "ex", p: "リッキーさん", t: "フィルム施工", site: "IR", due: 11 },
  { sec: "due", who: "ex", p: "リッキーさん", t: "シート貼り", site: "GZ", due: 14 },
  { sec: "due", who: "ex", p: "清人さん", t: "塗装（14–18日）", site: "IC", due: 14 },
  { sec: "asap", who: "ex", p: "横山さん", t: "いちご什器図面", site: "IC", since: "12/3" },
  { sec: "asap", who: "ex", p: "リッキーさん", t: "シートの納期回答", site: "GZ", since: "12/6" },
  { sec: "asap", who: "ex", p: "山田さん", t: "トイレ詰まりの対応報告", site: "KD", since: "12/8" },
  { sec: "done", who: "ex", p: "森本さん", t: "14日の作業届を受理", site: "GZ" },
].map((t, i) => ({ ...t, id: "t" + (i + 1), due: t.due ? D(t.due) : null, since: t.since ? MD(t.since) : null }));

// サンプルに入っていない分の件数 (セクションの「n件」にだけ足す。展開すると「サンプルデータはここまで」)
const HIDDEN = { over: { k: 1, n: 1, both: 8 }, asap: { k: 3, n: 4, both: 12 } };
// 今日の完了件数 (ダミー)
const TODAY_DONE = 7;

// 終わったタスク (直近 7 日)
const DONE = {
  k: [{ date: "2026-12-08", items: [{ t: "アクリル取付を誰がやるか決める", site: "GZ", by: "小西", time: "15:50" }, { t: "東五反田でまちゃさんに鍵渡し", site: "KD", by: "小西", time: "17:00" }, { t: "清人さんの塗装日程を確定", site: "IC", by: "小西", time: "15:20" }] },
      { date: "2026-12-07", items: [{ t: "勝どき トイレ詰まりの写真を受け取る", site: "KD", by: "小西", time: "18:10" }, { t: "荻野屋の作業時間を確認", site: "GZ", by: "名取", time: "14:30" }] },
      { date: "2026-12-05", items: [{ t: "いちご 解体業者の手配", site: "IC", by: "小西", time: "11:00" }] }],
  n: [{ date: "2026-12-09", items: [{ t: "いちご 解体立会い", site: "IC", by: "名取", time: "12:00" }] },
      { date: "2026-12-08", items: [{ t: "入谷 フィルムの発注（ネット）", site: "IR", by: "名取", time: "10:20" }, { t: "11月分の経費精算", by: "名取", time: "16:00" }] }],
  ai: [{ date: "2026-12-08", items: [{ t: "14日の作業届を森本さんへ送付", site: "GZ", by: "AI", time: "15:45" }] }],
  ex: [{ date: "2026-12-08", items: [{ t: "森本さん：14日の作業届を受理", site: "GZ", by: "森本さん", time: "17:20" }] }, { date: "2026-12-07", items: [{ t: "まちゃさん：勝どき クロス下地", site: "KD", by: "まちゃさん", time: "17:00" }] }],
};

// 画像・図面・資料 (本番は genba_files)。今はダミー: 現場の色のプレースホルダー画像を作って出す
const svgUrl = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
function placeholder(kind, color, seed) {
  const w = 600, h = kind === "写真" ? 450 : 800;
  if (kind === "写真") {
    const x = 120 + (seed * 97) % 360, y = 90 + (seed * 53) % 120;
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity=".85"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${x}" cy="${y}" r="38" fill="#fff" opacity=".7"/><path d="M0 ${h} L${150 + seed * 13 % 120} ${230 + seed * 7 % 60} L${300 + seed * 11 % 80} ${330} L${430} ${210 + seed * 5 % 70} L${w} ${h}Z" fill="#000" opacity=".22"/></svg>`);
  }
  const lines = Array.from({ length: 9 }, (_, i) => `<path d="M60 ${120 + i * 70}h${480 - (i * 37 + seed * 29) % 200}" stroke="${color}" stroke-width="6" stroke-linecap="round" opacity=".55"/>`).join("");
  const grid = kind === "図面" ? Array.from({ length: 8 }, (_, i) => `<path d="M${60 + i * 68} 60v680M60 ${60 + i * 97}h480" stroke="${color}" stroke-width="2" opacity=".35"/>`).join("") + `<rect x="120" y="180" width="300" height="260" fill="none" stroke="${color}" stroke-width="8"/><path d="M120 330h140v110" fill="none" stroke="${color}" stroke-width="8"/>` : lines;
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/><rect x="0" y="0" width="${w}" height="${h}" fill="${color}" opacity=".06"/>${grid}</svg>`);
}
const F = [
  { id: "f1", site: "KD", kind: "写真", name: "トイレまわり 1", date: "2026-12-08", time: "15:30", by: "村井さん", log: ["l6", "n1"] },
  { id: "f2", site: "KD", kind: "写真", name: "トイレまわり 2", date: "2026-12-08", time: "15:30", by: "村井さん", log: ["l6", "n1"] },
  { id: "f3", site: "KD", kind: "写真", name: "トイレまわり 3", date: "2026-12-08", time: "15:30", by: "村井さん", log: ["l6", "n1"] },
  { id: "f4", site: "KD", kind: "写真", name: "トイレまわり 4", date: "2026-12-08", time: "15:30", by: "村井さん", log: ["l6", "n1"] },
  { id: "f5", site: "KD", kind: "写真", name: "トイレまわり 5", date: "2026-12-08", time: "15:30", by: "村井さん", log: ["l6", "n1"] },
  { id: "f6", site: "GZ", kind: "資料", name: "14日 作業届.pdf", date: "2026-12-08", time: "15:45", by: "AI", log: "l5" },
  { id: "f7", site: "IC", kind: "写真", name: "解体前 全景", date: "2026-12-08", time: "11:20", by: "名取" },
  { id: "f8", site: "IC", kind: "写真", name: "解体前 天井", date: "2026-12-08", time: "11:21", by: "名取" },
  { id: "f9", site: "IC", kind: "図面", name: "什器図 rev2.pdf", date: "2026-12-07", time: "18:02", by: "横山さん" },
  { id: "f10", site: "GZ", kind: "図面", name: "サイン位置図.pdf", date: "2026-12-07", time: "13:40", by: "小西" },
  { id: "f11", site: "GZ", kind: "写真", name: "暖簾 仮付け", date: "2026-12-07", time: "13:12", by: "小西" },
  { id: "f12", site: "IR", kind: "写真", name: "フィルム施工前", date: "2026-12-06", time: "10:05", by: "名取" },
  { id: "f13", site: "IR", kind: "写真", name: "フィルム サンプル", date: "2026-12-06", time: "10:06", by: "名取" },
  { id: "f14", site: "EB", kind: "図面", name: "厨房 平面図.pdf", date: "2026-12-05", time: "16:30", by: "平野さん" },
  { id: "f15", site: "MT", kind: "資料", name: "保健所 検査チェックリスト.pdf", date: "2026-12-05", time: "09:15", by: "小西" },
  { id: "f16", site: "SM", kind: "写真", name: "ディスプレイ 搬入", date: "2026-12-05", time: "08:50", by: "小西" },
].map((f, i) => ({ ...f, src: placeholder(f.kind, SITES[f.site].c, i + 1) }));
F.forEach((f) => { [].concat(f.log || []).forEach((id) => { const l = L.find((x) => x.id === id); if (l) (l.photos = l.photos || []).push(f.id); }); });

// 音声指示  st: 未処理 / 要確認 / 処理済み
const V = [
  { id: "v3", time: "10:20", dur: "0:12", st: "未処理", text: "名取の10日の予定に勝どきの鍵開けも入れて", ctx: "カレンダー・12/10 日表示を表示中", res: "" },
  { id: "v2", time: "9:48", dur: "0:05", st: "要確認", text: "ここのログ消して", ctx: "現場ログ・「久保木さんは14日は別現場で不可の見込み」をタップ中", res: "どのログか確認が必要" },
  { id: "v1", time: "9:15", dur: "0:08", st: "処理済み", text: "12/14の清人さん、14日からに直しといて", ctx: "カレンダー・12/14 日表示", res: "清人さんの塗装を14日からに変更しました" },
];

// 30 秒ごとの差分取得で入ってくる (ダミー) AI の処理結果。1 回の取得で 1 件ずつ出す
const FEED = [
  { kind: "cal", lab: "カレンダーに入りました", icon: "event", c: "#0284c7", site: "KD", text: "12/10（木）9:00 名取 鍵開け", sub: "音声指示「名取の10日の予定に勝どきの鍵開けも入れて」から",
    events: [{ id: "x1", date: D(10), who: "n", m: 540, t: "9:00", site: "KD", title: "鍵開け", isNew: { why: "音声指示から追加（12/11 10:20）" } }],
    voices: [{ id: "v3", st: "処理済み", res: "12/10 9:00 名取「勝どき 鍵開け」を追加しました" }], go: { event: "x1" } },
  { kind: "dec", lab: "決定しました", icon: "gavel", c: "#7c3aed", site: "GZ", text: "14日の阿部さんは午後から入る", sub: "通話 小西 ⇄ 上地さん（貴建）",
    logs: [{ id: "x2", date: TODAY, time: "10:45", type: "dec", site: "GZ", text: "14日の阿部さんは午後から入る", who: "小西", src: "通話", isNew: 1 }], go: { log: "x2" } },
  { kind: "task", lab: "タスクが終わりました", icon: "task_alt", c: "#059669", site: "IR", text: "フィルム立会いの写真を共有", sub: "名取が完了", go: { tasks: "n" } },
];

const clone = (x) => JSON.parse(JSON.stringify(x));

// ---- API ----
// 音声指示だけは本物 (POST/GET /api/genba-cal/voice)。予定・ログ・タスクはまだダミー。
// api = api-auth.js の api(method, path, body)。localhost の ?dev では null (音声指示もダミー)
let api = null;
export function setApi(fn) { api = fn; }

const pad2 = (n) => String(n).padStart(2, "0");
const hhmm = (iso) => { const d = new Date(iso); return d.getHours() + ":" + pad2(d.getMinutes()); };
const mmss = (s) => Math.floor((s || 0) / 60) + ":" + pad2(Math.round(s || 0) % 60);
// サーバーの行 → 画面の形 { id, time, dur, st, text, ctx, res }
function voiceOut(v) {
  return { id: v.id, time: hhmm(v.started_at), dur: mmss(v.duration_sec), st: v.status,
    text: v.transcript || (v.error ? "（" + v.error + "）" : "（文字起こし待ち）"),
    ctx: (v.context || []).join(" → "), res: v.result || "" };
}
async function fetchVoices() {
  const r = await api("GET", "/api/genba-cal/voice");
  return (r.voices || []).map(voiceOut);
}

// ---- 現場 (本物: 経費アプリの sites。GET /api/sites) ----
// 本物の現場を SITES に入れ、ダミーの現場コード (IR / GZ …) は名前が合う本物の現場に寄せる。
// 合わないダミーはそのまま残す (画面には出るが、現場のチップには出さない)
export const SITE_ORDER = Object.keys(SITES);      // チップに出す順 (本物が読めたら本物の進行中の現場)
const PALETTE = ["#2f6fd6", "#a0522d", "#2e9e5b", "#e0559a", "#b08a2e", "#8b5cf6", "#22a6c8", "#d9480f", "#5c7cfa", "#0ca678", "#c2255c", "#7048e8", "#e67700", "#1098ad"];
const siteMap = {};                                 // ダミーのコード → 本物のキー
const norm = (x) => String(x || "").normalize("NFKC").replace(/[\s　]/g, "").toLowerCase();
async function loadSites() {
  const rows = await api("GET", "/api/sites");
  const live = (rows || []).filter((r) => !r.doneAt);
  if (!live.length) return;
  const dummy = Object.entries(SITES).map(([code, x]) => ({ code, ...x }));
  const used = new Set();
  live.forEach((r, i) => {
    const key = "s" + r.id, n = norm(r.name);
    const hit = dummy.find((d) => !used.has(d.code) && (n.includes(norm(d.n)) || norm(d.n).includes(n)));
    if (hit) { used.add(hit.code); siteMap[hit.code] = key; }
    SITES[key] = { n: r.name, c: hit ? hit.c : PALETTE[i % PALETTE.length], id: r.id };
  });
  SITE_ORDER.splice(0, SITE_ORDER.length, ...live.map((r) => "s" + r.id));
}
const mapSite = (c) => (c && siteMap[c]) || c;
function remap(x) {
  if (!x) return x;
  if (x.site) x.site = mapSite(x.site);
  if (Array.isArray(x.res)) x.res.forEach((r) => { if (r.site) r.site = mapSite(r.site); });
  return x;
}

// ---- 画像 (本物: genba_files。GET /api/genba-cal/files) ----
// 画像の URL は API (Cloud Run) の短い署名付き URL。<img> がそのまま読む
const jst = (iso) => { const d = new Date(new Date(iso).getTime() + 9 * 3600e3); return { date: d.toISOString().slice(0, 10), time: d.getUTCHours() + ":" + pad2(d.getUTCMinutes()) }; };
function siteKeyOf(site) {
  if (!site) return null;
  const key = "s" + site.id;
  if (!SITES[key]) SITES[key] = { n: site.name, c: PALETTE[Number(site.id) % PALETTE.length], id: site.id, done: site.done };
  return key;
}
async function fetchFiles() {
  const base = String(window.API_BASE || "").replace(/\/$/, "");
  const r = await api("GET", "/api/genba-cal/files");
  return (r.files || []).map((x) => {
    const c = jst(x.created_at); const ct = x.content_type || "";
    return { id: "g" + x.id, site: siteKeyOf(x.site), kind: x.kind, name: x.name, date: x.sent_on || c.date, time: x.sent_on ? "" : c.time,
      by: [x.by, x.room].filter(Boolean).join("・"), src: base + x.url, contentType: ct,
      isImage: ct.startsWith("image/"), isVideo: ct.startsWith("video/") };
  });
}

// 最初の読み込み
export async function loadInitial() {
  if (api) { try { await loadSites(); } catch (e) { console.warn("[genba-cal] sites", e); } }
  // 画像と音声指示は待たない (画面を先に出し、loadFiles / loadVoices で裏で読む)。本物のときは null = 読み込み中
  // 画像タブは本物 (読めなければ空)。現場ログのサムネイルはまだダミー (ログがダミーのため)
  const files = api ? null : clone(F).map(remap).map((f) => ({ ...f, isImage: true }));   // ダミーはどれも画像 (SVG)
  const voices = api ? null : clone(V);
  const done = clone(DONE); Object.values(done).forEach((gs) => gs.forEach((g) => g.items.forEach(remap)));
  return { events: clone(E).map(remap), logs: clone(L).map(remap), tasks: clone(TL).map(remap), hidden: clone(HIDDEN), done, files, logFiles: clone(F).map(remap), voices, todayDone: TODAY_DONE, today: TODAY };
}

// 画像・音声指示を裏で読む (失敗したら空)
export async function loadFiles() {
  if (!api) return null;
  try { return await fetchFiles(); } catch (e) { console.warn("[genba-cal] files", e); return []; }
}
export async function loadVoices() {
  if (!api) return null;
  try { return await fetchVoices(); } catch (e) { console.warn("[genba-cal] voices", e); return []; }
}

// 差分取得 (本番: GET /genba/changes?since=)。返り値: { at, events[], logs[], tasks[], voices[] (部分更新), voicesAll? (全件), toast? }
let feedIdx = 0;
export async function pollChanges(since) {
  const out = { at: new Date().toISOString() };
  if (api) {
    const [v, f] = await Promise.allSettled([fetchVoices(), fetchFiles()]);
    if (v.status === "fulfilled") out.voicesAll = v.value; else console.warn("[genba-cal] voices", v.reason);
    if (f.status === "fulfilled") out.filesAll = f.value; else console.warn("[genba-cal] files", f.reason);
  }
  const q = FEED[feedIdx];
  if (!q) return out;
  feedIdx++;
  return { ...out, events: clone(q.events || []).map(remap), logs: clone(q.logs || []).map(remap), tasks: [], voices: api ? [] : (q.voices || []), toast: { kind: q.kind, lab: q.lab, icon: q.icon, c: q.c, site: mapSite(q.site), text: q.text, sub: q.sub, go: q.go } };
}

const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(blob); });

// 録音の保存: 音声 + 録音中に見ていた画面 → サーバーで GCS 保存・文字起こし → 未処理で入る。返り値は画面の形 (dev では null)
export async function uploadVoice(blob, context, { startedAt, durationSec } = {}) {
  if (!api) return null;
  const mimeType = String((blob && blob.type) || "audio/mp4").split(";")[0];
  const audio = blob ? await toB64(blob) : "";
  const v = await api("POST", "/api/genba-cal/voice", { audio, mimeType, context, started_at: startedAt, duration_sec: durationSec });
  return voiceOut(v);
}

// 「全部見た」(本番: LastSeen を更新)
export async function markSeen(tab) { return { ok: true, tab }; }
