<template>
  <!-- 아이폰처럼 위아래로 굴려서 고르는 시간 (시 · 분). 가운데 띠에 온 값이 선택됨 -->
  <div class="wheel" :class="{ invalid }" role="group" :aria-label="$t('시간')">
    <div class="band" aria-hidden="true" />
    <div
      ref="hours"
      class="col"
      role="listbox"
      :aria-label="$t('시')"
      tabindex="0"
      @scroll="onScroll('hours')"
      @keydown.up.prevent="step('hours', -1)"
      @keydown.down.prevent="step('hours', 1)"
    >
      <div class="pad" />
      <button
        v-for="(h, i) in hours"
        :key="h"
        type="button"
        class="item"
        :class="{ on: h === hour }"
        role="option"
        :aria-selected="h === hour"
        tabindex="-1"
        @click="scrollTo('hours', i, true)"
      >
        {{ h }}
      </button>
      <div class="pad" />
    </div>
    <span class="colon" aria-hidden="true">:</span>
    <div
      ref="minutes"
      class="col"
      role="listbox"
      :aria-label="$t('분')"
      tabindex="0"
      @scroll="onScroll('minutes')"
      @keydown.up.prevent="step('minutes', -1)"
      @keydown.down.prevent="step('minutes', 1)"
    >
      <div class="pad" />
      <button
        v-for="(m, i) in minutes"
        :key="m"
        type="button"
        class="item"
        :class="{ on: m === minute }"
        role="option"
        :aria-selected="m === minute"
        tabindex="-1"
        @click="scrollTo('minutes', i, true)"
      >
        {{ m }}
      </button>
      <div class="pad" />
    </div>
  </div>
</template>

<script>
const ITEM = 44 // 한 칸 높이(px) — CSS .item 높이와 같아야 함
const pad2 = n => String(n).padStart(2, '0')

export default {
  name: 'TimeWheel',
  props: {
    // 'HH:MM'
    value: { type: String, default: '' },
    invalid: { type: Boolean, default: false }
  },
  data () {
    const [h, m] = (this.value || '09:00').split(':')
    return { hour: pad2(Number(h) || 0), minute: pad2(Number(m) || 0) }
  },
  computed: {
    hours () { return Array.from({ length: 24 }, (_, i) => pad2(i)) },
    // 5분 단위. 예전에 저장된 값이 5분 단위가 아니면 그 값도 넣어 둠
    minutes () {
      const list = Array.from({ length: 12 }, (_, i) => pad2(i * 5))
      if (!list.includes(this.minute)) list.push(this.minute)
      return list.sort()
    }
  },
  watch: {
    value (v) {
      if (!v || v === `${this.hour}:${this.minute}`) return
      const [h, m] = v.split(':')
      this.hour = pad2(Number(h) || 0)
      this.minute = pad2(Number(m) || 0)
      this.$nextTick(() => this.sync(false))
    }
  },
  mounted () {
    this.sync(false)
    // 처음 값이 비어 있었으면 보이는 값(기본 시간)을 알려 줌
    if (!this.value) this.emit()
  },
  beforeDestroy () {
    clearTimeout(this.timer)
  },
  methods: {
    // 지금 값 위치로 두 바퀴를 맞춤
    sync (smooth) {
      this.scrollTo('hours', this.hours.indexOf(this.hour), smooth, true)
      this.scrollTo('minutes', this.minutes.indexOf(this.minute), smooth, true)
    },
    scrollTo (which, index, smooth, silent) {
      const el = this.$refs[which]
      if (!el || index < 0) return
      el.scrollTo({ top: index * ITEM, behavior: smooth ? 'smooth' : 'auto' })
      if (!silent) this.pick(which, index)
    },
    step (which, d) {
      const list = which === 'hours' ? this.hours : this.minutes
      const cur = list.indexOf(which === 'hours' ? this.hour : this.minute)
      const next = Math.max(0, Math.min(list.length - 1, cur + d))
      this.scrollTo(which, next, true)
    },
    // 굴리기를 멈추면 가운데 칸 값을 고름
    onScroll (which) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => {
        const el = this.$refs[which]
        if (!el) return
        this.pick(which, Math.round(el.scrollTop / ITEM))
      }, 90)
    },
    pick (which, index) {
      const list = which === 'hours' ? this.hours : this.minutes
      const v = list[Math.max(0, Math.min(list.length - 1, index))]
      if (which === 'hours') {
        if (v === this.hour) return
        this.hour = v
      } else {
        if (v === this.minute) return
        this.minute = v
      }
      this.emit()
    },
    emit () {
      this.$emit('input', `${this.hour}:${this.minute}`)
    }
  }
}
</script>

<style scoped>
.wheel {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 176px; /* 4칸 높이 → 가운데 띠 위아래로 1.5칸씩 보임 */
  /* 배경 네모 없이 가운데 띠만 */
  background: none;
  overflow: hidden;
  /* 위아래로 갈수록 흐려지게 */
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 30%, #000 70%, transparent 100%);
  mask-image: linear-gradient(to bottom, transparent 0, #000 30%, #000 70%, transparent 100%);
}
.wheel.invalid { box-shadow: inset 0 0 0 1.5px #c0583a; }
/* 가운데 선택 띠 */
.band {
  position: absolute;
  left: 12px;
  right: 12px;
  top: 50%;
  height: 44px;
  margin-top: -22px;
  border-radius: 14px;
  background: rgba(217, 151, 138, 0.18);
  box-shadow: inset 0 0 0 1px rgba(217, 151, 138, 0.35);
  pointer-events: none;
}
.col {
  position: relative;
  z-index: 1;
  width: 84px;
  height: 100%;
  overflow-y: auto;
  scroll-snap-type: y mandatory;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  outline: none;
}
.col::-webkit-scrollbar { display: none; }
.pad { height: 66px; } /* (176 - 44) / 2 : 첫·마지막 칸도 가운데로 올 수 있게 */
.item {
  display: block;
  width: 100%;
  height: 44px;
  border: none;
  background: none;
  scroll-snap-align: center;
  font: inherit;
  font-size: 22px;
  font-weight: 600;
  color: rgba(87, 66, 62, 0.35);
  cursor: pointer;
  transition: color 0.15s, transform 0.15s;
  font-variant-numeric: tabular-nums;
}
.item.on { color: var(--accent); font-size: 28px; font-weight: 800; }
.item:active { transform: none; }
.colon { position: relative; z-index: 1; font-size: 26px; font-weight: 800; color: var(--accent); margin-top: -3px; }
</style>
