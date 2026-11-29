<template>
  <!-- 일정 상세 (보기 전용): 시간·장소, 다음까지 이동, 메모, 지도·수정 -->
  <transition name="sheet">
    <div v-if="open && schedule" class="backdrop">
      <!-- 바깥을 눌러도 닫히지 않음 (위 ×, 뒤로가기 스와이프, Esc 로 닫기) -->
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="$t('일정 상세')">
        <div class="grab" aria-hidden="true" />
        <button type="button" class="close" :aria-label="$t('닫기')" @click="$emit('close')">×</button>
        <p class="tm">{{ schedule.time }}</p>
        <h2 class="nm">{{ $tx(schedule.place || schedule.address) }}</h2>
        <p v-if="schedule.place && schedule.address && schedule.address !== schedule.place" class="addr">{{ $tx(schedule.address) }}</p>
        <p v-if="arriveText" class="sub">{{ arriveText }}</p>
        <p v-if="nextText" class="sub">{{ nextText }}</p>

        <!-- 메모: 이름 · 내용 한 줄씩 -->
        <ul v-if="comments.length" class="memos">
          <li v-for="(c, ci) in comments" :key="ci">
            <span class="who">{{ c.by ? $t(c.by) : '' }}</span>
            <span class="txt">{{ $tx(c.text) }}</span>
            <button v-if="canEdit" type="button" class="del" :aria-label="$t('메모 삭제')" @click="$emit('comment-remove', ci)">×</button>
          </li>
        </ul>
        <form v-if="canEdit" class="reply" @submit.prevent="send">
          <input v-model="reply" :aria-label="$t('메모 달기')" :placeholder="$t('메모 달기')" @keydown.enter.prevent="send">
          <button v-if="reply.trim()" type="submit" class="send">{{ $t('등록') }}</button>
        </form>

        <div class="acts">
          <button type="button" class="btn btn-primary" @click="$emit('map')">{{ $t('지도') }}</button>
          <a v-if="transitLink" :href="transitLink" target="_blank" rel="noopener" class="btn btn-glass">{{ transitText }}</a>
          <button v-if="canEdit" type="button" class="btn btn-glass" @click="$emit('edit')">{{ $t('수정') }}</button>
        </div>
      </div>
    </div>
  </transition>
</template>

<script>
import { commentList } from '~/store'
import { googleMapsDirLink, moveLabel } from '~/utils/route'

export default {
  name: 'ScheduleSheet',
  props: {
    open: { type: Boolean, default: false },
    schedule: { type: Object, default: null },
    prev: { type: Object, default: null },
    // 바로 다음 일정 (여기서 지하철 등으로 가는 길 링크용)
    next: { type: Object, default: null },
    // "이 장소까지 지하철 약 25분" / "다음 장소까지 도보 8분"
    arriveText: { type: String, default: '' },
    nextText: { type: String, default: '' },
    region: { type: String, default: '' },
    canEdit: { type: Boolean, default: false }
  },
  data () {
    return { reply: '' }
  },
  computed: {
    comments () { return this.schedule ? commentList(this.schedule) : [] },
    moveType () { return (this.schedule && this.schedule.move && this.schedule.move.type) || 'walk' },
    // 지하철·버스·기차로 오는 일정이면: 구글 지도 앱에서 앞 일정 → 여기 대중교통 길
    transitLink () {
      if (!this.prev || !['subway', 'bus', 'train'].includes(this.moveType)) return ''
      return googleMapsDirLink([this.prev, this.schedule], 'transit', this.region)
    },
    transitText () {
      return this.$t('{m} 길 보기', { m: this.$t(moveLabel(this.moveType)) })
    }
  },
  watch: {
    open (v) {
      if (v) this.reply = ''
      if (v) document.addEventListener('keydown', this.onKey, true)
      else document.removeEventListener('keydown', this.onKey, true)
    }
  },
  beforeDestroy () {
    document.removeEventListener('keydown', this.onKey, true)
  },
  methods: {
    onKey (e) { if (e.key === 'Escape') this.$emit('close') },
    send () {
      const text = this.reply.trim()
      if (!text) return
      this.$emit('comment-add', text)
      this.reply = ''
    }
  }
}
</script>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(90, 55, 50, 0.3);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.sheet {
  width: 100%;
  max-width: 520px;
  max-height: 85dvh;
  overflow-y: auto;
  background: #fffaf8;
  border-radius: 24px 24px 0 0;
  padding: 10px 22px calc(18px + env(safe-area-inset-bottom));
  text-align: center;
  box-shadow: 0 -8px 30px rgba(150, 90, 80, 0.18);
}
.sheet { position: relative; }
.grab { width: 38px; height: 4px; border-radius: 2px; background: #ddd6c8; margin: 0 auto 14px; }
.close { position: absolute; top: 10px; right: 14px; border: none; background: none; font-size: 26px; line-height: 1; color: #b8b2a5; cursor: pointer; }
.tm { margin: 0; font-size: 14px; font-style: italic; color: var(--accent); }
.nm { margin: 2px 0 0; font-size: 22px; font-weight: 700; color: var(--ink); word-break: keep-all; }
.addr { margin: 3px 0 0; font-size: 13px; color: var(--muted); }
.sub { margin: 4px 0 0; font-size: 13px; color: #a08a85; }
.memos { list-style: none; margin: 16px 0 0; padding: 12px 0 0; border-top: 1px solid #eee7da; text-align: left; }
.memos li { display: flex; align-items: baseline; gap: 8px; padding: 4px 0; font-size: 14px; line-height: 1.6; }
.who { flex-shrink: 0; min-width: 28px; font-size: 12px; color: #a08a85; }
.txt { flex: 1; min-width: 0; white-space: pre-line; word-break: break-word; color: var(--ink); }
.del { border: none; background: none; color: #b8b2a5; font-size: 18px; line-height: 1; cursor: pointer; padding: 0 2px; }
.del:hover { color: #c0583a; }
.reply { display: flex; gap: 8px; align-items: center; margin: 8px 0 0; }
.reply input {
  flex: 1;
  min-width: 0;
  border: none;
  border-bottom: 1px solid #e3dccd;
  background: none;
  padding: 8px 2px;
  font: inherit;
  font-size: 14px;
  color: var(--ink);
}
.reply input:focus { outline: none; border-bottom-color: var(--accent); }
.send { border: none; background: none; color: var(--accent); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.acts { display: flex; gap: 8px; margin-top: 18px; }
.acts .btn { flex: 1; padding: 11px 0; font-size: 14px; }

.sheet-enter-active, .sheet-leave-active { transition: opacity 0.25s; }
.sheet-enter-active .sheet, .sheet-leave-active .sheet { transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1); }
.sheet-enter, .sheet-leave-to { opacity: 0; }
.sheet-enter .sheet, .sheet-leave-to .sheet { transform: translateY(100%); }
</style>
