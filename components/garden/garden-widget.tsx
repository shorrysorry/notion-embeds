'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addMonths, isLocalDate, monthOf, parseMonth, todayInSeoul } from '@/lib/calendar/date'
import type { LocalDate, Month } from '@/lib/calendar/types'
import { ACTIVITIES, completedOf, indexDays, monthCells, moodOf, newlyGrown, type SeenGarden } from '@/lib/garden/garden'
import { fetchGarden, GardenNotConnectedError, siteUrl } from '@/lib/garden/source'
import type { ActivityId, GardenData, GardenDay, GardenPhoto } from '@/lib/garden/types'
import GardenScene, { type Openable } from './garden-scene'
import styles from './garden.module.css'

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
const SEEN_KEY = 'routine-garden-seen'
/** 열어 둔 위젯의 데이터가 이보다 오래되면 다시 읽는다 */
const STALE_MS = 5 * 60_000

type Loaded = { data: GardenData; today: LocalDate; fresh: ActivityId[] }
type Days = ReadonlyMap<LocalDate, GardenDay>

const updatedAtFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function readSeen(): SeenGarden | null {
  try {
    const seen: SeenGarden | null = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null')
    return Array.isArray(seen?.ids) ? seen : null
  } catch {
    // 저장소가 차단된 임베드에서는 열 때마다 모두 자라난다
    return null
  }
}

function writeSeen(seen: SeenGarden) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen))
  } catch {
    // 저장하지 못해도 정원은 그대로 보여 준다
  }
}

/** 새로고침해도 같은 화면이 열리게 주소만 바꾼다 */
function setParam(name: 'date' | 'month', value: string | null) {
  const url = new URL(window.location.href)
  if (value === null) url.searchParams.delete(name)
  else url.searchParams.set(name, value)
  window.history.replaceState(window.history.state, '', url)
}

function dayLabel(date: LocalDate): string {
  const [, month, day] = date.split('-').map(Number)
  return `${month}월 ${day}일`
}

