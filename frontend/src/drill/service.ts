import type { ActionResult } from '@/data/types'
import {
  ALTERNATE_ARTIFACT,
  ORIGINAL_ARTIFACT,
  ORIGINAL_RELEASE_ORDER,
  RUNTIME_BLOCK,
  TOTAL_SEGMENTS,
  initialState,
  replay,
} from './engine'
import {
  clearEvents,
  loadEvents,
  loadVerifications,
  saveEvents,
  saveVerifications,
} from './store'
import type { DrillEvent, DrillState, WithdrawalVerification } from './types'

let state: DrillState | null = null

function now(): number {
  return Date.now()
}

export function getState(): DrillState {
  if (state === null) {
    state = replay(loadEvents())
  }
  return state
}

function commit(event: DrillEvent): void {
  const events = [...getState().events, event]
  saveEvents(events)
  state = replay(events)
}

function ok(message: string): ActionResult {
  return { ok: true, message }
}

function fail(message: string): ActionResult {
  return { ok: false, message }
}

export function resetDrill(): ActionResult {
  clearEvents()
  state = initialState()
  return ok('演练已复位：两份制品重新占用，撤回单回到待领取')
}

export function setFailResume(enabled: boolean): ActionResult {
  getState()
  state = replay(loadEvents(), enabled)
  return ok(enabled ? '已打开续发失败开关：原请求恢复后将无法续办' : '已关闭续发失败开关')
}

// ===== 现场侧：原标签/新标签 =====

/** 现场人员点击查看沿线剖面，发起脚本请求。 */
export function startFieldVisit(label: '原标签' | '新标签'): ActionResult {
  const current = getState()
  const entry = label === '原标签' ? '原入口' : '替代入口'
  if (current.requests.some((item) => item.label === label)) {
    return fail(`${label}已经发起过沿线剖面访问`)
  }
  const artifact = current.artifacts.find((item) =>
    entry === '原入口' ? item.id === ORIGINAL_ARTIFACT : item.id === ALTERNATE_ARTIFACT,
  )!
  // 新标签只能实际访问替代入口；替代入口在原块释放、替代制品启用后才可用。
  if (entry === '替代入口' && artifact.state !== '已启用') {
    return fail('替代入口尚未可用：原块还未释放，替代制品仍处备用')
  }
  const requestId = `REQ-${label}`
  commit({ type: '现场访问发起', at: now(), requestId, label, entry, version: artifact.version })
  return ok(`${label}已发起${entry}沿线剖面请求，绑定制品版本 ${artifact.version}`)
}

/**
 * 放行一笔脚本响应：头部段立即到达；只暂停尾部——
 * 即前 N-1 段正常收齐，最后一段挂起等待「尾部恢复」。
 */
export function releaseScriptHead(label: '原标签' | '新标签'): ActionResult {
  const current = getState()
  const request = current.requests.find((item) => item.label === label)
  if (!request) return fail(`${label}还没有发起沿线剖面访问`)
  if (request.state !== '进行中') return fail(`${label}请求已${request.state}，不能再放行脚本`)
  if (request.receivedSegments > 0) return fail(`${label}的脚本响应已经放行过`)

  const events: DrillEvent[] = []
  // 头部各段按请求绑定版本逐段到达并结对。
  for (let segment = 0; segment < TOTAL_SEGMENTS - 1; segment += 1) {
    events.push({
      type: '脚本段到达',
      at: now(),
      requestId: request.id,
      segmentIndex: segment,
      version: request.boundVersion,
    })
  }
  events.push({ type: '尾部暂停', at: now(), requestId: request.id })
  for (const event of events) commit(event)
  return ok(`${label}已收到前 ${TOTAL_SEGMENTS - 1} 段（版本 ${request.boundVersion}），尾部第 ${TOTAL_SEGMENTS} 段已暂停`)
}

// ===== 回收经办侧：撤回单与释放单 =====

/** 另一窗口撤回已确认的拆分策略。 */
export function withdrawStrategy(): ActionResult {
  const current = getState()
  if (current.withdrawal.strategyStatus === '已撤回') {
    return fail('拆分策略已经是已撤回状态')
  }
  commit({ type: '策略撤回', at: now(), withdrawalNo: current.withdrawal.no })
  return ok('拆分策略已撤回：撤回单关闭新领取入口，已领取的办理仍可继续')
}

/** 回收经办人领取撤回办理（须在策略撤回之前领取；撤回后不能再领）。 */
export function claimWithdrawal(handler = '回收经办人'): ActionResult {
  const current = getState()
  if (current.withdrawal.strategyStatus === '已撤回') {
    return fail('策略已撤回：该撤回单已关闭，不能再领取')
  }
  if (current.withdrawal.claimState !== '待领取') {
    return fail(`撤回单已是「${current.withdrawal.claimState}」状态，不能重复领取`)
  }
  commit({ type: '撤回单领取', at: now(), withdrawalNo: current.withdrawal.no, handler })
  return ok(`${handler}已领取撤回单 ${current.withdrawal.no}`)
}

