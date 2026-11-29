// 브라우저에서만 실행되는 Firebase 초기화 (Firestore + 구글 로그인)
// .env 에 FIREBASE_* 값이 없으면 Firestore 없이 data/trip.js 기본 일정만 보여줍니다.
import { initializeApp } from 'firebase/app'
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs } from 'firebase/firestore'
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth'
import { memberName } from '~/utils/members'

// 예전부터 쓰던 첫 여행 (도쿄). 여행 목록을 못 읽을 때(규칙이 아직 한 여행만 허용) 이것만 불러옴
export const TRIP_DOC_ID = 'japan-2026'

export default ({ $config, store }, inject) => {
  const cfg = $config.firebase || {}
  if (!cfg.apiKey || !cfg.projectId || !cfg.appId) {
    store.commit('SET_SYNC', 'disabled')
    inject('tripDb', null)
    inject('tripAuth', null)
    return
  }

  const app = initializeApp({
    apiKey: cfg.apiKey,
    authDomain: `${cfg.projectId}.firebaseapp.com`,
    projectId: cfg.projectId,
    appId: cfg.appId
  })
  const db = getFirestore(app)
  const auth = getAuth(app)
  const tripRef = id => doc(db, 'trips', id)

  // 여행 여러 개: trips/{여행 id} 문서 하나 = 여행 하나
  inject('tripDb', {
    // 모든 여행 [{ id, data }]. 규칙이 아직 목록 읽기를 막으면 예전 도쿄 여행 하나만
    async loadAll () {
      try {
        const snap = await getDocs(collection(db, 'trips'))
        return snap.docs.map(d => ({ id: d.id, data: d.data() }))
      } catch (e) {
        if (e.code !== 'permission-denied') throw e
        const one = await getDoc(tripRef(TRIP_DOC_ID))
        return one.exists() ? [{ id: TRIP_DOC_ID, data: one.data() }] : []
      }
    },
    async save (id, trip) {
      // Vue 반응형 객체를 순수 객체로 바꿔서 저장
      await setDoc(tripRef(id), JSON.parse(JSON.stringify(trip)))
    },
    async remove (id) {
      await deleteDoc(tripRef(id))
    },
    // 두 분이 같이 보는 설정 (첫 화면 제목 등). 규칙이 아직 없으면 null
    async loadSettings () {
      try {
        const snap = await getDoc(doc(db, 'settings', 'app'))
        return snap.exists() ? snap.data() : null
      } catch (e) {
        return null
      }
    },
    async saveSettings (data) {
      await setDoc(doc(db, 'settings', 'app'), data)
    }
  })

  inject('tripAuth', {
    signIn () {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      return signInWithPopup(auth, provider)
    },
    signOut () {
      return signOut(auth)
    }
  })

  // 로그인 상태가 바뀔 때마다 편집 권한 확인
  // editors/{이메일} 문서는 규칙상 "편집자 본인"만 읽을 수 있어서, 읽기에 성공하면 편집자임
  // (편집자 이메일 목록을 사이트 코드에 넣지 않기 위한 방법)
  // 일정은 편집자(두 분)만 읽을 수 있으므로, 편집자로 확인된 뒤에 한 번 불러옴
  let loaded = false
  onAuthStateChanged(auth, async (user) => {
    // member: '동욱' / '유나' (일정·메모에 누가 썼는지 남길 이름)
    const member = user ? await memberName(user.email) : null
    store.commit('SET_USER', user
      ? { email: user.email, name: user.displayName, photo: user.photoURL, member }
      : null)

    let canEdit = false
    if (user && user.email) {
      try {
        await getDoc(doc(db, 'editors', user.email))
        canEdit = true
      } catch (e) {
        canEdit = false
      }
    }
    store.commit('SET_CAN_EDIT', canEdit)
    store.commit('SET_AUTH_CHECKED', true)

    if (!canEdit) {
      // 로그인 안 했거나 편집자가 아니면 일정을 보여주지 않음 (화면은 로그인 안내)
      store.commit('SET_SYNC', 'locked')
      return
    }
    if (!loaded) {
      loaded = true
      store.dispatch('loadTrips')
    } else {
      store.dispatch('ensureTranslations')
    }
  })
}
