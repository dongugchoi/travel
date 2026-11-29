<template>
  <!-- 일정 추가 · 수정 페이지 (화면 전체) -->
  <section class="edit-page">
    <header class="bar">
      <button type="button" class="bar-back" :aria-label="$t('뒤로가기')" @click="back">←</button>
      <h1>{{ editing ? $t('일정 수정') : $t('일정 추가') }}</h1>
      <button type="button" class="btn btn-primary btn-sm" :disabled="saving" @click="save">{{ $t('저장') }}</button>
    </header>

    <p v-if="!ready" class="muted">{{ $t('불러오는 중…') }}</p>
    <p v-else-if="editing && !original" class="muted">{{ $t('없는 일정이에요') }}</p>

    <div v-else class="body edit-body">
      <ScheduleForm ref="form" :key="formKey" :initial="formInitial" :near="near">
        <!-- 날짜 탭 (다른 날로 옮길 수도 있음) -->
        <template #when>
          <div class="day-chips" role="group" :aria-label="$t('날짜')">
            <button
              v-for="d in days"
              :key="d.day"
              type="button"
              class="day-chip"
              :class="{ on: toDay === d.day }"
              @click="toDay = d.day"
            >
              <span class="dc-day">{{ $t('{day}일차', { day: d.day }) }}</span>
              <span class="dc-date">{{ d.date | md }}</span>
            </button>
          </div>
        </template>

        <!-- 이 날 다른 일정: 지금 고른 시간에 들어갈 자리를 표시 -->
        <template #after-time="{ time }">
          <div class="history">
            <p class="history-title">{{ $t('이 날 일정') }}</p>
            <!-- 시간을 바꾸면 "새 일정" 줄이 제자리로 미끄러져 감 (transition-group 의 move) -->
            <transition-group tag="ol" name="hmove" class="history-list">
              <li v-for="row in historyRows(time)" :key="row.key" class="h-row" :class="{ me: row.me }">
                <span class="h-time">{{ row.me ? time : row.s.time }}</span>
                <span class="h-name">{{ row.me ? (editing ? $t('지금 고치는 일정') : $t('새 일정')) : $tx(row.s.place || row.s.address) }}</span>
              </li>
            </transition-group>
          </div>
        </template>
      </ScheduleForm>

      <!-- 이 장소까지 이동: 앞 일정(첫 일정이면 출발지)에서 여기까지 어떻게 가는지 -->
      <section class="edit-card">
        <h3 class="edit-card-title">{{ $t('이 장소까지 이동') }}</h3>
        <div class="moves" role="group">
          <button
            v-for="m in moves"
            :key="m.value"
            type="button"
            class="move"
            :class="{ on: move.type === m.value }"
            @click="move.type = m.value"
          >
            {{ $t(m.label) }}
          </button>
        </div>
        <small v-if="move.type === 'walk'" class="hint">{{ $t('도보 시간은 자동으로 계산돼요') }}</small>
        <template v-else>
          <label class="field">
            <span>{{ $t('노선 (선택)') }}</span>
            <input v-model="move.line">
          </label>
          <label class="field">
            <span>{{ $t('걸리는 시간 (분, 선택)') }}</span>
            <input v-model.number="move.minutes" type="number" min="1" max="600" inputmode="numeric">
            <small class="hint">{{ $t('비워 두면 거리로 대략 계산해요') }}</small>
          </label>
        </template>
      </section>

      <button v-if="editing" type="button" class="remove" @click="askRemove = true">{{ $t('일정 삭제') }}</button>
    </div>

    <ConfirmDialog
      :open="askRemove"
      :title="$t('일정을 삭제할까요?')"
      :message="original ? `${original.time} ${$tx(original.place || original.address)}` : ''"
      :confirm-label="$t('일정 삭제')"
      @cancel="askRemove = false"
      @confirm="remove"
    />
  </section>
</template>

<script>
import { mapState } from 'vuex'
import { MOVES } from '~/utils/route'

