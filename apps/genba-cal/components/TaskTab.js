// タスク
import { useStore } from "../store.js";

export default {
  name: "TaskTab",
  setup: () => useStore(),
  template: /* html */ `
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
  <div class="ts2">
    <div><b>{{ ts.remain }}</b><span>残り</span></div>
    <div><b style="color:var(--red)">{{ ts.today }}</b><span>今日まで</span></div>
    <div><b>{{ ts.todayDone }}</b><span>今日やった</span></div>
  </div>
  <div v-for="sec in taskSecs" :key="sec.key">
    <div class="sec-h"><span style="font-size:15px;font-weight:700" :style="{color:sec.color}">{{ sec.label }}</span><span style="font-size:13px;font-weight:600;color:var(--ink2)">{{ sec.total }}</span></div>
    <div class="card" style="margin:0 16px;overflow:hidden">
      <div v-for="t in sec.items" :key="t.id" class="task2" :style="{borderTop:t.bt}">
        <span class="t-no" :style="{border:t.ring, background:t.circBg, color:t.noFg}">{{ t.no }}</span>
        <div class="t-b">
          <div class="t-t" :style="{textDecoration:t.deco, color:t.fg}"><b v-if="t.party" style="font-weight:700">{{ t.party }}：</b>{{ t.title }}</div>
          <div v-if="t.siteName || t.dur || t.isNew" class="row6" style="font-size:12px;color:var(--ink3)">
            <span v-if="t.siteName" class="site h18" :style="{background:t.siteBg,color:t.siteFg}">{{ t.siteName }}</span>
            <span v-if="t.dur">{{ t.dur }}</span>
            <span v-if="t.isNew" class="new sm">新</span>
          </div>
        </div>
        <span v-if="t.when" class="t-when" :style="{color:t.whenFg}">{{ t.when }}</span>
      </div>
      <div v-if="sec.hasMore" class="more press" @click="sec.onMore">{{ sec.moreLabel }}<span class="icon" style="font-size:18px">{{ sec.moreIcon }}</span></div>
      <div v-if="sec.sampleEnd" class="sample-end">サンプルデータはここまで</div>
    </div>
  </div>
  <div class="row-card press" style="margin:18px 16px 0;min-height:48px;padding:0 14px" @click="openSheet({type:'done'})">
    <span class="icon" style="font-size:20px;color:var(--ink2)">task_alt</span><span style="flex:1;font-size:15px;font-weight:600">終わったタスクを見る</span><span class="icon" style="font-size:20px;color:var(--ink3)">chevron_right</span>
  </div>
</template>
`,
};
