import Vue from 'vue'
import trip from '~/data/trip'
import { buildLegs, routeKey, toWaypoint, computeRoute, MODES, isWalkLeg } from '~/utils/route'
import { collectTexts, translateToJa } from '~/utils/translate'

// 원본 데이터가 변경되지 않도록 복사해서 사용
const defaultTrip = () => JSON.parse(JSON.stringify(trip))

// 일본에서는 구글 API 가 대중교통 경로를 주지 않아 도보만 계산 (대중교통은 지도에서 확인)
export const COMPUTABLE_MODES = ['walking']

// 같은 구간을 동시에 두 번 계산하지 않도록
const inflight = new Set()
let translating = false

// 지금 로그인한 사람 이름: '동욱' / '유나' (목록에 없으면 구글 이름)
const scheduleAt = (state, day, index) => {
  const target = state.trip.days.find(d => d.day === day)
  return target && target.schedules[index]
}

// 화면용 댓글 목록 (데이터는 바꾸지 않음). 예전 한 칸짜리 메모는 1번으로
export function commentList (s) {
  if (Array.isArray(s.comments)) return s.comments
  return s.memo ? [{ text: s.memo, by: s.memoBy || '' }] : []
}

// 일정의 댓글 목록. 예전 한 칸짜리 메모(memo)가 있으면 1번 댓글로 옮김
export function commentsOf (s) {
  if (!Array.isArray(s.comments)) {
    Vue.set(s, 'comments', s.memo ? [{ text: s.memo, by: s.memoBy || '', at: '' }] : [])
    Vue.delete(s, 'memo')
    Vue.delete(s, 'memoBy')
  }
  return s.comments
}

const authorName = state => (state.user && (state.user.member || state.user.name)) || null

export const state = () => ({
  // 지금 열어 둔 여행 (trips 안의 한 개와 같은 객체)
  trip: defaultTrip(),
  tripId: null,
  // 모든 여행 [{ id, data }]
  trips: [],
  // 화면 아래 잠깐 뜨는 알림 { text, id }
  toast: null,
  // 첫 화면 제목 (두 분이 같이 바꿀 수 있음)
  appTitle: '',
  // 저장 상태: disabled(DB 미설정) | loading | saving | saved | error
  sync: 'loading',
  // 로그인한 사용자 { email, name, photo } 또는 null
  user: null,
  // 이 계정이 일정을 고칠 수 있는지 (Firestore 규칙의 편집자 목록에 있는지)
  canEdit: false,
  // 오늘 Routes API 상한에 걸렸는지
  routesBlocked: false,
  // 오늘 번역 API 상한에 걸렸는지
  translateBlocked: false,
  // 로그인 상태 확인이 끝났는지 (끝나기 전엔 로딩 화면)
  authChecked: false,
  // DB 에서 실제 일정을 다 불러왔는지 (그 전엔 견본 데이터라 화면에 안 보여줌)
  tripLoaded: false
})

export const getters = {
  days: state => state.trip.days,
  getDay: state => dayNumber =>
    state.trip.days.find(d => d.day === Number(dayNumber))
}

