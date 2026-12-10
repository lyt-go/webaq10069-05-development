<template>
  <div v-if="request" class="request-panel" :data-testid="`request-${request.label}`">
    <dl class="state-dl">
      <dt>入口</dt><dd>{{ request.entry }}</dd>
      <dt>绑定版本</dt><dd>{{ request.boundVersion }}</dd>
      <dt>状态</dt>
      <dd :class="stateClass">{{ request.state }}</dd>
      <dt>尾部</dt><dd>{{ request.tailPaused ? '已暂停（最后一段挂起）' : '未暂停' }}</dd>
    </dl>
    <ol class="segment-track" aria-label="脚本分段接收情况">
      <li
        v-for="index in request.totalSegments"
        :key="index"
        class="segment"
        :class="{ received: index <= request.receivedSegments, paused: index === request.totalSegments && request.tailPaused }"
        :data-testid="`segment-${request.label}-${index}`"
      >
        <span class="segment-name">{{ SEGMENT_NAMES[index - 1] }}</span>
        <span class="segment-meta">
          <template v-if="index <= request.receivedSegments">
            已收 · {{ request.segmentVersions[index - 1] }}
          </template>
          <template v-else-if="index === request.totalSegments && request.tailPaused">尾部挂起中</template>
          <template v-else>未到达</template>
        </span>
      </li>
    </ol>
    <p v-if="request.outcomeNote" class="outcome-note">{{ request.outcomeNote }}</p>
  </div>
  <div v-else class="request-panel empty-request">
    <p>暂无在途请求</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import { SEGMENT_NAMES } from '@/drill/engine'
import type { RouteRequest } from '@/drill/types'

const props = defineProps<{ request: RouteRequest | undefined }>()

const stateClass = computed(() => {
  const status = props.request?.state
  if (status === '已完成') return 'health-good'
  if (status === '已失败') return 'health-bad'
  if (status === '已兜底') return 'health-warn'
  return 'tag-muted'
})
</script>
