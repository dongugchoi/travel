<template>
  <!-- 가운데 세로선, 일정 카드는 왼쪽·오른쪽 번갈아. 카드 사이엔 이동 방법·시간
       처음 그려질 때: 선이 위에서 아래로 그어지고, 카드가 자기 쪽에서 하나씩 톡 -->
  <ol class="timeline" :class="{ enter: entering }">
    <!-- 첫 일정까지 가는 방법 (예: 지하철로 인천공항) -->
    <li v-if="firstArrive" key="arrive" class="leg first" :class="firstArrive.type">
      <span class="leg-label">{{ firstArrive.text }}</span>
    </li>
    <li v-if="nowAt === -1" key="now-top" class="now">
      <span class="now-dot" aria-hidden="true" /><span class="now-label">{{ $t('지금 {t}', { t: now }) }}</span>
    </li>
    <template v-for="(item, i) in items">
      <li :key="`s-${i}`" class="row" :class="i % 2 ? 'right' : 'left'" :style="{ '--i': i }">
        <button type="button" class="card" @click="$emit('select', item.index)">
          <span class="tm">{{ item.s.time }}</span>
          <span class="nm">{{ $tx(item.s.place || item.s.address) }}</span>
          <span v-if="item.memos" class="memo">{{ $t('메모 {n}', { n: item.memos }) }}</span>
        </button>
        <span class="dot" aria-hidden="true" />
      </li>
      <!-- 여행 당일: 지금 시각이 이 일정과 다음 일정 사이면 숨 쉬는 점 -->
      <li v-if="nowAt === i" :key="`now-${i}`" class="now">
        <span class="now-dot" aria-hidden="true" /><span class="now-label">{{ $t('지금 {t}', { t: now }) }}</span>
      </li>
      <li v-if="item.leg" :key="`l-${i}`" class="leg" :class="item.leg.type" :style="{ '--i': i }">
        <span class="leg-label">{{ item.leg.text }}</span>
      </li>
    </template>
  </ol>
</template>

<script>
import { commentList } from '~/store'
import { legLabel, moveLabel, formatDuration } from '~/utils/route'

export default {
  name: 'Timeline',
  props: {
    schedules: { type: Array, required: true },
    routes: { type: Object, default: () => ({}) },
    region: { type: String, default: '' },
    // 여행 당일이면 지금 시각 'HH:MM' (아니면 null)
    now: { type: String, default: null }
  },
  data () {
    return { entering: true }
  },
  mounted () {
    // 처음 그려질 때만 애니메이션 (나중에 추가한 일정은 바로 보임)
    this.enterTimer = setTimeout(() => { this.entering = false }, 600 + this.schedules.length * 110)
  },
  beforeDestroy () {
    clearTimeout(this.enterTimer)
  },
  computed: {
    // 지금 표시 위치: -1 = 첫 일정 전, i = i번째 일정 뒤, null = 안 보임
    nowAt () {
      if (!this.now || !this.schedules.length) return null
      let at = -1
      this.schedules.forEach((s, i) => { if (s.time && s.time <= this.now) at = i })
      return at
    },
    // 첫 일정에 이동 방법(도보 말고)을 골랐으면 맨 위에 "지하철(공항철도)로 이동" (첫 장소까지 가는 방법)
    firstArrive () {
      const first = this.schedules[0]
      const move = first && first.move
      if (!move || !move.type || move.type === 'walk') return null
      const line = move.line ? `(${this.$tx(move.line)})` : ''
      const time = move.minutes ? ` ${formatDuration(move.minutes * 60)}` : ''
      return { type: move.type, text: this.$t('{m}로 이동', { m: `${this.$t(moveLabel(move.type))}${line}` }) + time }
    },
    items () {
      return this.schedules.map((s, index) => {
        const next = this.schedules[index + 1]
        return {
          s,
          index,
          memos: commentList(s).length,
          leg: next ? this.legBetween(s, next) : null
        }
      })
    }
  },
  methods: {
    // 다음 일정까지 이동 표시 (utils/route.js 의 legLabel)
    legBetween (a, b) {
      return legLabel(a, b, this.routes, this.region, this.$tx)
    }
  }
}
</script>

<style scoped>
.timeline { list-style: none; margin: 8px 0 0; padding: 0; position: relative; }
/* 가운데 세로선 */
.timeline::before {
  content: '';
  z-index: 0;
  position: absolute;
  left: 50%;
  top: 14px;
  bottom: 14px;
  width: 2px;
  margin-left: -1px;
  background: rgba(184, 110, 91, 0.28);
  border-radius: 1px;
}
.row {
  display: grid;
  grid-template-columns: 1fr 28px 1fr;
  align-items: center;
  position: relative;
}
.row .dot {
  grid-column: 2;
  grid-row: 1;
  justify-self: center;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  border: 2.5px solid var(--accent);
  position: relative;
  z-index: 1;
}
.row.left .card { grid-column: 1; grid-row: 1; }
.row.right .card { grid-column: 3; grid-row: 1; }

