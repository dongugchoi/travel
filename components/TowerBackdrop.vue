<template>
  <!-- 배경 사진: 파란 하늘 도쿄타워 (Unsplash 무료 이미지). 위에 아이보리 막을 덮어 글씨가 잘 보이게 -->
  <div class="backdrop" aria-hidden="true" :style="{ backgroundImage: `url(${src})` }" />
</template>

<script>
export default {
  name: 'TowerBackdrop',
  computed: {
    // GitHub Pages 에선 /travel/ 아래에 있으므로 router base 를 붙임
    src () {
      return `${this.$router.options.base || '/'}tower-day.jpg`
    }
  }
}
</script>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-size: cover;
  background-position: center 35%;
  background-repeat: no-repeat;
  /* 사진도 살짝 따뜻하게 (파란 하늘이 부드러운 색으로) */
  filter: sepia(0.22) saturate(1.05);
}
/* 크림·복숭아빛 막: 위는 진하게(글씨), 아래로 갈수록 사진이 더 보이게 */
.backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    rgba(255, 246, 242, 0.9) 0%,
    rgba(255, 236, 232, 0.8) 45%,
    rgba(252, 226, 220, 0.62) 100%
  );
}
</style>
