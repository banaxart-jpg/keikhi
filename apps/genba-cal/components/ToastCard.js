// 通知 (AI の処理結果)
import { useStore } from "../store.js";

export default {
  name: "ToastCard",
  setup: () => useStore(),
  template: /* html */ `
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
`,
};
