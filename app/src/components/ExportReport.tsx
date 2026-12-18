import {useEffect, useRef, useState} from 'react'
import {invoke} from '@tauri-apps/api/core'
import {FileDown, LoaderCircle} from 'lucide-react'
import {collectReport, standaloneReport} from '../report'
import {useLimits} from '../limits'
import {useExploration} from '../exploration'
import Modal from './Modal'
import {nameOf} from '../comparison'
import type {Job, Operation} from '../types'

export default function ExportReport({job, spec, runs}: {job: Job; spec?: Operation; runs: Job[]}) {
  const {palette} = useExploration()
  const {previewMiB} = useLimits()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [open, setOpen] = useState(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {mounted.current = false}
  }, [])
  async function save() {
    setBusy(true); setError(''); setSaved('')
    try {
      const data = await collectReport(job, spec, palette, previewMiB, runs)
      if (!mounted.current) return
      const path = await invoke<string | null>('save_report', {text: standaloneReport(data)})
      if (path) {setSaved(path); setOpen(false)}
    } catch (reason) { setError(String(reason)) }
    finally {setBusy(false)}
  }
  return <>
    <button onClick={() => {setError(''); setOpen(true)}}><FileDown/>Export HTML</button>
    {saved && <span role="status" title={saved}>Report saved</span>}
    {open && <Modal title="Export HTML report" onClose={() => setOpen(false)} busy={busy}>
      <p className="modal-filename">{nameOf(job)}</p>
      <p>Includes {job.conversion === 'patient' ? 'the saved ranking' : 'pairwise statistics, saved and linked plots, a heatmap for up to 100 records'}, settings and input checksums. Opens offline.</p>
      <p><strong>Check before sharing.</strong> The report may contain record IDs, run names and input filenames. It does not include raw input files or their paths.</p>
      {error && <p role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="primary" disabled={busy} onClick={() => void save()}>{busy ? <><LoaderCircle className="run-spinner"/>Preparing report...</> : 'Save HTML...'}</button>
        <button disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </Modal>}
  </>
}
