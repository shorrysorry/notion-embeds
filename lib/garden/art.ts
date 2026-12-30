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

/** 빈 정원. 도화지 전체를 채운다. */
export const GROUND = '/garden-art/ground.webp'

/** 활동별 그림. 배열 순서대로 쌓으므로 뒤에 있는 것을 먼저 적는다. */
export const PLANTS: (Placement & {
  id: ActivityId
  /** 여러 장이면 날짜마다 돌아가며 쓴다 */
  src: string[]
})[] = [
  { id: 'exercise', src: ['/garden-art/oak.webp'], x: 407, y: 392, width: 460 },
  { id: 'study', src: ['/garden-art/bamboo.webp'], x: 1110, y: 408, width: 330 },
  { id: 'reading', src: ['/garden-art/ginkgo.webp'], x: 783, y: 425, width: 345 },
  { id: 'writing', src: ['/garden-art/iris.webp'], x: 321, y: 478, width: 207 },
  { id: 'sleep', src: ['/garden-art/primrose.webp'], x: 128, y: 527, width: 200 },
  { id: 'photo', src: ['/garden-art/easel.webp'], x: 868, y: 566, width: 163 },
  { id: 'rest', src: ['/garden-art/pond.webp'], x: 1128, y: 612, width: 385 },
  { id: 'sentence', src: ['/garden-art/sign.webp'], x: 522, y: 603, width: 135 },
  { id: 'supplement', src: ['/garden-art/clover.webp'], x: 291, y: 620, width: 292 },
  {
    id: 'hobby',
    src: ['/garden-art/tulip.webp', '/garden-art/tulip-yellow.webp', '/garden-art/tulip-purple.webp', '/garden-art/tulip-orange.webp'],
    x: 770,
    y: 628,
    width: 196,
  },
]

/** 무지개는 빈 정원보다 뒤에 놓인다 */
export const RAINBOW: Placement & { src: string; min: number } = { src: '/garden-art/rainbow.webp', min: 10, x: 850, y: 230, width: 520 }

/** 완료한 활동이 min개 이상이면 찾아온다 */
export const BUTTERFLIES: (Placement & { src: string; min: number; flip?: boolean })[] = [
  { src: '/garden-art/butterfly.webp', min: 3, x: 178, y: 175, width: 72 },
  { src: '/garden-art/butterfly.webp', min: 10, x: 1290, y: 320, width: 62, flip: true },
]
