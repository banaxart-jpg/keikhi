// 画像を大きく見る
import { useStore } from "../store.js";

export default {
  name: "PhotoViewer",
  setup: () => useStore(),
  template: /* html */ `
<!-- ===== 画像を大きく ===== -->
<div v-if="viewer" class="viewer" @pointerdown="vDown" @pointerup="vUp" @pointercancel="vCancel">
  <div class="v-top">
    <span class="v-x press" @click="viewer=null"><span class="icon" style="font-size:24px">close</span></span>
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">
      <span class="ell" style="font-size:14px;font-weight:600">{{ vCur.name }}</span>
      <span style="font-size:12px;opacity:.7">{{ vCur.siteN }}　{{ vCur.when }}　{{ vCur.by }}</span>
    </div>
    <span style="font-size:12px;opacity:.7">{{ viewer.i + 1 }} / {{ viewer.list.length }}</span>
  </div>
  <img v-if="vCur.isImage" :key="vCur.id" :src="vCur.src" draggable="false" class="v-img" :class="{doc: vCur.kind!=='写真'}">
  <video v-else-if="vCur.isVideo" :key="vCur.id" :src="vCur.src" class="v-img" controls playsinline></video>
  <div v-else :key="vCur.id" class="v-doc"><span class="icon" style="font-size:56px">description</span><span>{{ vCur.name }}</span><a class="v-open" :href="vCur.src" target="_blank" rel="noopener">開く</a></div>
</div>
`,
};
