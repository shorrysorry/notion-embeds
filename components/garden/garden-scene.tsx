import type { CSSProperties } from 'react'
import { toDayNumber } from '@/lib/calendar/date'
import type { LocalDate } from '@/lib/calendar/types'
import { BUTTERFLIES, GROUND, PLANTS, RAINBOW, SKY, STAGE, type Placement } from '@/lib/garden/art'
import { sizeOn } from '@/lib/garden/garden'
import { siteUrl } from '@/lib/garden/source'
import type { ActivityId, GardenDay } from '@/lib/garden/types'
import styles from './garden.module.css'

export type Openable = 'sentence' | 'photo'

const OPEN_LABELS: Record<Openable, string> = { sentence: '팻말: 그날의 문장 열기', photo: '액자: 그날의 사진 열기' }

function isOpenable(id: ActivityId): id is Openable {
  return id === 'sentence' || id === 'photo'
}

function place({ x, y, width }: Placement, size = 1): CSSProperties {
  return {
    '--x': `${(x / STAGE.width) * 100}%`,
    '--bottom': `${(1 - y / STAGE.height) * 100}%`,
    '--width': `${((width * size) / STAGE.width) * 100}%`,
  } as CSSProperties
}

function Art({ src, className }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- 정적 배포에서는 이미지 최적화 서버를 쓰지 않는다
  return <img src={siteUrl(src)} alt="" draggable={false} className={className} />
}

/** 빈 정원 위에 완료한 활동을 한 장씩 쌓는다. onOpen이 없으면 달력 칸처럼 그림만 보여 준다. */
export default function GardenScene({
  date,
  done,
  days,
  fresh = [],
  onOpen,
}: {
  date: LocalDate
  done: readonly ActivityId[]
  days: ReadonlyMap<LocalDate, GardenDay>
  fresh?: readonly ActivityId[]
  onOpen?: (id: Openable) => void
}) {
  return (
    <div className={`${styles.scene} ${onOpen ? '' : styles.tileScene}`}>
      <div className={styles.stage} style={{ aspectRatio: `${STAGE.width} / ${STAGE.height}` }}>
        {done.length >= RAINBOW.min && (
          <span className={styles.layer} style={place(RAINBOW)} data-art="rainbow">
            <Art src={RAINBOW.src} />
          </span>
        )}
        {[SKY, GROUND].map((layer) => (
          <span key={layer.src} className={`${styles.layer} ${styles.backdrop}`} style={place(layer)}>
            <Art src={layer.src} />
          </span>
        ))}
        {PLANTS.filter(({ id }) => done.includes(id)).map((plant) => {
          const { id, src } = plant
          const image = <Art src={src[toDayNumber(date) % src.length]} className={fresh.includes(id) ? styles.growing : undefined} />
          const props = { style: place(plant, sizeOn(id, date, days)), 'data-art': id }
          return onOpen && isOpenable(id) ? (
            <button key={id} type="button" className={`${styles.layer} ${styles.openable}`} aria-label={OPEN_LABELS[id]} onClick={() => onOpen(id)} {...props}>
              {image}
            </button>
          ) : (
            <span key={id} className={styles.layer} {...props}>
              {image}
            </span>
          )
        })}
        {BUTTERFLIES.filter(({ min }) => done.length >= min).map((butterfly) => (
          <span key={butterfly.x} className={`${styles.layer} ${butterfly.flip ? styles.flip : ''}`} style={place(butterfly)} data-art="butterfly">
            <Art src={butterfly.src} className={onOpen ? styles.flying : undefined} />
          </span>
        ))}
      </div>
    </div>
  )
}
