import type { Metadata } from 'next'
import { Suspense } from 'react'
import GardenWidget from '@/components/garden/garden-widget'

export const metadata: Metadata = {
  title: '하루 루틴 정원',
  description: '하루에 한 일을 정원으로 보여 주는 노션 임베드용 위젯',
}

// 오늘의 정원은 /garden/, 한 달 정원은 /garden/?view=month로 따로 임베드한다.
export default function GardenPage() {
  return (
    <main>
      <Suspense fallback={<p style={{ padding: 24, textAlign: 'center' }}>불러오는 중…</p>}>
        <GardenWidget />
      </Suspense>
    </main>
  )
}
