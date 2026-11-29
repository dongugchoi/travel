<template>
  <section class="trips">
    <ul v-if="sorted.length" class="trip-list">
      <li v-for="(t, i) in sorted" :key="t.id" class="rise" :style="{ '--i': i }">
        <NuxtLink :to="`/trips/${t.id}`" class="trip-card" :class="{ past: t.past }">
          <div class="trip-text">
            <h2 class="trip-name">{{ $tx(t.data.title || t.data.destination) || $t('이름 없는 여행') }}</h2>
            <p class="trip-date">
              {{ t.data.startDate | dotDate }} – {{ t.data.endDate | dotDate }}
              ({{ $t('{n}일', { n: t.data.days.length }) }})
            </p>
          </div>
          <span class="dday">{{ t.label }}</span>
        </NuxtLink>
      </li>
    </ul>
    <p v-else class="empty rise">{{ $t('오른쪽 위 + 새 여행으로 첫 여행을 만들어 보세요.') }}</p>

    <!-- 헤더의 제목을 누르면 → ?dialog=apptitle : 첫 화면 이름 바꾸기 -->
    <transition name="fade">
      <div v-if="routeDialog === 'apptitle'" class="backdrop">
        <form class="dialog title-dialog" role="dialog" aria-modal="true" @submit.prevent="saveTitle">
          <h2>{{ $t('첫 화면 이름') }}</h2>
          <input ref="titleInput" v-model="titleDraft" maxlength="30" :aria-label="$t('첫 화면 이름')">
          <div class="actions">
            <button type="button" class="btn btn-glass" @click="closeRouteDialog">{{ $t('취소') }}</button>
            <button type="submit" class="btn btn-primary">{{ $t('저장') }}</button>
          </div>
        </form>
      </div>
    </transition>

    <!-- 헤더의 "+ 새 여행" → ?dialog=trip -->
    <TripDialog
      :open="routeDialog === 'trip'"
      :busy="creating"
      :error="createError"
      @close="closeRouteDialog"
      @save="create"
    />
  </section>
</template>

<script>
import { mapState } from 'vuex'
import routeDialog from '~/mixins/routeDialog'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000)

export default {
  name: 'TripListPage',
  filters: {
    // 2026-12-09 → 2026.12.9
    dotDate (v) {
      if (!v) return ''
      const [y, m, d] = v.split('-')
      return `${y}.${Number(m)}.${Number(d)}`
    }
  },
  mixins: [routeDialog],
  data () {
    // count: D-day 숫자가 0 에서 올라가는 정도 (0 → 1)
    return { creating: false, createError: '', count: 0, titleDraft: '' }
  },
  computed: {
    ...mapState(['trips', 'appTitle']),
    // 다가오는 여행 먼저(가까운 순), 다녀온 여행은 아래(최근 순)
    sorted () {
      const now = today()
      const list = this.trips.map((t) => {
        const past = t.data.endDate && t.data.endDate < now
        const ongoing = !past && t.data.startDate <= now
        const left = daysBetween(now, t.data.startDate)
        const shown = Math.round(left * this.count)
        const label = past ? this.$t('다녀옴') : ongoing ? this.$t('여행 중') : left === 0 ? 'D-DAY' : `D-${shown}`
        return { ...t, past, label }
      })
      const up = list.filter(t => !t.past).sort((a, b) => a.data.startDate.localeCompare(b.data.startDate))
      const done = list.filter(t => t.past).sort((a, b) => b.data.startDate.localeCompare(a.data.startDate))
      return [...up, ...done]
    }
  },
  mounted () {
    // D-day 숫자를 0.8초 동안 빠르게 세어 올림
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { this.count = 1; return }
    const start = performance.now()
    const step = (t) => {
      const p = Math.min(1, (t - start) / 800)
      this.count = 1 - Math.pow(1 - p, 3)
      if (p < 1) this.raf = requestAnimationFrame(step)
    }
    this.raf = requestAnimationFrame(step)
  },
  beforeDestroy () {
    cancelAnimationFrame(this.raf)
  },
  watch: {
    // 이름 바꾸기 창이 열리면 지금 이름을 채워 둠
    routeDialog (v) {
      if (v !== 'apptitle') return
      this.titleDraft = this.appTitle || this.$t('우리 여행')
      this.$nextTick(() => this.$refs.titleInput && this.$refs.titleInput.select())
    }
  },
  methods: {
    async saveTitle () {
      await this.$store.dispatch('saveAppTitle', this.titleDraft)
      this.closeRouteDialog()
    },
    async create (form) {
      this.creating = true
      this.createError = ''
      try {
        const id = await this.$store.dispatch('createTrip', form)
        if (id) {
          this.$store.dispatch('notify', '새 여행을 만들었어요')
          this.$router.replace(`/trips/${id}`)
        }
      } catch (e) {
        this.createError = e && e.code === 'permission-denied'
          ? this.$t('아직 새 여행을 저장할 권한이 없어요. 보안 규칙을 바꾼 뒤에 만들 수 있어요.')
          : this.$t('저장하지 못했어요. 다시 시도해 주세요.')
      } finally {
        this.creating = false
      }
    }
  }
}
</script>

<style scoped>
.trip-list { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.trip-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 18px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.82);
  box-shadow: 0 4px 18px rgba(150, 90, 80, 0.08);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  transition: transform 0.15s, box-shadow 0.2s;
}
.trip-card:hover { box-shadow: 0 6px 22px rgba(150, 90, 80, 0.14); }
.trip-card:active { transform: scale(0.985); }
.trip-text { flex: 1; min-width: 0; }
.trip-name { margin: 0; font-size: 20px; font-weight: 700; color: var(--ink); }
.trip-date { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
.dday {
  flex-shrink: 0;
  padding: 4px 11px;
  border-radius: 999px;
  background: var(--fill);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
.trip-card.past { background: rgba(255, 255, 255, 0.55); }
.trip-card.past .trip-name { color: var(--muted); }
.trip-card.past .dday { background: rgba(150, 90, 80, 0.12); color: var(--muted); }
.empty {
  min-height: calc(100dvh - 200px);
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: var(--muted);
  font-size: 15px;
}
/* 첫 화면 이름 바꾸기 창 */
.backdrop { position: fixed; inset: 0; z-index: 100; background: rgba(90, 55, 50, 0.35); display: flex; align-items: center; justify-content: center; padding: 16px; }
.title-dialog { width: 100%; max-width: 360px; background: var(--bg); padding: 22px 22px 18px; display: flex; flex-direction: column; gap: 14px; }
.title-dialog h2 { margin: 0; font-size: 18px; font-weight: 800; }
.title-dialog input { padding: 12px 14px; border: 1px solid transparent; border-radius: 14px; background: #fff6f3; font: inherit; font-size: 16px; color: var(--ink); }
.title-dialog input:focus { outline: none; background: #fff; border-color: rgba(217, 151, 138, 0.7); box-shadow: 0 0 0 4px rgba(217, 151, 138, 0.16); }
.title-dialog .actions { display: flex; justify-content: flex-end; gap: 8px; }
.fade-enter-active { transition: opacity 0.28s; }
.fade-leave-active { transition: opacity 0.15s; }
.fade-enter, .fade-leave-to { opacity: 0; }
</style>
