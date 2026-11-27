// 룰렛의 기하와 회전 계산. 화면과 무관한 순수 함수만 둡니다.
// 각도는 전부 "도" 단위, 12시 방향이 0, 시계 방향이 +.
import type { MenuOption, Segment, Spin } from './types'

export const SPIN_DURATION_MS = 4600
/** 멈춘 뒤 당첨 카드가 뜨기까지의 짧은 숨 */
export const REVEAL_DELAY_MS = 350
const FULL_TURNS = 6

/**
 * 칸의 넓이를 정하는 규칙. 지금은 "기본 1 + 득표수" 하나뿐입니다.
 * 나중에 최근 먹은 메뉴 페널티나 벌칙 칸을 붙일 때는 여기(화면 미리보기)와
 * schema.sql 의 spin_wheel(실제 추첨) 두 곳의 가중치 계산을 함께 바꾸면 됩니다.
 */
export function segmentsFromOptions(options: MenuOption[]): Segment[] {
  return options
    .filter((option) => !option.vetoed)
    .map((option) => ({ id: option.id, name: option.name, weight: 1 + option.votes }))
}

export type Slice = { id: string; name: string; start: number; end: number; mid: number }

/** 가중치 비율대로 360도를 나눕니다. */
export function layoutSlices(segments: Segment[]): Slice[] {
  const total = segments.reduce((sum, segment) => sum + segment.weight, 0)
  if (total <= 0) return []
  let cursor = 0
  return segments.map((segment) => {
    const start = cursor
    const end = cursor + (segment.weight / total) * 360
    cursor = end
    return { id: segment.id, name: segment.name, start, end, mid: (start + end) / 2 }
  })
}

/** 12시의 포인터가 당첨 칸의 정해진 위치를 가리키게 되는 최종 회전각 */
export function finalRotation(spin: Spin): number {
  const slice = layoutSlices(spin.segments)[spin.winner_index]
  if (!slice) return 0
  const target = slice.start + (slice.end - slice.start) * spin.offset
  return FULL_TURNS * 360 + (360 - target)
}

/**
 * 진행률 t(0~1)에서의 회전각. 빠르게 출발해 천천히 멈추고,
 * 마지막에 아주 조금 지나쳤다가 제자리로 돌아옵니다.
 * 지나치는 양은 칸 경계를 넘지 않도록 칸 넓이에 맞춰 줄입니다.
 */
export function rotationAt(spin: Spin, t: number): number {
  const end = finalRotation(spin)
  if (t <= 0) return 0
  if (t >= 1) return end
  const slice = layoutSlices(spin.segments)[spin.winner_index]
  const span = slice ? slice.end - slice.start : 360
  const room = span * Math.min(spin.offset, 1 - spin.offset)
  const overshoot = Math.min(2.5, room * 0.5)
  const settleFrom = 0.9
  if (t < settleFrom) {
    const p = t / settleFrom
    return (end + overshoot) * (1 - Math.pow(1 - p, 4))
  }
  const p = (t - settleFrom) / (1 - settleFrom)
  const easeInOut = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
  return end + overshoot * (1 - easeInOut)
}

/** 회전각 rotation 일 때 포인터 아래에 있는 칸의 번호 */
export function sliceIndexUnderPointer(slices: Slice[], rotation: number): number {
  const angle = (((360 - rotation) % 360) + 360) % 360
  const index = slices.findIndex((slice) => angle >= slice.start && angle < slice.end)
  return index === -1 ? 0 : index
}

/** 극좌표 → SVG 좌표. angle 은 12시 기준 시계 방향 */
export function polar(cx: number, cy: number, radius: number, angle: number): [number, number] {
  const rad = ((angle - 90) * Math.PI) / 180
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)]
}

/** 부채꼴 path */
export function slicePath(cx: number, cy: number, radius: number, start: number, end: number): string {
  if (end - start >= 359.999) {
    // 칸이 하나뿐이면 원 전체
    return `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
  }
  const [x1, y1] = polar(cx, cy, radius, start)
  const [x2, y2] = polar(cx, cy, radius, end)
  const largeArc = end - start > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`
}
