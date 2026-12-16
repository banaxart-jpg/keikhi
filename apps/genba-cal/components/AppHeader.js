// 見出し (タイトル・マイク)
import { useStore } from "../store.js";

export default {
  name: "AppHeader",
  setup: () => useStore(),
  template: /* html */ `
<header class="hd">
  <div class="hd-t"><span class="ttl">{{ title }}</span></div>
  <div v-if="s.rec" class="rec-pill press" @click="toggleRec"><span class="rec-dot" :style="{opacity: s.recSec % 2 ? 0.4 : 1}"></span>{{ recTime }}<span class="icon fill" style="font-size:20px">stop</span></div>
  <div v-else class="mic press" @click="toggleRec"><span class="icon" style="font-size:24px">mic</span><span v-if="pending" class="mic-badge">{{ pending }}</span></div>
</header>
`,
};
