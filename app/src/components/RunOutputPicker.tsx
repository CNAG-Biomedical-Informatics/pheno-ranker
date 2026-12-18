import { useState } from 'react'
import type { Job, OutputFile } from '../types'
import { acceptsOutput } from '../handoffs'

export function reusableOutputs(job: Job, operation: string, role: string): OutputFile[] {
  return (job.result?.artifacts || []).filter(file => acceptsOutput(job, file, operation, role))
}

export default function RunOutputPicker({runs, operation, role, label, disabled, showEmpty, onUse}: {
  runs: Job[]; operation: string; role: string; label: string; disabled?: boolean; showEmpty?: boolean
  onUse: (job: Job, artifact: OutputFile) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const groups = runs.map(job => ({job, files: reusableOutputs(job, operation, role)})).filter(group => group.files.length)
  if (!groups.length) return showEmpty ? <small>No compatible outputs for {label.toLowerCase()} yet.</small> : null
  return <div className="run-output-picker">
    <select aria-label={`Select ${label} from previous run`} value="" disabled={disabled || busy} onChange={async event => {
      const [jobId, artifactId] = JSON.parse(event.target.value) as string[]
      const group = groups.find(item => item.job.id === jobId)!
      const artifact = group.files.find(item => item.id === artifactId)!
      setBusy(true); setError('')
      try {await onUse(group.job, artifact)} catch (reason) {setError(String(reason))} finally {setBusy(false)}
    }}>
      <option value="" disabled>{busy ? 'Selecting output...' : 'From previous run...'}</option>
      {groups.map(({job, files}) => <optgroup key={job.id} label={`${job.name || job.conversion} - ${job.id.slice(0, 8)}`}>
        {files.map(file => <option key={file.id} value={JSON.stringify([job.id, file.id])}>{file.filename}</option>)}
      </optgroup>)}
    </select>
    {error && <small role="alert">{error}</small>}
  </div>
}
