<template>
  <transition name="fade">
    <div v-if="open" class="backdrop">
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="trip-dialog-title">
        <header class="head">
          <h2 id="trip-dialog-title">{{ editing ? $t('여행 이름 수정') : $t('새 여행') }}</h2>
          <button type="button" class="x" :aria-label="$t('닫기')" @click="$emit('close')">×</button>
        </header>

        <form @submit.prevent="save">
          <label>
            <span>{{ $t('여행 이름 *') }}</span>
            <input ref="title" v-model="form.title" required>
          </label>
          <label>
            <span>{{ $t('도시') }}</span>
            <input v-model="form.destination">
          </label>
          <template v-if="!editing">
            <label>
              <span>{{ $t('가는 날 *') }}</span>
              <input v-model="form.startDate" type="date" required>
            </label>
            <label>
              <span>{{ $t('오는 날 *') }}</span>
              <input v-model="form.endDate" type="date" required :min="form.startDate">
              <small v-if="dateError" class="warn">{{ dateError }}</small>
            </label>
          </template>
          <p v-if="error" class="warn">{{ error }}</p>
          <footer class="actions">
            <button type="button" class="btn btn-glass" @click="$emit('close')">{{ $t('취소') }}</button>
            <button type="submit" class="btn btn-primary" :disabled="busy">{{ editing ? $t('저장') : $t('만들기') }}</button>
          </footer>
        </form>
      </div>
    </div>
  </transition>
</template>

<script>
// 새 여행 만들기 / 여행 이름·도시 고치기
export default {
  name: 'TripDialog',
  props: {
    open: { type: Boolean, default: false },
    // 있으면 "여행 정보 수정" (이름·도시만)
    trip: { type: Object, default: null },
    busy: { type: Boolean, default: false },
    error: { type: String, default: '' }
  },
  data () {
    return { form: { title: '', destination: '', startDate: '', endDate: '' }, dateError: '' }
  },
  computed: {
    editing () { return !!this.trip }
  },
  watch: {
    open (value) {
      if (!value) return
      this.dateError = ''
      this.form = this.trip
        ? { title: this.trip.title || '', destination: this.trip.destination || '', startDate: '', endDate: '' }
        : { title: '', destination: '', startDate: '', endDate: '' }
      this.$nextTick(() => this.$refs.title && this.$refs.title.focus())
    }
  },
  methods: {
    save () {
      if (!this.editing && this.form.endDate < this.form.startDate) {
        this.dateError = this.$t('오는 날이 가는 날보다 빨라요')
        return
      }
      this.$emit('save', { ...this.form })
    }
  }
}
</script>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(90, 55, 50, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.dialog {
  width: 100%;
  max-width: 400px;
  background: var(--bg);
  padding: 22px 24px;
}
.head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
.head h2 { margin: 0; font-size: 19px; font-weight: 700; }
.x { border: none; background: none; font-size: 26px; line-height: 1; color: var(--muted); cursor: pointer; }
form { display: flex; flex-direction: column; gap: 12px; }
label { display: flex; flex-direction: column; gap: 4px; }
label span { font-size: 12px; color: var(--muted); }
input {
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  font: inherit;
  font-size: 15px;
  min-height: 42px;
}
input:focus { outline: none; border-color: var(--accent); }
.warn { margin: 0; font-size: 12px; color: #c0583a; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.fade-enter-active { transition: opacity 0.28s; }
.fade-leave-active { transition: opacity 0.15s; }
.fade-enter, .fade-leave-to { opacity: 0; }
</style>
