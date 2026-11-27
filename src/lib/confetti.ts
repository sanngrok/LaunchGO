import confetti from 'canvas-confetti'

const COLOR_TOKENS = ['--lunch-yellow', '--lunch-red', '--lunch-green', '--lunch-blue', '--lunch-purple', '--lunch-orange', '--lunch-white']

/** 색은 테마 토큰에서 읽어 옵니다. */
function themeColors(): string[] {
  const root = document.querySelector('[data-astryx-theme]') ?? document.documentElement
  const style = getComputedStyle(root)
  const colors = COLOR_TOKENS.map((token) => style.getPropertyValue(token).trim()).filter(Boolean)
  return colors.length > 0 ? colors : ['#ffffff']
}

/** 당첨 순간의 색종이. 모션 줄이기 설정이면 canvas-confetti 가 알아서 아무것도 하지 않습니다. */
export function burstConfetti(): void {
  const colors = themeColors()
  const shared = { colors, disableForReducedMotion: true, zIndex: 50, scalar: 1.15 }
  void confetti({ ...shared, particleCount: 90, spread: 80, startVelocity: 48, origin: { x: 0.5, y: 0.55 } })
  window.setTimeout(() => {
    void confetti({ ...shared, particleCount: 50, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } })
    void confetti({ ...shared, particleCount: 50, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } })
  }, 180)
}
