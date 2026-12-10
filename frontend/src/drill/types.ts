/** 撤回演练领域类型。整个演练采用事件溯源：只追加事件，状态由回放推导。 */

/** 制品（同一撤回单上的两份制品：原图册在用的一份、替代入口专用的一份）。 */
export type Artifact = {
  id: string
  name: string
  /** 所属撤回单编号。 */
  withdrawalNo: string
  /** 制品版本；放行/在途结果都按版本结对。 */
  version: string
  /** 占用该制品的运行时块；替代制品在原块释放前不挂块。 */
  runtimeBlock: string | null
  /** 仅供哪个入口使用：原图册 or 替代入口。 */
  entry: '原入口' | '替代入口'
  /**
   * 原制品：占用中 → 已放行（经释放单）。
   * 替代制品：备用中 → 已启用（随原块释放启用，仅供替代入口，不占释放单行）。
   */
  state: '占用中' | '已放行' | '备用中' | '已启用'
  /** 由哪一张释放单放行（未放行时为 null）。 */
  releasedByOrder: string | null
  /** 放行时的版本快照。 */
  releasedVersion: string | null
}

/** 现场人员已发起的沿线剖面脚本请求。 */
export type RouteRequest = {
  id: string
  label: '原标签' | '新标签'
  entry: '原入口' | '替代入口'
  /** 请求发出时绑定的制品版本（续发始终回到同一版本）。 */
  boundVersion: string
  /** 已收齐的段数（脚本共三段）。 */
  receivedSegments: number
  totalSegments: number
  /** 仅暂停尾部：头部段照常到达，最后一段被挂起。 */
  tailPaused: boolean
  /** 进行中 / 已完成 / 已失败 / 已兜底。 */
  state: '进行中' | '已完成' | '已失败' | '已兜底'
  /** 每个结果段结对的制品版本（迟到结果也按发生时版本记录）。 */
  segmentVersions: string[]
  /** 失败或兜底说明。 */
  outcomeNote: string
}

/** 撤回单（对应一笔已确认拆分策略的撤回办理）。 */
export type WithdrawalOrder = {
  no: string
  splitStrategy: string
  /** 待领取 / 已领取 / 已撤回终态（策略撤回后不能再被领取）。 */
  claimState: '待领取' | '已领取' | '已关闭'
  claimedBy: string | null
  strategyStatus: '已确认' | '已撤回'
}

/** 运行时块接班人提交的释放单。 */
export type ReleaseOrder = {
  no: string
  runtimeBlock: string
  withdrawalNo: string
  handler: string
  /** 待领取 / 办理中 / 已提交。 */
  state: '待领取' | '办理中' | '已提交'
  /** 提交时逐制品登记：哪份制品放行、放行的是哪个版本。 */
  lines: { artifactId: string; artifactName: string; released: boolean; version: string | null }[]
  submittedAt: number | null
}

/** 演练事件：只追加、不可变。 */
export type DrillEvent =
  | { type: '现场访问发起'; at: number; requestId: string; label: RouteRequest['label']; entry: RouteRequest['entry']; version: string }
  | { type: '脚本段到达'; at: number; requestId: string; segmentIndex: number; version: string }
  | { type: '尾部暂停'; at: number; requestId: string }
  | { type: '尾部恢复'; at: number; requestId: string }
  | { type: '策略撤回'; at: number; withdrawalNo: string }
  | { type: '撤回单领取'; at: number; withdrawalNo: string; handler: string }
  | { type: '释放单领取'; at: number; orderNo: string; handler: string }
  | { type: '制品放行'; at: number; orderNo: string; artifactId: string; version: string }
  | { type: '替代入口启用'; at: number; orderNo: string; artifactId: string; version: string }
  | { type: '释放单提交'; at: number; orderNo: string }
  | { type: '访问续发完成'; at: number; requestId: string; version: string }
  | { type: '访问续发失败'; at: number; requestId: string; version: string; reason: string }
  | { type: '替代兜底访问'; at: number; requestId: string; version: string }
  | { type: '演练重置'; at: number }

/** 回放事件后得到的完整演练状态。 */
export type DrillState = {
  artifacts: Artifact[]
  requests: RouteRequest[]
  withdrawal: WithdrawalOrder
  releaseOrders: ReleaseOrder[]
  /** 失败演练开关：原请求恢复后无法续办。 */
  failResume: boolean
  events: DrillEvent[]
}

/** 撤回核验记录（工作台侧，说明一笔已确认策略撤回后现场在途访问如何结束）。 */
export type WithdrawalVerification = {
  id: number
  withdrawalNo: string
  strategyName: string
  status: '核验中' | '核验通过' | '兜底放行'
  /** 现场已发起访问的结局说明。 */
  inFlightConclusion: string
  /** 接续办理的释放单号。 */
  releaseOrderNo: string | null
  /** 原访问续发使用的制品版本。 */
  resumeVersion: string | null
  /** 结果与版本结对明细。 */
  pairedResults: { requestLabel: string; segment: number; version: string; phase: string }[]
  createdAt: number
  updatedAt: number
}
