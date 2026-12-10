/* 撤回核验演练引擎的端到端断言（Node + localStorage 垫片，不依赖浏览器）。 */

const storage = new Map()
globalThis.window = {
  localStorage: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
}

const svc = await import('../src/drill/service.ts')
const engine = await import('../src/drill/engine.ts')

let failures = 0
function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`)
  } else {
    failures += 1
    console.error(`  ✗ ${label}`)
  }
}
function expectOk(result, label) {
  assert(result.ok === true, `${label}（应成功：${result.message}）`)
}
function expectFail(result, label) {
  assert(result.ok === false, `${label}（应被拒绝：${result.message}）`)
}

console.log('—— 路径 A：只暂停尾部再恢复，原标签收齐原脚本 ——')
svc.resetDrill()
storage.clear()

// 1. 原标签发起访问
expectOk(svc.startFieldVisit('原标签'), '原标签发起沿线剖面请求')
let state = svc.getState()
let orig = state.requests.find((r) => r.label === '原标签')
assert(orig.boundVersion === 'v1.4.0', `请求绑定发起时版本 v1.4.0（实际 ${orig.boundVersion}）`)

// 2. 放行头部，只暂停尾部：收到 2/3 段
expectOk(svc.releaseScriptHead('原标签'), '放行脚本响应并暂停尾部')
state = svc.getState()
orig = state.requests.find((r) => r.label === '原标签')
assert(orig.receivedSegments === 2 && orig.tailPaused === true, `已收前 2 段且尾部暂停（实际 ${orig.receivedSegments} 段, paused=${orig.tailPaused}）`)
assert(orig.segmentVersions.every((v) => v === 'v1.4.0'), '已收两段均与 v1.4.0 结对')
expectFail(svc.releaseScriptHead('原标签'), '重复放行脚本响应被拒绝')

// 3. 替代入口此时尚不可用
expectFail(svc.startFieldVisit('新标签'), '原块未释放前，新标签访问替代入口被拒绝')

// 4. 经办人先领取撤回办理，随后另一窗口撤回策略
expectOk(svc.claimWithdrawal(), '回收经办人领取原撤回办理')
expectOk(svc.withdrawStrategy(), '另一窗口撤回拆分策略')
expectFail(svc.claimWithdrawal(), '撤回后的策略不能再领取')

// 5. 接班人凭撤回结果领取并提交原块释放
expectOk(svc.claimReleaseOrder(engine.ORIGINAL_RELEASE_ORDER), '接班人凭同一撤回结果领取原块释放单')
const releaseResult = svc.submitRelease(engine.ORIGINAL_RELEASE_ORDER)
expectOk(releaseResult, '提交原块释放')
assert(releaseResult.message.includes('v1.4.0'), `释放回执写明放行版本 v1.4.0（实际：${releaseResult.message}）`)
assert(releaseResult.message.includes('v1.4.1'), `释放回执写明替代制品 v1.4.1 同步启用（实际：${releaseResult.message}）`)
state = svc.getState()
const originArtifact = state.artifacts.find((a) => a.id === engine.ORIGINAL_ARTIFACT)
const altArtifact = state.artifacts.find((a) => a.id === engine.ALTERNATE_ARTIFACT)
assert(originArtifact.state === '已放行' && originArtifact.releasedByOrder === engine.ORIGINAL_RELEASE_ORDER, '原制品经原释放单放行')
assert(originArtifact.releasedVersion === 'v1.4.0', `放行版本登记为 v1.4.0（实际 ${originArtifact.releasedVersion}）`)
assert(altArtifact.state === '已启用' && altArtifact.releasedByOrder === null, '替代制品同步启用但不占释放单行')

// 6. 新标签实际访问替代入口
expectOk(svc.startFieldVisit('新标签'), '新标签实际访问替代入口成功')
state = svc.getState()
const alt = state.requests.find((r) => r.label === '新标签')
assert(alt.boundVersion === 'v1.4.1', `新标签绑定替代制品版本 v1.4.1（实际 ${alt.boundVersion}）`)

// 7. 恢复原标签尾部，原请求续完
const resume = svc.resumeTail('原标签')
expectOk(resume, '恢复尾部后原请求续发收齐')
state = svc.getState()
orig = state.requests.find((r) => r.label === '原标签')
assert(orig.state === '已完成', '原标签请求状态为已完成')
assert(orig.receivedSegments === 3, `三段全部收齐（实际 ${orig.receivedSegments}）`)
assert(orig.segmentVersions.every((v) => v === 'v1.4.0'), '含迟到的尾段在内，全部结果仍与 v1.4.0 结对')

// 8. 撤回核验
expectOk(svc.openWithdrawalVerification(), '登记撤回核验')
expectOk(svc.closeWithdrawalVerification(), '出具核验结论')
const verifications = svc.listVerifications()
assert(verifications.length === 1, '核验记录恰有一条')
assert(verifications[0].status === '核验通过', `结论为核验通过（实际 ${verifications[0].status}）`)
assert(verifications[0].resumeVersion === 'v1.4.0', `续发版本记录 v1.4.0（实际 ${verifications[0].resumeVersion}）`)
assert(verifications[0].releaseOrderNo === engine.ORIGINAL_RELEASE_ORDER, '核验关联原释放单')
assert(verifications[0].pairedResults.length === 3 && verifications[0].pairedResults.every((p) => p.version === 'v1.4.0'), '三段结对明细完整且版本一致')

// 9. 事件溯源：重新回放得到相同状态
const replayed = engine.replay(state.events)
assert(JSON.stringify(replayed.requests) === JSON.stringify(state.requests), '事件回放后请求状态完全一致')
assert(replayed.artifacts.find((a) => a.id === engine.ORIGINAL_ARTIFACT).state === '已放行', '回放后原制品仍为已放行')

console.log('\n—— 路径 B：原请求不能续办，替代制品兜底 ——')
storage.clear()
svc.resetDrill()
expectOk(svc.startFieldVisit('原标签'), '原标签发起请求')
expectOk(svc.releaseScriptHead('原标签'), '暂停尾部（已收 2 段）')
expectOk(svc.claimWithdrawal(), '领取撤回办理')
expectOk(svc.withdrawStrategy(), '撤回策略')
expectOk(svc.claimReleaseOrder(engine.ORIGINAL_RELEASE_ORDER), '领取释放单')
expectOk(svc.submitRelease(engine.ORIGINAL_RELEASE_ORDER), '提交释放（原释放有可见结果）')
expectOk(svc.setFailResume(true), '打开续发失败开关')
const failedResume = svc.resumeTail('原标签')
expectFail(failedResume, '恢复尾部后续发失败被如实上报')
state = svc.getState()
orig = state.requests.find((r) => r.label === '原标签')
assert(orig.state === '已失败' && orig.receivedSegments === 2, `原请求停在第 3 段、已收 2 段保留（实际 ${orig.state}/${orig.receivedSegments}）`)
assert(orig.segmentVersions.every((v) => v === 'v1.4.0'), '失败前已收段仍与 v1.4.0 结对')
expectOk(svc.fallbackToAlternate(), '页面改走替代制品兜底')
state = svc.getState()
const fallbackReq = state.requests.find((r) => r.label === '新标签')
assert(!!fallbackReq && fallbackReq.state === '已兜底' && fallbackReq.boundVersion === 'v1.4.1', '兜底访问绑定替代制品 v1.4.1')
expectOk(svc.openWithdrawalVerification(), '登记核验')
expectOk(svc.closeWithdrawalVerification(), '出具兜底结论')
assert(svc.listVerifications()[0].status === '兜底放行', `结论为兜底放行（实际 ${svc.listVerifications()[0].status}）`)

console.log('\n—— 守卫规则 ——')
storage.clear()
svc.resetDrill()
expectFail(svc.resumeTail('原标签'), '未发起访问时恢复尾部被拒绝')
expectFail(svc.claimReleaseOrder(engine.ORIGINAL_RELEASE_ORDER), '撤回单未领取时释放单不可领')
expectOk(svc.withdrawStrategy(), '撤回策略')
expectFail(svc.withdrawStrategy(), '重复撤回被拒绝')
expectFail(svc.claimWithdrawal(), '撤回后撤回单不可再领')
expectFail(svc.claimReleaseOrder(engine.ORIGINAL_RELEASE_ORDER), '撤回单关闭后释放单仍不可领')
expectOk(svc.openWithdrawalVerification(), '撤回后即使无在途访问也能登记核验')
expectFail(svc.openWithdrawalVerification(), '同一撤回单重复登记核验被拒绝')

console.log(failures === 0 ? '\n全部断言通过 ✅' : `\n${failures} 条断言失败 ❌`)
process.exit(failures === 0 ? 0 : 1)
