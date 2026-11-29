<template>
  <section v-if="!tripId" class="missing">
    <p>{{ $t('없는 여행이에요') }}</p>
    <NuxtLink to="/" class="btn btn-glass">{{ $t('여행 목록으로') }}</NuxtLink>
  </section>
  <section v-else class="trip-page">
    <!-- 날짜 탭: 고른 날로 짙은 알약이 미끄러져 감. 오늘은 초록 점 -->
    <nav class="tabs" :aria-label="$t('날짜')">
      <div ref="track" class="track">
        <span class="pill" :style="pillStyle" aria-hidden="true" />
        <button
          v-for="d in days"
          :key="d.day"
          ref="tab"
          type="button"
          class="tab"
          :class="{ on: d.day === dayNumber, sun: weekday(d.date) === 0, sat: weekday(d.date) === 6 }"
          :aria-current="d.day === dayNumber ? 'date' : null"
          @click="selectDay(d.day)"
        >
          <span class="tab-day">{{ $t('{day}일차', { day: d.day }) }}</span>
          <span class="tab-date">{{ d.date | dayOfMonth }}</span>
          <span class="tab-wd">{{ $t(weekdayName(d.date)) }}</span>
          <span v-if="d.date === todayDate" class="today-dot" :title="$t('오늘')" />
        </button>
      </div>
    </nav>

    <!-- 날짜를 바꾸면 옆으로 넘어감. 좌우로 쓸어도 날짜가 바뀜 -->
    <div class="day-area" @touchstart.passive="touchStart" @touchend.passive="touchEnd">
      <transition :name="slideName" mode="out-in">
        <div v-if="day" :key="`day-${dayNumber}`" class="day-view">
          <p class="day-line">
            <span class="date-text">{{ day.date | koDateLong }}</span>
            <span v-if="day.region" class="city-tag">{{ $tx(day.region) }}</span>
            <span v-if="day.title && day.title !== '자유 일정'" class="day-title">{{ $tx(day.title) }}</span>
          </p>

          <Timeline
            v-if="day.schedules.length"
            :schedules="day.schedules"
            :routes="day.routes || {}"
            :region="day.region || ''"
            :now="day.date === todayDate ? nowTime : null"
            @select="openDetail"
          />
          <p v-else class="empty">{{ $t('오른쪽 아래 + 로 일정을 추가해 보세요.') }}</p>
        </div>
        <p v-else key="no-day" class="empty">{{ $t('날짜가 없어요. 오른쪽 위 ⋯ 에서 날짜를 추가하세요.') }}</p>
      </transition>
    </div>

    <!-- 일정 추가: 하나만 -->
    <NuxtLink
      v-if="canEdit && day"
      :to="{ path: `/trips/${tripId}/edit`, query: { day: dayNumber } }"
      class="fab"
      :aria-label="$t('일정 추가')"
    >+</NuxtLink>

    <!-- 일정 상세 (아래에서 올라옴) -->
    <ScheduleSheet
      :open="routeDialog === 'detail' && !!detail"
      :schedule="detail"
      :prev="detailPrev"
      :next="detailNext"
      :arrive-text="arriveText"
      :next-text="nextText"
      :region="day ? day.region || '' : ''"
      :can-edit="canEdit"
      @close="closeRouteDialog"
      @map="openMap"
      @edit="goEdit"
      @comment-add="addComment"
      @comment-remove="pendingComment = $event"
    />

    <!-- ⋯ 메뉴 -->
    <transition name="sheet">
      <div v-if="routeDialog === 'menu'" class="menu-backdrop">
        <div class="menu" role="dialog" aria-modal="true" :aria-label="$t('메뉴')">
          <div class="grab" aria-hidden="true" />
          <button type="button" class="close" :aria-label="$t('닫기')" @click="closeRouteDialog">×</button>
          <button v-if="day && day.schedules.length > 1" type="button" class="item" @click="openAllMap">{{ $t('지도 보기') }}</button>
          <template v-if="canEdit">
            <button v-if="day" type="button" class="item" @click="openRouteDialog('day')">{{ $t('날짜 수정') }}</button>
            <button type="button" class="item" @click="addDay">{{ $t('날짜 추가') }}</button>
            <button type="button" class="item" @click="openRouteDialog('tripinfo')">{{ $t('여행 이름 수정') }}</button>
            <button v-if="day" type="button" class="item danger" @click="askRemoveDay">{{ $t('이 날 삭제') }}</button>
            <button type="button" class="item danger" @click="askRemoveTrip">{{ $t('여행 삭제') }}</button>
          </template>
        </div>
      </div>
    </transition>

    <DayDialog :open="routeDialog === 'day'" :day="day" :taken-dates="takenDates" @close="closeRouteDialog" @save="saveDay" />
    <TripDialog :open="routeDialog === 'tripinfo'" :trip="trip" @close="closeRouteDialog" @save="saveTripInfo" />

    <MapDialog
      v-if="day"
      :open="routeDialog === 'map'"
      :day="day.day"
      :region="day.region || ''"
      :legs="legs"
      :initial-leg="0"
      initial-mode="walking"
      :target="mapAll ? null : detail"
      :all-day="mapAll"
      :can-edit="canEdit"
      @close="closeRouteDialog"
    />

    <ConfirmDialog
      :open="!!confirm"
      :title="confirm ? confirm.title : ''"
      :message="confirm ? confirm.message : ''"
      :confirm-label="confirm ? confirm.label : ''"
      @cancel="confirm = null"
      @confirm="runConfirm"
    />
    <ConfirmDialog
      :open="pendingComment !== null"
      :title="$t('메모를 삭제할까요?')"
      :confirm-label="$t('메모 삭제')"
      @cancel="pendingComment = null"
      @confirm="removeComment"
    />
  </section>
