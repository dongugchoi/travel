<template>
  <!-- 일정 입력칸을 질문 카드로: "날짜와 시간" (날짜는 페이지가 slot 으로 넣음 + 시간) · "장소" (장소 + 할 일) -->
  <div class="schedule-form">
    <section class="edit-card">
      <h3 class="edit-card-title">{{ $t('날짜와 시간') }}</h3>
      <slot name="when" />
      <TimeWheel v-model="form.time" :invalid="timeError" @input="timeError = false" />
      <small v-if="timeError" class="warn">{{ $t('시간을 골라 주세요') }}</small>
      <!-- 페이지가 넣는 "이 날 일정" (지금 고른 시간을 slot 으로 넘겨줌) -->
      <slot name="after-time" :time="form.time" />
    </section>

    <section class="edit-card">
      <h3 class="edit-card-title">{{ $t('장소') }}</h3>
      <!-- 장소 검색 (자동완성) -->
      <div class="field place-field">
        <label for="place-search" class="lbl">{{ $t('장소 검색') }}</label>
        <input
          id="place-search"
          v-model="form.address"
          autocomplete="off"
          role="combobox"
          :aria-expanded="suggestions.length > 0"
          aria-controls="place-suggestions"
          @input="onSearchInput(); placeError = false"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter="onEnter"
        >
        <ul v-if="suggestions.length" id="place-suggestions" class="suggestions" role="listbox">
          <li
            v-for="(s, i) in suggestions"
            :key="i"
            role="option"
            :aria-selected="i === active"
            :class="{ active: i === active }"
            @mousedown.prevent="choose(s)"
          >
            <strong>{{ s.main }}</strong>
            <small>{{ s.secondary }}</small>
          </li>
        </ul>
        <!-- 고른 장소의 작은 지도 (무료 Embed 지도, 보기 전용) -->
        <div v-if="previewUrl" class="mini-map">
          <iframe
            :key="previewUrl"
            :src="previewUrl"
            :title="$t('장소 지도')"
            loading="lazy"
            @load="mapLoading = false"
            referrerpolicy="no-referrer-when-downgrade"
            tabindex="-1"
          />
          <!-- 지도 불러오는 동안 -->
          <div v-if="mapLoading" class="map-loading" role="status">
            <span class="spinner" aria-hidden="true" />
            <span>{{ $t('지도 불러오는 중…') }}</span>
          </div>
        </div>
        <small v-if="form.placeId" class="ok">{{ $t('지도 위치 확정') }}</small>
        <small v-else-if="searchError" class="warn">{{ searchError }}</small>
        <small v-else>{{ $t('목록에서 고르면 지도 위치가 정확해요') }}</small>
      </div>

      <label class="field">
        <span class="lbl">{{ $t('할 일 (선택)') }}</span>
        <input v-model="form.place" @input="placeError = false">
      </label>
      <small v-if="placeError" class="warn">{{ $t('장소를 검색하거나 할 일을 적어 주세요') }}</small>
    </section>
  </div>
</template>

<script>
import { importMapsLibrary } from '~/utils/googleMaps'

const emptyForm = () => ({
  // 종류·메모는 추가 창에서 뺌 (메모는 일정 아래 메모칸에서 씀)
  time: '', place: '', address: '', placeId: null, lat: null, lng: null, jaName: null, memo: ''
})

