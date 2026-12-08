// 現場カレンダー (/genba-cal/) — 見るだけのカレンダー兼ログ兼タスク。
// 見た目と動きは design_handoff_genba_calendar のプロトタイプ (現場カレンダー.dc.html) を Vue 3 で作り直したもの。
// データは data.js (今はダミー)。書き換えは AI 側だけなので、ここには編集 UI を置かない。
import { createApp, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount, ref } from "https://unpkg.com/vue@3.4.27/dist/vue.esm-browser.prod.js";
import { SITES, WHO, TYPES, CRAFTS, LAST_SEEN_LABEL, loadInitial, pollChanges, uploadVoice, markSeen } from "./data.js";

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
const HH = 56, ST = 480, FR = 12;
const FILL = "color-mix(in srgb, var(--pn) 18%, var(--card))";
const WHO_TASK = { k: "小西", n: "名取", ai: "AI", ex: "外注" };

// 録音はアプリ全体で 1 つ (タブを切り替えても止まらない)
let recorder = null, recStream = null, recChunks = [], recTimer = null, recStartedAt = null;

const TEMPLATE = /* html */ `
<div class="app">
  <header class="hd">
    <div class="hd-t">
      <span class="ttl">{{ title }}</span><span class="ttl-sub">{{ titleSub }}</span>
      <span v-if="showTodayBtn" class="today-btn press" @click="goToday">今日</span>
    </div>
    <div v-if="s.rec" class="rec-pill press" @click="toggleRec"><span class="rec-dot" :style="{opacity: s.recSec % 2 ? 0.4 : 1}"></span>{{ recTime }}<span class="icon fill" style="font-size:20px">stop</span></div>
    <div v-else class="mic press" @click="toggleRec"><span class="icon" style="font-size:24px">mic</span><span v-if="pending" class="mic-badge">{{ pending }}</span></div>
  </header>

  <div class="body" ref="bodyRef">
    <!-- ===== カレンダー ===== -->
    <template v-if="s.tab==='cal'">
      <div class="cal-top">
        <div class="seg" style="grid-template-columns:1fr 1fr;width:76px;flex:none">
          <div class="press" :style="segSty(s.mode==='day')" @click="s.mode='day'">日</div>
          <div class="press" :style="segSty(s.mode==='month')" @click="s.mode='month'">月</div>
        </div>
        <div class="pills">
          <div v-for="p in pills" :key="p.key" class="pill press" :style="{background:p.bg, boxShadow:p.ring, color:p.fg}">
            <span class="pill-main" :style="{paddingRight:p.padR}" @click="p.onClick"><span class="d8" :style="{background:p.dot, opacity:p.dotOp}"></span>{{ p.label }}</span>
            <span v-if="p.hasFilter" class="pill-more" @click="openSheet({type:'filter'})"><span class="icon" style="font-size:18px">expand_more</span></span>
          </div>
        </div>
      </div>

      <div v-if="chgN" class="band" @click="openSheet({type:'changes'})">
        <span>前回からの変更</span>
        <span class="band-i"><span class="d7" style="background:#94a3b8"></span>小西 {{ chg.k }}</span>
        <span class="band-i"><span class="d7" style="background:var(--pn)"></span>名取 {{ chg.n }}</span>
        <span class="band-i"><span class="d7" style="background:var(--warnline)"></span>未定 {{ chg.u }}</span>
        <span class="icon" style="margin-left:auto;font-size:20px">chevron_right</span>
      </div>

      <div class="milestones">
        <div class="ms"><span class="site" :style="siteSty('GZ')">銀座</span>オープンまで<b>4日</b></div>
        <div class="ms"><span class="site" :style="siteSty('IC')">いちご</span>完了まで<b>8日</b></div>
      </div>

      <template v-if="s.mode==='day'">
        <div class="week">
          <div v-for="w in week" :key="w.date" class="wk" @click="setCur(w.date)">
            <span style="font-size:11px" :style="{color:w.dowFg}">{{ w.dow }}</span>
            <span class="wk-n" :style="{fontWeight:w.fw, background:w.numBg, color:w.numFg}">{{ w.n }}</span>
            <span class="wk-dots"><span v-for="(dc,i) in w.dots" :key="i" :style="{background:dc}"></span></span>
          </div>
        </div>

        <div class="swipe" @pointerdown="swDown" @pointerup="swUp" @pointercancel="swCancel">
          <div v-if="topRows.length" class="card top-card">
            <template v-for="(r,i) in topRows" :key="r.key">
              <div v-if="r.isGroup" class="tr-grp press" :style="{borderTop:r.bt}" @click="r.onClick">
                <span class="site h22" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span>
                <span style="font-size:15px;font-weight:600">{{ r.count }}件</span><span style="flex:1"></span>
                <span class="icon" style="font-size:20px;color:var(--ink3)">expand_more</span>
              </div>
              <div v-else class="tr-ev" :style="{borderTop:r.bt, background:r.rowBg, boxShadow:r.rowRing, color:r.fg}" @click="r.onClick">
                <span class="d8" :style="{background:r.dot}"></span>
                <span class="tr-t">{{ r.t }}</span>
                <span class="tr-mid">
                  <span class="tr-title" :style="{textDecoration:r.deco}"><span class="ell">{{ r.title }}</span><span v-if="r.tent" class="tent" style="color:var(--ink2)">仮</span><span v-if="r.showNew" class="new">新</span></span>
                  <span v-if="r.showChg" style="font-size:11px;color:var(--ink3)">{{ r.chgLab }}<s>{{ r.chgF }}</s> → {{ r.chgT }}</span>
                </span>
                <span v-if="r.siteName" class="site" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span>
                <span v-if="r.unassigned" class="who-q">誰が行く？</span>
              </div>
            </template>
          </div>
          <div v-if="arrivals.length" class="arr"><span class="icon" style="font-size:16px">inventory_2</span><span style="font-weight:600">入荷</span><span v-for="a in arrivals" :key="a.id" style="color:var(--ink)">{{ a.title }}</span></div>

          <div v-if="!cols.length" class="empty">小西か名取を選ぶと時間割が出ます</div>
          <template v-else>
            <div class="cols">
              <div v-for="col in cols" :key="col.key" class="col">
                <div class="col-h"><span class="d8" :style="{background:col.dot}"></span>{{ col.label }}</div>
                <div v-for="e in col.allDay" :key="e.id" class="ad press" :style="{background:e.bg, border:e.border, boxShadow:e.sh, color:e.fg}" @click="e.onClick">
                  <span class="d8" :style="{background:e.dot}"></span>
                  <span class="ell" style="flex:1;min-width:0;font-size:12px" :style="{textDecoration:e.deco}">{{ e.title }}</span>
                  <span v-if="e.showNew" class="new sm">新</span>
                  <span v-if="e.siteName" class="site h18" :style="{background:e.siteBg,color:e.siteFg}">{{ e.siteName }}</span>
                </div>
              </div>
            </div>
            <div v-for="e in adMerged" :key="e.key" class="ad-m press" @click="e.onClick">
              <span class="dd"><span class="d8" style="background:var(--pk)"></span><span class="d8" style="background:var(--pn)"></span></span>
              <span style="flex:none;font-size:13px;font-weight:600">終日</span>
              <span class="ell" style="flex:1;min-width:0;font-size:12px">{{ e.title }}</span>
              <span v-if="e.siteName" class="site h18" :style="{background:e.siteBg,color:e.siteFg}">{{ e.siteName }}</span>
            </div>
            <div class="grid" :style="{height:gridH+'px'}">
              <template v-for="h in hours" :key="h.label">
                <div class="g-line" :style="{top:h.top+'px'}"></div>
                <div class="g-lab" :style="{top:h.labTop+'px'}">{{ h.label }}</div>
              </template>
              <template v-for="e in pieces" :key="e.key">
                <div v-if="e.isMerged" class="pc-m press" :style="{top:e.top+'px', height:e.h+'px', padding:e.pad, borderRadius:e.radius}" @click="e.onClick">
                  <div class="row6">
                    <span class="dd"><span class="d8" style="background:var(--pk)"></span><span class="d8" style="background:var(--pn)"></span></span>
                    <span class="ell" style="flex:1;min-width:0;font-size:14px;font-weight:600">{{ e.title }}</span>
                    <span v-if="e.siteName" class="site h18" :style="{background:e.siteBg,color:e.siteFg}">{{ e.siteName }}</span>
                    <span v-if="e.place" class="site h18" style="background:var(--card);color:var(--ink)">{{ e.place }}</span>
                  </div>
                </div>
                <div v-else class="pc press" :style="{left:e.left, width:e.width, top:e.top+'px', height:e.h+'px', padding:e.pad, borderRadius:e.radius, background:e.bg, border:e.border, boxShadow:e.sh, color:e.fg}" @click="e.onClick">
                  <template v-if="e.full">
                    <div class="row5"><span class="d8" :style="{background:e.dot}"></span><span class="ell" style="flex:1;min-width:0;font-size:14px;font-weight:600" :style="{textDecoration:e.deco}">{{ e.title }}</span><span v-if="e.tent" class="tent">仮</span><span v-if="e.showNew" class="new">新</span></div>
                    <div v-if="e.siteName" style="display:flex;margin-top:4px;padding-left:13px"><span class="site h18" style="white-space:nowrap" :style="{background:e.siteBg,color:e.siteFg}">{{ e.siteName }}</span></div>
                    <div v-if="e.showChg" style="font-size:11px;margin-top:2px;color:var(--ink3)">{{ e.chgLab }}<s>{{ e.chgF }}</s> → {{ e.chgT }}</div>
                  </template>
                  <div v-else class="row5" style="height:100%"><span class="d8" :style="{background:e.dot}"></span><span class="ell" style="flex:1;min-width:0;font-size:12px;font-weight:600" :style="{textDecoration:e.deco}">{{ e.title }}</span></div>
                </div>
              </template>
              <div v-for="(f,i) in fillets" :key="'f'+i" class="fillet" :style="{left:f.left, top:f.top+'px', background:'radial-gradient(circle at '+f.at+', transparent 11.5px, '+FILL+' 12px)'}"></div>
              <div v-if="showNow" class="now" :style="{top:nowTop+'px'}"><span class="now-t">{{ clock }}</span><span class="now-d"></span><span class="now-l"></span></div>
            </div>
          </template>
        </div>
      </template>

      <template v-else>
        <div class="card month">
          <div class="m-dow"><span v-for="d in DOW" :key="d">{{ d }}</span></div>
          <div class="m-grid">
            <div v-for="c in cells" :key="c.date" class="m-cell" :style="{background:c.bg}" @click="c.onClick">
              <span class="m-n" :style="{fontWeight:c.fw, background:c.numBg, color:c.numFg}">{{ c.n }}</span>
              <span v-for="(it,i) in c.items" :key="i" class="m-it" :style="{background:it.bg, color:it.fg, fontWeight:it.fw, boxShadow:it.ring}">{{ it.label }}</span>
              <span v-if="c.more" style="font-size:11px;color:var(--ink2);padding-left:3px">+{{ c.more }}</span>
            </div>
          </div>
        </div>
        <div class="legend">
          <span><span class="d8" style="background:var(--pk)"></span>小西</span>
          <span><span class="d8" style="background:var(--pn)"></span>名取</span>
          <span><span class="d8" style="background:var(--ps)"></span>職人</span>
          <span><span class="d8" style="background:var(--pc)"></span>会社</span>
          <span><span class="d8" style="background:var(--warnline)"></span>担当未定</span>
        </div>
      </template>
    </template>

    <!-- ===== 現場ログ ===== -->
    <template v-if="s.tab==='log'">
      <div style="padding:2px 16px 8px">
        <div class="seg" style="grid-template-columns:repeat(3,1fr)">
          <div v-for="o in logTypes" :key="o.key" class="press" :style="segSty(o.on)" @click="s.logType=o.key">{{ o.label }}</div>
        </div>
      </div>
      <div class="chips">
        <div v-for="ch in logChips" :key="ch.label" class="chip" :style="{background:ch.bg, color:ch.fg, boxShadow:ch.ring}" @click="ch.onClick">{{ ch.label }}</div>
      </div>
      <div v-for="g in logGroups" :key="g.date">
        <div class="log-date">{{ g.label }}</div>
        <div class="log-list">
          <div v-for="r in g.rows" :key="r.id" :data-log="r.id">
            <div v-if="r.isDivider" class="divider"><span></span>ここから新しい<span></span></div>
            <div v-else-if="r.isCall" class="lc press" :style="{background:r.bg}" @click="r.onClick">
              <span class="lc-ic" :style="{background:r.iconBg, color:r.iconFg}"><span class="icon fill" style="font-size:19px">{{ r.icon }}</span></span>
              <div class="lc-b" style="gap:3px">
                <div class="row6" style="flex-wrap:wrap"><span class="no">{{ r.no }}</span><span style="font-size:15px;font-weight:600">{{ r.time }}</span><span style="font-size:15px;font-weight:600">{{ r.who }}</span><span v-if="r.est" class="est">推定</span><span style="margin-left:auto;font-size:13px;color:var(--ink2)">{{ r.dur }}</span></div>
                <div style="font-size:14px;color:var(--ink2);line-height:1.45">{{ r.text }}</div>
                <div v-if="r.resList.length" class="res">
                  <div v-for="(x,i) in r.resList" :key="i" class="res-r"><span style="flex:none;font-size:11px;font-weight:700" :style="{color:x.labFg}">{{ x.lab }}</span><span v-if="x.siteName" class="site h18" :style="{background:x.siteBg,color:x.siteFg}">{{ x.siteName }}</span><span>{{ x.text }}</span></div>
                </div>
              </div>
            </div>
            <div v-else class="lc" :style="{background:r.bg}">
              <span class="lc-ic" :style="{background:r.iconBg, color:r.iconFg}"><span class="icon" style="font-size:19px">{{ r.icon }}</span></span>
              <div class="lc-b" style="gap:4px">
                <div class="row6"><span class="no">{{ r.no }}</span><span style="font-size:12px;font-weight:700" :style="{color:r.iconFg}">{{ r.typeLabel }}</span><span v-if="r.siteName" class="site" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span><span style="margin-left:auto;font-size:13px;color:var(--ink2)">{{ r.time }}</span></div>
                <div style="font-size:15px;line-height:1.5">{{ r.text }}</div>
                <div v-if="r.prev" style="font-size:13px;color:var(--ink3);text-decoration:line-through">前：{{ r.prev }}</div>
                <div class="row6" style="font-size:12px;color:var(--ink2);flex-wrap:wrap"><span>{{ r.meta }}</span><span v-if="r.call" class="src-link" @click.stop="openSheet({type:'call', id:r.call})">{{ r.callLab }}<span class="icon" style="font-size:16px">chevron_right</span></span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div v-if="!logGroups.length" class="empty">該当するログはありません</div>
    </template>

    <!-- ===== タスク ===== -->
    <template v-if="s.tab==='task'">
      <div style="padding:2px 16px 10px">
        <div class="seg" style="grid-template-columns:repeat(4,1fr)">
          <div v-for="o in taskWhos" :key="o.key" class="press" style="gap:6px" :style="segSty(o.on)" @click="setTaskWho(o.key)"><span class="d7" :style="{background:o.dot}"></span>{{ o.label }}</div>
        </div>
      </div>
      <div v-if="s.taskWho==='ai'" class="row-card press" style="min-height:52px;margin:0 16px 10px;padding:0 12px 0 14px" @click="openSheet({type:'voice'})">
        <span class="icon" style="font-size:20px;color:var(--ink2)">mic</span><span style="flex:1;font-size:15px;font-weight:600">音声指示</span>
        <span v-if="pending" class="cnt" style="background:var(--red);color:#fff">未処理 {{ pending }}</span>
        <span v-if="checkN" class="cnt" style="background:var(--warnbg);color:var(--warnink)">要確認 {{ checkN }}</span>
        <span class="icon" style="font-size:20px;color:var(--ink3)">chevron_right</span>
      </div>
      <div class="card ts">
        <div style="display:flex;gap:24px">
          <div class="ts-n"><span>残り</span><b>{{ ts.remain }}<i>件</i></b></div>
          <div class="ts-n"><span>今日が期限</span><b style="color:var(--red)">{{ ts.today }}<i>件</i></b></div>
          <div class="ts-n"><span>今日の完了</span><b>{{ ts.todayDone }}<i>件</i></b></div>
        </div>
        <div v-if="ts.showSplit" class="ts-split">
          <div class="row8"><span class="ts-dd"><span class="d7" :style="{background:ts.dot}"></span></span><span style="flex:1;color:var(--ink2)">{{ ts.mineLabel }}</span><b style="font-size:15px">{{ ts.mine }}件</b></div>
          <div class="row8"><span class="ts-dd"><span class="d7" style="background:var(--pk)"></span><span class="d7" style="background:var(--pn)"></span></span><span style="flex:1;color:var(--ink2)">どちらでも（手が空いた方がやる）</span><b style="font-size:15px">{{ ts.shared }}件</b></div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          <span v-for="x in ts.sites" :key="x.siteName" class="ts-site" :style="{background:x.siteBg,color:x.siteFg}">{{ x.siteName }}<b>{{ x.n }}</b></span>
        </div>
      </div>
      <div v-for="sec in taskSecs" :key="sec.key">
        <div class="sec-h"><span style="font-size:15px;font-weight:700" :style="{color:sec.color}">{{ sec.label }}</span><span style="font-size:13px;font-weight:600;color:var(--ink2)">{{ sec.total }}件</span></div>
        <div class="card" style="margin:0 16px;overflow:hidden">
          <div v-for="t in sec.items" :key="t.id" class="task" :style="{borderTop:t.bt}">
            <span class="t-no" :style="{border:t.ring, background:t.circBg, color:t.noFg}">{{ t.no }}</span>
            <div class="t-b">
              <div style="font-size:15px;line-height:1.4" :style="{textDecoration:t.deco, color:t.fg}"><b v-if="t.party" style="font-weight:700">{{ t.party }}：</b>{{ t.title }}</div>
              <div class="row8" style="flex-wrap:wrap;font-size:12px">
                <span v-if="t.siteName" class="site" :style="{background:t.siteBg,color:t.siteFg}">{{ t.siteName }}</span>
                <span v-if="t.tagLabel" class="site tag"><span v-for="(dd,i) in t.tagDots" :key="i" class="d6" :style="{background:dd}"></span>{{ t.tagLabel }}</span>
                <span v-if="t.when" style="font-weight:600" :style="{color:t.whenFg}">{{ t.when }}</span>
                <span v-if="t.dur" style="display:flex;align-items:center;gap:2px;color:var(--ink2)"><span class="icon" style="font-size:14px">schedule</span>{{ t.dur }}</span>
                <span v-if="t.isNew" class="new">新</span>
              </div>
            </div>
          </div>
          <div v-if="sec.hasMore" class="more press" @click="sec.onMore">{{ sec.moreLabel }}<span class="icon" style="font-size:18px">{{ sec.moreIcon }}</span></div>
          <div v-if="sec.sampleEnd" class="sample-end">サンプルデータはここまで</div>
        </div>
      </div>
      <div class="row-card press" style="margin:18px 16px 0;min-height:48px;padding:0 14px" @click="openSheet({type:'done'})">
        <span class="icon" style="font-size:20px;color:var(--ink2)">task_alt</span><span style="flex:1;font-size:15px;font-weight:600">終わったタスクを見る</span><span class="icon" style="font-size:20px;color:var(--ink3)">chevron_right</span>
      </div>
    </template>
  </div>

  <!-- ===== 下タブ ===== -->
  <nav class="tabbar">
    <div v-for="t in tabs" :key="t.key" class="tab" :style="{color:t.fg}" @click="goTab(t.key)">
      <span class="icon" :class="{fill:t.on}" style="font-size:26px">{{ t.icon }}</span><span style="font-size:11px;font-weight:600">{{ t.label }}</span>
      <span v-if="t.badge" class="tab-badge">{{ t.badge }}</span>
    </div>
  </nav>

  <!-- ===== 通知 ===== -->
  <div v-if="s.toast" class="toast press" :style="{transform:'translateY('+(s.toastIn?0:-160)+'px)', opacity:s.toastIn?1:0}" @click="toastTap">
    <span class="toast-ic" :style="{background:tst.iconBg, color:tst.iconFg}"><span class="icon fill" style="font-size:22px">{{ tst.icon }}</span></span>
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
      <div class="row6"><span style="font-size:12px;font-weight:700" :style="{color:tst.iconFg}">{{ tst.lab }}</span><span v-if="tst.siteName" class="site h18" :style="{background:tst.siteBg,color:tst.siteFg}">{{ tst.siteName }}</span><span style="margin-left:auto;font-size:11px;color:var(--ink3)">いま</span></div>
      <div style="font-size:15px;font-weight:600;line-height:1.4">{{ tst.text }}</div>
      <div style="font-size:12px;color:var(--ink2)">{{ tst.sub }}</div>
    </div>
    <span class="toast-x" @click.stop="hideToast"><span class="icon" style="font-size:20px">close</span></span>
  </div>

  <!-- ===== シート ===== -->
  <div v-if="s.sheet" class="sheet-wrap">
    <div class="sheet-bd" @click="closeSheet"></div>
    <div class="sheet" :style="{transform:'translateY('+s.dragY+'px)', transition:s.dragging?'none':'transform .25s cubic-bezier(0.22,1,0.36,1)'}">
      <div class="sheet-grab" @pointerdown="shDown" @pointermove="shMove" @pointerup="shUp" @pointercancel="shUp">
        <div style="display:flex;justify-content:center;padding-top:6px"><span class="handle"></span></div>
        <div class="sheet-h">
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:19px;font-weight:700">{{ sh.title }}</span><span v-if="sh.sub" style="font-size:13px;color:var(--ink2)">{{ sh.sub }}</span></div>
          <div v-if="sh.type==='changes'" data-nodrag="1" class="primary press" @click="markAllSeen">全部見た</div>
          <div data-nodrag="1" class="close press" @click="closeSheet"><span><span class="icon" style="font-size:20px">close</span></span></div>
        </div>
      </div>
      <div class="sheet-body">

        <template v-if="sh.type==='changes'">
          <div v-for="sec in chgSecs" :key="sec.label">
            <div class="sh-sec">{{ sec.label }}　{{ sec.n }}</div>
            <div class="card" style="margin:0 16px;overflow:hidden">
              <div v-for="r in sec.rows" :key="r.id" class="chg press" :style="{borderTop:r.bt}" @click="r.onClick">
                <div style="flex:none;width:44px;display:flex;flex-direction:column"><span style="font-size:14px;font-weight:700">{{ r.date }}</span><span style="font-size:12px;color:var(--ink2)">{{ r.t }}</span></div>
                <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
                  <div class="row6" style="flex-wrap:wrap"><span style="font-size:15px;font-weight:600" :style="{textDecoration:r.deco}">{{ r.title }}</span><span v-if="r.siteName" class="site" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span></div>
                  <div v-if="r.chgF" style="font-size:14px">{{ r.chgLab }}<s style="color:var(--ink3)">{{ r.chgF }}</s> → <b>{{ r.chgT }}</b></div>
                  <div style="display:flex;align-items:center;gap:4px;font-size:12px;color:var(--ink2)"><span class="icon" style="font-size:14px">info</span>{{ r.why }}</div>
                </div>
                <span class="unseen"></span>
              </div>
            </div>
          </div>
        </template>

        <div v-if="sh.type==='event'" class="sh-pad">
          <div class="row8" style="flex-wrap:wrap">
            <span style="display:flex;align-items:center;gap:5px;font-size:13px;font-weight:600"><span class="d8" :style="{background:ev.dot}"></span>{{ ev.whoName }}</span>
            <span v-if="ev.siteName" class="site h22" :style="{background:ev.siteBg,color:ev.siteFg}">{{ ev.siteName }}</span>
            <span class="status">{{ ev.status }}</span>
          </div>
          <div v-if="ev.unassigned" class="warn-box">誰が行く？　担当がまだ決まっていません</div>
          <div v-if="ev.note" class="card" style="padding:12px;border-radius:12px;display:flex;flex-direction:column;gap:4px">
            <span style="font-size:12px;font-weight:700" :style="{color:ev.noteColor}">{{ ev.noteLabel }}</span>
            <span v-if="ev.chgF" style="font-size:15px">{{ ev.chgLab }}<s style="color:var(--ink3)">{{ ev.chgF }}</s> → <b>{{ ev.chgT }}</b></span>
            <span style="font-size:13px;color:var(--ink2)">{{ ev.note }}</span>
          </div>
          <div class="card" style="overflow:hidden">
            <div v-for="r in ev.rows" :key="r.k" class="kv" :style="{borderTop:r.bt}"><span class="kv-k">{{ r.k }}</span><span class="kv-v">{{ r.v }}</span></div>
            <div v-if="ev.decText" class="kv press" style="border-top:0.5px solid var(--line);cursor:pointer" @click="ev.onDec"><span class="kv-k">関連する決定</span><span class="kv-v" style="color:var(--link)">{{ ev.decText }}</span><span class="icon" style="font-size:20px;color:var(--ink3)">chevron_right</span></div>
          </div>
        </div>

        <div v-if="sh.type==='call'" class="sh-pad">
          <div style="display:flex;align-items:center;gap:10px">
            <span class="toast-ic" :style="{background:cl.iconBg, color:cl.iconFg}"><span class="icon fill" style="font-size:22px">{{ cl.icon }}</span></span>
            <div style="display:flex;flex-direction:column"><span style="font-size:17px;font-weight:700">{{ cl.who }}</span><span style="font-size:13px;color:var(--ink2)">{{ cl.when }}　{{ cl.dur }}<template v-if="cl.est">　相手は推定</template></span></div>
          </div>
          <div class="sh-lab" style="padding-top:6px">ここから決まったこと</div>
          <div v-if="!cl.results.length" class="card" style="padding:16px;font-size:14px;color:var(--ink2);text-align:center;box-shadow:none">まだありません</div>
          <div v-else class="card" style="overflow:hidden">
            <div v-for="r in cl.results" :key="r.key" class="cres press" :style="{borderTop:r.bt}" @click="r.onClick">
              <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
                <div class="row6"><span style="font-size:12px;font-weight:700" :style="{color:r.labFg}">{{ r.lab }}</span><span v-if="r.siteName" class="site" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span></div>
                <span style="font-size:15px;line-height:1.45">{{ r.text }}</span>
                <span v-if="r.sub" style="font-size:12px;color:var(--ink2)">{{ r.sub }}</span>
              </div>
              <span class="icon" style="font-size:20px;color:var(--ink3)">chevron_right</span>
            </div>
          </div>
          <div class="sh-lab" style="padding-top:10px">用件</div>
          <div class="card" style="padding:12px 14px;font-size:15px;line-height:1.5">{{ cl.text }}</div>
          <template v-if="cl.pts.length">
            <div class="sh-lab" style="padding-top:6px">話した内容</div>
            <div class="card" style="overflow:hidden">
              <div v-for="x in cl.pts" :key="x.p" class="pt" :style="{borderTop:x.bt}"><span class="pt-d"></span><span style="font-size:15px;line-height:1.5">{{ x.p }}</span></div>
            </div>
          </template>
        </div>

        <template v-if="sh.type==='voice'">
          <div style="padding:4px 16px 10px">
            <div class="seg" style="grid-template-columns:repeat(4,1fr)">
              <div v-for="o in voiceTabs" :key="o.key" class="press" style="font-size:13px" :style="segSty(o.on)" @click="s.vf=o.key">{{ o.label }}</div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;padding:0 16px">
            <div v-if="s.rec" class="v-rec"><span class="d8" style="background:var(--red)"></span>録音中 {{ recTime }}<span style="margin-left:auto;font-size:12px;font-weight:500">停止すると一覧に入ります</span></div>
            <div v-for="v in voiceRows" :key="v.id" class="card v-card">
              <div class="row8"><span class="cnt" :style="{background:v.stBg, color:v.stFg}">{{ v.st }}</span><span style="margin-left:auto;font-size:13px;color:var(--ink2)">{{ v.time }}　{{ v.dur }}</span></div>
              <div style="font-size:15px;line-height:1.5">「{{ v.text }}」</div>
              <div style="display:flex;gap:5px;font-size:12px;color:var(--ink2);line-height:1.45"><span class="icon" style="font-size:15px;flex:none">visibility</span><span>{{ v.ctx }}</span></div>
              <div v-if="v.res" class="v-res" :style="{background:v.stBg, color:v.stFg}"><span class="icon" style="font-size:16px;flex:none">{{ v.resIcon }}</span>{{ v.res }}</div>
            </div>
          </div>
        </template>

        <template v-if="sh.type==='done'">
          <div v-for="g in doneGroups" :key="g.label">
            <div class="sh-sec">{{ g.label }}　{{ g.n }}件</div>
            <div class="card" style="margin:0 16px;overflow:hidden">
              <div v-for="t in g.items" :key="t.key" class="task" style="min-height:52px" :style="{borderTop:t.bt}">
                <span class="done-c"><span class="icon" style="font-size:16px;font-variation-settings:'wght' 700">check</span></span>
                <div class="t-b">
                  <div style="font-size:15px;line-height:1.4;color:var(--ink2)">{{ t.title }}</div>
                  <div class="row8" style="flex-wrap:wrap;font-size:12px;color:var(--ink2)"><span v-if="t.siteName" class="site" :style="{background:t.siteBg,color:t.siteFg}">{{ t.siteName }}</span><span>{{ t.by }}・{{ t.time }}</span></div>
                </div>
              </div>
            </div>
          </div>
        </template>

        <div v-if="sh.type==='filter'" class="sh-pad" style="gap:10px">
          <span class="sh-lab" style="padding:0">人・会社</span>
          <div class="fchips"><div v-for="ch in craftChips" :key="ch.label" class="fchip press" :style="{background:ch.bg, color:ch.fg, boxShadow:ch.ring}" @click="ch.onClick">{{ ch.label }}</div></div>
          <span class="sh-lab" style="padding:0;margin-top:8px">現場</span>
          <div class="fchips"><div v-for="ch in siteChips" :key="ch.label" class="fchip press" :style="{background:ch.bg, color:ch.fg, boxShadow:ch.ring}" @click="ch.onClick">{{ ch.label }}</div></div>
        </div>

      </div>
    </div>
  </div>
</div>`;

