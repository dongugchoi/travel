// 일정 → 구간(legs) 만들기, Routes API 로 이동 시간·거리 계산, 표시용 포맷
import { t } from '~/plugins/i18n'

// 이동 수단: 도보만 (대중교통·자동차는 안 씀)
export const MODES = [
  { value: 'walking', label: '도보', api: 'WALK' }
]

export const modeInfo = value => MODES.find(m => m.value === value) || MODES[0]

// 지도 검색어: address(장소 이름) → 없으면 place. 입력한 그대로 씀 (도시 이름을 앞에 붙이지 않음)
// region 인자는 예전 호출 모양을 유지하려고 남겨 둠 (쓰지 않음)
// eslint-disable-next-line no-unused-vars
export function placeQuery (s, region) {
  return (s.address || s.place || '').trim()
}

// 같은 장소인지 비교할 때 쓰는 값 (자동완성으로 고른 장소는 placeId 가 있음)
export function placeKey (s, region) {
  return s.placeId || placeQuery(s, region)
}

// 시간순 일정 → 이어지는 구간 목록
export function buildLegs (schedules, region) {
  const stops = schedules
    .map((s, index) => ({ ...s, index }))
    .filter(s => placeQuery(s, region))
  const legs = []
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stops[i]
    const to = stops[i + 1]
    if (placeKey(from, region) !== placeKey(to, region)) legs.push({ from, to })
  }
  return legs
}

// Firestore 에 저장할 캐시 키 (짧은 해시)
function hash (str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function routeKey (mode, from, to, region) {
  return `${mode}_${hash(`${placeKey(from, region)}→${placeKey(to, region)}`)}`
}

// Routes API 에 넘길 출발/도착 지점
export function toWaypoint (s, region) {
  if (s.lat != null && s.lng != null) {
    return { location: { latLng: { latitude: s.lat, longitude: s.lng } } }
  }
  if (s.placeId) return { placeId: s.placeId }
  return { address: placeQuery(s, region) }
}

// Routes API 호출 (한 번 = 하루 상한 320번 중 1번)
export async function computeRoute (apiKey, origin, destination, mode) {
  const body = {
    origin,
    destination,
    travelMode: modeInfo(mode).api,
    languageCode: 'ko',
    regionCode: 'JP',
    units: 'METRIC'
  }

  const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline'
    },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const err = new Error(`경로 계산 실패 (${res.status})`)
    err.status = res.status
    throw err
  }
  const data = await res.json()
  const route = data.routes && data.routes[0]
  if (!route) return { none: true }
  return {
    duration: parseInt(route.duration, 10) || 0,
    distance: route.distanceMeters || 0,
    polyline: (route.polyline && route.polyline.encodedPolyline) || ''
  }
}

export function formatDuration (sec) {
  const min = Math.max(1, Math.round(sec / 60))
  if (min < 60) return t('{n}분', { n: min })
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? t('{h}시간 {m}분', { h, m }) : t('{h}시간', { h })
}

