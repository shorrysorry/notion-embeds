// 정원 그림 설정. 그림을 바꿀 때는 이 파일만 고친다.
//
// 1. 배경이 투명한 PNG(또는 WebP)를 public/garden-art/에 넣는다.
// 2. 아래 src를 새 파일로 바꾼다.
// 3. 그림의 여백이나 비율이 다르면 x, y, width를 맞춘다.
//
// 자리는 STAGE 크기의 도화지를 기준으로 한 픽셀 값이다.
// x는 그림의 가로 중심, y는 그림의 아래쪽 끝, width는 그림의 너비다. 높이는 그림 비율을 따른다.
import type { ActivityId } from './types'

export const STAGE = { width: 1350, height: 690 }

export type Placement = { x: number; y: number; width: number }

/** 하늘과 구름. 도화지 전체를 채운다. */
export const SKY: Placement & { src: string } = { src: '/garden-art/sky.webp', x: 675, y: 690, width: 1350 }

/** 빈 정원. 비율을 지켜 도화지 아래쪽에 놓는다. */
export const GROUND: Placement & { src: string } = { src: '/garden-art/ground.webp', x: 675, y: 690, width: 1350 }

/** 활동별 그림. 배열 순서대로 쌓으므로 뒤에 있는 것을 먼저 적는다. */
export const PLANTS: (Placement & {
  id: ActivityId
  /** 여러 장이면 날짜마다 돌아가며 쓴다 */
  src: string[]
})[] = [
  { id: 'exercise', src: ['/garden-art/oak.webp'], x: 345, y: 405, width: 460 },
  { id: 'study', src: ['/garden-art/bamboo.webp'], x: 1008, y: 402, width: 310 },
  { id: 'reading', src: ['/garden-art/ginkgo.webp'], x: 785, y: 428, width: 320 },
  { id: 'writing', src: ['/garden-art/iris.webp'], x: 222, y: 492, width: 200 },
  { id: 'sleep', src: ['/garden-art/primrose.webp'], x: 108, y: 548, width: 190 },
  { id: 'photo', src: ['/garden-art/easel.webp'], x: 905, y: 558, width: 160 },
  { id: 'rest', src: ['/garden-art/pond.webp'], x: 1140, y: 628, width: 355 },
  { id: 'sentence', src: ['/garden-art/sign.webp'], x: 470, y: 602, width: 135 },
  { id: 'supplement', src: ['/garden-art/clover.webp'], x: 240, y: 632, width: 265 },
  {
    id: 'hobby',
    src: ['/garden-art/tulip.webp', '/garden-art/tulip-yellow.webp', '/garden-art/tulip-purple.webp', '/garden-art/tulip-orange.webp'],
    x: 826,
    y: 656,
    width: 190,
  },
]

/** 무지개는 하늘의 구름보다 뒤에 놓인다 */
export const RAINBOW: Placement & { src: string; min: number } = { src: '/garden-art/rainbow.webp', min: 10, x: 850, y: 230, width: 520 }

/** 완료한 활동이 min개 이상이면 찾아온다 */
export const BUTTERFLIES: (Placement & { src: string; min: number; flip?: boolean })[] = [
  { src: '/garden-art/butterfly.webp', min: 3, x: 58, y: 190, width: 68 },
  { src: '/garden-art/butterfly.webp', min: 10, x: 1290, y: 320, width: 62, flip: true },
]
