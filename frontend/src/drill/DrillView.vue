<template>
  <section class="page drill-page">
    <header class="page-head">
      <div>
        <h2>拆分策略撤回核验演练</h2>
        <p class="page-desc">
          同一撤回单 {{ state.withdrawal.no }} 上两份制品：一份原图册在用，一份仅供替代入口。
          按剧本操作，观察在途访问、撤回领取与运行时块释放如何收尾。
        </p>
      </div>
      <div class="page-actions">
        <label class="fail-switch">
          <input type="checkbox" :checked="failResume" @change="toggleFail" data-testid="fail-resume-switch" />
          注入续发失败（原请求不能续办）
        </label>
        <button class="btn ghost" type="button" data-testid="drill-reset" @click="reset">复位演练</button>
      </div>
    </header>

    <ol class="drill-script">
      <li v-for="(step, idx) in scriptSteps" :key="idx" :class="{ done: step.done, current: !step.done && step.enabled }">
        <span class="step-no">{{ idx + 1 }}</span>
        <span class="step-text">{{ step.text }}</span>
      </li>
    </ol>

    <p v-if="message.text" class="drill-message" :class="message.ok ? 'msg-ok' : 'msg-fail'" data-testid="drill-message">
      {{ message.text }}
    </p>

    <div class="drill-grid">
      <article class="drill-card">
        <h3>① 现场侧 · 原标签（原图册）</h3>
        <p class="card-hint">现场人员已点开原图册的沿线剖面并进入等待。</p>
        <div class="btn-stack">
          <button class="btn" type="button" data-testid="orig-start" :disabled="!can.startOriginal" @click="doStart('原标签')">
            查看沿线剖面（发起请求）
          </button>
          <button class="btn" type="button" data-testid="orig-release-head" :disabled="!can.releaseOriginalHead" @click="doReleaseHead('原标签')">
            放行脚本响应（只暂停尾部）
          </button>
          <button class="btn primary" type="button" data-testid="orig-resume" :disabled="!can.resumeOriginal" @click="doResume('原标签')">
            恢复尾部并续发
          </button>
        </div>
        <RequestPanel :request="originalRequest" />
      </article>

      <article class="drill-card">
        <h3>② 回收经办 · 撤回单</h3>
        <p class="card-hint">另一窗口撤回已确认的拆分策略；撤回后的策略不能再领。</p>
        <dl class="state-dl">
          <dt>撤回单</dt><dd>{{ state.withdrawal.no }}</dd>
          <dt>拆分策略</dt><dd>{{ state.withdrawal.splitStrategy }}</dd>
          <dt>策略状态</dt><dd :class="state.withdrawal.strategyStatus === '已撤回' ? 'health-bad' : 'health-good'">{{ state.withdrawal.strategyStatus }}</dd>
          <dt>领取状态</dt><dd>{{ state.withdrawal.claimState }}</dd>
          <dt>领取人</dt><dd>{{ state.withdrawal.claimedBy ?? '—' }}</dd>
        </dl>
        <div class="btn-stack">
          <button class="btn" type="button" data-testid="claim-withdrawal" :disabled="!can.claimWithdrawal" @click="doClaimWithdrawal">
            经办人领取原撤回办理
          </button>
          <button class="btn" type="button" data-testid="withdraw-strategy" :disabled="!can.withdraw" @click="doWithdraw">
            另一窗口撤回策略
          </button>
        </div>
      </article>

      <article class="drill-card">
        <h3>③ 运行时块接班人 · 释放单</h3>
        <p class="card-hint">凭同一条撤回结果领取原块释放，提交时逐制品登记放行版本。</p>
        <div v-for="order in state.releaseOrders" :key="order.no" class="order-box" :data-testid="`order-${order.no}`">
          <header>
            <strong>{{ order.no }}</strong>
            <span class="order-state">{{ order.state }}</span>
          </header>
          <p class="card-hint">运行时块：{{ order.runtimeBlock }} ｜ 办理人：{{ order.handler || '—' }}</p>
          <ul class="line-list">
            <li v-for="line in order.lines" :key="line.artifactId">
              {{ line.artifactName }}
              <b :class="line.released ? 'health-good' : 'tag-muted'">
                {{ line.released ? `已放行 · ${line.version}` : '未放行' }}
              </b>
            </li>
          </ul>
          <div class="btn-stack">
            <button class="btn" type="button" :data-testid="`claim-${order.no}`" :disabled="!canClaim(order)" @click="doClaimOrder(order.no)">
              领取释放单
            </button>
            <button class="btn primary" type="button" :data-testid="`submit-${order.no}`" :disabled="!canSubmit(order)" @click="doSubmit(order.no)">
              提交块释放
            </button>
          </div>
        </div>
      </article>

      <article class="drill-card">
        <h3>④ 现场侧 · 新标签（替代入口）</h3>
        <p class="card-hint">原脚本没收齐时，从新标签实际访问替代入口；制品放行后立即可用。</p>
        <div class="btn-stack">
          <button class="btn" type="button" data-testid="alt-start" :disabled="!can.startAlternate" @click="doStart('新标签')">
            新标签实际访问替代入口
          </button>
          <button class="btn" type="button" data-testid="fallback" :disabled="!can.fallback" @click="doFallback">
            原请求失败后改用替代制品
          </button>
        </div>
        <RequestPanel :request="alternateRequest" />
      </article>
    </div>

    <article class="drill-card wide">
      <h3>⑤ 制品占用与放行台账</h3>
      <div class="table-scroll">
        <table class="data-table" data-testid="artifact-table">
          <thead>
            <tr><th>制品</th><th>版本</th><th>入口</th><th>占用运行时块</th><th>状态</th><th>放行单</th><th>放行版本</th></tr>
          </thead>
          <tbody>
            <tr v-for="artifact in state.artifacts" :key="artifact.id" :data-testid="`artifact-${artifact.id}`">
              <td>{{ artifact.name }}</td>
              <td>{{ artifact.version }}</td>
              <td>{{ artifact.entry }}</td>
              <td>{{ artifact.runtimeBlock ?? '—' }}</td>
              <td :class="artifact.state === '已放行' || artifact.state === '已启用' ? 'health-good' : 'tag-muted'">{{ artifact.state }}</td>
              <td>{{ artifact.releasedByOrder ?? '—' }}</td>
              <td>{{ artifact.releasedVersion ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>

    <article class="drill-card wide">
      <h3>⑥ 撤回核验（工作台结论）</h3>
      <div class="page-actions" style="margin-bottom: 12px">
        <button class="btn" type="button" data-testid="open-verification" :disabled="!can.openVerification" @click="doOpenVerification">
          登记撤回核验
        </button>
        <button class="btn primary" type="button" data-testid="close-verification" :disabled="verifications.length === 0" @click="doCloseVerification">
          出具核验结论
        </button>
      </div>
      <div class="table-scroll">
        <table class="data-table" data-testid="verification-table">
          <thead>
            <tr><th>撤回单</th><th>拆分策略</th><th>核验状态</th><th>在途访问如何结束</th><th>释放单</th><th>续发版本</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in verifications" :key="row.id" :data-testid="`verification-${row.id}`">
              <td>{{ row.withdrawalNo }}</td>
              <td>{{ row.strategyName }}</td>
              <td :class="row.status === '核验通过' ? 'health-good' : row.status === '兜底放行' ? 'health-warn' : 'tag-muted'">{{ row.status }}</td>
              <td class="conclusion-cell">{{ row.inFlightConclusion }}</td>
              <td>{{ row.releaseOrderNo ?? '—' }}</td>
              <td>{{ row.resumeVersion ?? '—' }}</td>
            </tr>
            <tr v-if="!verifications.length">
              <td colspan="6" class="empty-state">策略撤回后可登记核验，说明现场已发起访问的结局</td>
            </tr>
          </tbody>
        </table>
      </div>
      <details v-if="verifications.length" class="pair-details">
        <summary>结果与版本结对明细（含迟到结果）</summary>
        <ul class="pair-list" data-testid="pair-list">
          <li v-for="(pair, idx) in allPairs" :key="idx">
            {{ pair.requestLabel }} · 第{{ pair.segment }}段 · 版本 <b>{{ pair.version }}</b> · {{ pair.phase }}
          </li>
        </ul>
      </details>
    </article>

    <article class="drill-card wide">
      <h3>⑦ 验收清单</h3>
      <ul class="accept-list" data-testid="acceptance-list">
        <li v-for="item in acceptance" :key="item.label" :class="item.pass ? 'pass' : 'pending'">
          <span class="accept-mark">{{ item.pass ? '✓' : '○' }}</span>
          <span>{{ item.label }}</span>
        </li>
      </ul>
    </article>

    <article class="drill-card wide">
      <h3>⑧ 事件流水（不可变，状态由回放推导）</h3>
      <ol class="event-log" data-testid="event-log">
        <li v-for="(event, idx) in state.events" :key="idx">
          <span class="event-idx">#{{ idx + 1 }}</span>
          <span class="event-type">{{ event.type }}</span>
          <span class="event-detail">{{ eventDetail(event) }}</span>
        </li>
        <li v-if="!state.events.length" class="empty-state">暂无事件</li>
      </ol>
    </article>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

import type { DrillEvent, DrillState, ReleaseOrder, RouteRequest, WithdrawalVerification } from '@/drill/types'
import {
  ALTERNATE_ARTIFACT,
  ORIGINAL_RELEASE_ORDER,
  TOTAL_SEGMENTS,
} from '@/drill/engine'
import {
  claimReleaseOrder,
  claimWithdrawal,
  closeWithdrawalVerification,
  fallbackToAlternate,
  getState,
  listVerifications,
  openWithdrawalVerification,
  releaseScriptHead,
  resetDrill,
  resumeTail,
  setFailResume,
  startFieldVisit,
  submitRelease,
  withdrawStrategy,
} from '@/drill/service'
import RequestPanel from '@/drill/RequestPanel.vue'

const state = ref<DrillState>(getState())
const verifications = ref<WithdrawalVerification[]>(listVerifications())
const failResume = ref(state.value.failResume)
const message = reactive({ text: '', ok: true })

function refresh() {
  state.value = getState()
  verifications.value = listVerifications()
}

function run(result: { ok: boolean; message: string }) {
  message.text = result.message
  message.ok = result.ok
  refresh()
}

function reset() {
  run(resetDrill())
  failResume.value = false
}

function toggleFail(event: Event) {
  const enabled = (event.target as HTMLInputElement).checked
  run(setFailResume(enabled))
  failResume.value = enabled
}

const originalRequest = computed<RouteRequest | undefined>(() =>
  state.value.requests.find((item) => item.label === '原标签'),
)
const alternateRequest = computed<RouteRequest | undefined>(() =>
  state.value.requests.find((item) => item.label === '新标签'),
)

const alternateArtifact = computed(() => state.value.artifacts.find((item) => item.id === ALTERNATE_ARTIFACT)!)
const originalOrder = computed(() => state.value.releaseOrders.find((item) => item.no === ORIGINAL_RELEASE_ORDER)!)

const can = computed(() => ({
  startOriginal: !originalRequest.value,
  releaseOriginalHead:
    originalRequest.value?.state === '进行中' && originalRequest.value.receivedSegments === 0,
  resumeOriginal:
    originalRequest.value?.state === '进行中' && originalRequest.value.tailPaused,
  startAlternate:
    !alternateRequest.value && alternateArtifact.value.state === '已启用',
  fallback:
    originalRequest.value?.state === '已失败' &&
    alternateArtifact.value.state === '已启用' &&
    !alternateRequest.value,
  claimWithdrawal:
    state.value.withdrawal.claimState === '待领取' &&
    state.value.withdrawal.strategyStatus === '已确认',
  withdraw: state.value.withdrawal.strategyStatus === '已确认',
  openVerification:
    state.value.withdrawal.strategyStatus === '已撤回' &&
    !verifications.value.some((row) => row.withdrawalNo === state.value.withdrawal.no),
}))

function canClaim(order: ReleaseOrder): boolean {
  return order.state === '待领取' && state.value.withdrawal.claimState === '已领取'
}
function canSubmit(order: ReleaseOrder): boolean {
  return order.state === '办理中'
}

function doStart(label: '原标签' | '新标签') {
  run(startFieldVisit(label))
}
function doReleaseHead(label: '原标签' | '新标签') {
  run(releaseScriptHead(label))
}
function doResume(label: '原标签' | '新标签') {
  const hadVerification = verifications.value.length > 0
  const result = resumeTail(label)
  run(result)
  // 续发失败时保持「核验中」，等替代兜底动作实际发生后再出兜底结论。
  if (hadVerification && result.ok) run(closeWithdrawalVerification())
}
function doWithdraw() {
  run(withdrawStrategy())
}
function doClaimWithdrawal() {
  run(claimWithdrawal())
}
function doClaimOrder(orderNo: string) {
  run(claimReleaseOrder(orderNo))
}
function doSubmit(orderNo: string) {
  run(submitRelease(orderNo))
}
function doFallback() {
  const hadVerification = verifications.value.length > 0
  const result = fallbackToAlternate()
  run(result)
  if (hadVerification && result.ok) run(closeWithdrawalVerification())
}
function doOpenVerification() {
  run(openWithdrawalVerification())
}
function doCloseVerification() {
  run(closeWithdrawalVerification())
}

const scriptSteps = computed(() => {
  const s = state.value
  const orig = originalRequest.value
  return [
    { text: '原标签查看沿线剖面，发起脚本请求并绑定在用制品版本', done: !!orig, enabled: !orig },
    { text: '放行原脚本响应：头部段到达，只暂停尾部', done: !!orig && orig.receivedSegments > 0, enabled: can.value.releaseOriginalHead },
    { text: '回收经办人领取原撤回办理', done: s.withdrawal.claimState === '已领取', enabled: can.value.claimWithdrawal },
    { text: '另一窗口撤回已确认的拆分策略（撤回后不可再领）', done: s.withdrawal.strategyStatus === '已撤回', enabled: can.value.withdraw },
    { text: '接班人从运行时块提交原块释放，放行原制品', done: originalOrder.value.state === '已提交', enabled: originalOrder.value.state === '办理中' },
    { text: '新标签实际访问替代入口：替代制品已可用、撤回策略已不能再领', done: !!alternateRequest.value, enabled: can.value.startAlternate },
    { text: '恢复原标签尾部，验收在途请求能否续完并按版本结对', done: orig ? orig.state !== '进行中' : false, enabled: can.value.resumeOriginal },
    { text: '返回工作台登记撤回核验，复查释放单与续发制品版本', done: verifications.value.length > 0, enabled: can.value.openVerification },
  ]
})

const allPairs = computed(() =>
  verifications.value.flatMap((row) =>
    row.pairedResults.map((pair) => ({ ...pair })),
  ),
)

const acceptance = computed(() => {
  const s = state.value
  const orig = originalRequest.value
  const alt = alternateRequest.value
  const altArtifact = alternateArtifact.value
  const verification = verifications.value[0]
  return [
    {
      label: `只暂停尾部再恢复：原标签${orig?.state === '已完成' ? '已' : '应'}收齐 ${TOTAL_SEGMENTS} 段原脚本并显示路线`,
      pass: orig?.state === '已完成' && orig.segmentVersions.length === TOTAL_SEGMENTS,
    },
    {
      label: `原制品放行后，新标签${alt ? '已' : '应能'}实际访问替代入口（替代制品 ${altArtifact.version}）`,
      pass: !!alt && (altArtifact.state === '已启用' || altArtifact.state === '已放行'),
    },
    {
      label: '撤回的策略已不能再领（撤回单关闭新领取，再次领取被拒绝）',
      pass: s.withdrawal.strategyStatus === '已撤回',
    },
    {
      label: `原访问续发使用发起时绑定版本（${orig?.boundVersion ?? '—'}），迟到结果仍与该版本结对`,
      pass: !!orig && orig.segmentVersions.every((version) => version === orig.boundVersion),
    },
    {
      label: '重新打开原释放单，能核对提交时哪份制品已放行及放行版本',
      pass: originalOrder.value.state === '已提交' && originalOrder.value.lines.some((line) => line.released),
    },
    {
      label: '若原请求不能续办，页面可继续访问替代制品，原释放也有可见结果',
      pass: s.failResume ? orig?.state === '已失败' && !!alt : true,
    },
    {
      label: '工作台已登记撤回核验并出具在途访问结局结论',
      pass: !!verification && verification.status !== '核验中',
    },
  ]
})

function eventDetail(event: DrillEvent): string {
  switch (event.type) {
    case '现场访问发起':
      return `${event.label} → ${event.entry}，绑定版本 ${event.version}`
    case '脚本段到达':
      return `${event.requestId} 第 ${event.segmentIndex + 1} 段到达，版本 ${event.version}`
    case '尾部暂停':
    case '尾部恢复':
      return `${event.requestId}`
    case '策略撤回':
      return event.withdrawalNo
    case '撤回单领取':
      return `${event.withdrawalNo} 由 ${event.handler} 领取`
    case '释放单领取':
      return `${event.orderNo} 由 ${event.handler} 领取`
    case '制品放行':
      return `${event.artifactId} 经 ${event.orderNo} 放行，版本 ${event.version}`
    case '替代入口启用':
      return `${event.artifactId} 随 ${event.orderNo} 启用，版本 ${event.version}`
    case '释放单提交':
      return event.orderNo
    case '访问续发完成':
      return `${event.requestId} 按版本 ${event.version} 收齐`
    case '访问续发失败':
      return `${event.requestId}：${event.reason}`
    case '替代兜底访问':
      return `${event.requestId} 改用替代制品 ${event.version}`
    case '演练重置':
      return ''
  }
}
</script>