export default {
  name: 'ScheduleForm',
  props: {
    // 고칠 때 미리 채울 값 (새로 추가면 비어 있음)
    initial: { type: Object, default: null },
    // 이날 일정 장소들의 가운데 { lat, lng } — 있으면 그 근처 장소를 먼저 보여줌
    near: { type: Object, default: null }
  },
  data () {
    return {
      mapLoading: true,
      form: emptyForm(),
      suggestions: [],
      active: -1,
      searchError: '',
      timeError: false,
      placeError: false
    }
  },
  computed: {
    // 장소를 목록에서 골랐을 때만 (place_id 또는 좌표) 작은 지도 주소
    previewUrl () {
      const key = this.$config.googleMapsKey
      if (!key) return ''
      const q = this.form.placeId
        ? `place_id:${this.form.placeId}`
        : (this.form.lat != null && this.form.lng != null ? `${this.form.lat},${this.form.lng}` : '')
      if (!q) return ''
      return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&zoom=15&language=${this.$lang}`
    }
  },
  watch: {
    // 장소가 바뀌면 작은 지도를 다시 불러오는 동안 로딩 표시
    previewUrl (v) {
      if (v) this.mapLoading = true
    }
  },
  created () {
    this.form = { ...emptyForm(), ...(this.initial || {}) }
  },
  beforeDestroy () {
    clearTimeout(this.searchTimer)
  },
  methods: {
    // 페이지의 "저장" 버튼에서 부름. 시간이 없으면 시간 선택판을 열고 null
    validate () {
      if (!this.form.time) {
        this.timeError = true
        return null
      }
      // 할 일은 선택 (비워 두면 화면엔 장소 이름이 보임). 장소와 할 일이 둘 다 비면 안 됨
      const place = (this.form.place || '').trim()
      if (!place && !(this.form.address || '').trim()) {
        this.placeError = true
        return null
      }
      return { ...this.form, place }
    },

    // 글자를 칠 때마다 바로 부르지 않고 0.4초 멈추면 검색 (자동완성 요청 수 절약)
    onSearchInput () {
      this.form.placeId = null
      this.form.lat = null
      this.form.lng = null
      this.form.jaName = null
      this.searchError = ''
      clearTimeout(this.searchTimer)
      const text = this.form.address.trim()
      if (text.length < 2) {
        this.suggestions = []
        return
      }
      this.searchTimer = setTimeout(() => this.search(text), 400)
    },

    async search (text) {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } =
          await importMapsLibrary(this.$config.googleMapsKey, 'places')
        if (!this.sessionToken) this.sessionToken = new AutocompleteSessionToken()
        // 입력한 그대로 검색 (도시 이름을 앞에 붙이지 않음), 일본·한국 장소만
        const request = {
          input: text,
          sessionToken: this.sessionToken,
          language: this.$lang,
          includedRegionCodes: ['jp', 'kr']
        }
        // 이날 다른 일정이 있으면 그 근처(반경 30km)를 먼저 — 다른 곳도 검색은 됨
        if (this.near) request.locationBias = { center: this.near, radius: 30000 }
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        if (text !== this.form.address.trim()) return // 그 사이에 더 입력했으면 무시
        this.suggestions = suggestions
          .filter(s => s.placePrediction)
          .slice(0, 5)
          .map(s => ({
            prediction: s.placePrediction,
            main: s.placePrediction.mainText ? s.placePrediction.mainText.toString() : s.placePrediction.text.toString(),
            secondary: s.placePrediction.secondaryText ? s.placePrediction.secondaryText.toString() : ''
          }))
        this.active = -1
      } catch (e) {
        console.warn('[autocomplete]', e)
        this.suggestions = []
        this.searchError = this.$t('장소 검색을 쓸 수 없어요. 이름을 그대로 입력해도 돼요.')
      }
    },

    move (step) {
      if (!this.suggestions.length) return
      const n = this.suggestions.length
      this.active = (this.active + step + n) % n
    },
    onEnter (e) {
      if (this.suggestions.length && this.active >= 0) {
        e.preventDefault()
        this.choose(this.suggestions[this.active])
      }
    },

    async choose (s) {
      this.suggestions = []
      this.form.address = s.main
      try {
        const place = s.prediction.toPlace()
        await place.fetchFields({ fields: ['displayName', 'location'] })
        this.form.placeId = place.id
        this.form.lat = place.location.lat()
        this.form.lng = place.location.lng()
        // 일본어 화면용: 구글이 가진 일본어 장소 이름 (예: 센소지 → 浅草寺). 번역보다 정확
        const { Place } = await importMapsLibrary(this.$config.googleMapsKey, 'places')
        const ja = new Place({ id: place.id, requestedLanguage: 'ja' })
        await ja.fetchFields({ fields: ['displayName'] })
        this.form.jaName = ja.displayName || null
      } catch (e) {
        console.warn('[place]', e)
      }
      this.sessionToken = null // 장소를 고르면 검색 세션 끝
    }
  }
}
</script>

<style scoped>
.schedule-form { display: flex; flex-direction: column; gap: 12px; }
.lbl { font-size: 12px; color: var(--muted); }

form { display: flex; flex-direction: column; gap: 14px; }
label, .field { display: flex; flex-direction: column; gap: 4px; }
label span, .field-label { font-size: 12px; letter-spacing: 1px; color: var(--muted); }
.field small { font-size: 12px; color: var(--muted); }
.field small.ok { color: var(--sage); }
.field small.warn { color: var(--accent); }
input, select {
  padding: 12px 14px;
  border: 1px solid transparent;
  background: #fff6f3;
  border-radius: 14px;
  font-size: 15px;
  min-height: 46px;
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
}
input:focus, select:focus { outline: none; background: #fff; border-color: rgba(217, 151, 138, 0.7); box-shadow: 0 0 0 4px rgba(217, 151, 138, 0.16); }

.place-field { position: relative; }
/* 작은 지도: 둥근 모서리, 누르거나 끌 수 없음(미리보기) */
.mini-map {
  height: 150px;
  margin-top: 8px;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(217, 151, 138, 0.35);
  background: #fff6f3;
}
.mini-map { position: relative; }
.mini-map iframe { width: 100%; height: 100%; border: 0; display: block; pointer-events: none; }
.map-loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: #fff6f3;
  font-size: 12px;
  color: var(--muted);
}
.spinner {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 2.5px solid rgba(217, 151, 138, 0.25);
  border-top-color: #d9978a;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.suggestions {
  border-radius: 10px;
  overflow: hidden;
  position: absolute;
  top: 74px;
  left: 0;
  right: 0;
  z-index: 2;
  list-style: none;
  margin: 0;
  padding: 0;
  background: var(--bg);
  border: 1px solid var(--line);
  box-shadow: 0 12px 28px rgba(150, 90, 80, 0.18);
}
.suggestions li { padding: 8px 10px; cursor: pointer; border-bottom: 1px solid var(--line); }
.suggestions li:last-child { border-bottom: none; }
.suggestions li.active, .suggestions li:hover { background: var(--surface); }
.suggestions strong { display: block; font-size: 14px; }
.suggestions small { font-size: 12px; color: var(--muted); }


</style>
