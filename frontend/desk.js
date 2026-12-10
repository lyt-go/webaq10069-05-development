import { getState, startFieldVisit, releaseScriptHead, resumeTail, fallbackToAlternate } from './src/drill/service.ts'
import { renderProfile } from './profile.js'

const params = new URLSearchParams(window.location.search)
const isAlternate = params.get('entry') === 'alternate'
const profile = document.querySelector('#profile')
const openButton = document.querySelector('#open')
const resumeButton = document.querySelector('#resume')
const title = document.querySelector('#entry-title')

function refresh() {
  const state = getState()
  if (isAlternate) {
    title.textContent = '现场路线图册 · 替代入口'
    const alternate = state.artifacts.find((item) => item.entry === '替代入口')
    const request = state.requests.find((item) => item.label === '新标签')
    if (alternate?.state !== '已启用') {
      profile.replaceChildren(Object.assign(document.createElement('p'), {
        textContent: '替代入口尚未可用：原运行时块还未释放，替代制品仍处备用中。',
      }))
      openButton.disabled = true
      return
    }
    openButton.disabled = !!request
    openButton.textContent = request ? '替代访问已发起' : '实际访问替代入口'
    renderProfile(profile, request, alternate)
    return
  }

  title.textContent = '现场路线图册 · 原入口（原图册）'
  const request = state.requests.find((item) => item.label === '原标签')
  const alternate = state.artifacts.find((item) => item.entry === '替代入口')
  openButton.disabled = !!request
  openButton.textContent = request ? '沿线剖面请求已发起' : '查看沿线剖面'
  resumeButton.hidden = !(request?.tailPaused && request.state === '进行中')
  renderProfile(profile, request, alternate)
}

openButton.addEventListener('click', () => {
  if (isAlternate) {
    const state = getState()
    const failed = state.requests.find((item) => item.label === '原标签')?.state === '已失败'
    const result = failed ? fallbackToAlternate() : startFieldVisit('新标签')
    window.alert(result.message)
  } else {
    const started = startFieldVisit('原标签')
    if (!started.ok) {
      window.alert(started.message)
    } else {
      // 演练剧本：发起后立即放行头部响应，只暂停尾部。
      const headed = releaseScriptHead('原标签')
      window.alert(headed.message)
    }
  }
  refresh()
})

resumeButton.addEventListener('click', () => {
  const result = resumeTail('原标签')
  window.alert(result.message)
  refresh()
})

refresh()
