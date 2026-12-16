// カレンダー (日・月)
import { useStore } from "../store.js";

export default {
  name: "CalendarTab",
  setup: () => useStore(),
  template: /* html */ `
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

  <template v-if="s.mode==='day'">
    <div class="week" @pointerdown="wkDown" @pointerup="wkUp" @pointercancel="wkCancel">
      <div :key="week[0] && week[0].date" class="wk-row" :class="anim.week">
        <span v-if="selSty" class="wk-sel" :style="selSty"><i :style="{background: s.cur===s.today ? 'var(--red)' : 'var(--ink)'}"></i></span>
        <div v-for="w in week" :key="w.date" class="wk" @click="setCur(w.date)">
          <span style="font-size:11px" :style="{color:w.dowFg}">{{ w.dow }}</span>
          <span class="wk-n" :style="{fontWeight:w.fw, background:w.numBg, color:w.numFg}">{{ w.n }}</span>
          <span class="wk-dots"><span v-for="(dc,i) in w.dots" :key="i" :style="{background:dc}"></span></span>
        </div>
      </div>
    </div>

    <div class="car" ref="carRef" @pointerdown="cDown" @pointermove="cMove" @pointerup="cUp" @pointercancel="cUp" @click.capture="cClick">
      <div class="car-track" :style="{transform:'translateX('+carX+'px)', transition: car.anim ? 'transform .3s cubic-bezier(0.22,1,0.36,1)' : 'none'}">
        <div v-for="(d,di) in days" :key="d.date" class="pnl" :class="{side: di!==1}" :data-date="d.date" :style="{width: car.w+'px', marginRight: GAP+'px'}">
          <div v-if="di!==1" class="pnl-date">{{ d.label }}</div>
          <div v-if="d.list.length" class="card dl">
            <div v-for="r in d.list" :key="r.key" class="dl-r press" :style="{borderTop:r.bt, background:r.rowBg, boxShadow:r.rowRing, color:r.fg}" @click="r.onClick">
              <span class="dl-dots"><span v-for="(c,i) in r.dots" :key="i" class="d8" :style="{background:c}"></span></span>
              <span class="dl-time"><b>{{ r.time }}</b><i v-if="r.timeSub">{{ r.timeSub }}</i></span>
              <span class="dl-mid">
                <span class="tr-title" :style="{textDecoration:r.deco}"><span v-if="r.arr" class="icon" style="font-size:16px;flex:none">inventory_2</span><span class="ell">{{ r.title }}</span><span v-if="r.tent" class="tent" style="color:var(--ink2)">仮</span><span v-if="r.showNew" class="new">新</span></span>
                <span v-if="r.showChg" style="font-size:11px;color:var(--ink3)">{{ r.chgLab }}<s>{{ r.chgF }}</s> → {{ r.chgT }}</span>
              </span>
              <span v-if="r.siteName" class="site" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span>
              <span v-if="r.unassigned" class="who-q">誰が行く？</span>
            </div>
          </div>
          <div v-else class="empty">予定はありません</div>
        </div>
      </div>
    </div>
  </template>

  <template v-else>
    <div class="card month" @pointerdown="mDown" @pointerup="mUp" @pointercancel="mCancel">
      <div class="m-dow"><span v-for="d in DOW" :key="d">{{ d }}</span></div>
      <div :key="title" class="m-grid" :class="anim.month" :style="{gridTemplateRows:'repeat('+(cells.length/7)+', minmax(60px, 1fr))'}">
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
`,
};
