// 画像 (写真・図面・資料)
import { useStore } from "../store.js";

export default {
  name: "ImageTab",
  setup: () => useStore(),
  template: /* html */ `
<!-- ===== 画像 ===== -->
<template v-if="s.tab==='img'">
  <div style="padding:2px 16px 8px">
    <div class="seg" style="grid-template-columns:repeat(4,1fr)">
      <div v-for="o in imgKinds" :key="o.key" class="press" :style="segSty(o.on)" @click="s.imgKind=o.key">{{ o.label }}</div>
    </div>
  </div>
  <div class="chips">
    <div v-for="ch in imgChips" :key="ch.label" class="chip" :style="{background:ch.bg, color:ch.fg, boxShadow:ch.ring}" @click="ch.onClick">{{ ch.label }}</div>
  </div>
  <div class="lg-swipe" @pointerdown="imDown" @pointerup="imUp" @pointercancel="imCancel"><div :key="s.imgKind" :class="anim.img">
  <div v-for="g in imgGroups" :key="g.date">
    <div class="log-date">{{ g.label }}</div>
    <div class="igrid">
      <div v-for="f in g.items" :key="f.id" class="icell press" @click="openViewer(imgFlat, f.idx)">
        <img v-if="f.isImage" :src="f.src" loading="lazy" decoding="async" draggable="false" :class="{doc: f.kind!=='写真'}" @load="$event.target.classList.add('ld')">
        <span v-else class="idoc"><span class="icon" style="font-size:30px">{{ f.isVideo ? 'movie' : 'description' }}</span></span>
        <span v-if="f.kind!=='写真' || !f.isImage" class="iname">{{ f.name }}</span>
      </div>
    </div>
  </div>
  <div v-if="s.filesLoading" class="igrid" style="padding-top:8px"><span v-for="i in 12" :key="i" class="icell sk"></span></div>
  <div v-else-if="!imgGroups.length" class="empty">該当するものはありません</div>
  </div></div>
</template>
`,
};
