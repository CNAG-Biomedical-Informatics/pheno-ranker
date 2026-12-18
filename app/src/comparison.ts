import type {Job, Operation} from './types'
import {readRanking, type Candidate} from './ranking'
import * as api from './api'

export function comparable(job?: Job): job is Job {
  return !!job && job.status === 'completed' && ['patient', 'cohort'].includes(job.conversion) &&
    !!job.result?.artifacts.some(file => job.conversion === 'patient' ? file.filename === 'rank.txt' : /^matrix\.(txt|mtx)$/.test(file.filename))
}

export function nameOf(job: Job) {
  return (job.name || (job.conversion === 'cohort' ? 'Cohort' : 'Patient')) + ' · ' + job.id.slice(0, 8)
}

export async function savedRanking(job: Job, previewMiB: number) {
  const file = job.result?.artifacts.find(item => item.filename === 'rank.txt')
  if (!file) throw new Error('No ranking was saved for this run.')
  if (file.bytes > previewMiB * 1024 * 1024) throw new Error('The saved ranking exceeds the preview limit in Settings.')
  const blob = await api.download(job.id, file.id)
  return readRanking(await blob.text())
}

function hashes(job: Job, roles: string[]) {
  // Order matters for inter-cohort prefixes. Never infer common inputs from a filename.
  return (job.fingerprints || []).filter(file => roles.includes(file.role)).map(file => file.role + ':' + file.sha256)
}
function sameInputs(a: Job, b: Job, roles: string[]) {
  const left = hashes(a, roles)
  const right = hashes(b, roles)
  return left.length > 0 && left.every(id => /:[a-f0-9]{64}$/.test(id)) && JSON.stringify(left) === JSON.stringify(right)
}

export function mismatch(a: Job, b: Job): string {
  if (a.conversion !== b.conversion) return 'Analysis modes differ.'
  if (a.conversion === 'patient' && !sameInputs(a, b, ['target'])) return 'Target files differ or their checksums are unavailable.'
  if (!sameInputs(a, b, ['reference', 'precomputed'])) return 'Reference files differ or their checksums are unavailable.'
  if (JSON.stringify(a.options['append-prefixes'] || []) !== JSON.stringify(b.options['append-prefixes'] || []))
    return 'The cohort prefixes differ.'
  return ''
}

export function settingValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return 'Default'
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}
export function runSettings(job: Job, spec?: Operation) {
  const settings = new Map<string, string>()
  const definitions = spec?.options || []
  const byName = new Map(definitions.map(item => [item.name, item]))
  for (const key of Object.keys(job.options).sort()) {
    const option = byName.get(key)
    if (spec && !option) continue
    if (key === 'mds' && job.options.projection !== undefined) continue
    if (Object.entries(option?.visibleWhen || {}).some(([name, allowed]) =>
      !allowed.includes(String(job.options[name] ?? byName.get(name)?.default ?? '')))) continue
    settings.set(option?.label || key.replaceAll('-', ' '), settingValue(job.options[key]))
  }
  if (job.conversion === 'patient' && !job.options['sort-by']) {
    settings.set(byName.get('sort-by')?.label || 'sort by', 'From configuration')
  }
  return settings
}

export function changedSettings(a: Job, b: Job, spec?: Operation) {
  const before = runSettings(a, spec)
  const after = runSettings(b, spec)
  for (const [run, settings] of [[a, before], [b, after]] as const) {
    settings.set('Engine version', run.engineVersion || 'Not recorded')
    for (const role of ['config', 'weights']) {
      const file = run.fingerprints?.find(f => f.role === role)
      if (file) settings.set(role === 'config' ? 'Configuration' : 'Weights', file.filename + ' · ' + file.sha256)
    }
  }
  return [...new Set([...before.keys(), ...after.keys()])].filter(key => before.get(key) !== after.get(key))
    .map(label => ({label, before: before.get(label) || 'Default', after: after.get(label) || 'Default'}))
}

export type RankChange = {reference: string; before?: Candidate; after?: Candidate; change?: number}
export function rankChanges(before: Candidate[], after: Candidate[]): RankChange[] {
  if (before[0]?.target !== after[0]?.target) throw new Error('The target IDs in the rankings differ.')
  const earlier = new Map(before.map(row => [row.reference, row]))
  const later = new Map(after.map(row => [row.reference, row]))
  return [...new Set([...later.keys(), ...earlier.keys()])].map(reference => {
    const a = earlier.get(reference)
    const b = later.get(reference)
    return {reference, before: a, after: b, change: a && b ? a.rank - b.rank : undefined}
  })
}
