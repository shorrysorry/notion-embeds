'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import styles from './reading-calendar.module.css'

/** 책을 펼쳐 보여 주는 창. Escape와 포커스 복귀는 dialog가 처리한다. */
export default function BookDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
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
      aria-labelledby="book-dialog-title"
      onClose={onClose}
      onClick={(event) => {
        // 안쪽 내용이 dialog를 꽉 채우므로 대상이 dialog면 바깥을 누른 것이다
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
    >
      <div className={styles.dialogBody}>
        <div className={styles.dialogHeader}>
          <h3 id="book-dialog-title">{title}</h3>
          <button type="button" className={styles.navButton} aria-label="닫기" onClick={() => ref.current?.close()}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
