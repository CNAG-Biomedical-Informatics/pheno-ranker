import { useEffect, useState } from 'react'
import { Plus, Play, SlidersHorizontal } from 'lucide-react'
import * as api from '../api'
import type { Job } from '../types'
import {useLimits} from '../limits'
import {linkedPlots} from '../exploration'

function useSkippedPlots(runs: Job[]) {
  // The worker writes a short JSON notice instead of coordinates above the size limit.
  // Only preview potential notices, not large coordinate arrays or each history refresh.
  const candidates = JSON.stringify(runs.flatMap(run => run.result?.artifacts
    .filter(file => /^(mds|umap)\.json$/.test(file.filename) && file.bytes < 4096)
    .map(file => [run.id, file.id, file.filename]) ?? []))
  const [skipped, setSkipped] = useState<string[]>([])
  useEffect(() => {
    let active = true
    const files: string[][] = JSON.parse(candidates)
    if (!files.length) return
    void Promise.all(files.map(async ([id, file, name]) => {
      try {
        const preview = await api.preview(id, file)
        const value = preview.data ?? JSON.parse(preview.text)
        if (value?.skipped) return id + name
      } catch {
        // A missing output can also be regenerated from the saved matrix.
        return id + name
      }
    })).then(ids => { if (active) setSkipped(ids.filter((id): id is string => !!id)) })
    return () => {active = false}
  }, [candidates])
  return skipped
}

export default function RunProjections({job, runs, onSelect, onCreated}: {
  job: Job; runs: Job[]; onSelect: (id: string) => void; onCreated: (job: Job) => void
}) {
  const limits = useLimits()
  const [open, setOpen] = useState(false)
  const [choice, setChoice] = useState('')
  const [neighbors, setNeighbors] = useState(30)
  const [distance, setDistance] = useState(0.3)
  const [seed, setSeed] = useState(42)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const parent = runs.find(item => item.id === job.options['source-run'])
  const children = linkedPlots(job, runs)
  const plots = job.conversion === 'cohort' ? [job, ...children] : []
  const skipped = useSkippedPlots(plots)
  if (job.conversion === 'subcohort') return <p className="alignment-note">{Number(job.options.records)} records from {parent
    ? <button onClick={() => onSelect(parent.id)}>{parent.name || parent.id.slice(0, 8)}</button>
    : 'a previous cohort'}. The subset contains original fields, including those excluded from comparison.</p>
  if (job.conversion === 'projection') return <p className="alignment-note">Source cohort: {parent
    ? <button onClick={() => onSelect(parent.id)}>{parent.name || parent.id}</button>
    : `${job.options['source-run']} (not in run history)`}. Method: {String(job.options.projection || 'mds').toUpperCase()}.
    {job.options.projection === 'umap' && ` Neighbours: ${job.options['n-neighbors'] ?? 30}; minimum distance: ${job.options['min-dist'] ?? 0.3}; seed: ${job.options.seed ?? 42}.`}</p>
  if (job.conversion !== 'cohort' || job.status !== 'completed') return null
  const matrix = job.result?.artifacts.some(item => item.filename === 'matrix.txt')
  const ready = (name: string) => plots.filter(run => run.status === 'completed' && !skipped.includes(run.id + name)
    && run.result?.artifacts.some(file => file.filename === name))
  const pending = (method: string) => children.some(run => ['queued', 'running', 'cancelling'].includes(run.status)
    && (run.options.projection ?? 'mds') === method)
  const mds = !ready('mds.json').length && !pending('mds')
  const umap = !pending('umap') && (job.safety?.recordCount ?? 3) >= 3
  const existing = ready('umap.json')
  const adjust = existing.length > 0
  const method = mds && (!umap || choice !== 'umap') ? 'mds' : 'umap'
  const duplicate = method === 'umap' && existing.some(({options}) =>
    Number(options['n-neighbors'] ?? 30) === neighbors && Number(options['min-dist'] ?? .3) === distance
    && Number(options.seed ?? 42) === seed)
  const label = mds ? (umap && !adjust ? 'Add MDS or UMAP plot' : 'Add MDS plot') : adjust ? 'Adjust UMAP' : 'Add UMAP plot'
  const canAdd = matrix && (mds || umap)
  if (!canAdd && !children.length) return null
  return <section aria-label="Cohort plots">
    <div className="result-actions">{canAdd && <button className={!mds && adjust ? undefined : 'primary'} disabled={busy} aria-expanded={open}
      onClick={() => {setOpen(!open); setChoice(''); setError('')}}>{!mds && adjust ? <SlidersHorizontal/> : <Plus/>}{label}</button>}
      {children.map(item => <button key={item.id} onClick={() => onSelect(item.id)}>{item.name || String(item.options.projection || 'mds').toUpperCase()} · {item.status}</button>)}</div>
    {open && canAdd && <form className="projection-form" onSubmit={async event => {
      event.preventDefault()
      if (busy || duplicate) return
      setBusy(true); setError('')
      try {
        const result = await api.request<Job>(`/api/jobs/${job.id}/projections`, {
          projection: method, ...(method === 'umap' ? {'n-neighbors': neighbors, 'min-dist': distance, seed} : {}),
        })
        setOpen(false); onCreated(result)
      } catch (reason) {setError(String(reason))} finally {setBusy(false)}
    }}>
      <p>The plot uses the saved matrix and opens as a linked run.</p>
      <div className="options-grid">
        {mds && umap && <label>Method<select value={method} disabled={busy} onChange={event => setChoice(event.target.value)}><option value="mds">MDS</option><option value="umap">{adjust ? 'Adjust UMAP' : 'UMAP'}</option></select></label>}
        {method === 'umap' && <>
          <label>Neighbours<input type="number" required min="2" max="200" step="1" value={neighbors} disabled={busy} onChange={event => setNeighbors(Number(event.target.value))}/></label>
          <label>Minimum distance<input type="number" required min="0" max="1" step="any" value={distance} disabled={busy} onChange={event => setDistance(Number(event.target.value))}/></label>
          <label>Random seed<input type="number" required min="0" max="2147483647" step="1" value={seed} disabled={busy} onChange={event => setSeed(Number(event.target.value))}/></label>
        </>}
      </div>
      {duplicate && <p role="status">A UMAP plot already uses these settings. Change at least one value to create a different plot.</p>}
      <p className="alignment-note">{method === 'umap' ? 'UMAP' : 'MDS'} limit: {(method === 'umap' ? limits.umapRecords : limits.mdsRecords).toLocaleString()} records. Adjust in Settings.</p>
      {error && <p role="alert">{error}</p>}
      <div className="projection-form-actions"><button className="primary" type="submit" disabled={busy || duplicate}><Play/>{busy ? 'Submitting...' : 'Create plot'}</button></div>
    </form>}
  </section>
}
