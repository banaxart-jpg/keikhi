// 下タブ
import { useStore } from "../store.js";

export default {
  name: "TabBar",
  setup: () => useStore(),
  template: /* html */ `
<!-- ===== 下タブ ===== -->
<nav class="tabbar">
  <div v-for="t in tabs" :key="t.key" class="tab" :style="{color:t.fg}" @click="goTab(t.key)">
    <span class="icon" :class="{fill:t.on}" style="font-size:26px">{{ t.icon }}</span><span style="font-size:11px;font-weight:600">{{ t.label }}</span>
    <span v-if="t.badge" class="tab-badge">{{ t.badge }}</span>
  </div>
</nav>
`,
};