/* 카드: 모두 가운데 정렬 */
.card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 100%;
  padding: 12px 8px;
  border: none;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.88);
  box-shadow: 0 3px 14px rgba(150, 90, 80, 0.08);
  text-align: center;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition: transform 0.15s, box-shadow 0.2s;
}
.card:hover { box-shadow: 0 6px 18px rgba(150, 90, 80, 0.14); }
.card:active { transform: scale(0.97); }
.tm { font-size: 13px; font-style: italic; color: var(--accent); }
.nm { font-size: 15px; font-weight: 700; line-height: 1.35; word-break: keep-all; overflow-wrap: anywhere; }
.memo { font-size: 11px; color: var(--sage); margin-top: 2px; }

/* 이동 구간: 도보는 점선 느낌의 회색 표시, 나머지는 색 표시 */
.leg { display: flex; justify-content: center; padding: 10px 0; position: relative; z-index: 1; }
.leg-label {
  padding: 3px 11px;
  border-radius: 999px;
  font-size: 12px;
  background: #f9ebe7;
  color: #8c5f55;
  border: 1px dashed rgba(170, 120, 110, 0.35);
}
.leg.subway .leg-label { background: #e6f1dd; color: #2f5a1b; border: 1px solid rgba(47, 90, 27, 0.25); }
.leg.bus .leg-label { background: #e4eefb; color: #1f4a7a; border: 1px solid rgba(31, 74, 122, 0.25); }
.leg.train .leg-label { background: #e0f2ef; color: #1f5e55; border: 1px solid rgba(31, 94, 85, 0.25); }
.leg.plane .leg-label { background: #ece8f8; color: #4b3f8a; border: 1px solid rgba(75, 63, 138, 0.25); }
.leg.first { padding-top: 2px; }
.leg.far .leg-label { background: #fdf1e6; color: #9a5a2a; border: 1px dashed rgba(154, 90, 42, 0.35); }
.leg.taxi .leg-label { background: #fbf1d9; color: #6b4e0a; border: 1px solid rgba(107, 78, 10, 0.25); }

/* ───── 처음 그려질 때 ───── */
/* 선: 위에서 아래로 그어짐 */
.timeline.enter::before { transform-origin: top; animation: draw 0.7s cubic-bezier(0.4, 0, 0.2, 1) both; }
@keyframes draw { from { transform: scaleY(0); } to { transform: scaleY(1); } }
/* 점: 선이 닿을 때 톡 */
.timeline.enter .dot { animation: dot-pop 0.35s cubic-bezier(0.3, 1.6, 0.5, 1) both; animation-delay: calc(var(--i) * 110ms + 120ms); }
@keyframes dot-pop { from { transform: scale(0); } to { transform: scale(1); } }
/* 카드: 자기 쪽(왼쪽/오른쪽)에서 미끄러져 들어옴 */
.timeline.enter .row.left .card { animation: from-left 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both; animation-delay: calc(var(--i) * 110ms + 160ms); }
.timeline.enter .row.right .card { animation: from-right 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both; animation-delay: calc(var(--i) * 110ms + 160ms); }
@keyframes from-left { from { opacity: 0; transform: translateX(-18px); } to { opacity: 1; transform: none; } }
@keyframes from-right { from { opacity: 0; transform: translateX(18px); } to { opacity: 1; transform: none; } }
.timeline.enter .leg { animation: fade-in 0.35s ease both; animation-delay: calc(var(--i) * 110ms + 260ms); }
@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }

/* ───── 여행 당일 "지금" ───── */
.now { position: relative; z-index: 2; height: 34px; }
/* 점은 가운데 선 위, 글씨는 그 오른쪽 */
.now-dot { position: absolute; left: 50%; top: 50%; margin: -7px 0 0 -7px; }
.now-label { position: absolute; left: calc(50% + 14px); top: 50%; transform: translateY(-50%); }
.now-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #e0533a;
  box-shadow: 0 0 0 0 rgba(224, 83, 58, 0.55);
  animation: pulse 1.8s ease-out infinite;
}
@keyframes pulse {
  0% { box-shadow: 0 0 0 0 rgba(224, 83, 58, 0.55); }
  70% { box-shadow: 0 0 0 12px rgba(224, 83, 58, 0); }
  100% { box-shadow: 0 0 0 0 rgba(224, 83, 58, 0); }
}
.now-label { font-size: 12px; font-weight: 700; color: #c0442b; background: rgba(255, 255, 255, 0.9); padding: 2px 9px; border-radius: 999px; }

@media (prefers-reduced-motion: reduce) {
  .timeline.enter::before, .timeline.enter .dot, .timeline.enter .card, .timeline.enter .leg { animation: none; }
  .now-dot { animation: none; }
}
</style>
