<template>
  <header class="app-header">
    <div class="inner" :class="{ sub: !isHome }">
      <!-- 처음 화면: "우리 여행" / 여행 안: ← · 여행 이름(가운데) · ⋯ -->
      <!-- 저장 상태는 제목 색으로: 저장 중 회색 → 저장됨 초록 / 실패 빨강 -->
      <!-- 첫 화면 제목: 편집자는 눌러서 이름을 바꿀 수 있음 -->
      <button v-if="isHome && canEdit && !locked" type="button" class="logo logo-btn" :class="logoState" :title="$t('눌러서 이름 바꾸기')" @click="openRouteDialog('apptitle')">{{ appTitle || $t('우리 여행') }}</button>
      <NuxtLink v-else-if="isHome" to="/" class="logo" :class="logoState" :title="label ? $t(label) : null">{{ appTitle || $t('우리 여행') }}</NuxtLink>
      <template v-else>
        <button type="button" class="back" :aria-label="$t('여행 목록')" @click="goBack">
          <span class="back-arrow" aria-hidden="true">←</span>
        </button>
        <span class="logo center" :class="logoState" :title="label ? $t(label) : null">{{ tripTitle }}</span>
      </template>

      <div class="right">
        <template v-if="isHome || locked">
          <!-- 구글 계정 사진: 누르면 로그아웃 버튼이 나옴 -->
          <button
            v-if="authReady && user && user.photo"
            type="button"
            class="avatar-btn"
            :aria-label="$t('계정')"
            @click="showAccount = !showAccount"
          >
            <img :src="user.photo" alt="" class="avatar" referrerpolicy="no-referrer">
          </button>
          <button v-if="authReady && user && showAccount" type="button" class="btn btn-chip" @click="signOut">{{ $t('로그아웃') }}</button>

          <!-- 언어 버튼 하나: 지금 언어가 보이고, 누르면 다른 언어로 바뀜 -->
          <button
            type="button"
            class="btn btn-chip lang"
            :lang="currentLang.value"
            :aria-label="$t('언어')"
            @click="setLang(otherLang.value)"
          >
            {{ currentLang.label }}
          </button>

          <button v-if="authReady && !user" type="button" class="btn btn-chip auth-btn" @click="signIn">{{ $t('로그인') }}</button>
          <button v-else-if="canEdit && !locked" type="button" class="btn btn-primary btn-sm new-trip" @click="openNewTrip">{{ $t('+ 새 여행') }}</button>
        </template>
        <!-- 여행 안: ⋯ 메뉴 -->
        <button v-else type="button" class="more" :aria-label="$t('메뉴')" @click="openMenu">⋯</button>
      </div>
    </div>
    <p v-if="authError" class="auth-error">{{ authError }}</p>
  </header>
</template>

<script>
import { mapState } from 'vuex'
import { LANGS, setLang } from '~/plugins/i18n'
import routeDialog from '~/mixins/routeDialog'

const LABELS = {
  loading: '불러오는 중…',
  saving: '저장 중…',
  saved: '저장됨',
  error: '저장 실패',
  disabled: '저장 안 됨 (DB 미설정)'
}

export default {
  name: 'AppHeader',
  mixins: [routeDialog],
  data () {
    return { authError: '', authReady: false, langs: LANGS, showAccount: false }
  },
  mounted () {
    this.authReady = !!this.$tripAuth
  },
  computed: {
    ...mapState(['sync', 'user', 'canEdit', 'authChecked', 'tripLoaded', 'trip', 'tripId', 'appTitle']),
    // 로그인 안내 화면일 때 (레이아웃과 같은 조건)
    locked () {
      if (this.sync === 'disabled') return false
      return !this.authChecked || !this.canEdit || !this.tripLoaded
    },
    tripTitle () {
      return this.tripId ? (this.$tx(this.trip.title || this.trip.destination) || this.$t('여행')) : ''
    },
    currentLang () {
      return this.langs.find(l => l.value === this.$lang) || this.langs[0]
    },
    otherLang () {
      return this.langs.find(l => l.value !== this.$lang) || this.langs[0]
    },
    isHome () {
      return this.$route.path === '/'
    },
    logoState () {
      return this.label ? 'is-' + this.sync : ''
    },
    label () {
      // 로그인 안 했으면 "저장됨" 대신 아무것도 안 보여줌
      if (!this.canEdit && (this.sync === 'saved' || this.sync === 'saving')) return ''
      return LABELS[this.sync] || ''
    }
  },
  methods: {
    setLang,
    // 여행 목록에서 왔으면 진짜 뒤로가기(아이폰 스와이프와 같게), 아니면 목록으로
    goBack () {
      const from = this.$nuxt && this.$nuxt.context && this.$nuxt.context.from
      if (from && from.path === '/') this.$router.back()
      else this.$router.push('/')
    },
    openNewTrip () {
      this.openRouteDialog('trip')
    },
    openMenu () {
      this.openRouteDialog('menu')
    },
    async signIn () {
      this.authError = ''
      try {
        await this.$tripAuth.signIn()
      } catch (e) {
        if (e && e.code === 'auth/popup-closed-by-user') return
        this.authError = this.$t('로그인하지 못했어요. 팝업 차단을 확인해 주세요.')
      }
    },
    signOut () {
      this.$tripAuth.signOut()
    }
  }
}
</script>

<style scoped>
.app-header {
  border-bottom: 1px solid var(--line);
  /* 밝은 유리처럼 비치는 헤더 */
  background: rgba(255, 246, 242, 0.72);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  padding-top: env(safe-area-inset-top);
}
.inner {
  max-width: 760px;
  margin: 0 auto;
  padding: 10px 16px;
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.logo { font-size: 18px; font-weight: 800; letter-spacing: 1px; color: var(--ink); transition: color 0.4s; }
.logo-btn { border: none; background: none; padding: 4px 0; font-family: inherit; cursor: pointer; text-align: left; max-width: 52vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.logo-btn:hover { opacity: 0.75; }
/* 여행 안: [←] [여행 이름(가운데)] [⋯] */
.inner.sub { display: grid; grid-template-columns: 44px 1fr 44px; }
.inner.sub .right { justify-self: end; }
.logo.center {
  justify-self: center;
  max-width: 100%;
  font-size: 16px;
  letter-spacing: 0.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.back, .more {
  width: 40px;
  height: 40px;
  border: none;
  border-radius: 50%;
  background: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font: inherit;
  font-size: 22px;
  line-height: 1;
  color: var(--ink);
  cursor: pointer;
}
.back { justify-self: start; }
.back:hover, .more:hover { background: rgba(150, 90, 80, 0.06); }
.logo.is-loading,
.logo.is-saving { color: var(--muted); }
.logo.is-saved { color: var(--ink); }
.logo.is-error,
.logo.is-disabled { color: #c0583a; }
.right { display: flex; align-items: center; gap: 8px; }
/* 언어가 바뀌어도 버튼 위치가 움직이지 않게 너비 고정 */
.lang { width: 64px; padding-left: 0; padding-right: 0; }
.avatar-btn { border: none; background: none; padding: 0; cursor: pointer; display: inline-flex; }
.avatar { width: 28px; height: 28px; border-radius: 50%; box-shadow: 0 0 0 2px #fff; }
.auth-btn { width: 80px; padding-left: 0; padding-right: 0; }
@media (max-width: 480px) {
  .right { gap: 6px; }
  .app-header .lang { width: 54px; }
}
.auth-error {
  max-width: 760px;
  margin: 0 auto;
  padding: 0 16px 10px;
  font-size: 12px;
  color: #c0583a;
}
</style>
