import { useEffect, useRef, useState } from 'react'
import { Wrench, ChevronDown } from 'lucide-react'
import type { Operation } from '../types'
import ToolIcon from './ToolIcon'

const toolGroups = [
  {label: 'Prepare data', ids: ['simulate', 'csv']},
  {label: 'Explore data', ids: ['summary']},
  {label: 'QR codes and reports', ids: ['qr-encode', 'qr-decode', 'pdf']},
]

function groupTools(operations: Operation[]) {
  const remaining = new Map(operations.map(item => [item.id, item]))
  const groups = toolGroups.map(({label, ids}) => {
    const items: Operation[] = []
    for (const id of ids) {
      const item = remaining.get(id)
      if (item) items.push(item)
      remaining.delete(id)
    }
    return {label, items}
  })
  if (remaining.size) groups.push({label: 'Other tools', items: [...remaining.values()]})
  return groups.filter(group => group.items.length)
}

export default function ToolsMenu({operations, disabled, onSelect}: {operations: Operation[]; disabled: boolean; onSelect: (id: string) => void}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {if (!root.current?.contains(event.target as Node)) setOpen(false)}
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return <div className="tools-picker" ref={root}
    onBlur={event => {if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)}}
    onKeyDown={event => {if (event.key === 'Escape') {setOpen(false); trigger.current?.focus()}}}>
    <button ref={trigger} disabled={disabled} aria-expanded={open} aria-controls="tools-list" onClick={() => setOpen(value => !value)}><Wrench/>Tools<ChevronDown/></button>
    {open && <div id="tools-list" className="tools-list" role="group" aria-label="Companion tools">
      {groupTools(operations).map(({label, items}) => <div key={label} className="tools-group" role="group" aria-label={label}>
        <div className="tools-group-label" aria-hidden="true">{label}</div>
        {items.map(item => <button key={item.id} disabled={!item.available} title={!item.available ? 'Required utility dependencies are unavailable' : item.description}
          onClick={() => {onSelect(item.id); setOpen(false); trigger.current?.focus()}}><ToolIcon operation={item.id}/>{item.label}</button>)}
      </div>)}
    </div>}
  </div>
}
