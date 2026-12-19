import type {Job, Operation} from './types'
import {download, matrixSummary} from './api'
import {runSettings, savedRanking} from './comparison'
import {featureMatrixRows, scoringMethod} from './featureMatrix'
import {cohortLookup, linkedPlots, palettes, type MatrixSummary, type Palette} from './exploration'
import type {Candidate} from './ranking'
import reportCss from './report/style.css?raw'
import reportScript from './report/viewer.js?raw'

type Point = {id: string; x: number; y: number; color: string; group: string}
export type ReportData = {
  run: string; mode: 'patient' | 'cohort'; name: string; date: string; version: string
  inputs: {role: string; filename: string; sha256: string}[]
  settings: [string, string][]; ranking?: Candidate[]; matrix?: MatrixSummary
  featureMatrix?: [string, string][]; scoringMethod?: string
  colors: string[]; projections: {method: string; source: string; parameters: string; points: Point[]}[]
  notes: string[]
}

export async function collectReport(job: Job, spec: Operation | undefined, palette: Palette, previewMiB: number, runs: Job[] = []): Promise<ReportData> {
  const mode = job.conversion
  if (job.status !== 'completed' || (mode !== 'cohort' && mode !== 'patient')) throw new Error('Select a completed analysis.')
  // Only public analysis fields belong in a portable file, never local paths, command lines or logs.
  const inputs = (job.fingerprints || []).map(({role, filename, sha256}) => ({role, filename, sha256}))
  const data: ReportData = {
    run: job.id, mode, name: job.name || '', date: new Date(job.created * 1000).toISOString(),
    version: job.engineVersion || 'Not recorded', inputs, settings: spec ? [...runSettings(job, spec)] : [],
    colors: palettes[palette].colors, projections: [], notes: [],
  }
  if (job.result?.warnings.length || job.safety?.warnings.length) data.notes.push('This run has warnings. Review the original run in Desktop before interpreting the results.')
  const summary = job.result?.meta?.summary
  if (summary?.feature_matrix) {
    data.featureMatrix = featureMatrixRows(summary)
    data.scoringMethod = scoringMethod(summary)
  }
  if (mode === 'patient') {
    data.ranking = await savedRanking(job, previewMiB)
  } else {
    data.matrix = await matrixSummary(job.id)
    const cohortFor = await cohortLookup(job)
    const jobs = [job, ...linkedPlots(job, runs).filter(run => run.status === 'completed')]
    const plots = jobs.flatMap(source => (source.result?.artifacts || [])
      .filter(file => /^(mds|umap)\.json$/.test(file.filename)).map(file => ({file, source})))
    let remaining = previewMiB * 1024 * 1024
    for (const {file, source} of plots) {
      const method = file.filename.split('.')[0].toUpperCase()
      if (file.bytes > remaining) {
        data.notes.push(method + ' omitted because the combined plots exceed the preview limit.')
        continue
      }
      const result = JSON.parse(await (await download(source.id, file.id)).text())
      if (result.skipped || !Array.isArray(result.points) || !result.points.length) {
        data.notes.push(method + ' was not generated for this run.')
        continue
      }
      if ((result.metric && result.metric !== data.matrix.metric) || (result.method && result.method.toUpperCase() !== method)) {
        throw new Error('The saved plot method or metric does not match the cohort.')
      }
      const points: Point[] = result.points.map(({id, x, y}: Point) => {
        if (typeof id !== 'string' || !Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Invalid projection coordinates.')
        const cohort = cohortFor(id)
        return {id, x, y, color: cohort.color, group: cohort.label}
      })
      const ids = new Set(points.map(point => point.id))
      if (ids.size !== points.length || points.length !== data.matrix.records || data.matrix.labels?.some(id => !ids.has(id))) {
        throw new Error('Projection IDs or counts do not match the saved matrix.')
      }
      const params = result.parameters
      const parameters = method === 'UMAP' && params
        ? `Neighbors: ${params.effective_n_neighbors ?? params.n_neighbors}, minimum distance: ${params.min_dist}, seed: ${params.seed}` : ''
      data.projections.push({method, points, parameters, source: source.id})
      remaining -= file.bytes
    }
  }
  return data
}

export function standaloneReport(data: ReportData) {
  // Protect the JSON script boundary even for identifiers such as "</script>".
  const payload = JSON.stringify(data).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<title>Pheno-Ranker | ${data.mode === 'patient' ? 'Patient ranking' : 'Cohort comparison'}</title>
<style nonce="${nonce}">${reportCss}</style></head>
<body><main><header><span>Pheno-Ranker</span><button id="print" type="button">Print report</button></header>
<noscript>Enable JavaScript to view this offline analysis report.</noscript>
<section id="results"></section><section id="provenance"></section>
<footer>Pheno-Ranker · Research use. Similarity scores do not establish a diagnosis.</footer></main>
<script type="application/json" id="data" nonce="${nonce}">${payload}</script>
<script nonce="${nonce}">${reportScript}</script></body></html>`
}