/** 运行时块的接班人凭同一条撤回结果领取原块释放单。 */
export function claimReleaseOrder(orderNo: string, handler = '运行时块接班人'): ActionResult {
  const current = getState()
  if (current.withdrawal.claimState !== '已领取') {
    return fail('须先由回收经办人领取撤回办理，接班人才能凭撤回结果领取释放单')
  }
  const order = current.releaseOrders.find((item) => item.no === orderNo)
  if (!order) return fail(`没有释放单 ${orderNo}`)
  if (order.state !== '待领取') return fail(`释放单 ${orderNo} 已是「${order.state}」状态`)
  commit({ type: '释放单领取', at: now(), orderNo, handler })
  return ok(`${handler}已凭撤回单 ${current.withdrawal.no} 领取释放单 ${orderNo}`)
}

/** 从运行时块提交释放：放行释放单上的原制品，并同步启用仅供替代入口的制品。 */
export function submitRelease(orderNo: string): ActionResult {
  const current = getState()
  const order = current.releaseOrders.find((item) => item.no === orderNo)
  if (!order) return fail(`没有释放单 ${orderNo}`)
  if (order.state !== '办理中') return fail(`释放单 ${orderNo} 处于「${order.state}」，须先领取再提交`)
  const released: string[] = []
  for (const line of order.lines) {
    const artifact = current.artifacts.find((item) => item.id === line.artifactId)!
    if (artifact.state === '已放行') {
      released.push(`${line.artifactName}（${artifact.version}）`)
      continue
    }
    commit({ type: '制品放行', at: now(), orderNo, artifactId: artifact.id, version: artifact.version })
    released.push(`${line.artifactName}（${artifact.version}）`)
  }
  // 原块释放的同一笔办理结果，让替代入口制品立即可用（现场新标签能立刻访问）。
  const alternate = current.artifacts.find((item) => item.id === ALTERNATE_ARTIFACT)!
  if (alternate.state === '备用中') {
    commit({ type: '替代入口启用', at: now(), orderNo, artifactId: alternate.id, version: alternate.version })
  }
  commit({ type: '释放单提交', at: now(), orderNo })
  return ok(`释放单 ${orderNo} 已提交：放行 ${released.join('、')}；替代入口制品 ${alternate.version} 同步启用`)
}

// ===== 现场侧：恢复与续发 =====

/** 恢复暂停的尾部响应，并验收原请求能否续完。 */
export function resumeTail(label: '原标签' | '新标签'): ActionResult {
  const current = getState()
  const request = current.requests.find((item) => item.label === label)
  if (!request) return fail(`${label}还没有发起访问`)
  if (!request.tailPaused && request.state === '进行中') {
    return fail(`${label}的尾部没有暂停，无需恢复`)
  }
  if (request.state !== '进行中') return fail(`${label}请求已${request.state}`)

  commit({ type: '尾部恢复', at: now(), requestId: request.id })
  if (current.failResume) {
    commit({
      type: '访问续发失败',
      at: now(),
      requestId: request.id,
      version: request.boundVersion,
      reason: '尾部连接被运行时块释放中断，剩余分段无法续传',
    })
    return fail(`原请求不能续办：已收 ${request.receivedSegments}/${TOTAL_SEGMENTS} 段保留原版本结对，请改走替代入口`)
  }
  // 只暂停尾部再恢复：原标签应能收齐原脚本，续发仍用发起时绑定的版本。
  commit({ type: '访问续发完成', at: now(), requestId: request.id, version: request.boundVersion })
  return ok(`${label}已按原版本 ${request.boundVersion} 续发收齐全部 ${TOTAL_SEGMENTS} 段，路线可以完整显示`)
}

/** 原请求无法续办时，页面继续访问替代制品（兜底）。 */
export function fallbackToAlternate(): ActionResult {
  const current = getState()
  const original = current.requests.find((item) => item.label === '原标签')
  if (!original) return fail('原标签还没有发起访问')
  if (original.state !== '已失败') return fail('只有原请求续发失败后，才能改用替代制品兜底')
  const alternate = current.artifacts.find((item) => item.id === ALTERNATE_ARTIFACT)!
  if (alternate.state !== '已启用') return fail('替代制品尚未启用，兜底入口暂不可用')
  if (current.requests.some((item) => item.label === '新标签')) {
    return fail('新标签已实际访问替代入口，无需重复兜底')
  }
  const requestId = 'REQ-新标签'
  commit({ type: '现场访问发起', at: now(), requestId, label: '新标签', entry: '替代入口', version: alternate.version })
  commit({ type: '替代兜底访问', at: now(), requestId, version: alternate.version })
  return ok(`页面已改走替代入口，使用替代制品 ${alternate.version}，现场访问不中断`)
}

