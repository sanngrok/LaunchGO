// 점심 룰렛 테마: Astryx 내장 Y2K 테마(굵은 외곽선, 원색)를 바탕으로
// 캐주얼 모바일 게임풍으로 바꿉니다. 색·둥근 정도·외곽선은 전부 여기서 정합니다.
//
// 이 파일을 고친 뒤에는 `npm run theme:build` 로 lunch.js / lunch.css 를 다시 만드세요.
import { defineTheme, type ComponentStyleMap } from '@astryxdesign/core/theme'
import { y2kTheme } from '@astryxdesign/theme-y2k'

const INK = '#2B2350' // 외곽선과 글자에 쓰는 진한 남색
const INK_SOFT = '#5B5486'
const WHITE = '#FFFFFF'

// 포인트 색과, 눌리는 버튼의 아랫면에 쓰는 같은 색의 어두운 면
const YELLOW = '#FFC93C'
const YELLOW_DEEP = '#D99A0B'
const RED = '#FF5D5D'
const RED_DEEP = '#C93A3A'
const GREEN = '#3DDC6F'
const GREEN_DEEP = '#1FA548'
const BLUE = '#4DA8FF'
const PURPLE = '#B77CFF'
const ORANGE = '#FF9F45'
const WHITE_DEEP = '#C9C5E0'

const OUTLINE = '4px'
const BUTTON_DEPTH = '7px' // 어두운 면이 보이는 높이
const BUTTON_DROP = '11px' // 어두운 면 + 바닥 외곽선

const FONT_FALLBACKS =
  '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif'

/**
 * 밝은 면 아래로 같은 색의 어두운 면이 보이고, 누르면 그만큼 내려가는 버튼.
 * 그림자 두 겹으로 그립니다: 앞 겹은 외곽선 두께만큼 안으로 들어간 어두운 면,
 * 뒤 겹은 그 둘레와 바닥을 감싸는 남색 외곽선.
 */
const chunkyButton = (face: string, side: string, text: string) => ({
  backgroundColor: face,
  color: text,
  borderWidth: OUTLINE,
  borderStyle: 'solid',
  borderColor: INK,
  boxShadow: `0 ${BUTTON_DROP} 0 -${OUTLINE} ${side}, 0 ${BUTTON_DROP} 0 0 ${INK}`,
  ':hover': { backgroundColor: face },
  ':active': {
    transform: `translateY(${BUTTON_DEPTH})`,
    boxShadow: `0 ${OUTLINE} 0 -${OUTLINE} ${side}, 0 ${OUTLINE} 0 0 ${INK}`,
  },
})

/**
 * Y2K 테마는 자기 배경을 칠하는 부품(카드, 입력, 다이얼로그 등)마다 글자색을 따로 다시 정합니다.
 * 그 자리를 전부 남색으로 맞춰야 카드 안 글자도 외곽선과 같은 색이 됩니다.
 */
const INK_TEXT = {
  '--color-text-primary': INK,
  '--color-text-secondary': INK_SOFT,
  '--color-text-accent': INK,
}
const OWN_FILL_RULES: ReadonlyArray<readonly [string, string]> = [
  ['card', 'variant:default'],
  ['card', 'variant:muted'],
  ['card', 'variant:yellow'],
  ['card', 'variant:red'],
  ['card', 'variant:green'],
  ['card', 'variant:blue'],
  ['card', 'variant:purple'],
  ['card', 'variant:orange'],
  ['text-input', 'base'],
  ['avatar', 'base'],
  ['banner-content', 'base'],
  ['popover', 'base'],
  ['dialog', 'base'],
]
function withInkText(components: ComponentStyleMap): ComponentStyleMap {
  const out: ComponentStyleMap = { ...components }
  for (const [part, key] of OWN_FILL_RULES) {
    out[part] = { ...out[part], [key]: { ...INK_TEXT, ...out[part]?.[key] } }
  }
  return out
}

/** 이 테마는 밝은 모드 하나만 그립니다. */
export const colorModes = ['light'] as const