export default {
  name: 'ScheduleEditPage',
  filters: {
    // 2026-12-09 → 12.9
    md (v) {
      if (!v) return ''
      const [, m, d] = v.split('-')
      return `${Number(m)}.${Number(d)}`
    }
  },
  data () {
    return {
      moves: MOVES,
      toDay: null,
      move: { type: 'walk', line: '', minutes: null },
      saving: false,
      askRemove: false,
      formKey: 0
    }
  },
  head () {
    return { title: this.editing ? '일정 수정' : '일정 추가' }
  },
  computed: {
    ...mapState(['trip', 'tripId', 'trips']),
    ready () { return this.tripId === this.$route.params.id },
    days () { return this.trip.days || [] },
    fromDay () { return Number(this.$route.query.day) || (this.days[0] && this.days[0].day) || 1 },
    index () {
      const i = this.$route.query.i
      return i === undefined || i === null || i === '' ? null : Number(i)
    },
    editing () { return this.index !== null },
    original () {
      const d = this.days.find(x => x.day === this.fromDay)
      return d && this.editing ? d.schedules[this.index] || null : null
    },
    formInitial () {
      // 새 일정: 그날 마지막 일정 1시간 뒤 (없으면 09:00) 로 시작
      if (!this.original) return { time: this.suggestedTime }
      const s = this.original
      return { time: s.time, place: s.place && s.place !== s.address ? s.place : '', address: s.address || '', placeId: s.placeId || null, lat: s.lat != null ? s.lat : null, lng: s.lng != null ? s.lng : null }
    },
    suggestedTime () {
      const d = this.days.find(x => x.day === this.fromDay)
      const times = ((d && d.schedules) || []).map(s => s.time).filter(Boolean).sort()
      if (!times.length) return '09:00'
      const [h, m] = times[times.length - 1].split(':').map(Number)
      return `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    },
    // 그날 다른 장소들 가운데 → 장소 검색에서 근처 먼저
    near () {
      const d = this.days.find(x => x.day === this.toDay)
      const pts = ((d && d.schedules) || []).filter(s => s.lat != null && s.lng != null)
      if (!pts.length) return null
      return { lat: pts.reduce((a, s) => a + s.lat, 0) / pts.length, lng: pts.reduce((a, s) => a + s.lng, 0) / pts.length }
    }
  },
  watch: {
    trips: { handler: 'init', immediate: true },
    original () { this.fill() }
  },
  methods: {
    // 고른 날의 다른 일정 + 지금 일정이 들어갈 자리 (시간순)
    historyRows (time) {
      const d = this.days.find(x => x.day === this.toDay)
      const others = ((d && d.schedules) || []).filter(s => !(this.editing && this.toDay === this.fromDay && s === this.original))
      const rows = []
      let placed = false
      // key 를 고정해 두어야 줄이 바뀔 때 미끄러지는 애니메이션이 나옴
      others.forEach((s, i) => {
        if (!placed && time && s.time > time) { rows.push({ me: true, key: 'me' }); placed = true }
        rows.push({ s, key: `s-${i}-${s.time}` })
      })
      if (!placed) rows.push({ me: true, key: 'me' })
      return rows
    },
    init () {
      if (this.trips.length && this.tripId !== this.$route.params.id) {
        this.$store.dispatch('openTrip', this.$route.params.id)
      }
      this.fill()
    },
    fill () {
      if (this.toDay === null || !this.days.some(d => d.day === this.toDay)) this.toDay = this.fromDay
      if (this.original && this.formKey === 0) {
        const m = this.original.move || {}
        this.move = { type: m.type || 'walk', line: m.line || '', minutes: m.minutes || null }
        this.formKey = 1 // 원래 값이 들어오면 입력칸을 한 번 다시 그림
      }
    },
    back () {
      // 사이트 안에서 왔으면 뒤로, 바로 들어왔으면 여행 페이지로
      const from = this.$nuxt && this.$nuxt.context && this.$nuxt.context.from
      if (from && from.path !== this.$route.path) this.$router.back()
      else this.$router.replace({ path: `/trips/${this.$route.params.id}`, query: { day: this.fromDay } })
    },
    async save () {
      const form = this.$refs.form && this.$refs.form.validate()
      if (!form) return
      const { memo, ...schedule } = form
      // 이동 방법: 도보면 따로 저장하지 않음
      if (this.move.type && this.move.type !== 'walk') {
        schedule.move = { type: this.move.type }
        if ((this.move.line || '').trim()) schedule.move.line = this.move.line.trim()
        if (this.move.minutes > 0) schedule.move.minutes = Math.round(this.move.minutes)
      } else {
        schedule.move = { type: 'walk' }
      }
      this.saving = true
      try {
        if (this.editing) {
          await this.$store.dispatch('saveScheduleAt', { fromDay: this.fromDay, index: this.index, toDay: this.toDay, schedule })
        } else {
          await this.$store.dispatch('addSchedule', { day: this.toDay, schedule })
        }
      } finally {
        this.saving = false
      }
      this.$store.dispatch('notify', this.editing ? '저장했어요' : '일정을 추가했어요')
      this.$router.replace({ path: `/trips/${this.$route.params.id}`, query: { day: this.toDay } })
    },
    async remove () {
      this.askRemove = false
      await this.$store.dispatch('removeSchedule', { day: this.fromDay, index: this.index })
      this.$store.dispatch('notify', '일정을 삭제했어요')
      this.$router.replace({ path: `/trips/${this.$route.params.id}`, query: { day: this.fromDay } })
    }
  }
}
</script>

<style scoped>
.edit-page { max-width: 520px; margin: 0 auto; padding-bottom: calc(40px + env(safe-area-inset-bottom)); }
.bar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  margin: -32px -16px 18px;
  padding: calc(12px + env(safe-area-inset-top)) 16px 12px;
  background: rgba(255, 246, 242, 0.85);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--line);
}
.bar h1 { margin: 0; font-size: 17px; font-weight: 800; text-align: center; letter-spacing: 0.5px; }
.bar .btn { justify-self: end; }
/* 뒤로가기: 여행 화면 헤더의 ← 와 같은 모양 */
.bar-back { justify-self: start; width: 40px; height: 40px; margin-left: -8px; border: none; border-radius: 50%; background: none; display: inline-flex; align-items: center; justify-content: center; font: inherit; font-size: 22px; line-height: 1; color: var(--ink); cursor: pointer; }
.bar-back:hover { background: rgba(150, 90, 80, 0.08); }
.muted { text-align: center; color: var(--muted); padding: 40px 0; }
.body { display: flex; flex-direction: column; gap: 12px; }
.hint { font-size: 12px; color: var(--muted); }
/* 날짜 탭 */
.day-chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding: 2px; }
.day-chips::-webkit-scrollbar { display: none; }
.day-chip { flex: 1 0 58px; display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 9px 6px; border-radius: 16px; border: none; background: #fff6f3; font: inherit; color: var(--muted); cursor: pointer; transition: transform 0.15s, box-shadow 0.25s; }
.dc-day { font-size: 10.5px; }
.dc-date { font-size: 17px; font-weight: 800; color: var(--ink); }
.day-chip.on { background: var(--fill); color: rgba(255, 255, 255, 0.85); }
.day-chip.on .dc-date { color: #fff; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field > span { font-size: 12px; color: var(--muted); }
.field small { font-size: 12px; color: var(--muted); }
select, input {
  padding: 12px 14px;
  border: 1px solid transparent;
  border-radius: 14px;
  background: #fff6f3;
  font: inherit;
  font-size: 15px;
  color: var(--ink);
  min-height: 44px;
}
select:focus, input:focus { outline: none; background: #fff; border-color: rgba(217, 151, 138, 0.7); box-shadow: 0 0 0 4px rgba(217, 151, 138, 0.16); }
/* 이동 방법: 3칸 타일 */
.moves { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.move {
  padding: 12px 0;
  border-radius: 16px;
  border: none;
  background: #fff6f3;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  cursor: pointer;
  transition: transform 0.15s, box-shadow 0.25s, background 0.25s;
}
.move.on { background: var(--fill); color: var(--on-fill); box-shadow: 0 6px 14px rgba(201, 131, 116, 0.35); }
.remove { margin: 6px auto 0; padding: 12px 28px; border: 1px solid rgba(192, 88, 58, 0.35); border-radius: 999px; background: rgba(255, 255, 255, 0.7); font: inherit; font-size: 14px; color: #c0583a; cursor: pointer; }

/* 이 날 일정 (히스토리) */
.history { margin-top: 4px; padding: 12px 14px; border-radius: 16px; background: #fff6f3; }
.history-title { margin: 0 0 6px; font-size: 12px; color: var(--muted); }
.history-list { list-style: none; margin: 0; padding: 0 0 0 12px; border-left: 2px solid rgba(217, 151, 138, 0.35); }
.h-row { position: relative; display: flex; gap: 10px; padding: 4px 0; font-size: 13px; color: var(--ink); }
.h-row::before { content: ''; position: absolute; left: -17px; top: 10px; width: 8px; height: 8px; border-radius: 50%; background: #fff; border: 2px solid rgba(217, 151, 138, 0.6); }
.h-time { flex-shrink: 0; width: 42px; color: var(--accent); font-variant-numeric: tabular-nums; }
.h-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.h-row.me { font-weight: 800; }
/* 줄 자리 바뀜: 부드럽게 미끄러짐 + 새 일정 줄은 살짝 커졌다 돌아옴 */
.hmove-move { transition: transform 0.38s cubic-bezier(0.3, 1.2, 0.5, 1); }
.h-row.me.hmove-move .h-name { animation: me-pop 0.38s ease; }
@keyframes me-pop { 50% { transform: scale(1.06); } }
.hmove-enter-active, .hmove-leave-active { transition: opacity 0.25s; }
.hmove-enter, .hmove-leave-to { opacity: 0; }
.hmove-leave-active { position: absolute; }
@media (prefers-reduced-motion: reduce) { .hmove-move { transition: none; } }
.h-row.me .h-name { color: #c98374; }
.h-row.me::before { background: #d9978a; border-color: #d9978a; box-shadow: 0 0 0 3px rgba(217, 151, 138, 0.25); }
</style>
