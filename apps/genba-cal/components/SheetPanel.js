// 下から出るシート (変更・予定・連絡・音声指示・終わったタスク・絞り込み)
import { useStore } from "../store.js";

export default {
  name: "SheetPanel",
  setup: () => useStore(),
  template: /* html */ `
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
`,
};