function Sprout() {
  return (
    <svg className={styles.sprout} viewBox="0 0 32 28" aria-hidden="true">
      <path d="M15.5 27c-.3-6 .2-10 3-14" fill="none" stroke="#5f7f3c" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M15 17C6 18 1.5 13 1 5.5 9 5 15 9 15 17Z" fill="#7d9c50" />
      <path d="M17 14C16.5 6 22 1.5 31 1.5 31 10 25.5 15 17 14Z" fill="#668a3e" />
    </svg>
  )
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="garden-dialog-title"
      onClose={(event) => {
        // close 이벤트는 늦게 온다. 그사이 다시 열렸으면 무시한다.
        if (!event.currentTarget.open) onClose()
      }}
      onClick={(event) => {
        // 안쪽 내용이 dialog를 꽉 채우므로 대상이 dialog면 바깥을 누른 것이다
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
    >
      <div className={styles.dialogBody}>
        <div className={styles.dialogHeader}>
          <h2 id="garden-dialog-title">{title}</h2>
          <button type="button" className={styles.button} aria-label="닫기" onClick={() => ref.current?.close()}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Photo({ url, alt }: GardenPhoto) {
  const [broken, setBroken] = useState(false)
  if (broken || !url) return <p>사진을 불러오지 못했어요.</p>
  // eslint-disable-next-line @next/next/no-img-element -- 정적 배포에서는 이미지 최적화 서버를 쓰지 않는다
  return <img src={siteUrl(url)} alt={alt} onError={() => setBroken(true)} />
}

function DayGarden({ date, isToday, days, fresh, onBack }: { date: LocalDate; isToday: boolean; days: Days; fresh: ActivityId[]; onBack?: () => void }) {
  const [open, setOpen] = useState<Openable | null>(null)
  const day = days.get(date)
  const done = completedOf(day)
  return (
    <>
      {onBack && (
        <button type="button" className={`${styles.button} ${styles.back}`} onClick={onBack} autoFocus>
          ‹ 한 달 정원
        </button>
      )}
      <header className={styles.header}>
        <h1 className={styles.title}>
          <Sprout />
          {isToday ? '오늘의 정원' : '그날의 정원'}
        </h1>
        <time className={styles.date} dateTime={date}>
          {date.replaceAll('-', '.')}
        </time>
        <p className={styles.count}>
          {done.length} / {ACTIVITIES.length}
        </p>
        <div className={styles.bar} aria-hidden="true">
          <span style={{ width: `${(done.length / ACTIVITIES.length) * 100}%` }} />
        </div>
      </header>
      <p className={styles.mood}>{moodOf(done, isToday)}</p>
      <GardenScene date={date} done={done} days={days} fresh={fresh} onOpen={setOpen} />
      {done.length > 0 && (
        <ul className={styles.pills} aria-label="완료한 활동">
          {ACTIVITIES.filter(({ id }) => done.includes(id)).map(({ id, label }) => (
            <li key={id}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="10" fill="#6a8f3c" />
                <path d="m5.8 10.3 2.9 2.9 5.5-6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {label}
            </li>
          ))}
        </ul>
      )}
      {open === 'sentence' && day?.sentence && (
        <Dialog title={`${dayLabel(date)}의 문장`} onClose={() => setOpen(null)}>
          <blockquote>{day.sentence}</blockquote>
        </Dialog>
      )}
      {open === 'photo' && day?.photo && (
        <Dialog title={`${dayLabel(date)}의 사진`} onClose={() => setOpen(null)}>
          <Photo {...day.photo} />
        </Dialog>
      )}
    </>
  )
}

function MonthGarden({
  month,
  today,
  days,
  focusDate,
  onMonth,
  onPick,
}: {
  month: Month
  today: LocalDate
  days: Days
  focusDate: LocalDate | null
  onMonth: (month: Month) => void
  onPick: (date: LocalDate) => void
}) {
  const [year, monthNumber] = month.split('-').map(Number)
  const firstMonth = [...days.keys()].reduce((first, date) => (date < first ? date : first), today).slice(0, 7)
  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>
          <Sprout />
          {monthNumber}월의 정원
        </h1>
        <span className={styles.date}>{year}</span>
        <nav className={styles.nav} aria-label="월 이동">
          <button type="button" className={styles.button} aria-label="이전 달" disabled={month <= firstMonth} onClick={() => onMonth(addMonths(month, -1))}>
            ‹
          </button>
          <button type="button" className={styles.button} aria-label="다음 달" disabled={month >= monthOf(today)} onClick={() => onMonth(addMonths(month, 1))}>
            ›
          </button>
        </nav>
      </header>
      <p className={styles.mood}>날짜를 누르면 그날의 정원이 열려요.</p>
      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <ol className={styles.calendar}>
        {monthCells(month).map((date, index) => {
          if (!date) return <li key={index} aria-hidden="true" />
          const number = Number(date.slice(8))
          if (date > today) {
            return (
              <li key={date} className={styles.future}>
                <span className={styles.futureTile} />
                {number}
              </li>
            )
          }
          const done = completedOf(days.get(date))
          return (
            <li key={date}>
              <button
                type="button"
                className={styles.day}
                aria-label={`${dayLabel(date)}, ${done.length}개 완료`}
                aria-current={date === today ? 'date' : undefined}
                autoFocus={date === focusDate}
                onClick={() => onPick(date)}
              >
                <GardenScene date={date} done={done} days={days} />
                <span>{number}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}

export default function GardenWidget() {
  const searchParams = useSearchParams()
  const isMonth = searchParams.get('view') === 'month'
  const [picked, setPicked] = useState<LocalDate | null>(() => {
    const date = searchParams.get('date')
    return isLocalDate(date) ? date : null
  })
  const [month, setMonth] = useState<Month | null>(() => parseMonth(searchParams.get('month')))
  const [lastPicked, setLastPicked] = useState<LocalDate | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState<'network' | 'not-connected' | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const requestedAtRef = useRef(0)

  const followsToday = !isMonth && picked === null

  // 처음 읽기에 실패하면 다시 시도하게 하고, 자동으로 읽다가 실패하면 보던 정원을 두고 아래에 알린다
  const request = useCallback(() => {
    requestedAtRef.current = Date.now()
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    fetchGarden(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return
        const today = todayInSeoul()
        let fresh: ActivityId[] = []
        // 한 달 정원만 열었을 때 본 것으로 치면 오늘의 정원에서 자라는 효과가 사라진다
        if (followsToday) {
          const done = completedOf(data.days.find((day) => day.date === today))
          fresh = newlyGrown(done, today, readSeen())
          writeSeen({ date: today, ids: done })
        }
        setLoaded({ data, today, fresh })
        setFailed(null)
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setFailed(error instanceof GardenNotConnectedError ? 'not-connected' : 'network')
      },
    )
  }, [followsToday])

  useEffect(() => {
    request()
    return () => abortRef.current?.abort()
  }, [request])

  // 노션을 켜 두어도 자정이 지나면 새날의 정원으로 넘어간다
  const today = loaded?.today
  useEffect(() => {
    if (!today) return
    const refreshIfStale = () => {
      if (document.visibilityState !== 'visible') return
      if (todayInSeoul() !== today || Date.now() - requestedAtRef.current >= STALE_MS) request()
    }
    document.addEventListener('visibilitychange', refreshIfStale)
    const timer = setInterval(refreshIfStale, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', refreshIfStale)
      clearInterval(timer)
    }
  }, [request, today])

  const days = useMemo(() => (loaded ? indexDays(loaded.data.days, loaded.today) : new Map<LocalDate, GardenDay>()), [loaded])

  const pick = (date: LocalDate | null) => {
    if (date) setLastPicked(date)
    else setLastPicked(picked)
    setPicked(date)
    setParam('date', date)
  }

  let content: ReactNode
  if (!loaded) {
    content = failed ? (
      <div className={styles.message} role="alert">
        <p>{failed === 'not-connected' ? '아직 노션의 정원 기록과 연결되지 않았어요.' : '정원을 불러오지 못했어요.'}</p>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            setFailed(null)
            request()
          }}
        >
          다시 시도
        </button>
      </div>
    ) : (
      <p className={styles.message} role="status">
        정원을 불러오는 중…
      </p>
    )
  } else {
    // 아직 오지 않은 날짜와 달은 오늘로 대신한다
    const date = picked && picked <= loaded.today ? picked : null
    const thisMonth = monthOf(loaded.today)
    if (isMonth && !date) {
      content = (
        <MonthGarden
          month={month && month <= thisMonth ? month : thisMonth}
          today={loaded.today}
          days={days}
          focusDate={lastPicked}
          onMonth={(next) => {
            setMonth(next)
            setParam('month', next)
          }}
          onPick={pick}
        />
      )
    } else {
      content = (
        <DayGarden
          key={date ?? loaded.today}
          date={date ?? loaded.today}
          isToday={(date ?? loaded.today) === loaded.today}
          days={days}
          fresh={loaded.fresh}
          onBack={isMonth ? () => pick(null) : undefined}
        />
      )
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.card}>
        {content}
        {loaded && failed && (
          <p className={styles.notice} role="status">
            새 기록을 불러오지 못해 이전 정원을 보여 주고 있어요.
          </p>
        )}
        {loaded?.data.stale && (
          <p className={styles.notice} role="status">
            노션에서 새 기록을 읽지 못해 마지막으로 읽은 정원을 보여 주고 있어요.
          </p>
        )}
        {loaded?.data.fetchedAt && (
          <p className={styles.notice}>
            데이터 갱신 <time dateTime={loaded.data.fetchedAt}>{updatedAtFormat.format(new Date(loaded.data.fetchedAt))}</time>
          </p>
        )}
        {loaded?.data.sample && <p className={styles.sample}>예시 데이터</p>}
      </div>
    </div>
  )
}
