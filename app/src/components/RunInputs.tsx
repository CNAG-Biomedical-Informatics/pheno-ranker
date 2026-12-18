import type { FileHandle, Job, Operation } from '../types'
import { CheckCircle2 } from 'lucide-react'
import { missingAnalysisInputs } from '../inputReadiness'
import {sourceRunName} from '../handoffs'
import ReferenceStatus from './ReferenceStatus'

export default function RunInputs({operation, files, runs, options = {}, visibleRoles = []}: {operation: Operation; files: Record<string, FileHandle[]>; runs: Job[]; visibleRoles?: string[]; options?: Record<string, unknown>}) {
  const analysis = ['patient', 'cohort'].includes(operation.id)
  const missing = analysis ? missingAnalysisInputs(operation.id, files) : operation.input.files.filter(role => role.required && !files[role.name]?.length).map(role => role.label.toLowerCase())
  const ready = missing.length === 0
  const inputs = operation.input.files.filter(role => !visibleRoles.includes(role.name)).flatMap(role => (files[role.name] || []).map(file => ({role: role.label, file})))
  const defaults = Object.fromEntries(operation.options.filter(option => option.default !== undefined).map(option => [option.name, option.default]))
  const effective = Object.fromEntries(Object.entries({...defaults, ...options}).filter(([, value]) => value !== ''))
  if (!analysis && ready && !inputs.length) return null
  return <section className={`run-input-summary setup-inputs${ready ? ' inputs-ready' : ''}`} aria-label="Inputs for next run">
    <strong role="status">{ready ? <><CheckCircle2 size={16} aria-hidden="true"/>Ready to run</> : `Select ${missing.join(' and ')}`}</strong>
    {!!inputs.length && <ul>{inputs.map(({role, file}, index) => {
      const source = sourceRunName(file, runs)
      return <li key={`${role}:${file.id}:${index}`} title={file.displayPath}><span>{role}: {file.filename}</span>
        {file.edited ? <small>Edited copy</small> : source ? <small>From {source}</small> : file.displayPath && <small>{file.displayPath}</small>}
      </li>
    })}</ul>}
    {analysis && <ReferenceStatus operation={operation.id} files={files} options={effective}/>}
  </section>
}
