// 現場カレンダー (/genba-cal/) — 見るだけのカレンダー兼ログ兼タスク。
// 見た目と動きは design_handoff_genba_calendar のプロトタイプ (現場カレンダー.dc.html) を Vue 3 で作り直したもの。
// ビルドなし (CDN の Vue 3)。画面は components/ の部品、状態とロジックは store.js、データの出入りは data.js。
// 書き換えは AI 側だけなので、予定・ログ・タスクを編集する UI は置かない。
import { createApp, onMounted, onBeforeUnmount } from "https://unpkg.com/vue@3.4.27/dist/vue.esm-browser.prod.js";
import { useStore } from "./store.js";
import AppHeader from "./components/AppHeader.js";
import CalendarTab from "./components/CalendarTab.js";
import LogTab from "./components/LogTab.js";
import TaskTab from "./components/TaskTab.js";
import ImageTab from "./components/ImageTab.js";
import TabBar from "./components/TabBar.js";
import PhotoViewer from "./components/PhotoViewer.js";
import ToastCard from "./components/ToastCard.js";
import SheetPanel from "./components/SheetPanel.js";

const App = {
  components: { AppHeader, CalendarTab, LogTab, TaskTab, ImageTab, TabBar, PhotoViewer, ToastCard, SheetPanel },
  setup() {
    const st = useStore();
    onMounted(() => st.start());
    onBeforeUnmount(() => st.stop());
    return st;
  },
  template: /* html */ `
<div class="app">
  <app-header></app-header>
  <div class="body" ref="bodyRef" :class="{fill: s.tab==='cal' && s.mode==='month'}">
    <calendar-tab></calendar-tab>
    <log-tab></log-tab>
    <task-tab></task-tab>
    <image-tab></image-tab>
  </div>
  <tab-bar></tab-bar>
  <photo-viewer></photo-viewer>
  <toast-card></toast-card>
  <sheet-panel></sheet-panel>
</div>
`,
};

export function mountGenbaCal(el) {
  createApp(App).mount(el);
}
