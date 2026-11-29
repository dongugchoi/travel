<template>
  <!-- 화면 아래 잠깐 떴다 사라지는 알림 ("저장했어요" 등) -->
  <transition name="toast">
    <div v-if="visible" :key="toast.id" class="toast" role="status" aria-live="polite">
      {{ $t(toast.text) }}
    </div>
  </transition>
</template>

<script>
import { mapState } from 'vuex'

export default {
  name: 'Toast',
  data () {
    return { visible: false }
  },
  computed: {
    ...mapState(['toast'])
  },
  watch: {
    toast (v) {
      if (!v) return
      this.visible = true
      clearTimeout(this.timer)
      this.timer = setTimeout(() => { this.visible = false }, 1800)
    }
  },
  beforeDestroy () {
    clearTimeout(this.timer)
  }
}
</script>

<style scoped>
.toast {
  position: fixed;
  left: 50%;
  bottom: calc(96px + env(safe-area-inset-bottom));
  z-index: 200;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--fill);
  color: #fff;
  font-size: 14px;
  white-space: nowrap;
  box-shadow: 0 10px 26px rgba(150, 90, 80, 0.3);
  pointer-events: none;
}
.toast-enter-active { transition: opacity 0.25s, transform 0.35s cubic-bezier(0.3, 1.4, 0.5, 1); }
.toast-leave-active { transition: opacity 0.25s, transform 0.25s; }
.toast-enter, .toast-leave-to { opacity: 0; transform: translate(-50%, 16px); }
</style>