export const lunchTheme = defineTheme({
  name: 'lunch',
  extends: y2kTheme,

  typography: {
    scale: { base: 16, ratio: 1.22 },
    body: { family: 'Jua', fallbacks: FONT_FALLBACKS },
    heading: { family: 'Jua', fallbacks: FONT_FALLBACKS },
    code: { family: 'Jua', fallbacks: FONT_FALLBACKS },
  },

  // 살짝 통통 튀는 느낌
  motion: { fast: 120, medium: 260, slow: 520, ratio: 0.8, character: 'expressive' },

  tokens: {
    // 바탕
    '--color-background-body': '#6C5CE7',
    '--color-background-surface': WHITE,
    '--color-background-card': WHITE,
    '--color-background-popover': WHITE,
    '--color-background-muted': '#EFEDFA',
    '--color-background-inverted': INK,
    '--color-overlay': '#2B2350B3',

    // 글자와 아이콘
    '--color-text-primary': INK,
    '--color-text-secondary': INK_SOFT,
    '--color-text-disabled': '#A7A2C4',
    '--color-text-accent': INK,
    '--color-icon-primary': INK,
    '--color-icon-secondary': INK_SOFT,
    '--color-icon-accent': INK,
    '--color-icon-disabled': '#A7A2C4',
    '--color-on-dark': WHITE,
    '--color-on-light': INK,

    // 강조
    '--color-accent': INK,
    '--color-accent-muted': '#2B235020',
    '--color-on-accent': WHITE,

    // 외곽선
    '--color-border': INK,
    '--color-border-emphasized': INK,
    '--border-width': OUTLINE,

    // 상태
    '--color-success': GREEN,
    '--color-success-muted': '#C9F6D8',
    '--color-on-success': INK,
    '--color-text-success': '#15803D',
    '--color-error': RED,
    '--color-error-muted': '#FFD6D6',
    '--color-on-error': INK,
    '--color-text-error': '#B42323',
    '--color-warning': YELLOW,
    '--color-warning-muted': '#FFEDB8',
    '--color-on-warning': INK,
    '--color-info': BLUE,
    '--color-info-muted': '#D3E9FF',

    // 포인트 색 (Card, Token, Badge 의 색 변형이 씁니다)
    '--color-background-yellow': YELLOW,
    '--color-border-yellow': INK,
    '--color-text-yellow': INK,
    '--color-icon-yellow': INK,
    '--color-background-red': RED,
    '--color-border-red': INK,
    '--color-text-red': INK,
    '--color-icon-red': INK,
    '--color-background-green': GREEN,
    '--color-border-green': INK,
    '--color-text-green': INK,
    '--color-icon-green': INK,
    '--color-background-blue': BLUE,
    '--color-border-blue': INK,
    '--color-text-blue': INK,
    '--color-icon-blue': INK,
    '--color-background-purple': PURPLE,
    '--color-border-purple': INK,
    '--color-text-purple': INK,
    '--color-icon-purple': INK,
    '--color-background-orange': ORANGE,
    '--color-border-orange': INK,
    '--color-text-orange': INK,
    '--color-icon-orange': INK,

    // 둥근 정도: 버튼·입력 20px 안팎, 카드 16px 안팎
    '--radius-inner': '12px',
    '--radius-element': '20px',
    '--radius-container': '16px',
    '--radius-page': '24px',
    '--radius-full': '9999px',
    '--radius-chat': '16px',

    // 터치하기 좋은 높이
    '--size-element-sm': '40px',
    '--size-element-md': '48px',
    '--size-element-lg': '60px',

    // 그림자 대신 외곽선으로 구분하는 스타일
    '--color-shadow': '#2B235033',
    '--shadow-low': `0 4px 0 0 #2B235033`,
    '--shadow-med': `0 6px 0 0 #2B235033`,
    '--shadow-high': `0 8px 0 0 #2B235040`,
  },

  // 앱 전용 색. 직접 그리는 부분(배경, 룰렛 휠, 칩)이 var(--lunch-*) 로 읽어 갑니다.
  localTokens: {
    '--lunch-bg-top': '#6C5CE7',
    '--lunch-bg-bottom': '#3EC1F3',
    '--lunch-ink': INK,
    '--lunch-white': WHITE,
    '--lunch-yellow': YELLOW,
    '--lunch-yellow-deep': YELLOW_DEEP,
    '--lunch-red': RED,
    '--lunch-red-deep': RED_DEEP,
    '--lunch-green': GREEN,
    '--lunch-blue': BLUE,
    '--lunch-purple': PURPLE,
    '--lunch-orange': ORANGE,
    '--lunch-chip': '#2B235099',
    '--lunch-outline': OUTLINE,
  },

  components: withInkText({
    button: {
      base: {
        borderRadius: '20px',
        borderWidth: OUTLINE,
        borderStyle: 'solid',
        borderColor: INK,
        marginBottom: BUTTON_DROP,
        transitionProperty: 'transform, box-shadow',
        transitionDuration: '80ms',
        transitionTimingFunction: 'ease-out',
      },
      // 메인 동작(다음, 돌리기)은 초록
      'variant:primary': chunkyButton(GREEN, GREEN_DEEP, INK),
      'variant:secondary': chunkyButton(YELLOW, YELLOW_DEEP, INK),
      'variant:destructive': chunkyButton(RED, RED_DEEP, INK),
      'variant:ghost': chunkyButton(WHITE, WHITE_DEEP, INK),
    },

    card: {
      base: {
        borderRadius: '16px',
        borderWidth: OUTLINE,
        borderStyle: 'solid',
        borderColor: INK,
        padding: 'var(--spacing-3)',
      },
    },

    'text-input': {
      base: {
        borderRadius: '20px',
        borderWidth: OUTLINE,
        borderStyle: 'solid',
        borderColor: INK,
      },
    },

    field: {
      base: { borderRadius: '20px' },
    },

    dialog: {
      base: {
        borderRadius: '24px',
        borderWidth: OUTLINE,
        borderStyle: 'solid',
        borderColor: INK,
      },
    },

    badge: {
      base: {
        borderWidth: '3px',
        borderStyle: 'solid',
        borderColor: INK,
      },
    },

    banner: {
      base: { borderRadius: '16px' },
    },

    token: {
      base: {
        borderRadius: '9999px',
        borderWidth: '3px',
        borderStyle: 'solid',
        borderColor: INK,
      },
    },

    avatar: {
      base: {
        backgroundColor: YELLOW,
        borderWidth: '3px',
        borderStyle: 'solid',
        borderColor: INK,
      },
    },
  }),
})
