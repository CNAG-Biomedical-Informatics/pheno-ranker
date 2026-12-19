import {useId, type ReactNode} from 'react'
import {ChevronRight, type LucideIcon} from 'lucide-react'

export default function SettingsSection({icon: Icon, title, summary, initiallyOpen, children}: {
  icon: LucideIcon; title: string; summary: string; initiallyOpen?: boolean; children: ReactNode
}) {
  const heading = useId()
  return <details className="settings-section" open={initiallyOpen}>
    <summary>
      <Icon aria-hidden="true"/>
      <span><strong id={heading}>{title}</strong><small>{summary}</small></span>
      <ChevronRight className="settings-chevron" aria-hidden="true"/>
    </summary>
    <div role="region" aria-labelledby={heading} className="settings-body">{children}</div>
  </details>
}
