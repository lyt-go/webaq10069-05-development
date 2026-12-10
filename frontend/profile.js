const SEGMENT_NAMES = ['北坡', '山脊', '东谷']

function badge(state) {
  return {
    进行中: '进行中',
    已完成: '已完成（路线可完整显示）',
    已失败: '已失败（改走替代入口）',
    已兜底: '已由替代制品兜底',
  }[state] ?? state
}

export function renderProfile(container, request, alternate) {
  if (!request) {
    container.replaceChildren(Object.assign(document.createElement('p'), {
      textContent: '尚未发起沿线剖面请求，请点击上方按钮（演练台对应「原标签 · 查看沿线剖面」）。',
    }))
    return
  }
  const list = document.createElement('ol')
  for (let index = 0; index < request.totalSegments; index += 1) {
    const row = document.createElement('li')
    const received = index < request.receivedSegments
    const tailPaused = index === request.totalSegments - 1 && request.tailPaused
    const version = received ? request.segmentVersions[index] : null
    row.textContent = `${SEGMENT_NAMES[index]} 段：${
      received ? `已收到，结对制品版本 ${version}` : tailPaused ? '尾部已暂停，等待恢复后续发' : '未到达'
    }`
    row.dataset.state = received ? 'received' : tailPaused ? 'paused' : 'waiting'
    list.append(row)
  }
  const summary = document.createElement('p')
  summary.className = 'drill-summary'
  summary.textContent = `请求状态：${badge(request.state)} ｜ 绑定版本：${request.boundVersion} ｜ 已收 ${request.receivedSegments}/${request.totalSegments} 段`
  const note = request.outcomeNote
    ? Object.assign(document.createElement('p'), { className: 'drill-note', textContent: request.outcomeNote })
    : null
  const fallbackLink = alternate?.state === '已启用'
    ? Object.assign(document.createElement('a'), {
        className: 'alt-link',
        href: '/desk.html?entry=alternate',
        textContent: `原请求不可续办时，继续访问替代入口制品（${alternate.version}）`,
      })
    : Object.assign(document.createElement('p'), {
        className: 'alt-link muted',
        textContent: '替代入口尚未启用：等待运行时块释放办理。',
      })
  container.replaceChildren(list, summary, ...(note ? [note] : []), fallbackLink)
}
