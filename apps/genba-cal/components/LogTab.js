// 現場ログ
import { useStore } from "../store.js";

export default {
  name: "LogTab",
  setup: () => useStore(),
  template: /* html */ `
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
  <div class="lg-swipe" @pointerdown="lgDown" @pointerup="lgUp" @pointercancel="lgCancel">
    <div :key="s.logType" :class="anim.log">
      <div v-for="g in logGroups" :key="g.date">
        <div class="log-date">{{ g.label }}</div>
        <div class="log-list">
          <div v-for="r in g.rows" :key="r.id" :data-log="r.id">
            <div v-if="r.isDivider" class="divider"><span></span>ここから新しい<span></span></div>
            <div v-else class="lg" :class="{press: r.tap}" :style="{background:r.bg}" @click="r.tap && r.tap()">
              <span class="no">{{ r.no }}</span>
              <div class="lg-b">
                <div class="lg-t">{{ r.title }}</div>
                <div v-if="r.prev" class="lg-prev">前：{{ r.prev }}</div>
                <div class="lg-m">
                  <span class="lg-k" :style="{color:r.fg}"><span class="icon fill" style="font-size:14px">{{ r.icon }}</span>{{ r.kind }}</span>
                  <span v-if="r.siteName" class="site h18" :style="{background:r.siteBg,color:r.siteFg}">{{ r.siteName }}</span>
                  <span class="ell" style="min-width:0">{{ r.meta }}</span>
                  <span v-if="r.est" class="est">推定</span>
                </div>
                <div v-if="r.resChips.length" class="lg-res"><span v-for="c in r.resChips" :key="c.lab" :style="{color:c.fg}">{{ c.lab }} {{ c.n }}</span></div>
                <div v-if="r.photos.length" class="thumbs">
                  <img v-for="(f,i) in r.photos.slice(0,4)" :key="f.id" :src="f.src" draggable="false" class="th" :class="{doc: f.kind!=='写真'}" @click.stop="openViewer(r.photos, i)">
                  <span v-if="r.photos.length>4" class="th-more" @click.stop="openViewer(r.photos, 4)">+{{ r.photos.length-4 }}</span>
                </div>
              </div>
              <span class="lg-time">{{ r.time }}</span>
            </div>
          </div>
        </div>
      </div>
      <div v-if="!logGroups.length" class="empty">該当するログはありません</div>
    </div>
  </div>
</template>
`,
};