// ===== 撤回核验（工作台侧） =====

/** 策略撤回后登记核验，说明现场已发起的实际访问会怎样结束。 */
export function openWithdrawalVerification(): ActionResult {
  const current = getState()
  if (current.withdrawal.strategyStatus !== '已撤回') {
    return fail('拆分策略尚未撤回，没有可核验的撤回办理')
  }
  const rows = loadVerifications()
  if (rows.some((item) => item.withdrawalNo === current.withdrawal.no)) {
    return fail('该撤回单的核验已登记，可在下方核验清单中复查')
  }
  const original = current.requests.find((item) => item.label === '原标签')
  const originalOrder = current.releaseOrders.find((item) => item.no === ORIGINAL_RELEASE_ORDER)!
  const paired: WithdrawalVerification['pairedResults'] = []
  if (original) {
    original.segmentVersions.forEach((version, index) => {
      paired.push({
        requestLabel: '原标签',
        segment: index + 1,
        version,
        // 前 N-1 段在尾部暂停前到达；最后一段只能在恢复后续发到达（迟到结果）。
        phase: index < TOTAL_SEGMENTS - 1 ? '暂停前到达' : '续发到达（迟到）',
      })
    })
  }
  const conclusion = original
    ? original.state === '已完成'
      ? `在途访问已按原版本 ${original.boundVersion} 续发收齐 ${TOTAL_SEGMENTS} 段，现场路线完整显示；迟到结果仍与 ${original.boundVersion} 结对`
      : original.state === '已失败'
        ? `在途访问停在第 ${original.receivedSegments + 1} 段无法续办，已收 ${original.receivedSegments} 段保留 ${original.boundVersion} 结对，页面改走替代制品`
        : `在途访问仍在进行（已收 ${original.receivedSegments}/${TOTAL_SEGMENTS} 段），尾部暂停中`
    : '撤回时现场暂无在途访问'
  const row: WithdrawalVerification = {
    id: Math.max(0, ...rows.map((item) => item.id)) + 1,
    withdrawalNo: current.withdrawal.no,
    strategyName: current.withdrawal.splitStrategy,
    status: '核验中',
    inFlightConclusion: conclusion,
    releaseOrderNo: originalOrder.state === '待领取' ? null : ORIGINAL_RELEASE_ORDER,
    resumeVersion: original && original.state === '已完成' ? original.boundVersion : null,
    pairedResults: paired,
    createdAt: now(),
    updatedAt: now(),
  }
  saveVerifications([...rows, row])
  return ok(`已登记撤回核验：${conclusion}`)
}

/** 演练收尾时更新核验结论（通过 / 兜底放行）。 */
export function closeWithdrawalVerification(): ActionResult {
  const current = getState()
  const rows = loadVerifications()
  const index = rows.findIndex((item) => item.withdrawalNo === current.withdrawal.no)
  if (index < 0) return fail('还没有登记该撤回单的核验')
  const original = current.requests.find((item) => item.label === '原标签')
  const usedFallback = current.requests.some((item) => item.state === '已兜底')
  const next: WithdrawalVerification = {
    ...rows[index],
    status: usedFallback || original?.state === '已失败' ? '兜底放行' : '核验通过',
    inFlightConclusion: original
      ? original.state === '已完成'
        ? `在途访问已按原版本 ${original.boundVersion} 续发收齐，释放单 ${ORIGINAL_RELEASE_ORDER} 可查放行制品与版本`
        : `原访问无法续办，替代制品已兜底放行；原释放单仍留下可见的提交结果`
      : rows[index].inFlightConclusion,
    resumeVersion: original?.state === '已完成' ? original.boundVersion : rows[index].resumeVersion,
    updatedAt: now(),
  }
  const nextRows = [...rows]
  nextRows[index] = next
  saveVerifications(nextRows)
  return ok(`核验结论已更新为「${next.status}」`)
}

export function listVerifications(): WithdrawalVerification[] {
  return loadVerifications()
}

/** 工作台在拆分策略上执行撤回时，同步关闭演练撤回单的领取入口（撤回的策略不能再领）。 */
export function syncStrategyWithdrawal(strategyName: string): ActionResult {
  const current = getState()
  if (current.withdrawal.strategyStatus === '已撤回') {
    return ok('撤回单已是撤回终态')
  }
  if (!current.withdrawal.splitStrategy.includes(strategyName)) {
    return fail(`撤回单 ${current.withdrawal.no} 与策略「${strategyName}」不匹配`)
  }
  commit({ type: '策略撤回', at: now(), withdrawalNo: current.withdrawal.no })
  return ok(`撤回单 ${current.withdrawal.no} 已随策略撤回关闭领取入口`)
}

export { ORIGINAL_RELEASE_ORDER, RUNTIME_BLOCK }