</template>

<script>
import { mapState } from 'vuex'
import routeDialog from '~/mixins/routeDialog'
import { buildLegs, routeKey, legLabel } from '~/utils/route'
import { koDateLong } from '~/plugins/filters'
import { t } from '~/plugins/i18n'

// 지금 시각 'HH:MM'
const nowHHMM = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default {
  name: 'TripPage',
  filters: {
    // 2026-12-09 → 9
    dayOfMonth (v) {
      return v ? Number(v.split('-')[2]) : ''
    }
  },
  mixins: [routeDialog],
  data () {
    return { detailIndex: null, mapAll: false, confirm: null, pendingComment: null, pillStyle: { opacity: 0 }, todayDate: today(), nowTime: nowHHMM(), slideName: 'day-next' }
  },
  head () {
    return { title: this.trip && this.tripId ? (this.trip.title || this.trip.destination || '여행') : '여행' }
  },
  computed: {
    ...mapState(['trip', 'tripId', 'canEdit', 'trips']),
    days () { return this.trip.days || [] },
    // ?day=N, 없으면 오늘이 여행 중이면 오늘, 아니면 1일
    dayNumber () {
      const q = Number(this.$route.query.day)
      if (q && this.days.some(d => d.day === q)) return q
      const now = this.days.find(d => d.date === today())
      return now ? now.day : (this.days[0] ? this.days[0].day : 1)
    },
    day () { return this.days.find(d => d.day === this.dayNumber) || null },
    legs () { return this.day ? buildLegs(this.day.schedules, this.day.region) : [] },
    takenDates () { return this.days.filter(d => d !== this.day).map(d => d.date) },
    detail () {
      return this.day && this.detailIndex !== null ? this.day.schedules[this.detailIndex] || null : null
    },
    detailPrev () {
      return this.day && this.detailIndex > 0 ? this.day.schedules[this.detailIndex - 1] : null
    },
    detailNext () {
      return this.day && this.detailIndex !== null ? this.day.schedules[this.detailIndex + 1] || null : null
    },
    arriveText () {
      if (!this.detail || !this.detailPrev) return ''
      const text = this.legText(this.detailPrev, this.detail)
      return text ? t('앞 일정에서 {x}', { x: text }) : ''
    },
    nextText () {
      const next = this.day && this.detailIndex !== null ? this.day.schedules[this.detailIndex + 1] : null
      if (!this.detail || !next) return ''
      const text = this.legText(this.detail, next)
      return text ? t('다음 장소까지 {x}', { x: text }) : ''
    },
    // 그날 도보 구간 계산 (편집자만, 저장된 구간은 다시 안 부름)
    routeTrigger () {
      return this.day && this.canEdit ? `${this.tripId}|${this.day.day}|${this.legs.map(l => routeKey('w', l.from, l.to, this.day.region) + (l.to.move ? l.to.move.type : '')).join()}` : ''
    }
  },
  watch: {
    '$route.params.id': { handler: 'open', immediate: true },
    trips () { this.open() },
    routeTrigger: {
      handler (v) {
        if (v) this.$store.dispatch('ensureRoutes', { day: this.day.day, mode: 'walking' })
      },
      immediate: true
    },
    // 상세 창이 닫히면 고른 일정 초기화
    routeDialog (v) {
      if (v !== 'detail' && v !== 'map') this.detailIndex = v === null ? null : this.detailIndex
    }
  },
  mounted () {
    // 여행 당일 "지금" 표시를 30초마다 갱신
    this.clock = setInterval(() => { this.nowTime = nowHHMM(); this.todayDate = today() }, 30000)
    this.$nextTick(this.scrollTab)
    window.addEventListener('resize', this.movePill)
    // 글꼴이 늦게 들어오거나 탭 폭이 바뀌어도 알약이 탭에 딱 맞게
    if (window.ResizeObserver && this.$refs.track) {
      this.trackObserver = new ResizeObserver(() => this.movePill())
      this.trackObserver.observe(this.$refs.track)
    }
  },
  beforeDestroy () {
    window.removeEventListener('resize', this.movePill)
    clearInterval(this.clock)
    if (this.trackObserver) this.trackObserver.disconnect()
  },
  updated () {
    // 탭이 새로 그려지면(날짜 추가·삭제 등) 알약 위치를 다시 맞춤
    this.movePill()
  },
  methods: {
    open () {
      if (this.trips.length) this.$store.dispatch('openTrip', this.$route.params.id)
    },
    selectDay (n) {
      if (n === this.dayNumber) return
      // 뒤 날짜로 가면 왼쪽으로, 앞 날짜로 가면 오른쪽으로 넘어감
      this.slideName = n > this.dayNumber ? 'day-next' : 'day-prev'
      this.$router.replace({ query: { ...this.$route.query, day: n } })
      this.$nextTick(this.scrollTab)
    },
    // 고른 날짜 탭이 보이게 가로 스크롤
    scrollTab () {
      const tabs = this.$refs.tab || []
      const on = tabs.find(el => el.classList.contains('on'))
      if (on && on.scrollIntoView) on.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
      this.movePill()
    },
    // 짙은 알약을 고른 탭 자리로 (CSS transition 으로 미끄러짐)
    movePill () {
      const tabs = this.$refs.tab || []
      const on = tabs.find(el => el.classList.contains('on'))
      if (!on) return
      const next = { opacity: 1, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translateX(${on.offsetLeft}px)` }
      if (next.transform !== this.pillStyle.transform || next.width !== this.pillStyle.width) this.pillStyle = next
    },
    // 좌우로 쓸어서 날짜 넘기기 (화면 왼쪽 끝에서 시작하면 아이폰 뒤로가기라 무시)
    touchStart (e) {
      const t = e.touches[0]
      this.touch = t.clientX < 28 ? null : { x: t.clientX, y: t.clientY, at: Date.now() }
    },
    touchEnd (e) {
      const start = this.touch
      this.touch = null
      if (!start || this.routeDialog) return
      const t = e.changedTouches[0]
      const dx = t.clientX - start.x
      const dy = t.clientY - start.y
      if (Date.now() - start.at > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
      const i = this.days.findIndex(d => d.day === this.dayNumber)
      const next = this.days[i + (dx < 0 ? 1 : -1)]
      if (next) this.selectDay(next.day)
    },
    weekday (date) {
      const [y, m, d] = date.split('-').map(Number)
      return new Date(y, m - 1, d).getDay()
    },
    weekdayName (date) {
      return ['일', '월', '화', '수', '목', '금', '토'][this.weekday(date)]
    },
    legText (a, b) {
      const leg = legLabel(a, b, this.day.routes, this.day.region, this.$tx)
      return leg ? leg.text : ''
    },
    openDetail (index) {
      this.detailIndex = index
      this.openRouteDialog('detail')
    },
    openMap () {
      this.mapAll = false
      this.openRouteDialog('map')
    },
    openAllMap () {
      this.mapAll = true
      this.openRouteDialog('map')
    },
    goEdit () {
      const index = this.detailIndex
      // 상세 창 기록을 수정 페이지로 바꿈 → 수정 페이지에서 뒤로 가면 타임라인
      this.$router.replace({ path: `/trips/${this.tripId}/edit`, query: { day: this.dayNumber, i: index } })
    },
    async addComment (text) {
      await this.$store.dispatch('addComment', { day: this.dayNumber, index: this.detailIndex, text })
      this.$store.dispatch('notify', '메모를 달았어요')
    },
    async removeComment () {
      const ci = this.pendingComment
      this.pendingComment = null
      if (ci === null) return
      await this.$store.dispatch('removeComment', { day: this.dayNumber, index: this.detailIndex, ci })
      this.$store.dispatch('notify', '메모를 지웠어요')
    },
    async addDay () {
      this.closeRouteDialog()
      await this.$store.dispatch('addDay')
      this.$store.dispatch('notify', '날짜를 추가했어요')
      const last = this.days[this.days.length - 1]
      if (last) setTimeout(() => this.selectDay(last.day), 300)
    },
    async saveDay (form) {
      const newDay = await this.$store.dispatch('updateDay', { day: this.dayNumber, ...form })
      this.$store.dispatch('notify', '저장했어요')
      this.closeRouteDialog()
      if (newDay && newDay !== this.dayNumber) setTimeout(() => this.selectDay(newDay), 300)
    },
    async saveTripInfo (form) {
      await this.$store.dispatch('updateTripInfo', form)
      this.$store.dispatch('notify', '저장했어요')
      this.closeRouteDialog()
    },
    askRemoveDay () {
      const d = this.day
      this.closeRouteDialog()
      const n = d.schedules.length
      this.confirm = {
        kind: 'day',
        day: d.day,
        title: t('{date}을 삭제할까요?', { date: koDateLong(d.date) }),
        message: n ? t('이 날의 일정 {n}개도 같이 지워져요.', { n }) : '',
        label: t('날짜 삭제')
      }
    },
    askRemoveTrip () {
      this.closeRouteDialog()
      this.confirm = {
        kind: 'trip',
        title: t('"{name}" 여행을 삭제할까요?', { name: this.trip.title || this.trip.destination }),
        message: t('모든 날짜와 일정, 메모가 지워지고 되돌릴 수 없어요.'),
        label: t('여행 삭제')
      }
    },
    async runConfirm () {
      const c = this.confirm
      this.confirm = null
      if (!c) return
      if (c.kind === 'day') {
        await this.$store.dispatch('removeDay', c.day)
        this.$store.dispatch('notify', '날짜를 삭제했어요')
        const first = this.days[0]
        this.$router.replace({ query: first ? { day: first.day } : {} })
      } else if (c.kind === 'trip') {
        const id = this.tripId
        this.$router.replace('/')
        await this.$store.dispatch('removeTrip', id)
        this.$store.dispatch('notify', '여행을 삭제했어요')
      }
    }
  }
}
</script>

<style scoped>
.missing { padding: 80px 0; text-align: center; color: var(--muted); display: flex; flex-direction: column; align-items: center; gap: 14px; }
.trip-page { padding-bottom: calc(90px + env(safe-area-inset-bottom)); }

/* 날짜 탭: 흰 유리 판 위에 날짜들, 고른 날엔 짙은 알약이 미끄러져 옴 */
.tabs {
  margin: -6px -16px 0;
  padding: 4px 16px 10px;
  overflow-x: auto;
  scrollbar-width: none;
}
.tabs::-webkit-scrollbar { display: none; }
.track {
  position: relative;
  /* 화면 폭을 꽉 채우고(탭 flex: 1), 날짜가 많아 넘치면 가로 스크롤 */
  display: flex;
  min-width: 100%;
  width: max-content;
  gap: 4px;
  padding: 5px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.72);
  box-shadow: 0 4px 18px rgba(150, 90, 80, 0.08), inset 0 0 0 1px rgba(255, 255, 255, 0.9);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}
.pill {
  position: absolute;
  top: 5px;
  left: 0;
  border-radius: 17px;
  background: var(--fill);
  box-shadow: 0 2px 6px rgba(150, 90, 80, 0.2);
  transition: transform 0.38s cubic-bezier(0.3, 1.25, 0.5, 1), width 0.3s, opacity 0.2s;
  pointer-events: none;
}
.tab {
  position: relative;
  z-index: 1;
  flex: 1 0 56px;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 7px 8px 8px;
  border: none;
  border-radius: 17px;
  background: none;
  font: inherit;
  color: var(--muted);
  cursor: pointer;
  transition: color 0.25s;
}
.tab-day { font-size: 10.5px; letter-spacing: 0.5px; }
.tab-date { font-size: 22px; font-weight: 800; line-height: 1.15; color: var(--ink); transition: color 0.25s; }
.tab-wd { font-size: 11px; }
.tab.sat .tab-wd { color: #3d6bb3; }
.tab.sun .tab-wd { color: #c0583a; }
.tab.on { color: rgba(255, 255, 255, 0.72); }
.tab.on .tab-date { color: #fff; }
.tab.on .tab-wd { color: rgba(255, 255, 255, 0.85); }
.today-dot {
  position: absolute;
  top: 6px;
  right: 9px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #5fa84a;
  box-shadow: 0 0 0 2px #fff;
}
@media (prefers-reduced-motion: reduce) {
  .pill { transition: none; }
}

.day-line { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; margin: 12px 0 6px; font-size: 14px; }
.day-title { color: var(--ink); font-weight: 600; }
.empty { text-align: center; color: var(--muted); padding: 60px 0; margin: 0; }

/* 일정 추가: 오른쪽 아래 둥근 버튼 하나 */
.fab {
  position: fixed;
  right: max(18px, calc((100vw - 760px) / 2 + 18px));
  bottom: calc(22px + env(safe-area-inset-bottom));
  z-index: 25;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--fill);
  color: var(--on-fill);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 30px;
  line-height: 1;
  box-shadow: 0 8px 22px rgba(150, 90, 80, 0.3);
}
.fab:active { transform: scale(0.94); }

/* ⋯ 메뉴 시트 */
.menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(90, 55, 50, 0.3);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.menu {
  position: relative;
  width: 100%;
  max-width: 520px;
  background: #fffaf8;
  border-radius: 24px 24px 0 0;
  padding: 10px 14px calc(14px + env(safe-area-inset-bottom));
  box-shadow: 0 -8px 30px rgba(150, 90, 80, 0.18);
}
.grab { width: 38px; height: 4px; border-radius: 2px; background: #ddd6c8; margin: 0 auto 10px; }
.close { position: absolute; top: 8px; right: 14px; border: none; background: none; font-size: 26px; line-height: 1; color: #b8b2a5; cursor: pointer; }
.item {
  display: block;
  width: 100%;
  padding: 14px 10px;
  border: none;
  border-bottom: 1px solid #f0eadf;
  background: none;
  text-align: center;
  font: inherit;
  font-size: 15px;
  color: var(--ink);
  cursor: pointer;
}
.item:last-child { border-bottom: none; }
.item.danger { color: #c0583a; }
.sheet-enter-active, .sheet-leave-active { transition: opacity 0.25s; }
.sheet-enter-active .menu, .sheet-leave-active .menu { transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1); }
.sheet-enter, .sheet-leave-to { opacity: 0; }
.sheet-enter .menu, .sheet-leave-to .menu { transform: translateY(100%); }

/* 날짜 넘김: 뒤 날짜는 오른쪽에서, 앞 날짜는 왼쪽에서 들어옴 (opacity 와 함께) */
.day-area { overflow-x: hidden; margin: 0 -16px; padding: 0 16px; min-height: 50vh; }
.day-next-enter-active, .day-next-leave-active, .day-prev-enter-active, .day-prev-leave-active { transition: opacity 0.22s, transform 0.22s cubic-bezier(0.3, 0.7, 0.3, 1); }
.day-next-enter { opacity: 0; transform: translateX(40px); }
.day-next-leave-to { opacity: 0; transform: translateX(-40px); }
.day-prev-enter { opacity: 0; transform: translateX(-40px); }
.day-prev-leave-to { opacity: 0; transform: translateX(40px); }
@media (prefers-reduced-motion: reduce) {
  .day-next-enter, .day-next-leave-to, .day-prev-enter, .day-prev-leave-to { transform: none; }
}
</style>
