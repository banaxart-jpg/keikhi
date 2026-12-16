// 現場カレンダー (/genba-cal/) の状態とロジック (アプリ全体で 1 つ)。
// 画面の部品 (components/*.js) はどれも useStore() を呼んで同じものを使う。データの出入りは data.js。
// 録音もここで 1 つだけ持つ (タブを切り替えても止まらない)。
import { reactive, computed, watch, nextTick, ref } from "https://unpkg.com/vue@3.4.27/dist/vue.esm-browser.prod.js";
import { SITES, SITE_ORDER, WHO, TYPES, CRAFTS, LAST_SEEN_LABEL, loadInitial, loadFiles, loadVoices, pollChanges, uploadVoice, markSeen } from "./data.js";

const DOW = ["日", "月", "火", "水", "木", "金", "土"];
const pad = (n) => String(n).padStart(2, "0");
const pd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const iso = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const addD = (s, n) => { const dt = pd(s); dt.setDate(dt.getDate() + n); return iso(dt); };
const md = (s) => { const dt = pd(s); return dt.getMonth() + 1 + "/" + dt.getDate(); };
const dowOf = (s) => pd(s).getDay();
const daysBetween = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const tmin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
const fmt = (d) => d.getHours() + ":" + pad(d.getMinutes());
const mmss = (n) => Math.floor(n / 60) + ":" + pad(n % 60);
const jpDate = (s) => { const dt = pd(s); return `${dt.getMonth() + 1}月${dt.getDate()}日（${DOW[dt.getDay()]}）`; };
const sl = (site) => { const x = SITES[site]; if (!x) return { siteName: "" }; return { siteName: x.n, siteBg: `color-mix(in srgb, ${x.c} 14%, var(--card))`, siteFg: `color-mix(in srgb, ${x.c} 80%, var(--ink))` }; };
const cmix = (c, p, base) => `color-mix(in srgb, ${c} ${p}%, var(--${base}))`;
const resFg = (lab) => lab === "決定" ? "color-mix(in srgb, #7c3aed 85%, var(--ink))" : lab === "次やること" ? "var(--red)" : lab === "解決" ? "color-mix(in srgb, #059669 85%, var(--ink))" : "var(--ink2)";
const segOn = { bg: "var(--seg)", sh: "0 1px 3px rgba(0,0,0,.12)", fg: "var(--ink)" };
const segOff = { bg: "transparent", sh: "none", fg: "var(--ink2)" };
const WHO_TASK = { k: "小西", n: "名取", ai: "AI", ex: "外注" };

// 録音はアプリ全体で 1 つ (タブを切り替えても止まらない)
let recorder = null, recStream = null, recChunks = [], recTimer = null, recStartedAt = null;

let store = null;
// 最初に呼んだ部品 (ルート) の中で作る。2 回目以降は同じものを返す
export function useStore() {
  if (!store) store = createStore();
  return store;
}

