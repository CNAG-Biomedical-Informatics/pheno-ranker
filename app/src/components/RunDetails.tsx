import { useEffect, useState } from 'react'
import type { Job } from '../types'
import RunLog from './RunLog'
import { CheckCircle2, CircleAlert, LoaderCircle, Clock3, CircleStop } from 'lucide-react'

export default function RunDetails({job, onShowResults}: {job: Job; onShowResults?: () => void}) {
  const [now, setNow] = useState(() => Date.now() / 1000)
  const active = ['running', 'cancelling'].includes(job.status)
  useEffect(() => {
    if (!active) return
    setNow(Date.now() / 1000)
    const timer = setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => clearInterval(timer)
  }, [active])
  const elapsed = Math.max(0, Math.floor((job.finished || now) - (job.started || job.created)))
  const warnings = [...new Set([...(job.safety?.warnings || []), ...(job.result?.warnings || [])])]
  const notes = [...new Set([...(job.safety?.notes || []), ...(job.result?.notes || [])])]
  const inputCount = job.inputs?.length ?? job.sources.length
  const title = {queued: 'Run queued', running: 'Run in progress', cancelling: 'Stopping run',
    completed: 'Run completed', failed: 'Run failed', cancelled: 'Run cancelled', interrupted: 'Run interrupted'}[job.status]
  const Icon = job.status === 'completed' ? CheckCircle2 : job.status === 'running' ? LoaderCircle
    : job.status === 'queued' ? Clock3 : job.status === 'failed' ? CircleAlert : CircleStop
  return <section className={'run-input-summary' + (job.status === 'completed' ? ' run-finished' : '')} aria-label="Run details">
    <div className={`run-completion ${job.status}`} role="status" aria-live="polite" aria-atomic="true">
      <Icon className={job.status === 'running' ? 'run-spinner' : undefined} size={20} aria-hidden="true"/>
      <div><strong>{title}</strong>
        {job.status === 'running' && job.stage && <p>{job.stage}</p>}
        {job.status === 'queued' && job.queuePosition && <p>Position {job.queuePosition}</p>}
      </div>
      {job.status === 'completed' && onShowResults && <button onClick={onShowResults}>View results</button>}
    </div>
    {job.status !== 'queued' && <p>Elapsed: {Math.floor(elapsed / 60)}m {elapsed % 60}s
      {job.conversion === 'cohort' && job.safety?.recordCount != null && ` · Records: ${job.safety.recordCount.toLocaleString()}`}
    </p>}
    {notes.map(message => <p key={message}>{message}</p>)}
    {warnings.map(message => <p className="run-warning" key={message}>{message}</p>)}
    <RunLog key={job.id} job={job}/>
    {inputCount > 0 && <details><summary>Inputs used ({inputCount})</summary>
      <ul>{job.inputs ? job.inputs.map((input, index) => <li key={index}><strong>{input.role}: {input.filename}</strong><small>{input.path}</small></li>)
        : job.sources.map((name, index) => <li key={index}>{name}</li>)}</ul>
    </details>}
  </section>
}
