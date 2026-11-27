// 룰렛 휠. 이 앱에서 Astryx 컴포넌트가 아닌 유일한 직접 제작 UI 입니다(SVG).
//
// 결과를 뽑지 않습니다. DB 에 저장된 spin(당첨 칸, 멈출 위치, 시작 시각)을 받아
// 서버 시각 기준으로 같은 회전을 그리기만 합니다. 그래서 모든 화면이 같은 순간에
// 같은 각도에 있고, 도중에 들어온 사람도 그 시점의 각도에서 이어서 봅니다.
import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../hooks/useSpinStage'
import type { Segment, Spin } from '../lib/types'
import {
  SPIN_DURATION_MS,
  finalRotation,
  layoutSlices,
  polar,
  rotationAt,
  sliceIndexUnderPointer,
  slicePath,
} from '../lib/wheel'

const CX = 200
const CY = 214
const RING_RADIUS = 186
const SLICE_RADIUS = 152
const BULB_RADIUS = 170
const BULB_COUNT = 16
const TEXT_START = 44
const WEIGHT_TWEEN_MS = 520

const SLICE_COLORS = [
  'var(--lunch-red)',
  'var(--lunch-blue)',
  'var(--lunch-green)',
  'var(--lunch-orange)',
  'var(--lunch-purple)',
  'var(--lunch-yellow)',
]

/** 원색과 흰색이 번갈아 나오게. 칸이 홀수 개면 처음과 끝이 같은 색으로 맞닿지 않게 합니다. */
function sliceColor(index: number, count: number): string {
  if (index % 2 === 1) return 'var(--lunch-white)'
  const color = SLICE_COLORS[(index / 2) % SLICE_COLORS.length]
  if (count > 1 && index === count - 1 && color === SLICE_COLORS[0]) return SLICE_COLORS[1]
  return color
}

const easeOutBack = (t: number) => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2)

/**
 * 칸 넓이(가중치)가 바뀌면 통통 튀며 따라가게 합니다.
 * 새로 생긴 칸은 0에서 자라나고, 표를 받은 칸은 넓어집니다.
 */
