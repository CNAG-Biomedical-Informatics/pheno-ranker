import type {ReactNode} from 'react'
import {Info} from 'lucide-react'

export default function ResultNotice({title, label, children}: {title: string; label?: string; children: ReactNode}) {
  return <section className="result-notice" aria-label={label || title}>
    <Info aria-hidden="true"/><div><h2>{title}</h2>{children}</div>
  </section>
}
