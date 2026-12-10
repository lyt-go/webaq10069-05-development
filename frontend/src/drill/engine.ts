import type {
  Artifact,
  DrillEvent,
  DrillState,
  ReleaseOrder,
  RouteRequest,
  WithdrawalOrder,
} from './types'

/** 演练剧本固定常量：同一撤回单上的两份制品、一张原块释放单。 */
export const WITHDRAWAL_NO = 'WD-2026-0117'
export const ORIGINAL_ARTIFACT = 'ART-ORIGIN-7'
export const ALTERNATE_ARTIFACT = 'ART-ALTER-3'
export const ORIGINAL_RELEASE_ORDER = 'REL-RUNT-0001'
export const RUNTIME_BLOCK = 'webpack-runtime'
export const TOTAL_SEGMENTS = 3

export const SEGMENT_NAMES = ['北坡', '山脊', '东谷']

function initialArtifacts(): Artifact[] {
  return [
    {
      id: ORIGINAL_ARTIFACT,
      name: '北岭步道沿线剖面（原图册在用）',
      withdrawalNo: WITHDRAWAL_NO,
      version: 'v1.4.0',
      runtimeBlock: RUNTIME_BLOCK,
      entry: '原入口',
      state: '占用中',
      releasedByOrder: null,
      releasedVersion: null,
    },
    {
      id: ALTERNATE_ARTIFACT,
      name: '北岭步道沿线剖面（替代入口专用）',
      withdrawalNo: WITHDRAWAL_NO,
      version: 'v1.4.1',
      runtimeBlock: null,
      entry: '替代入口',
      state: '备用中',
      releasedByOrder: null,
      releasedVersion: null,
    },
  ]
}

function initialWithdrawal(): WithdrawalOrder {
  return {
    no: WITHDRAWAL_NO,
    splitStrategy: '路由级分割（SPLI-0001）',
    claimState: '待领取',
    claimedBy: null,
    strategyStatus: '已确认',
  }
}

function initialReleaseOrders(): ReleaseOrder[] {
  return [
    {
      no: ORIGINAL_RELEASE_ORDER,
      runtimeBlock: RUNTIME_BLOCK,
      withdrawalNo: WITHDRAWAL_NO,
      handler: '',
      state: '待领取',
      lines: [
        { artifactId: ORIGINAL_ARTIFACT, artifactName: '北岭步道沿线剖面（原图册在用）', released: false, version: null },
      ],
      submittedAt: null,
    },
  ]
}

export function initialState(): DrillState {
  return {
    artifacts: initialArtifacts(),
    requests: [],
    withdrawal: initialWithdrawal(),
    releaseOrders: initialReleaseOrders(),
    failResume: false,
    events: [],
  }
}

/** 事件回放：状态完全由事件推导，已完成/迟到结果永久与发生时的版本结对。 */
export function replay(events: DrillEvent[], failResume = false): DrillState {
  const state = initialState()
  state.failResume = failResume
  for (const event of events) {
    reduce(state, event)
  }
  state.events = events
  return state
}

function reduce(state: DrillState, event: DrillEvent): void {
  switch (event.type) {
    case '现场访问发起': {
      state.requests.push({
        id: event.requestId,
        label: event.label,
        entry: event.entry,
        boundVersion: event.version,
        receivedSegments: 0,
        totalSegments: TOTAL_SEGMENTS,
        tailPaused: false,
        state: '进行中',
        segmentVersions: [],
        outcomeNote: '',
      })
      // 绑定的是发起那一刻制品的版本，之后制品放行/启用不改写在途请求的绑定。
      break
    }
    case '脚本段到达': {
      const request = state.requests.find((item) => item.id === event.requestId)!
      request.receivedSegments += 1
      request.segmentVersions.push(event.version)
      if (request.receivedSegments >= request.totalSegments) {
        request.state = '已完成'
        request.tailPaused = false
      }
      break
    }
    case '尾部暂停': {
      const request = state.requests.find((item) => item.id === event.requestId)!
      request.tailPaused = true
      break
    }
    case '尾部恢复': {
      const request = state.requests.find((item) => item.id === event.requestId)!
      request.tailPaused = false
      break
    }
    case '策略撤回': {
      state.withdrawal.strategyStatus = '已撤回'
      // 撤回的策略不能再被领取：未领取的撤回单直接关闭领取入口。
      if (state.withdrawal.claimState === '待领取') {
        state.withdrawal.claimState = '已关闭'
      }
      break
    }
    case '撤回单领取': {
      state.withdrawal.claimState = '已领取'
      state.withdrawal.claimedBy = event.handler
      break
    }
    case '释放单领取': {
      const order = state.releaseOrders.find((item) => item.no === event.orderNo)!
      order.state = '办理中'
      order.handler = event.handler
      break
    }
    case '制品放行': {
      const artifact = state.artifacts.find((item) => item.id === event.artifactId)!
      artifact.state = '已放行'
      artifact.releasedByOrder = event.orderNo
      artifact.releasedVersion = event.version
      const order = state.releaseOrders.find((item) => item.no === event.orderNo)!
      const line = order.lines.find((item) => item.artifactId === event.artifactId)!
      line.released = true
      line.version = event.version
      break
    }
    case '替代入口启用': {
      // 原块释放提交后，仅供替代入口的制品随之启用；它不占释放单的放行行。
      const artifact = state.artifacts.find((item) => item.id === event.artifactId)!
      artifact.state = '已启用'
      artifact.releasedVersion = event.version
      break
    }
    case '释放单提交': {
      const order = state.releaseOrders.find((item) => item.no === event.orderNo)!
      order.state = '已提交'
      order.submittedAt = event.at
      break
    }
    case '访问续发完成': {
      const request = state.requests.find((item) => item.id === event.requestId)!
      request.tailPaused = false
      while (request.receivedSegments < request.totalSegments) {
        request.receivedSegments += 1
        request.segmentVersions.push(event.version)
      }
      request.state = '已完成'
      request.outcomeNote = `原请求已按发起时绑定版本 ${event.version} 续发收齐`
      break
    }
    case '访问续发失败': {
      const request = state.requests.find((item) => item.id === event.requestId)!
      request.tailPaused = false
      request.state = '已失败'
      request.outcomeNote = `原请求无法续办：${event.reason}（停在第 ${request.receivedSegments + 1} 段，已收段仍结对 ${event.version}）`
      break
    }
    case '替代兜底访问': {
      const request = state.requests.find((item) => item.id === event.requestId)!
      request.state = '已兜底'
      request.outcomeNote = `原请求不能续办，页面改走替代入口制品 ${event.version}`
      break
    }
    case '演练重置':
      break
  }
}
