import type { FileHandle, Job, Operation, OutputFile } from './types'

export function sourceRunName(file: FileHandle, runs: Job[]) {
  const source = runs.find(run => file.sourceRun ? file.sourceRun === run.id :
    run.directory && file.displayPath?.replaceAll('\\', '/').startsWith(run.directory.replaceAll('\\', '/') + '/'))
  return source && (source.name || source.conversion) + ' (' + source.id.slice(0, 8) + ')'
}

export type RunAction = {label: string; operation: string; files: Record<string, OutputFile[]>}

export function runActions(job: Job): RunAction[] {
  if (job.status !== 'completed') return []
  const artifacts = job.result?.artifacts || []
  const find = (filename: string) => artifacts.find(item => item.filename.replaceAll('\\', '/') === filename)
  if (job.conversion === 'csv') {
    const configs = artifacts.filter(item => /_config\.yaml$/.test(item.filename))
    if (configs.length !== 1) return []
    const config = configs[0]
    const reference = find(config.filename.replaceAll('\\', '/').replace(/_config\.yaml$/, '.json'))
    return reference ? [{label: 'Use in analysis', operation: 'cohort', files: {reference: [reference], config: [config]}}] : []
  }
  if (job.conversion === 'subcohort') {
    const reference = find('subcohort.json')
    if (!reference) return []
    const files: RunAction['files'] = {reference: [reference]}
    for (const role of ['config', 'weights']) {
      const file = artifacts.find(item => item.filename.startsWith('subcohort_' + role + '.'))
      if (file) files[role] = [file]
    }
    return [{label: 'Use in analysis', operation: 'cohort', files}]
  }
  if (job.conversion === 'simulate') {
    const reference = find('simulated.json')
    return reference ? [{label: 'Use in analysis', operation: 'cohort', files: {reference: [reference]}}] : []
  }
  if (['patient', 'cohort'].includes(job.conversion)) {
    const source = find('export.ref_binary_hash.json')
    const template = find('export.glob_hash.json')
    const labels = find('export.labels.json')
    return source && template ? [{label: 'Create QR codes', operation: 'qr-encode', files: {source: [source], template: [template], ...(labels ? {labels: [labels]} : {})}}] : []
  }
  if (job.conversion === 'qr-encode') {
    const source = find('qr/decoded.json')
    const qr = artifacts.filter(item => /^qr\/[^/]+\.png$/.test(item.filename.replaceAll('\\', '/')))
    return source && qr.length ? [{label: 'Create PDF reports', operation: 'pdf', files: {source: [source], qr}}] : []
  }
  return []
}

// Saved coordinates, graphs and manifests are JSON, but are not reference records.
export function acceptsOutput(job: Job, file: OutputFile, operation: string, role: string) {
  if (job.status !== 'completed' || ['subcohort', 'projection'].includes(operation)) return false
  const name = file.filename.replaceAll('\\', '/')
  const analysis = operation === 'cohort' || operation === 'patient'
  if (job.conversion === 'subcohort') return analysis && role === 'reference' && name === 'subcohort.json'
  if (analysis && role === 'config') return /_config\.yaml$/.test(name)
  if (analysis && role === 'precomputed') return /\.(glob_hash|ref_hash|ref_binary_hash(?:\.compact)?|coverage_stats)\.json$/.test(name)
  if (role === 'template') return /(?:\.|\/)glob_hash\.json$/.test(name)
  if (role === 'labels') return /(?:\.|\/)labels\.json$/.test(name)
  if (operation === 'qr-encode' && role === 'source') return /\.ref_binary_hash\.json$/.test(name)
  if (role === 'qr' || (operation === 'qr-decode' && role === 'source')) return /^qr\/[^/]+\.png$/.test(name)
  if (operation === 'pdf' && role === 'source') return /(?:^|\/)decoded\.json$/.test(name)
  if ((analysis && ['reference', 'target'].includes(role)) || (operation === 'summary' && role === 'source')) {
    if (job.conversion === 'csv') return analysis && runActions(job).some(action => action.files.reference?.some(item => item.id === file.id))
    return (job.conversion === 'simulate' && name === 'simulated.json') || /(?:^|\/)decoded\.json$/.test(name)
  }
  return false
}

export function compatibleOperations(job: Job, file: OutputFile, catalog: Operation[]) {
  return catalog.flatMap(operation => {
    const files = operation.input.files.filter(role => acceptsOutput(job, file, operation.id, role.name))
    return operation.available && files.length ? [{...operation, input: {files}}] : []
  })
}