// '2026-12-12' + 1일 → '2026-12-13'
function nextDate (date) {
  const d = new Date(date + 'T00:00:00')
  d.setDate(d.getDate() + 1)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

// 날짜순으로 정렬하고 Day 번호(1, 2, 3…)와 여행 시작일·마지막 날을 다시 맞춤
function normalizeDays (trip) {
  const days = trip.days
  days.sort((a, b) => a.date.localeCompare(b.date))
  days.forEach((d, i) => { d.day = i + 1 })
  if (days.length) {
    trip.startDate = days[0].date
    trip.endDate = days[days.length - 1].date
  }
}

export const mutations = {
  SET_TRIP (state, trip) {
    state.trip = trip
  },
  SET_APP_TITLE (state, title) {
    state.appTitle = title || ''
  },
  SHOW_TOAST (state, text) {
    state.toast = { text, id: Date.now() }
  },
  SET_TRIPS (state, list) {
    list.forEach(t => normalizeDays(t.data))
    state.trips = list
  },
  // 여행 하나를 열기 (목록 안의 같은 객체를 쓰므로 고치면 목록에도 반영)
  OPEN_TRIP (state, id) {
    const found = state.trips.find(t => t.id === id)
    state.tripId = found ? id : null
    state.trip = found ? found.data : defaultTrip()
  },
  ADD_TRIP (state, { id, data }) {
    state.trips.push({ id, data })
  },
  REMOVE_TRIP (state, id) {
    state.trips = state.trips.filter(t => t.id !== id)
    if (state.tripId === id) {
      state.tripId = null
      state.trip = defaultTrip()
    }
  },
  // 여행 이름·도시 고치기
  UPDATE_TRIP_INFO (state, { title, destination }) {
    state.trip.title = (title || '').trim()
    state.trip.destination = (destination || '').trim()
  },
  // 일정을 다른 날로 옮기기 (메모·쓴 사람은 그대로)
  MOVE_SCHEDULE (state, { fromDay, index, toDay, schedule }) {
    const from = state.trip.days.find(d => d.day === fromDay)
    const to = state.trip.days.find(d => d.day === toDay)
    if (!from || !to || !from.schedules[index]) return
    const [old] = from.schedules.splice(index, 1)
    const moved = { ...old, ...schedule }
    if (!schedule.placeId) { delete moved.placeId; delete moved.lat; delete moved.lng }
    to.schedules.push(moved)
    to.schedules.sort((a, b) => a.time.localeCompare(b.time))
  },
  // 마지막 날 다음 날짜로 하루 추가 + 여행 마지막 날짜도 같이 바꿈
  ADD_DAY (state) {
    const days = state.trip.days
    normalizeDays(state.trip)
    const last = days[days.length - 1]
    const date = last ? nextDate(last.date) : state.trip.startDate
    days.push({
      day: days.length + 1,
      date,
      region: last ? last.region : '',
      title: '자유 일정',
      schedules: []
    })
    normalizeDays(state.trip)
  },
  // 하루 삭제 (마지막 하나도 지울 수 있음). 그 날만 지우고 다른 날짜는 그대로 둠
  // (Day 번호만 1부터 다시 매기고, 시작일·마지막 날을 맞춤)
  REMOVE_DAY (state, dayNumber) {
    const days = state.trip.days
    const index = days.findIndex(d => d.day === dayNumber)
    if (index < 0) return
    days.splice(index, 1)
    normalizeDays(state.trip)
  },
  // 날짜 정보 고치기: 제목·날짜·도시. 날짜가 바뀌면 순서와 Day 번호를 다시 맞춤
  UPDATE_DAY (state, { day, title, date, region }) {
    const target = state.trip.days.find(d => d.day === day)
    if (!target) return
    target.title = (title || '').trim()
    target.region = (region || '').trim()
    if (date) target.date = date
    normalizeDays(state.trip)
  },
  SET_SYNC (state, status) {
    state.sync = status
  },
  SET_USER (state, user) {
    state.user = user
  },
  SET_CAN_EDIT (state, value) {
    state.canEdit = value
  },
  SET_ROUTES_BLOCKED (state, value) {
    state.routesBlocked = value
  },
  SET_TRIP_LOADED (state, value) {
    state.tripLoaded = value
  },
  SET_AUTH_CHECKED (state, value) {
    state.authChecked = value
  },
  SET_TRANSLATE_BLOCKED (state, value) {
    state.translateBlocked = value
  },
  // 번역 사전에 추가 { '한국어': '日本語' }
  MERGE_TR (state, entries) {
    state.trip = { ...state.trip, tr: { ...(state.trip.tr || {}), ...entries } }
  },
  // 더 이상 쓰지 않는 글자의 번역은 지움
  PRUNE_TR (state, keep) {
    const tr = state.trip.tr || {}
    const next = {}
    keep.forEach((k) => { if (tr[k] !== undefined) next[k] = tr[k] })
    state.trip = { ...state.trip, tr: next }
  },
  ADD_SCHEDULE (state, { day, schedule }) {
    const target = state.trip.days.find(d => d.day === day)
    if (target) {
      target.schedules.push(schedule)
      target.schedules.sort((a, b) => a.time.localeCompare(b.time))
    }
  },
  // 일정마다 댓글형 메모 (1. 2. 3. …) — 추가 / 고치기 / 지우기
  ADD_COMMENT (state, { day, index, text, by }) {
    const s = scheduleAt(state, day, index)
    const t = (text || '').trim()
    if (!s || !t) return
    commentsOf(s).push({ text: t, by: by || '', at: new Date().toISOString() })
  },
  UPDATE_COMMENT (state, { day, index, ci, text }) {
    const s = scheduleAt(state, day, index)
    const t = (text || '').trim()
    const c = s && commentsOf(s)[ci]
    if (c && t) c.text = t
  },
  REMOVE_COMMENT (state, { day, index, ci }) {
    const s = scheduleAt(state, day, index)
    if (s) commentsOf(s).splice(ci, 1)
  },
  // 일정 고치기 (시간·할 일·장소). 메모·작성자는 그대로 두고, 시간순 다시 정렬
  UPDATE_SCHEDULE (state, { day, index, schedule }) {
    const target = state.trip.days.find(d => d.day === day)
    const s = target && target.schedules[index]
    if (!s) return
    Object.assign(s, schedule)
    // 장소를 바꿨는데 지도 위치가 없으면 예전 위치를 지움
    if (!schedule.placeId) { delete s.placeId; delete s.lat; delete s.lng }
    target.schedules.sort((a, b) => a.time.localeCompare(b.time))
  },
  REMOVE_SCHEDULE (state, { day, index }) {
    const target = state.trip.days.find(d => d.day === day)
    if (target) target.schedules.splice(index, 1)
  },
  SET_ROUTE (state, { day, key, info }) {
    const target = state.trip.days.find(d => d.day === day)
    if (!target) return
    target.routes = { ...(target.routes || {}), [key]: info }
  },
  // 지금 일정에 없는 구간의 캐시는 지움
  PRUNE_ROUTES (state, { day, keep }) {
    const target = state.trip.days.find(d => d.day === day)
    if (!target || !target.routes) return
    const next = {}
    Object.keys(target.routes).forEach((k) => { if (keep.includes(k)) next[k] = target.routes[k] })
    target.routes = next
  }
}

export const actions = {
  // 저장이 끝난 뒤 알림: 실패했으면 실패 알림
  notify ({ state, commit }, text) {
    commit('SHOW_TOAST', state.sync === 'error' ? '저장하지 못했어요' : text)
  },

  // Firestore 에서 모든 여행 불러오기
  async loadTrips ({ commit }) {
    if (!this.$tripDb) return
    commit('SET_SYNC', 'loading')
    try {
      const [list, settings] = await Promise.all([this.$tripDb.loadAll(), this.$tripDb.loadSettings()])
      commit('SET_TRIPS', list)
      if (settings && settings.title) commit('SET_APP_TITLE', settings.title)
      commit('SET_SYNC', 'saved')
      commit('SET_TRIP_LOADED', true)
    } catch (e) {
      console.error('[firestore] 불러오기 실패', e)
      commit('SET_SYNC', 'error')
    }
  },

  // 여행 하나 열기 (여행 페이지에 들어갈 때)
  openTrip ({ state, commit, dispatch }, id) {
    if (state.tripId === id) return
    commit('OPEN_TRIP', id)
    if (state.tripId) dispatch('ensureTranslations')
  },

  // 새 여행: 시작~끝 날짜만큼 날짜를 만들어 둠 (최대 31일)
  async createTrip ({ state, commit, dispatch }, { title, destination, startDate, endDate }) {
    if (!state.canEdit || !this.$tripDb) return null
    const id = 'trip-' + Date.now().toString(36)
    const days = []
    let d = startDate
    while (d && d <= (endDate || startDate) && days.length < 31) {
      days.push({ day: days.length + 1, date: d, region: (destination || '').trim(), title: '자유 일정', schedules: [] })
      d = nextDate(d)
    }
    const data = { title: (title || '').trim(), destination: (destination || '').trim(), startDate, endDate: endDate || startDate, days, tr: {} }
    commit('SET_SYNC', 'saving')
    try {
      await this.$tripDb.save(id, data)
    } catch (e) {
      console.error('[firestore] 새 여행 저장 실패', e)
      commit('SET_SYNC', 'error')
      throw e
    }
    commit('ADD_TRIP', { id, data })
    commit('SET_SYNC', 'saved')
    commit('OPEN_TRIP', id)
    dispatch('ensureTranslations')
    return id
  },

  // 첫 화면 제목 바꾸기
  async saveAppTitle ({ state, commit }, title) {
    if (!state.canEdit || !this.$tripDb) return
    const clean = (title || '').trim().slice(0, 30)
    const before = state.appTitle
    commit('SET_APP_TITLE', clean)
    try {
      await this.$tripDb.saveSettings({ title: clean })
      commit('SHOW_TOAST', '저장했어요')
    } catch (e) {
      console.error('[firestore] 제목 저장 실패', e)
      commit('SET_APP_TITLE', before)
      commit('SHOW_TOAST', '저장하지 못했어요')
    }
  },

  async updateTripInfo ({ state, commit, dispatch }, payload) {
    if (!state.canEdit) return
    commit('UPDATE_TRIP_INFO', payload)
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },

  async removeTrip ({ state, commit }, id) {
    if (!state.canEdit || !this.$tripDb) return
    await this.$tripDb.remove(id)
    commit('REMOVE_TRIP', id)
  },

  // 수정 페이지 저장: 같은 날이면 고치고, 다른 날을 고르면 그날로 옮김
  async saveScheduleAt ({ state, commit, dispatch }, { fromDay, index, toDay, schedule }) {
    if (!state.canEdit) return
    const { jaName, ...rest } = schedule
    if (jaName && rest.address) commit('MERGE_TR', { [rest.address.trim()]: jaName })
    if (fromDay === toDay) commit('UPDATE_SCHEDULE', { day: fromDay, index, schedule: rest })
    else commit('MOVE_SCHEDULE', { fromDay, index, toDay, schedule: rest })
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },

  async saveTrip ({ commit, state }) {
    if (!this.$tripDb || !state.canEdit || !state.tripId) return
    commit('SET_SYNC', 'saving')
    try {
      await this.$tripDb.save(state.tripId, state.trip)
      commit('SET_SYNC', 'saved')
    } catch (e) {
      console.error('[firestore] 저장 실패', e)
      commit('SET_SYNC', 'error')
    }
  },

  async addDay ({ state, commit, dispatch }) {
    if (!state.canEdit) return
    commit('ADD_DAY')
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },

  async removeDay ({ state, commit, dispatch }, dayNumber) {
    if (!state.canEdit) return
    commit('REMOVE_DAY', dayNumber)
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },

  async addSchedule ({ state, commit, dispatch }, { day, schedule }) {
    // 장소 검색으로 고른 장소는 구글의 일본어 이름(jaName)을 번역 대신 씀 (더 정확)
    const { jaName, ...rest } = schedule
    // 일정을 추가한 사람
    const by = authorName(state)
    if (by) rest.by = by
    if (jaName && rest.address) commit('MERGE_TR', { [rest.address.trim()]: jaName })
    commit('ADD_SCHEDULE', { day, schedule: rest })
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },

  // 아직 번역 안 된 글자만 모아서 일본어로 번역하고 저장 (편집자만 → 남이 한도를 쓰지 않음)
  async ensureTranslations ({ state, commit, dispatch }) {
    const apiKey = this.$config.googleMapsKey
    if (!apiKey || !state.canEdit || !state.tripId || state.translateBlocked || translating) return
    translating = true
    try {
      const texts = collectTexts(state.trip)
      const tr = state.trip.tr || {}
      const missing = texts.filter(t => tr[t] === undefined)
      const stale = Object.keys(tr).some(k => !texts.includes(k))
      if (!missing.length && !stale) return

      if (missing.length) {
        const result = await translateToJa(apiKey, missing)
        commit('MERGE_TR', result)
      }
      commit('PRUNE_TR', texts)
      await dispatch('saveTrip')
    } catch (e) {
      console.warn('[translate]', e.message)
      // 429: 하루 상한 도달, 403: 권한/키 문제 → 오늘은 더 부르지 않음
      if (e.status === 429 || e.status === 403) commit('SET_TRANSLATE_BLOCKED', true)
    } finally {
      translating = false
    }
  },

  async addComment ({ state, commit, dispatch }, payload) {
    if (!state.canEdit) return
    commit('ADD_COMMENT', { ...payload, by: authorName(state) })
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },
  async updateComment ({ state, commit, dispatch }, payload) {
    if (!state.canEdit) return
    commit('UPDATE_COMMENT', payload)
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },
  async removeComment ({ state, commit, dispatch }, payload) {
    if (!state.canEdit) return
    commit('REMOVE_COMMENT', payload)
    await dispatch('saveTrip')
  },

  // 날짜 정보 고치기. 바뀐 뒤의 Day 번호를 돌려줌 (날짜가 바뀌면 번호가 달라질 수 있음)
  async updateDay ({ state, commit, dispatch }, payload) {
    if (!state.canEdit) return payload.day
    const target = state.trip.days.find(d => d.day === payload.day)
    commit('UPDATE_DAY', payload)
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
    return target ? target.day : payload.day
  },

  async updateSchedule ({ state, commit, dispatch }, { day, index, schedule }) {
    if (!state.canEdit) return
    const { jaName, ...rest } = schedule
    if (jaName && rest.address) commit('MERGE_TR', { [rest.address.trim()]: jaName })
    commit('UPDATE_SCHEDULE', { day, index, schedule: rest })
    await dispatch('saveTrip')
    dispatch('ensureTranslations')
  },

  async removeSchedule ({ commit, dispatch }, payload) {
    commit('REMOVE_SCHEDULE', payload)
    await dispatch('saveTrip')
  },

  // 그날 구간들의 이동 시간·거리를 계산해서 캐시에 저장 (이미 계산한 구간은 다시 부르지 않음)
  async ensureRoutes ({ state, getters, commit, dispatch }, { day, mode }) {
    const apiKey = this.$config.googleMapsKey
    const target = getters.getDay(day)
    if (!apiKey || !target || !COMPUTABLE_MODES.includes(mode)) return
    // 편집자(두 분)만 계산 → 결과가 저장되어 다른 사람은 저장된 값만 봄. 남이 한도를 쓰지 않게 함
    if (!state.canEdit) return

    // 도보로 가는 구간만 계산 (지하철·버스·택시는 거리로 대략 추정, API 안 씀)
    const legs = buildLegs(target.schedules, target.region).filter(isWalkLeg)
    const keep = []
    legs.forEach((leg) => {
      MODES.forEach(m => keep.push(routeKey(m.value, leg.from, leg.to, target.region)))
    })
    const before = Object.keys(target.routes || {}).length
    commit('PRUNE_ROUTES', { day, keep })
    let changed = Object.keys(target.routes || {}).length !== before

    for (const leg of legs) {
      if (state.routesBlocked) break
      const key = routeKey(mode, leg.from, leg.to, target.region)
      if ((target.routes && target.routes[key]) || inflight.has(key)) continue
      inflight.add(key)
      try {
        const info = await computeRoute(
          apiKey,
          toWaypoint(leg.from, target.region),
          toWaypoint(leg.to, target.region),
          mode
        )
        commit('SET_ROUTE', { day, key, info })
        changed = true
      } catch (e) {
        console.warn('[routes]', e.message)
        // 429: 하루 상한 도달, 403: 권한/키 문제 → 오늘은 더 부르지 않음
        if (e.status === 429 || e.status === 403) commit('SET_ROUTES_BLOCKED', true)
      } finally {
        inflight.delete(key)
      }
    }

    if (changed) await dispatch('saveTrip')
  },

  // 지도 다이얼로그에서 쓰는 한 구간 경로 (캐시 우선, 없으면 계산)
  async routeFor ({ state, getters, commit, dispatch }, { day, leg, mode }) {
    const target = getters.getDay(day)
    const key = routeKey(mode, leg.from, leg.to, target.region)
    if (target.routes && target.routes[key]) return target.routes[key]
    if (state.routesBlocked) throw Object.assign(new Error('오늘 경로 계산 한도에 도달했어요'), { status: 429 })
    try {
      const info = await computeRoute(
        this.$config.googleMapsKey,
        toWaypoint(leg.from, target.region),
        toWaypoint(leg.to, target.region),
        mode
      )
      commit('SET_ROUTE', { day, key, info })
      dispatch('saveTrip')
      return info
    } catch (e) {
      if (e.status === 429 || e.status === 403) commit('SET_ROUTES_BLOCKED', true)
      throw e
    }
  }
}
