import {useLayoutEffect, useId, useRef, type ReactNode} from 'react'
import {X} from 'lucide-react'

export default function Modal({title, onClose, busy, className = '', children}: {
  title: string; onClose: () => void; busy?: boolean; className?: string; children: ReactNode
}) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = ref.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={ref} className={'project-modal ' + className} aria-labelledby={titleId}
    onCancel={event => {event.preventDefault(); if (!busy) onClose()}}>
    <header className="modal-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" aria-label={'Close ' + title} title="Close" disabled={busy} onClick={onClose}><X/></button>
    </header>
    {children}
  </dialog>
}
