import { FolderOpen, History, FlaskConical, Database, Globe, RotateCcw } from 'lucide-react'

export type InputSourceKind = 'files' | 'runs' | 'examples' | 'use-cases' | 'beacon'
const sources = [
  {id: 'examples', label: 'Examples', icon: FlaskConical},
  {id: 'use-cases', label: 'Use cases', icon: Database},
  {id: 'files', label: 'User files', icon: FolderOpen},
  {id: 'runs', label: 'Previous runs', icon: History},
  {id: 'beacon', label: 'Beacon', icon: Globe},
] as const

export default function InputSource({value, onChange, onReset, disabled}: {
  value: InputSourceKind; onChange: (value: InputSourceKind) => void; onReset: () => void; disabled: boolean
}) {
  return <section className="input-source" aria-label="Input source">
    <div className="cohort-views" role="group" aria-label="Choose input source">
      {sources.map(({id, label, icon: Icon}) => <button key={id} disabled={disabled}
        title={value === id ? undefined : 'Switching sources resets the current inputs and settings'}
        aria-pressed={value === id} onClick={() => onChange(id)}><Icon size={16} aria-hidden="true"/>{label}</button>)}
    </div>
    <button disabled={disabled} title="Clear the current setup; runs and source files are unchanged" aria-label={`Reset ${sources.find(source => source.id === value)?.label}`} onClick={onReset}><RotateCcw aria-hidden="true"/>Reset setup</button>
  </section>
}