function createStore() {
  const s = reactive({
    loaded: false, today: "", tab: "cal", mode: "day", cur: "", on: { k: true, n: true, s: true }, craft: null, ssite: null,
    rec: false, recSec: 0, recCtx: [], sheet: null, seen: {}, logType: "all", logSite: null, logWho: null, taskWho: "k",
    exp: {}, grpExp: {}, vf: "all", hl: null, now: new Date(), toast: null, toastIn: false, dragY: 0, dragging: false,
    events: [], logs: [], tasks: [], hidden: {}, done: {}, voices: [], todayDone: 0,
    logSeenIds: {}, taskSeenIds: {}, since: null, files: [], filesLoading: false, logFiles: [], imgKind: "all", imgSite: null, siteKeys: [],
  });
  const bodyRef = ref(null), carRef = ref(null);
  const viewer = ref(null);   // { list: [file], i }
  const car = reactive({ w: 340, dx: 0, anim: false, drag: false });
  const anim = reactive({ week: "", month: "", log: "", img: "" });
  const GAP = 6, PEEK = 10;

  const unseen = (e, k) => !!e[k] && !s.seen[e.id];
  const segSty = (on) => { const x = on ? segOn : segOff; return { background: x.bg, boxShadow: x.sh, color: x.fg }; };
  const findEvent = (id) => s.events.find((x) => x.id === id);

  // ---------- ナビゲーション ----------
  const scrollTop = () => nextTick(() => { if (bodyRef.value) bodyRef.value.scrollTop = 0; });
  function goTab(tab) { s.tab = tab; s.sheet = null; s.dragY = 0; scrollTop(); }
  function openSheet(sheet) { s.dragY = 0; s.sheet = sheet; }
  function closeSheet() { s.sheet = null; s.dragY = 0; }
  function openEvent(id) { s.seen[id] = true; openSheet({ type: "event", id }); }
  function showEvent(id) { const e = findEvent(id); if (!e) return; s.tab = "cal"; s.mode = "day"; s.cur = e.date; openEvent(id); }
  let hlTimer = null;
  function openLog(id) {
    Object.assign(s, { tab: "log", sheet: null, hl: id, logType: "all", logSite: null, logWho: null });
    nextTick(() => { const b = bodyRef.value; const el2 = b && b.querySelector('[data-log="' + id + '"]'); if (el2) b.scrollTop = el2.offsetTop - 80; });
    clearTimeout(hlTimer); hlTimer = setTimeout(() => { s.hl = null; }, 2500);
  }
  function setCur(d) { s.cur = d; }
  function setTaskWho(k) { s.taskWho = k; scrollTop(); }

  // ---------- カレンダー: 日 ----------
  const vm = (e, extra) => {
    const tent = !!e.tent, del = !!e.del;
    return Object.assign({
      id: e.id, t: e.t, title: e.title, ...sl(e.site), tent, showNew: unseen(e, "isNew"), showChg: unseen(e, "chg"),
      chgLab: e.chg ? e.chg.lab : "", chgF: e.chg ? e.chg.f : "", chgT: e.chg ? e.chg.to : "",
      deco: del ? "line-through" : "none", bg: tent || del ? "transparent" : "var(--card)",
      border: tent ? "1.5px dashed var(--ink3)" : del ? "1px solid var(--line)" : "1px solid transparent",
      sh: tent || del ? "none" : "var(--sh)", fg: tent || del ? "var(--ink2)" : "var(--ink)", dot: WHO[e.who].c,
      unassigned: e.who === "u", onClick: () => openEvent(e.id),
    }, extra || {});
  };
  const sOk = (e) => s.on.s && (!s.craft || e.craft === s.craft) && (!s.ssite || e.site === s.ssite);


  // 日表示のリスト: その日の予定を全部同じ形で、時間の早い順 (終日・時間なしが先、入荷は最後)。
  // 小西と名取が同じ場所で時間が重なる予定は 1 行にまとめる (色丸 2 つ)
  const fmm = (m) => Math.floor(m / 60) + ":" + pad(m % 60);
  const listFor = (evs) => {
    const vis = evs.filter((e) => e.who === "u" || e.who === "c" || (e.who === "s" ? sOk(e) : s.on[e.who]));
    const pk = (e) => e.place || e.site || e.title, endOf = (e) => e.end ?? (e.m + 60);
    const over = (a, b) => (a.m == null && b.m == null) || (a.m != null && b.m != null && Math.max(a.m, b.m) < Math.min(endOf(a), endOf(b)));
    const used = {}, rows = [];
    const sortOf = (e) => e.kind === "arr" ? 9999 : e.m == null ? -1 : e.m;
    const one = (e) => { const v = vm(e); const u = e.who === "u";
      return { ...v, key: e.id, dots: [WHO[e.who].c], arr: e.kind === "arr", time: e.kind === "arr" ? "入荷" : (e.t || ""), timeSub: e.m != null && e.end ? "〜" + fmm(e.end) : "",
        rowBg: u ? "var(--warnbg)" : "transparent", rowRing: u ? "inset 0 0 0 1.5px var(--warnline)" : "none", fg: u ? "var(--warnink)" : v.fg, sortM: sortOf(e) }; };
    vis.forEach((K) => {
      if (K.who !== "k" || K.del || K.kind === "arr") return;
      const N = vis.find((n) => n.who === "n" && !n.del && !used[n.id] && pk(n) === pk(K) && over(K, n));
      if (!N) return; used[K.id] = used[N.id] = 1;
      const v = one(K.m != null && N.m != null && N.m < K.m ? N : K);
      const end = K.m != null && N.m != null ? Math.max(endOf(K), endOf(N)) : null;
      rows.push({ ...v, key: K.id + N.id, dots: [WHO.k.c, WHO.n.c], title: K.title === N.title ? K.title : K.title + "／" + N.title,
        timeSub: end ? "〜" + fmm(end) : "", showNew: unseen(K, "isNew") || unseen(N, "isNew"), sortM: Math.min(sortOf(K), sortOf(N)) });
    });
    vis.forEach((e) => { if (!used[e.id]) rows.push(one(e)); });
    rows.sort((a, b) => a.sortM - b.sortM);
    rows.forEach((r, i) => { r.bt = i ? "0.5px solid var(--line)" : "none"; });
    return rows;
  };

  // 日表示は前日・当日・翌日の 3 枚を横に並べる (左右に少しだけ見える)
  const days = computed(() => {
    if (!s.cur) return [];
    return [addD(s.cur, -1), s.cur, addD(s.cur, 1)].map((date) => {
      const evs = s.events.filter((e) => e.date === date);
      const dt = pd(date);
      return { date, label: (dt.getMonth() + 1) + "/" + dt.getDate() + "（" + DOW[dt.getDay()] + "）", list: listFor(evs) };
    });
  });

  // 選択中の丸が今どの日の上にあるか (指で動かしている間も、丸の下の数字だけ白くする)
  const selPos = () => { const c = pd(s.cur).getDay(); return Math.max(0, Math.min(6, c - car.dx / (car.w + GAP))); };
  const under = (i) => Math.abs(i - selPos()) < 0.5;
  const week = computed(() => {
    if (!s.cur) return [];
    const ws = addD(s.cur, -dowOf(s.cur)); const out = [];
    for (let i = 0; i < 7; i++) {
      const date = addD(ws, i); const sel = date === s.cur, today = date === s.today;
      const whos = [...new Set(s.events.filter((e) => e.date === date && !e.del).map((e) => e.who))].filter((w) => w !== "u");
      out.push({ date, n: pd(date).getDate(), dow: DOW[i], dowFg: today ? "var(--red)" : "var(--ink3)", fw: sel || today ? 700 : 500,
        numBg: "transparent", numFg: under(i) ? (s.cur === s.today ? "#fff" : "var(--bg)") : (today ? "var(--red)" : "var(--ink)"),
        dots: ["k", "n", "s", "c"].filter((w) => whos.includes(w)).map((w) => WHO[w].c) });
    }
    return out;
  });

  // ---------- カレンダー: 月 ----------
  const cells = computed(() => {
    if (!s.cur) return [];
    const c = pd(s.cur); const first = iso(new Date(c.getFullYear(), c.getMonth(), 1));
    const dim = new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate();
    const start = addD(first, -dowOf(first)); const n = Math.ceil((dowOf(first) + dim) / 7) * 7; const out = [];
    for (let i = 0; i < n; i++) {
      const date = addD(start, i); const dt = pd(date); const inM = dt.getMonth() === c.getMonth();
      let items = [];
      if (inM) {
        const seenK = {}; const ordM = { c: 0, u: 1, k: 2, n: 3, s: 4 };
        s.events.filter((e) => e.date === date && e.kind !== "arr" && !e.del && (e.who === "c" || e.who === "u" || (e.who === "s" ? sOk(e) : s.on[e.who])))
          .sort((a, b) => ordM[a.who] - ordM[b.who]).forEach((e) => {
            const key = e.who + (e.site || e.title); if (seenK[key]) return; seenK[key] = 1;
            const lab = e.site ? SITES[e.site].n : e.title.slice(0, 4);
            items.push(e.who === "u" ? { label: lab + "?", bg: "var(--warnbg)", fg: "var(--warnink)", fw: 700, ring: "inset 0 0 0 1px var(--warnline)" }
              : { label: lab, bg: e.tent ? "transparent" : cmix(WHO[e.who].c, 22, "card"), fg: "var(--ink)", fw: e.who === "c" ? 700 : 500, ring: e.tent ? "inset 0 0 0 1px var(--ink3)" : "none" });
          });
      }
      const more = items.length > 3 ? items.length - 3 : 0; items = items.slice(0, 3);
      const today = inM && date === s.today, sel = inM && date === s.cur;
      out.push({ date, n: dt.getDate(), items, more, fw: today || sel ? 700 : 500, numBg: today ? "var(--red)" : sel ? "var(--ink)" : "transparent",
        numFg: today || sel ? (today ? "#fff" : "var(--bg)") : inM ? (dt.getDay() === 0 ? "var(--red)" : "var(--ink)") : "var(--ink3)",
        bg: sel ? "color-mix(in srgb, var(--ink) 5%, var(--card))" : "transparent", onClick: () => { if (inM) { s.cur = date; s.mode = "day"; } } });
    }
    return out;
  });

  // ---------- 前回から変わったこと ----------
  const adds = computed(() => s.events.filter((e) => unseen(e, "isNew")));
  const mods = computed(() => s.events.filter((e) => unseen(e, "chg")));
  const dels = computed(() => s.events.filter((e) => unseen(e, "del")));
  const chgN = computed(() => adds.value.length + mods.value.length + dels.value.length);
  const chg = computed(() => { const all = [...adds.value, ...mods.value, ...dels.value]; const k = all.filter((e) => e.who === "k").length, n = all.filter((e) => e.who === "n").length; return { k, n, u: all.length - k - n }; });
  const chgSecs = computed(() => {
    const mk = (arr, kind) => arr.map((e, i) => ({ id: e.id, ...sl(e.site), date: md(e.date), t: e.t, title: e.title, deco: kind === "del" ? "line-through" : "none",
      chgLab: e.chg ? e.chg.lab : "", chgF: e.chg ? e.chg.f : "", chgT: e.chg ? e.chg.to : "", why: (e.isNew || e.chg || e.del).why,
      bt: i ? "0.5px solid var(--line)" : "none", onClick: () => showEvent(e.id) }));
    return [{ label: "追加", n: adds.value.length, rows: mk(adds.value, "add") }, { label: "変更", n: mods.value.length, rows: mk(mods.value, "chg") }, { label: "削除", n: dels.value.length, rows: mk(dels.value, "del") }].filter((x) => x.n);
  });
  function markAllSeen() {
    s.events.forEach((e) => { if (e.isNew || e.chg || e.del) s.seen[e.id] = true; });
    closeSheet(); markSeen("cal");
  }

  const pills = computed(() => [["k", "小西"], ["n", "名取"], ["s", "職人"]].map(([k, l]) => {
    const on = s.on[k]; let label = l;
    if (k === "s" && (s.craft || s.ssite)) label = s.craft ? s.craft.replace("さん", "") : SITES[s.ssite].n;
    return { key: k, label, dot: WHO[k].c, dotOp: on ? 1 : 0.35, bg: on ? "var(--card)" : "transparent", fg: on ? "var(--ink)" : "var(--ink3)",
      ring: on ? "var(--sh), inset 0 0 0 1px var(--line)" : "inset 0 0 0 1px var(--line)", hasFilter: k === "s", padR: k === "s" ? "0" : "9px",
      onClick: () => { s.on[k] = !s.on[k]; } };
  }));

  // ---------- 現場ログ ----------
  const isConv = (r) => r.type === "call" || r.type === "line";
  const sortedLogs = computed(() => [...s.logs].sort((a, b) => b.date.localeCompare(a.date) || (tmin(b.time) - tmin(a.time))));
  const newLogs = computed(() => s.logs.filter((r) => r.isNew));
  const logGroups = computed(() => {
    const lf = sortedLogs.value.filter((r) => {
      if (s.logType === "call" && !isConv(r)) return false; if (s.logType === "dec" && r.type !== "dec") return false;
      if (s.logSite) { if (isConv(r)) { if (!(r.res || []).some((x) => x.site === s.logSite)) return false; } else if (r.site !== s.logSite) return false; }
      if (s.logWho) { if (isConv(r)) { if (r.a !== s.logWho && r.b !== s.logWho) return false; } else if (r.who !== s.logWho) return false; }
      return true;
    });
    const groups = []; let g = null, divDone = false, no = 0; const anyNew = lf.some((r) => r.isNew);
    lf.forEach((r) => {
      if (!g || g.date !== r.date) { g = { date: r.date, label: jpDate(r.date), rows: [] }; groups.push(g); }
      if (!r.isNew && anyNew && !divDone) { divDone = true; g.rows.push({ id: "div", isDivider: true }); }
      const t = TYPES[r.type];
      const photos = (r.photos || []).map((id) => fileById(id)).filter(Boolean);
      const base = { no: ++no, id: r.id, time: r.time, icon: t.i, kind: t.l, fg: cmix(t.c, 85, "ink"), bg: s.hl === r.id ? "var(--hl)" : "var(--card)", photos, title: r.text };
      if (isConv(r)) {
        // 連絡: タイトル = 用件。決まったことは件数だけ (中身は別の行に出ている。タップで詳細)
        const cnt = {}; (r.res || []).forEach((x) => { cnt[x.lab] = (cnt[x.lab] || 0) + 1; });
        g.rows.push({ ...base, ...sl(null), meta: r.a + " ⇄ " + r.b + "・" + (r.type === "line" ? "LINE" : r.mins + "分"), est: !!r.est, prev: "",
          resChips: Object.entries(cnt).map(([lab, n]) => ({ lab, n, fg: resFg(lab) })), tap: () => openSheet({ type: "call", id: r.id }) });
      } else {
        g.rows.push({ ...base, ...sl(r.site), meta: r.line ? r.line : r.who + "・" + r.src, est: false, prev: r.prev || "", resChips: [],
          tap: r.call ? () => openSheet({ type: "call", id: r.call }) : null });
      }
    });
    return groups;
  });
  const logTypes = computed(() => [["all", "全部"], ["call", "連絡"], ["dec", "決定だけ"]].map(([k, l]) => ({ key: k, label: l, on: s.logType === k })));
  const chip = (on, label, fn) => ({ label, bg: on ? "var(--ink)" : "var(--card)", fg: on ? "var(--bg)" : "var(--ink)", ring: on ? "none" : "inset 0 0 0 1px var(--line)", onClick: fn });
  const logChips = computed(() => [
    ...["小西", "名取", "AI"].map((p) => chip(s.logWho === p, p, () => { s.logWho = s.logWho === p ? null : p; })),
    ...s.siteKeys.map((k) => chip(s.logSite === k, SITES[k].n, () => { s.logSite = s.logSite === k ? null : k; })),
  ]);

  // ---------- タスク ----------
  const newTasks = computed(() => s.tasks.filter((t) => t.isNew && t.sec !== "done"));
  const taskView = computed(() => {
    const solo = s.taskWho === "ai" || s.taskWho === "ex";
    const grp = solo ? [s.taskWho] : [s.taskWho, "both"];
    const vis = s.tasks.filter((t) => grp.includes(t.who));
    const hid = (sec, g) => ((s.hidden[sec] || {})[g] || 0);
    const mk = (sec, f) => { const items = vis.filter((t) => t.sec === sec && (!f || f(t))); return { items, total: items.length + grp.reduce((a, g) => a + hid(sec, g), 0) }; };
    const TD = { today: mk("due", (t) => t.due === s.today), over: mk("over"), due: mk("due", (t) => t.due !== s.today), asap: mk("asap"), wait: mk("wait"), done: mk("done") };
    const live = vis.filter((t) => t.sec !== "done");
    const own = solo ? 0 : live.filter((t) => t.who === s.taskWho).length + hid("over", s.taskWho) + hid("asap", s.taskWho);
    const shared = solo ? 0 : live.filter((t) => t.who === "both").length + hid("over", "both") + hid("asap", "both");
    const siteCnt = {}; live.forEach((t) => { if (t.site) siteCnt[t.site] = (siteCnt[t.site] || 0) + 1; });
    const remain = ["today", "over", "due", "asap", "wait"].reduce((a, k) => a + TD[k].total, 0);
    const secDef = [["today", "今日中・重要", "var(--red)"], ["asap", "なるはや", "var(--ink)"], ["over", "期限切れ", "var(--red)"], ["due", "期限あり", "var(--ink)"], ["wait", "待ち（相手のボール）", "var(--ink)"], ["done", "前回から完了", "var(--ink2)"]];
    let no = 0;
    const secs = secDef.filter(([k]) => TD[k].total > 0).map(([k, label, color]) => {
      if (s.taskWho === "ex" && k === "asap") label = "止まっている";
      const sec = TD[k]; const key = s.taskWho + k; const ex = !!s.exp[key];
      const list = ex ? sec.items : sec.items.slice(0, 3);
      const items = list.map((t, i) => {
        let when = "", whenFg = "var(--ink2)";
        if (k === "over") { when = daysBetween(t.since, s.today) + "日前から"; whenFg = "var(--red)"; }
        else if (k === "due" || k === "today") { if (t.due === s.today) { when = "今日"; whenFg = "var(--red)"; } else when = md(t.due) + "（" + DOW[dowOf(t.due)] + "）"; }
        else if (k === "asap") when = daysBetween(t.since, s.today) + "日前から";
        else if (k === "wait" && t.dueText) { when = t.dueText; whenFg = "var(--red)"; }
        const isDone = k === "done";
        const tagLabel = t.who === "both" ? "どちらでも" : (t.cat || "");
        const tagDots = t.who === "both" ? ["var(--pk)", "var(--pn)"] : t.who === "k" ? ["var(--pk)"] : t.who === "n" ? ["var(--pn)"] : [];
        return { id: t.id, ...sl(t.site), no: ++no, noFg: isDone ? "var(--card)" : (k === "over" || k === "today" ? "var(--red)" : "var(--ink)"), tagLabel, tagDots, title: t.t, party: t.p || "",
          when, whenFg, dur: t.dur || "", isNew: !!t.isNew, deco: isDone ? "line-through" : "none", fg: isDone ? "var(--ink3)" : "var(--ink)",
          ring: isDone ? "none" : (k === "over" ? "1.5px solid var(--red)" : "1.5px solid var(--ink3)"), circBg: isDone ? "var(--ink3)" : "transparent", bt: i ? "0.5px solid var(--line)" : "none" };
      });
      return { key: k, label, color, total: sec.total, items, hasMore: sec.total > 3, moreLabel: ex ? "閉じる" : "ほか " + (sec.total - 3) + "件を見る", moreIcon: ex ? "expand_less" : "expand_more",
        sampleEnd: ex && sec.total > sec.items.length, onMore: () => { s.exp[key] = !s.exp[key]; } };
    });
    const ts = { dot: s.taskWho === "k" ? "var(--pk)" : "var(--pn)", showSplit: !solo, mine: own, shared, mineLabel: s.taskWho === "k" ? "小西の専門（運転・道具・材料運び）" : "名取の専門（経理・ネット注文）",
      today: TD.today.items.length, remain, todayDone: s.todayDone, sites: Object.entries(siteCnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ ...sl(k), n })) };
    return { secs, ts };
  });
  const taskWhos = computed(() => [["k", "小西", "var(--pk)"], ["n", "名取", "var(--pn)"], ["ai", "AI", "var(--violet)"], ["ex", "外注", "var(--ps)"]].map(([k, l, dot]) => ({ key: k, label: l, dot, on: s.taskWho === k })));
  const doneGroups = computed(() => (s.done[s.taskWho] || []).map((g) => ({ label: jpDate(g.date), n: g.items.length, items: g.items.map((t, i) => ({ key: i, ...sl(t.site), title: t.t, by: t.by, time: t.time, bt: i ? "0.5px solid var(--line)" : "none" })) })));

  // ---------- 音声指示 ----------
  const stSty = { "未処理": ["var(--fill)", "var(--ink)"], "要確認": ["var(--warnbg)", "var(--warnink)"], "処理済み": ["color-mix(in srgb, #059669 14%, var(--card))", "color-mix(in srgb, #059669 85%, var(--ink))"] };
  const voiceRows = computed(() => s.voices.filter((v) => s.vf === "all" || v.st === s.vf).map((v) => ({ ...v, stBg: stSty[v.st][0], stFg: stSty[v.st][1], resIcon: v.st === "要確認" ? "help" : "check_circle" })));
  const pending = computed(() => s.voices.filter((v) => v.st === "未処理").length);
  const checkN = computed(() => s.voices.filter((v) => v.st === "要確認").length);
  const voiceTabs = computed(() => [["all", "全部"], ["未処理", "未処理"], ["要確認", "要確認"], ["処理済み", "処理済み"]].map(([k, l]) => ({ key: k, label: l, on: s.vf === k })));

  // ---------- シート ----------
  const sh = computed(() => {
    const x = s.sheet; if (!x) return {};
    if (x.type === "changes") return { type: x.type, title: "前回から変わったこと", sub: chgN.value ? LAST_SEEN_LABEL : "新しい変化はありません" };
    if (x.type === "voice") return { type: x.type, title: "音声指示", sub: "録音はAIが読み取って予定・ログ・タスクに反映" };
    if (x.type === "filter") return { type: x.type, title: "職人・業者を絞り込む" };
    if (x.type === "done") return { type: x.type, title: "終わったタスク", sub: WHO_TASK[s.taskWho] + "　直近7日" };
    if (x.type === "event") { const e = findEvent(x.id); return { type: x.type, title: e ? e.title : "" }; }
    if (x.type === "call") { const c = s.logs.find((l) => l.id === x.id); return { type: x.type, title: c ? TYPES[c.type].l : "" }; }
    return {};
  });
  const ev = computed(() => {
    if (!s.sheet || s.sheet.type !== "event") return {};
    const e = findEvent(s.sheet.id); if (!e) return {};
    const rows = [["日時", md(e.date) + "（" + DOW[dowOf(e.date)] + "）" + (e.t || "")]];
    if (e.place) rows.push(["場所", e.place]); if (e.craft) rows.push(["職人", e.craft]); if (e.memo) rows.push(["メモ", e.memo]);
    const dec = e.dec && s.logs.find((l) => l.id === e.dec);
    let note = "", noteLabel = "", noteColor = "var(--ink2)";
    if (e.isNew) { note = e.isNew.why; noteLabel = "新しく追加"; noteColor = "var(--red)"; }
    if (e.chg) { note = e.chg.why; noteLabel = "変更"; noteColor = "var(--ink2)"; }
    if (e.del) { note = e.del.why; noteLabel = "削除（今日まで表示）"; noteColor = "var(--red)"; }
    return { ...sl(e.site), dot: WHO[e.who].c, whoName: WHO[e.who].n, status: e.del ? "削除" : e.tent ? "仮" : "確定", unassigned: e.who === "u", note, noteLabel, noteColor,
      chgLab: e.chg ? e.chg.lab : "", chgF: e.chg ? e.chg.f : "", chgT: e.chg ? e.chg.to : "",
      rows: rows.map(([k, v], i) => ({ k, v, bt: i ? "0.5px solid var(--line)" : "none" })),
      decText: dec ? (isConv(dec) ? "通話 " + dec.time + " " + dec.a + " ⇄ " + dec.b : dec.text) : "",
      onDec: () => { if (!dec) return; if (isConv(dec)) openSheet({ type: "call", id: dec.id }); else openLog(dec.id); } };
  });
  const cl = computed(() => {
    if (!s.sheet || s.sheet.type !== "call") return { results: [], pts: [] };
    const c = s.logs.find((l) => l.id === s.sheet.id); if (!c) return { results: [], pts: [] };
    const ct = TYPES[c.type];
    return { icon: ct.i, iconBg: cmix(ct.c, 14, "card"), iconFg: cmix(ct.c, 85, "ink"), dur: c.type === "line" ? "LINE" : c.mins + "分", who: c.a + " ⇄ " + c.b,
      when: md(c.date) + "（" + DOW[dowOf(c.date)] + "）" + c.time, est: !!c.est, text: c.text,
      pts: (c.pts || []).map((p, i) => ({ p, bt: i ? "0.5px solid var(--line)" : "none" })),
      results: (c.res || []).map((r, i) => ({ key: i, ...sl(r.site), lab: r.lab, labFg: resFg(r.lab), text: r.text, sub: r.sub || "", bt: i ? "0.5px solid var(--line)" : "none",
        onClick: () => { if (r.go) openLog(r.go); else if (r.tab) goTab(r.tab); else if (r.ev) showEvent(r.ev); } })) };
  });
  const craftChips = computed(() => [chip(!s.craft, "全員", () => { s.craft = null; }),
    ...CRAFTS.map((c) => chip(s.craft === c, c, () => { s.craft = s.craft === c ? null : c; s.on.s = true; }))]);
  const siteChips = computed(() => [chip(!s.ssite, "すべて", () => { s.ssite = null; }),
    ...s.siteKeys.map((k) => chip(s.ssite === k, SITES[k].n, () => { s.ssite = s.ssite === k ? null : k; s.on.s = true; }))]);

  // シートを下にドラッグして閉じる (つまみ + 見出しの部分だけ。中身のスクロールでは閉じない)
  let dy0 = 0;
  function shDown(e) { if (e.target.closest && e.target.closest("[data-nodrag]")) return; s.dragging = true; dy0 = e.clientY; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }
  function shMove(e) { if (!s.dragging) return; s.dragY = Math.max(0, e.clientY - dy0); }
  function shUp() { if (!s.dragging) return; s.dragging = false; if (s.dragY > 100) closeSheet(); else s.dragY = 0; }


  // ---------- スワイプ ----------
  // 横の動きが縦より大きく、60px 以上で「めくる」。それ以外 (縦スクロール・タップ) は何もしない
  const swipe = (onDone) => {
    let x0 = null, y0 = null;
    return {
      down(e) { x0 = e.clientX; y0 = e.clientY; },
      up(e) { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onDone(dx < 0 ? 1 : -1); },
      cancel() { x0 = null; },
    };
  };
  const kick = (k, dir) => { anim[k] = ""; requestAnimationFrame(() => { anim[k] = dir > 0 ? "in-r" : "in-l"; }); };
  // 週の帯: 1 週間ずつ
  const wk = swipe((dir) => { s.cur = addD(s.cur, dir * 7); kick("week", dir); });
  // 月: 1 か月ずつ (日はその月の範囲に収める)
  const mo = swipe((dir) => { const c = pd(s.cur); const dim = new Date(c.getFullYear(), c.getMonth() + dir + 1, 0).getDate(); s.cur = iso(new Date(c.getFullYear(), c.getMonth() + dir, Math.min(c.getDate(), dim))); kick("month", dir); });
  // 現場ログ: 全部 → 連絡 → 決定だけ
  const LOG_ORDER = ["all", "call", "dec"];
  const IMG_ORDER = ["all", "写真", "図面", "資料"];
  const im = swipe((dir) => { const i = IMG_ORDER.indexOf(s.imgKind) + dir; if (i < 0 || i >= IMG_ORDER.length) return; s.imgKind = IMG_ORDER[i]; kick("img", dir); });
  const lg = swipe((dir) => { const i = LOG_ORDER.indexOf(s.logType) + dir; if (i < 0 || i >= LOG_ORDER.length) return; s.logType = LOG_ORDER[i]; kick("log", dir); });

  // 日表示のカルーセル: 指に付いて動き、離したら前後の日へ滑る
  const carX = computed(() => GAP + PEEK - (car.w + GAP) + car.dx);
  let c0 = null, cLock = null, cMoved = false;
  function cDown(e) { if (car.anim) return; c0 = { x: e.clientX, y: e.clientY }; cLock = null; cMoved = false; }
  function cMove(e) {
    if (!c0) return; const dx = e.clientX - c0.x, dy = e.clientY - c0.y;
    if (!cLock && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) cLock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (cLock === "x") { car.dx = dx; cMoved = true; car.drag = true; }
  }
  function slideTo(dir) {
    car.anim = true; car.dx = dir ? -dir * (car.w + GAP) : 0;
    setTimeout(() => { car.anim = false; if (dir) { s.cur = addD(s.cur, dir); car.dx = 0; } }, 300);
  }
  function cUp() {
    if (!c0) return; c0 = null; car.drag = false;
    if (cLock !== "x") return;
    slideTo(Math.abs(car.dx) > 60 ? (car.dx < 0 ? 1 : -1) : 0);
  }
  // 横にめくった直後のタップは無視。隣の日 (はみ出している部分) をタップしたらその日へ
  function cClick(e) {
    if (cMoved) { e.stopPropagation(); e.preventDefault(); cMoved = false; return; }
    const p = e.target.closest && e.target.closest(".pnl.side");
    if (p) { e.stopPropagation(); e.preventDefault(); slideTo(p.dataset.date < s.cur ? -1 : 1); }
  }
  // 週の帯の選択中の丸: 日表示のカードと一緒に滑る (指で動かしている間は指に付いてくる)
  const selSty = computed(() => {
    if (!s.cur) return null;
    const pos = selPos();
    return { left: "calc(" + pos + " * 100% / 7)", transition: car.drag ? "none" : "left .3s cubic-bezier(0.22,1,0.36,1)" };
  });
  let ro = null;
  watch(carRef, (el) => {
    if (ro) ro.disconnect();
    if (!el) return;
    const fit = () => { car.w = Math.max(200, el.clientWidth - 2 * (GAP + PEEK)); };
    fit(); ro = new ResizeObserver(fit); ro.observe(el);
  });

  // ---------- 画像 ----------
  const fileById = (id) => s.logFiles.find((f) => f.id === id);
  const imgFlat = computed(() => s.files
    .filter((f) => (s.imgKind === "all" || f.kind === s.imgKind) && (!s.imgSite || f.site === s.imgSite))
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)));
  const imgGroups = computed(() => {
    const out = []; let g = null;
    imgFlat.value.forEach((f, idx) => { if (!g || g.date !== f.date) { g = { date: f.date, label: jpDate(f.date), items: [] }; out.push(g); } g.items.push({ ...f, idx }); });
    return out;
  });
  const imgKinds = computed(() => [["all", "全部"], ["写真", "写真"], ["図面", "図面"], ["資料", "資料"]].map(([k, l]) => ({ key: k, label: l, on: s.imgKind === k })));
  const imgSites = computed(() => { const seen = []; s.files.forEach((f) => { if (f.site && SITES[f.site] && !seen.includes(f.site)) seen.push(f.site); }); return seen; });
  const imgChips = computed(() => imgSites.value.map((k) => chip(s.imgSite === k, SITES[k].n, () => { s.imgSite = s.imgSite === k ? null : k; })));
  function openViewer(list, i) { viewer.value = { list: list.slice(), i }; }
  const vCur = computed(() => {
    const v = viewer.value; if (!v) return {};
    const f = v.list[v.i]; return { ...f, siteN: SITES[f.site] ? SITES[f.site].n : "", when: md(f.date) + (f.time ? " " + f.time : "") };
  });
  const vw = swipe((dir) => { const v = viewer.value; if (!v) return; const i = v.i + dir; if (i >= 0 && i < v.list.length) v.i = i; });

  // ---------- 見出し・タブ ----------
  const title = computed(() => {
    if (s.tab === "log") return "現場ログ"; if (s.tab === "task") return "タスク"; if (s.tab === "img") return "画像"; if (!s.cur) return "";
    const c = pd(s.cur);
    if (s.mode === "month") return c.getFullYear() + "年" + (c.getMonth() + 1) + "月";
    return (c.getMonth() + 1) + "月";   // 日付は週の帯で分かるので、見出しは月だけ
  });
  const logBadge = computed(() => newLogs.value.filter((r) => !s.logSeenIds[r.id]).length);
  const taskBadge = computed(() => newTasks.value.filter((t) => !s.taskSeenIds[t.id]).length + pending.value);
  const tabs = computed(() => [["cal", "カレンダー", "calendar_month", chgN.value], ["log", "現場ログ", "receipt_long", logBadge.value], ["task", "タスク", "checklist", taskBadge.value], ["img", "画像", "photo_library", 0]]
    .map(([k, l, i, b]) => ({ key: k, label: l, icon: i, badge: b || 0, on: s.tab === k, fg: s.tab === k ? "var(--ink)" : "var(--ink3)" })));
  // タブを開いたら「前回から」の印をそのタブの分だけ既読に
  watch(() => [s.tab, newLogs.value.length, newTasks.value.length], () => {
    if (s.tab === "log") newLogs.value.forEach((r) => { s.logSeenIds[r.id] = true; });
    if (s.tab === "task") newTasks.value.forEach((t) => { s.taskSeenIds[t.id] = true; });
  });

  // ---------- 録音 ----------
  const screenLabel = computed(() => {
    const x = s.sheet;
    if (x) {
      if (x.type === "event") { const e = findEvent(x.id); return "タップ：予定「" + (e ? e.title : "") + "」"; }
      if (x.type === "call") { const c = s.logs.find((l) => l.id === x.id); return "タップ：通話「" + (c ? c.a + " ⇄ " + c.b : "") + "」"; }
      if (x.type === "changes") return "前回から変わったこと";
      if (x.type === "voice") return "音声指示の一覧";
    }
    if (s.tab === "cal") return "カレンダー・" + (s.cur ? md(s.cur) : "") + " " + (s.mode === "day" ? "日" : "月") + "表示";
    if (s.tab === "log") return "現場ログ";
    if (s.tab === "img") return "画像";
    return "タスク・" + WHO_TASK[s.taskWho];
  });
  watch(screenLabel, (lab) => { if (s.rec && s.recCtx[s.recCtx.length - 1] !== lab) s.recCtx.push(lab); });
  const recTime = computed(() => mmss(s.recSec));
  async function toggleRec() {
    if (s.rec) {
      clearInterval(recTimer);
      const sec = s.recSec, ctx = s.recCtx.slice(), startedAt = recStartedAt;
      const done = new Promise((res) => { if (recorder && recorder.state !== "inactive") { const r = recorder; r.onstop = () => res(new Blob(recChunks, { type: r.mimeType || "audio/mp4" })); r.stop(); } else res(null); });
      s.rec = false;
      const blob = await done;
      if (recStream) recStream.getTracks().forEach((t) => t.stop());
      recorder = null; recStream = null;
      // 送り終わるまでは仮の行 (送信中) を出し、サーバーの行が返ったら差し替える
      const tmpId = "tmp" + Date.now();
      s.voices.unshift({ id: tmpId, local: true, time: fmt(new Date(startedAt)), dur: mmss(sec), st: "未処理", text: "（送信中…）", ctx: ctx.join(" → "), res: "" });
      const patch = (x) => { const i = s.voices.findIndex((v) => v.id === tmpId); if (i >= 0) s.voices.splice(i, 1, x); };
      // 電波が悪いときのために 3 回まで送り直す (5 秒・15 秒あけて)
      const send = (n) => uploadVoice(blob, ctx, { startedAt, durationSec: sec })
        .then((v) => { if (v) patch(v); else patch({ ...s.voices.find((x) => x.id === tmpId), local: false, text: "（文字起こし待ち）" }); })
        .catch((e) => {
          console.warn("[genba-cal] upload failed", e);
          if (n < 3) { setTimeout(() => send(n + 1), n * 5000 + (n - 1) * 5000); return; }
          patch({ ...s.voices.find((x) => x.id === tmpId), text: "（送信失敗: " + (e.message || e) + "）" });
        });
      send(1);
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recChunks = []; recorder = new MediaRecorder(recStream);
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
      recorder.start(1000);
    } catch (e) { console.warn("[genba-cal] mic", e); alert("マイクが使えません"); return; }
    recStartedAt = new Date().toISOString();
    s.rec = true; s.recSec = 0; s.recCtx = [screenLabel.value];
    recTimer = setInterval(() => { s.recSec++; }, 1000);
  }

  // ---------- 差分取得とトースト ----------
  let toastTimer = null;
  const tst = computed(() => { const q = s.toast; if (!q) return {}; return { ...sl(q.site), lab: q.lab, icon: q.icon, text: q.text, sub: q.sub, iconBg: cmix(q.c, 14, "card"), iconFg: cmix(q.c, 85, "ink") }; });
  function hideToast() { clearTimeout(toastTimer); s.toastIn = false; setTimeout(() => { if (!s.toastIn) s.toast = null; }, 350); }
  function showToast(q) { clearTimeout(toastTimer); s.toast = q; s.toastIn = false; setTimeout(() => { s.toastIn = true; }, 40); toastTimer = setTimeout(hideToast, 7000); }
  function toastTap() {
    const q = s.toast; if (!q) return; hideToast(); const g = q.go || {};
    if (g.event) { showEvent(g.event); scrollTop(); }
    else if (g.log) openLog(g.log);
    else if (g.tasks) { s.taskWho = g.tasks; goTab("task"); }
  }
  function upsert(arr, items) { items.forEach((x) => { const i = arr.findIndex((y) => y.id === x.id); if (i >= 0) arr[i] = { ...arr[i], ...x }; else arr.push(x); }); }
  async function poll() {
    try {
      const r = await pollChanges(s.since); s.since = r.at || s.since;
      if (r.events) upsert(s.events, r.events);
      if (r.logs) upsert(s.logs, r.logs);
      if (r.tasks) upsert(s.tasks, r.tasks);
      if (r.voices) upsert(s.voices, r.voices);
      // サーバーの一覧で置き換える (まだ送り中の仮の行は残す)
      if (r.filesAll) { s.files = r.filesAll; s.filesLoading = false; }
      if (r.voicesAll) s.voices = [...s.voices.filter((v) => v.local), ...r.voicesAll];
      if (r.toast) showToast(r.toast);
    } catch (e) { console.warn("[genba-cal] poll", e); }
  }

  let t1 = null, t2 = null, t3 = null;
  async function start() {
    const d = await loadInitial();
    Object.assign(s, { events: d.events, logs: d.logs, tasks: d.tasks, hidden: d.hidden, done: d.done, voices: d.voices || [], files: d.files || [], filesLoading: d.files == null, logFiles: d.logFiles || [], siteKeys: SITE_ORDER.slice(), todayDone: d.todayDone, today: d.today, cur: d.today, since: new Date().toISOString(), loaded: true });
    // 画像と音声指示は画面を出してから裏で読む (届いたら差し替える)
    if (d.files == null) loadFiles().then((f) => { if (f) s.files = f; }).finally(() => { s.filesLoading = false; });
    if (d.voices == null) loadVoices().then((v) => { if (v) s.voices = [...s.voices.filter((x) => x.local), ...v]; });
    t1 = setInterval(() => { s.now = new Date(); }, 1000);
    t3 = setTimeout(poll, 5000);
    t2 = setInterval(poll, 30000);
  }
  function stop() { clearInterval(t1); clearInterval(t2); clearTimeout(t3); clearInterval(recTimer); }

  return {
    start, stop,
    s, bodyRef, carRef, DOW, GAP, segSty,
    title, toggleRec, recTime, pending, checkN,
    pills, chg, chgN, week, days, cells, setCur, car, carX, anim, cDown, cMove, cUp, cClick,
    wkDown: wk.down, wkUp: wk.up, wkCancel: wk.cancel, mDown: mo.down, mUp: mo.up, mCancel: mo.cancel,
    lgDown: lg.down, lgUp: lg.up, lgCancel: lg.cancel, imDown: im.down, imUp: im.up, imCancel: im.cancel, selSty, vDown: vw.down, vUp: vw.up, vCancel: vw.cancel,
    logTypes, logChips, logGroups,
    taskWhos, setTaskWho, ts: computed(() => taskView.value.ts), taskSecs: computed(() => taskView.value.secs), doneGroups,
    imgKinds, imgChips, imgGroups, imgFlat, viewer, vCur, openViewer,
    voiceRows, voiceTabs, tabs, goTab, openSheet, closeSheet, markAllSeen,
    sh, ev, cl, chgSecs, craftChips, siteChips, shDown, shMove, shUp,
    tst, hideToast, toastTap,
  };
}