export function mountGenbaCal(el) {
  const App = {
    template: TEMPLATE,
    setup() {
      const s = reactive({
        loaded: false, today: "", tab: "cal", mode: "day", cur: "", on: { k: true, n: true, s: true }, craft: null, ssite: null,
        rec: false, recSec: 0, recCtx: [], sheet: null, seen: {}, logType: "all", logSite: null, logWho: null, taskWho: "k",
        exp: {}, grpExp: {}, vf: "all", hl: null, now: new Date(), toast: null, toastIn: false, dragY: 0, dragging: false,
        events: [], logs: [], tasks: [], hidden: {}, done: {}, voices: [], todayDone: 0,
        logSeenIds: {}, taskSeenIds: {}, since: null,
      });
      const bodyRef = ref(null);

      const unseen = (e, k) => !!e[k] && !s.seen[e.id];
      const segSty = (on) => { const x = on ? segOn : segOff; return { background: x.bg, boxShadow: x.sh, color: x.fg }; };
      const siteSty = (k) => { const x = sl(k); return { background: x.siteBg, color: x.siteFg }; };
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
      function goToday() { s.cur = s.today; }
      function setTaskWho(k) { s.taskWho = k; scrollTop(); }

      // ---------- カレンダー: 日 ----------
      const dayEv = computed(() => s.events.filter((e) => e.date === s.cur));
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

      const topRows = computed(() => {
        const ord = { u: 0, c: 1, s: 2 };
        const top = dayEv.value.filter((e) => e.kind !== "arr" && (e.who === "u" || e.who === "c" || (e.who === "s" && sOk(e))))
          .sort((a, b) => (ord[a.who] - ord[b.who]) || ((a.m ?? -1) - (b.m ?? -1)));
        const cnt = {}; top.forEach((e) => { if (e.site) cnt[e.site] = (cnt[e.site] || 0) + 1; });
        const rows = [], done = {};
        top.forEach((e) => {
          const gk = s.cur + e.site;
          if (e.site && cnt[e.site] >= 3 && !s.grpExp[gk]) {
            if (done[e.site]) return; done[e.site] = 1;
            rows.push({ key: "g" + e.site, isGroup: true, ...sl(e.site), count: cnt[e.site], onClick: () => { s.grpExp[gk] = true; } });
          } else {
            const v = vm(e);
            rows.push({ ...v, key: e.id, rowBg: e.who === "u" ? "var(--warnbg)" : "transparent", rowRing: e.who === "u" ? "inset 0 0 0 1.5px var(--warnline)" : "none", fg: e.who === "u" ? "var(--warnink)" : v.fg });
          }
        });
        rows.forEach((r, i) => { r.bt = i ? "0.5px solid var(--line)" : "none"; });
        return rows;
      });
      const arrivals = computed(() => dayEv.value.filter((e) => e.kind === "arr"));

      const timeline = computed(() => {
        const colKeys = ["k", "n"].filter((k) => s.on[k]);
        const two = colKeys.length === 2;
        const geo = (k) => { const i = colKeys.indexOf(k); return two ? { left: i === 0 ? "44px" : "calc(44px + (100% - 50px) / 2 + 6px)", width: "calc((100% - 50px) / 2)" } : { left: "44px", width: "calc(100% - 44px)" }; };
        const fm = (m) => Math.floor(m / 60) + ":" + pad(m % 60);
        const pk = (e) => e.place || e.site || e.title;
        const endOf = (e) => e.end ?? (e.m + 60);
        const tm = {}; colKeys.forEach((k) => { tm[k] = dayEv.value.filter((e) => e.who === k && e.m != null); });
        let segs = []; colKeys.forEach((k) => tm[k].forEach((e) => segs.push({ e, who: k, a: e.m, b: endOf(e) })));
        const merged = [];
        if (two) {
          tm.k.forEach((K) => { if (K.del) return; tm.n.forEach((N) => { if (N.del || pk(K) !== pk(N)) return; const a = Math.max(K.m, N.m), b = Math.min(endOf(K), endOf(N)); if (b > a) merged.push({ K, N, a, b }); }); });
          merged.forEach((M) => { const out = []; segs.forEach((sg) => { if ((sg.e === M.K || sg.e === M.N) && sg.a < M.b && sg.b > M.a) { if (sg.a < M.a) out.push({ ...sg, b: M.a, joinB: 1, M }); if (sg.b > M.b) out.push({ ...sg, a: M.b, joinT: 1, M }); } else out.push(sg); }); segs = out; });
        }
        const pieces = [], fillets = [];
        const midL = "calc(44px + (100% - 50px) / 2)", midR = "calc(44px + (100% - 50px) / 2 + 6px - " + FR + "px)";
        merged.forEach((M) => { M.c = { tl: 12, tr: 12, bl: 12, br: 12 }; });
        segs.forEach((sg) => {
          if (!sg.M) return; const M = sg.M, i = colKeys.indexOf(sg.who);
          if (sg.joinB) { const y = (M.a - ST) / 60 * HH; if (i === 0) { M.c.tl = 0; fillets.push({ left: midL, top: y - FR, at: "100% 0" }); } else { M.c.tr = 0; fillets.push({ left: midR, top: y - FR, at: "0 0" }); } }
          if (sg.joinT) { const y = (M.b - ST) / 60 * HH; if (i === 0) { M.c.bl = 0; fillets.push({ left: midL, top: y, at: "100% 100%" }); } else { M.c.br = 0; fillets.push({ left: midR, top: y, at: "0 100%" }); } }
        });
        segs.forEach((sg, idx) => {
          const v = vm(sg.e, geo(sg.who)); const first = sg.a === sg.e.m; const len = sg.b - sg.a; const full = len >= 50;
          if (sg.M) Object.assign(v, { bg: FILL, border: "none", sh: "none" });
          else if (v.sh !== "none") v.sh = "0 1px 2px rgba(15,23,42,.06), 0 3px 10px rgba(15,23,42,.06)";
          pieces.push({ ...v, key: sg.e.id + "-" + idx, isMerged: false, full, showNew: first && v.showNew, showChg: full && v.showChg,
            top: (sg.a - ST) / 60 * HH + (sg.joinT ? 0 : 1), h: Math.max(len / 60 * HH - (sg.joinT ? 0 : 1) - (sg.joinB ? 0 : 1), 22), pad: full ? "6px 8px" : "0 8px",
            radius: (sg.joinT ? "0 0" : "12px 12px") + " " + (sg.joinB ? "0 0" : "12px 12px"), sortA: sg.a });
        });
        merged.forEach((M) => {
          const site = M.K.site && M.K.site === M.N.site ? M.K.site : null; const len = M.b - M.a;
          pieces.push({ key: "m" + M.K.id + M.N.id, isMerged: true, radius: M.c.tl + "px " + M.c.tr + "px " + M.c.br + "px " + M.c.bl + "px", top: (M.a - ST) / 60 * HH, h: Math.max(len / 60 * HH, 26),
            pad: len >= 50 ? "8px 10px" : "0 10px", title: M.K.title === M.N.title ? M.K.title : M.K.title + "／" + M.N.title, ...sl(site), place: site ? "" : (M.K.place || ""), sortA: M.a, onClick: () => openEvent(M.K.id) });
        });
        const adMerged = [], adUsed = {};
        if (two) dayEv.value.filter((e) => e.who === "k" && e.m == null && !e.del && e.kind !== "arr").forEach((K) => {
          const N = dayEv.value.find((n) => n.who === "n" && n.m == null && !n.del && !adUsed[n.id] && pk(n) === pk(K));
          if (N) { adUsed[K.id] = adUsed[N.id] = 1; adMerged.push({ key: K.id + N.id, ...sl(K.site), title: K.title === N.title ? K.title : K.title + "／" + N.title, onClick: () => openEvent(K.id) }); }
        });
        pieces.sort((x, y) => x.sortA - y.sortA);
        const cols = colKeys.map((k) => ({ key: k, label: WHO[k].n, dot: WHO[k].c, allDay: dayEv.value.filter((e) => e.who === k && e.m == null && !adUsed[e.id] && e.kind !== "arr").map((e) => vm(e)) }));
        return { pieces, fillets, adMerged, cols };
      });
      const hours = []; for (let h = 8; h <= 20; h++) hours.push({ label: String(h), top: (h - 8) * HH, labTop: (h - 8) * HH - 7 });
      const nowM = computed(() => s.now.getHours() * 60 + s.now.getMinutes());

      const week = computed(() => {
        if (!s.cur) return [];
        const ws = addD(s.cur, -dowOf(s.cur)); const out = [];
        for (let i = 0; i < 7; i++) {
          const date = addD(ws, i); const sel = date === s.cur, today = date === s.today;
          const whos = [...new Set(s.events.filter((e) => e.date === date && !e.del).map((e) => e.who))].filter((w) => w !== "u");
          out.push({ date, n: pd(date).getDate(), dow: DOW[i], dowFg: today ? "var(--red)" : "var(--ink3)", fw: sel || today ? 700 : 500,
            numBg: sel ? (today ? "var(--red)" : "var(--ink)") : "transparent", numFg: sel ? (today ? "#fff" : "var(--bg)") : (today ? "var(--red)" : "var(--ink)"),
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
          const base = { no: ++no, id: r.id, time: r.time, iconBg: cmix(t.c, 14, "card"), iconFg: cmix(t.c, 85, "ink"), icon: t.i, typeLabel: t.l, bg: s.hl === r.id ? "var(--hl)" : "var(--card)" };
          if (isConv(r)) g.rows.push({ ...base, isCall: true, who: r.a + " ⇄ " + r.b, est: !!r.est, dur: r.type === "line" ? "LINE" : r.mins + "分", text: r.text,
            resList: (r.res || []).map((x) => ({ ...sl(x.site), lab: x.lab, labFg: resFg(x.lab), text: x.text })), onClick: () => openSheet({ type: "call", id: r.id }) });
          else g.rows.push({ ...base, ...sl(r.site), text: r.text, prev: r.prev || "", meta: r.line ? r.line : r.who + "・" + r.src, call: r.call || "", callLab: r.call && r.call[0] === "n" ? "元のLINE" : "元の通話" });
        });
        return groups;
      });
      const logTypes = computed(() => [["all", "全部"], ["call", "連絡"], ["dec", "決定だけ"]].map(([k, l]) => ({ key: k, label: l, on: s.logType === k })));
      const chip = (on, label, fn) => ({ label, bg: on ? "var(--ink)" : "var(--card)", fg: on ? "var(--bg)" : "var(--ink)", ring: on ? "none" : "inset 0 0 0 1px var(--line)", onClick: fn });
      const logChips = computed(() => [
        ...["小西", "名取", "AI"].map((p) => chip(s.logWho === p, p, () => { s.logWho = s.logWho === p ? null : p; })),
        ...["GZ", "KD", "IC", "IR", "EB", "MT", "SM"].map((k) => chip(s.logSite === k, SITES[k].n, () => { s.logSite = s.logSite === k ? null : k; })),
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
            if (k === "over") { when = md(t.since) + "〜　" + daysBetween(t.since, s.today) + "日前から"; whenFg = "var(--red)"; }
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
        ...Object.keys(SITES).map((k) => chip(s.ssite === k, SITES[k].n, () => { s.ssite = s.ssite === k ? null : k; s.on.s = true; }))]);

      // シートを下にドラッグして閉じる (つまみ + 見出しの部分だけ。中身のスクロールでは閉じない)
      let dy0 = 0;
      function shDown(e) { if (e.target.closest && e.target.closest("[data-nodrag]")) return; s.dragging = true; dy0 = e.clientY; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }
      function shMove(e) { if (!s.dragging) return; s.dragY = Math.max(0, e.clientY - dy0); }
      function shUp() { if (!s.dragging) return; s.dragging = false; if (s.dragY > 100) closeSheet(); else s.dragY = 0; }

      // 日表示の左右スワイプで前後の日へ
      let sx = null, sy = null;
      function swDown(e) { sx = e.clientX; sy = e.clientY; }
      function swUp(e) { if (sx == null) return; const dx = e.clientX - sx, dy2 = e.clientY - sy; sx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy2) * 1.5) s.cur = addD(s.cur, dx < 0 ? 1 : -1); }
      function swCancel() { sx = null; }

      // ---------- 見出し・タブ ----------
      const isCalDay = computed(() => s.tab === "cal" && s.mode === "day");
      const title = computed(() => {
        if (s.tab === "log") return "現場ログ"; if (s.tab === "task") return "タスク"; if (!s.cur) return "";
        const c = pd(s.cur);
        if (s.mode === "month") return c.getFullYear() + "年" + (c.getMonth() + 1) + "月";
        return s.cur === s.today ? "今日" : (c.getMonth() + 1) + "月" + c.getDate() + "日";
      });
      const titleSub = computed(() => isCalDay.value && s.cur !== s.today ? DOW[dowOf(s.cur)] : "");
      const showTodayBtn = computed(() => isCalDay.value && s.cur !== s.today);
      const logBadge = computed(() => newLogs.value.filter((r) => !s.logSeenIds[r.id]).length);
      const taskBadge = computed(() => newTasks.value.filter((t) => !s.taskSeenIds[t.id]).length + pending.value);
      const tabs = computed(() => [["cal", "カレンダー", "calendar_month", chgN.value], ["log", "現場ログ", "receipt_long", logBadge.value], ["task", "タスク", "checklist", taskBadge.value]]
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
          if (r.voicesAll) s.voices = [...s.voices.filter((v) => v.local), ...r.voicesAll];
          if (r.toast) showToast(r.toast);
        } catch (e) { console.warn("[genba-cal] poll", e); }
      }

      let t1 = null, t2 = null, t3 = null;
      onMounted(async () => {
        const d = await loadInitial();
        Object.assign(s, { events: d.events, logs: d.logs, tasks: d.tasks, hidden: d.hidden, done: d.done, voices: d.voices, todayDone: d.todayDone, today: d.today, cur: d.today, since: new Date().toISOString(), loaded: true });
        t1 = setInterval(() => { s.now = new Date(); }, 1000);
        t3 = setTimeout(poll, 5000);
        t2 = setInterval(poll, 30000);
      });
      onBeforeUnmount(() => { clearInterval(t1); clearInterval(t2); clearTimeout(t3); clearInterval(recTimer); });

      return {
        s, bodyRef, DOW, FILL, segSty, siteSty,
        title, titleSub, showTodayBtn, goToday, toggleRec, recTime, pending, checkN,
        pills, chg, chgN, week, topRows, arrivals, hours, cells, setCur,
        cols: computed(() => timeline.value.cols), pieces: computed(() => timeline.value.pieces), fillets: computed(() => timeline.value.fillets), adMerged: computed(() => timeline.value.adMerged),
        gridH: 12 * HH + 10, showNow: computed(() => s.cur === s.today && nowM.value >= ST && nowM.value <= 1200 && timeline.value.cols.length > 0),
        nowTop: computed(() => (nowM.value - ST) / 60 * HH), clock: computed(() => fmt(s.now)),
        swDown, swUp, swCancel,
        logTypes, logChips, logGroups,
        taskWhos, setTaskWho, ts: computed(() => taskView.value.ts), taskSecs: computed(() => taskView.value.secs), doneGroups,
        voiceRows, voiceTabs, tabs, goTab, openSheet, closeSheet, markAllSeen,
        sh, ev, cl, chgSecs, craftChips, siteChips, shDown, shMove, shUp,
        tst, hideToast, toastTap,
      };
    },
  };
  createApp(App).mount(el);
}