function useBouncyWeights(segments: Segment[]): Segment[] {
  const [shown, setShown] = useState(segments)
  const shownRef = useRef(segments)
  const signature = segments.map((segment) => `${segment.id}:${segment.name}:${segment.weight}`).join('|')

  useEffect(() => {
    const from = new Map(shownRef.current.map((segment) => [segment.id, segment.weight]))
    const commit = (next: Segment[]) => {
      shownRef.current = next
      setShown(next)
    }
    if (prefersReducedMotion() || shownRef.current.length === 0) {
      commit(segments)
      return
    }
    const startedAt = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / WEIGHT_TWEEN_MS)
      const eased = easeOutBack(t)
      commit(
        segments.map((segment) => {
          const start = from.get(segment.id) ?? 0
          return { ...segment, weight: Math.max(0.0001, start + (segment.weight - start) * eased) }
        }),
      )
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // signature 가 segments 의 내용을 대표합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  return shown
}

function fitFontSize(name: string, spanDegrees: number): number {
  const radial = (SLICE_RADIUS - TEXT_START - 10) / Math.max(1, name.length)
  const arc = ((spanDegrees * Math.PI) / 180) * (TEXT_START + 30) * 0.92
  return Math.max(8, Math.min(24, radial, arc))
}

type Props = {
  /** 아직 돌리기 전의 칸 구성 (제안·거부·투표가 반영된 현재 후보) */
  segments: Segment[]
  /** DB 에 저장된 룰렛 결과. 있으면 그때의 칸 구성으로 회전을 재생합니다. */
  spin: Spin | null
  serverNow: () => number
  size?: 'sm' | 'lg'
}

export function RouletteWheel({ segments, spin, serverNow, size = 'lg' }: Props) {
  const shownSegments = useBouncyWeights(spin ? spin.segments : segments)
  const slices = layoutSlices(shownSegments)
  const wheelRef = useRef<SVGGElement>(null)
  const pointerRef = useRef<SVGGElement>(null)
  const rotationRef = useRef(0)

  useEffect(() => {
    const setRotation = (degrees: number) => {
      rotationRef.current = degrees
      wheelRef.current?.setAttribute('transform', `rotate(${degrees} ${CX} ${CY})`)
    }
    const setPointer = (degrees: number) => {
      pointerRef.current?.setAttribute('transform', `rotate(${degrees} ${CX} 30)`)
    }
    const reduced = prefersReducedMotion()
    let frame = 0

    if (!spin) {
      // 결과가 없으면(돌리기 전, 재도전 직후) 처음 자리로 부드럽게 돌아갑니다.
      const from = ((rotationRef.current % 360) + 360) % 360
      setPointer(0)
      if (reduced || from === 0) {
        setRotation(0)
        return
      }
      const startedAt = performance.now()
      const tick = (now: number) => {
        const t = Math.min(1, (now - startedAt) / 600)
        setRotation(from + (360 - from) * (1 - Math.pow(1 - t, 3)))
        if (t < 1) frame = requestAnimationFrame(tick)
        else setRotation(0)
      }
      frame = requestAnimationFrame(tick)
      return () => cancelAnimationFrame(frame)
    }

    const spinSlices = layoutSlices(spin.segments)
    const end = finalRotation(spin)

    if (reduced) {
      // 모션 줄이기: 돌지 않고 시작 시각에 결과 위치로 바로 갑니다.
      const jump = () => setRotation(end % 360)
      const wait = spin.started_at - serverNow()
      if (wait <= 0) {
        jump()
        return
      }
      const timer = window.setTimeout(jump, wait)
      return () => window.clearTimeout(timer)
    }

    const leadIn = Math.max(1, spin.started_at - serverNow())
    let lastIndex = -1
    let lastFrameAt = performance.now()
    let lastRotation = 0
    let pointerTilt = 0

    const tick = (now: number) => {
      const elapsed = serverNow() - spin.started_at
      const dt = Math.max(1, now - lastFrameAt)
      lastFrameAt = now

      if (elapsed < 0) {
        // 출발 전: 뒤로 살짝 당겼다 놓는 준비 동작
        const p = Math.min(1, Math.max(0, 1 + elapsed / leadIn))
        setRotation(-10 * Math.sin(Math.PI * p))
        frame = requestAnimationFrame(tick)
        return
      }

      const t = Math.min(1, elapsed / SPIN_DURATION_MS)
      const rotation = rotationAt(spin, t)
      setRotation(t >= 1 ? end % 360 : rotation)

      // 포인터가 칸 경계에 걸려 튕기는 움직임. 느려질수록 한 번 한 번이 또렷해집니다.
      const index = sliceIndexUnderPointer(spinSlices, rotation)
      const speed = Math.abs(rotation - lastRotation) / dt // deg/ms
      if (lastIndex !== -1 && index !== lastIndex) {
        const backwards = rotation < lastRotation
        pointerTilt = (backwards ? 1 : -1) * Math.min(26, 9 + speed * 26)
      }
      lastIndex = index
      lastRotation = rotation
      pointerTilt *= Math.exp(-dt / 85)
      setPointer(pointerTilt)

      if (t < 1 || Math.abs(pointerTilt) > 0.2) frame = requestAnimationFrame(tick)
      else setPointer(0)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // spin 은 round/started_at 이 바뀔 때만 새 결과입니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin?.round, spin?.started_at, serverNow])

  const label =
    slices.length === 0 ? '아직 메뉴가 없는 룰렛' : `룰렛 후보: ${slices.map((slice) => slice.name).join(', ')}`

  return (
    <svg className={`wheel wheel-${size}`} viewBox="0 0 400 448" role="img" aria-label={label}>
      {/* 바닥 그림자 */}
      <ellipse className="wheel-shadow" cx={CX} cy={430} rx={132} ry={13} />

      {/* 테두리 링: 아래로 살짝 두꺼운 입체감 */}
      <circle className="wheel-ring-side" cx={CX} cy={CY + 13} r={RING_RADIUS} />
      <circle className="wheel-ring" cx={CX} cy={CY} r={RING_RADIUS} />
      <circle className="wheel-ring-shine" cx={CX} cy={CY} r={RING_RADIUS - 9} />

      {/* 번갈아 깜빡이는 전구 */}
      {Array.from({ length: BULB_COUNT }, (_, index) => {
        const [x, y] = polar(CX, CY, BULB_RADIUS, (360 / BULB_COUNT) * index + 360 / BULB_COUNT / 2)
        return <circle key={index} className={`wheel-bulb ${index % 2 ? 'wheel-bulb-b' : 'wheel-bulb-a'}`} cx={x} cy={y} r={6.5} />
      })}

      <circle className="wheel-face" cx={CX} cy={CY} r={SLICE_RADIUS + 2.5} />

      <g ref={wheelRef}>
        {slices.map((slice, index) => (
          <path
            key={slice.id}
            className="wheel-slice"
            d={slicePath(CX, CY, SLICE_RADIUS, slice.start, slice.end)}
            style={{ fill: sliceColor(index, slices.length) }}
          />
        ))}
        {slices.map((slice) => {
          const span = slice.end - slice.start
          if (span < 5) return null
          return (
            <text
              key={slice.id}
              className="wheel-label"
              x={CX + TEXT_START}
              y={CY}
              fontSize={fitFontSize(slice.name, span)}
              transform={`rotate(${slice.mid - 90} ${CX} ${CY})`}
            >
              {slice.name}
            </text>
          )
        })}
      </g>

      {slices.length === 0 && (
        <text className="wheel-empty" x={CX} y={CY - 70}>
          메뉴를 넣어 주세요
        </text>
      )}

      {/* 가운데 허브 */}
      <circle className="wheel-hub" cx={CX} cy={CY} r={30} />
      <circle className="wheel-hub-dot" cx={CX} cy={CY} r={9} />

      {/* 물방울 모양 포인터 */}
      <g ref={pointerRef}>
        <path
          className="wheel-pointer"
          d={`M ${CX} 74 C ${CX - 9} 54 ${CX - 22} 46 ${CX - 22} 30 A 22 22 0 1 1 ${CX + 22} 30 C ${CX + 22} 46 ${CX + 9} 54 ${CX} 74 Z`}
        />
        <circle className="wheel-pointer-shine" cx={CX - 7} cy={24} r={5} />
      </g>
    </svg>
  )
}
