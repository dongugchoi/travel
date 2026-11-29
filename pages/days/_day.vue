<template>
  <p class="muted">{{ $t('불러오는 중…') }}</p>
</template>

<script>
// 예전 주소 /days/N → 새 주소 /trips/japan-2026?day=N (처음 도쿄 여행)
export default {
  name: 'OldDayRedirect',
  created () {
    this.$router.replace({ path: '/trips/japan-2026', query: { day: this.$route.params.day } })
  }
}
</script>

<style scoped>
.muted { text-align: center; color: var(--muted); padding: 60px 0; }
</style>