export function formatDistance (m) {
  if (m < 1000) return `${Math.round(m / 10) * 10}m`
  if (m >= 100000) return `${Math.round(m / 1000).toLocaleString()}km` // 1,198km
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)}km`
}

export function formatRoute (info, mode) {
  if (!info) return ''
  if (info.none) return t('경로 없음')
  return `${t(modeInfo(mode).label)} ${formatDuration(info.duration)} (${formatDistance(info.distance)})`
}

// 키 없이 열리는 구글 지도 길찾기 링크 (앱/웹)
export function googleMapsDirLink (points, mode, region) {
  const q = p => encodeURIComponent(
    p.lat != null && p.lng != null && !p.address && !p.place ? `${p.lat},${p.lng}` : placeQuery(p, region)
  )
  const origin = points[0]
  const dest = points[points.length - 1]
  const waypoints = points.slice(1, -1).map(q).join('%7C')
  return 'https://www.google.com/maps/dir/?api=1' +
    (origin ? `&origin=${q(origin)}` : '') +
    `&destination=${q(dest)}` +
    (waypoints ? `&waypoints=${waypoints}` : '') +
    `&travelmode=${mode}`
}

// ───────── 장소 사이 이동 방법 ─────────
// 일정마다 "이 장소까지 어떻게 가는지" (schedule.move = { type, line, minutes })
// 도보는 구글 경로로 정확히 계산, 지하철·버스·택시는 거리로 대략 추정 (API 안 씀 → 무료)
export const MOVES = [
  { value: 'walk', label: '도보' },
  { value: 'subway', label: '지하철' },
  { value: 'bus', label: '버스' },
  { value: 'taxi', label: '택시' },
  { value: 'train', label: '기차' },
  { value: 'plane', label: '비행기' }
]
export const moveLabel = type => (MOVES.find(m => m.value === type) || MOVES[0]).label

// 두 좌표 사이 직선거리 (km)
export function distanceKm (a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null
  const R = 6371
  const rad = x => x * Math.PI / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

// 거리로 대략 걸리는 시간 (분). 역까지 걷고 기다리는 시간 포함
//  지하철: 10km 까지 시속 30km, 그 뒤 시속 50km(급행·JR) + 8분
//  버스: 시속 20km + 6분 / 택시: 시속 25km + 3분 / 기차·비행기는 아래
export function estimateMinutes (type, km) {
  if (km == null) return null
  // 지하철·버스·택시로 80km 넘게는 말이 안 되므로 시간을 짐작하지 않음 (바다 건너 등)
  if (['subway', 'bus', 'taxi'].includes(type) && km > 80) return null
  let min
  if (type === 'subway') min = 8 + Math.min(km, 10) * 2 + Math.max(km - 10, 0) * 1.2
  else if (type === 'bus') min = 6 + km * 3
  else if (type === 'taxi') min = 3 + km * 2.4
  // 기차(신칸센·특급): 평균 시속 150km + 역에서 15분
  else if (type === 'train') min = 15 + km * 0.4
  // 비행기: 시속 750km + 이착륙 30분 (공항 수속 시간은 빼고)
  else if (type === 'plane') min = 30 + km * 0.08
  else return null
  return Math.max(5, Math.round(min / 5) * 5)
}

// 두 일정 사이 이동 표시. 이동 방법은 "이 장소(b)까지 어떻게 가는지" → b.move
//  도보: 구글 계산 값 / 5km 넘게 떨어졌는데 도보면 "약 ○km 떨어져 있어요"
//  지하철·버스·택시·기차·비행기: 직접 적은 시간 → 없으면 거리로 대략
export function legLabel (a, b, routes, region, tx = v => v) {
  if (!placeQuery(a) || !placeQuery(b)) return null
  const move = b.move || {}
  const type = move.type || 'walk'
  const km = distanceKm(a, b)
  if (type === 'walk') {
    const info = (routes || {})[routeKey('walking', a, b, region)]
    if (info && !info.none && info.duration) return { type, text: `${t('도보')} ${formatDuration(info.duration)}` }
    if (km != null && km > 5) return { type: 'far', text: t('{d} 떨어져 있어요', { d: formatDistance(km * 1000) }) }
    return { type, text: t('도보') }
  }
  const name = t(moveLabel(type))
  const line = move.line ? `(${tx(move.line)})` : ''
  if (move.minutes) return { type, text: `${name}${line} ${formatDuration(move.minutes * 60)}` }
  const est = estimateMinutes(type, km)
  return { type, text: est ? `${name}${line} ${t('약 {x}', { x: formatDuration(est * 60) })}` : `${name}${line}` }
}

// 도보 경로를 구글에 물어볼 구간인지 (도보로 고른 구간 + 5km 이내만 → 쓸데없는 호출 안 함)
export function isWalkLeg (leg) {
  const type = (leg.to.move && leg.to.move.type) || 'walk'
  if (type !== 'walk') return false
  const km = distanceKm(leg.from, leg.to)
  return km == null || km <= 5
}
