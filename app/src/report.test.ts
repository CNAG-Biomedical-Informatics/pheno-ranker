import {beforeEach, expect, it, vi} from 'vitest'
import * as api from './api'
import {collectReport, standaloneReport} from './report'
import type {Job, Operation} from './types'

vi.mock('./api', () => ({download: vi.fn(), matrixSummary: vi.fn()}))

const path = '/private/local/example'
const id = '</script><img src="here">&'
const spec: Operation = {
  id: 'patient', label: 'Patient', description: '', available: true, input: {files: []},
  options: [{name: 'sort-by', label: 'Rank by', kind: 'select'}],
}
const file = (filename: string) => ({id: filename, filename, bytes: 42, mediaType: 'application/json', kind: 'json'})
const base: Job = {
  id: 'source', status: 'completed', conversion: 'cohort', sources: [path], directory: path,
  options: {private: path}, created: 0, engineVersion: '1.09', message: path,
  fingerprints: [{filename: 'cohort.json', role: 'reference', sha256: 'a'.repeat(64)}],
  result: {artifacts: [file('matrix.txt'), file('mds.json')], warnings: [path]},
}
const linked: Job = {
  ...base, id: 'linked', conversion: 'projection', options: {'source-run': base.id},
  result: {artifacts: [file('umap.json')], warnings: []},
}
const points = [{id: '001', x: 1, y: 1}, {id: '002', x: 2, y: 1}]
const blob = (data: string) => ({text: async () => data} as Blob)
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.matrixSummary).mockResolvedValue({
    labels: ['001', '002'], records: 2, pairs: 1, step: 1, bins: [0, 1], metric: 'hamming', min: 1, mean: 1, max: 1,
  })
  vi.mocked(api.download).mockImplementation(async (_, name) => blob(JSON.stringify({
    method: name.split('.')[0], metric: 'hamming', points, parameters: {effective_n_neighbors: 2, min_dist: .3, seed: 42},
  })))
})

it('includes reference statistics separately from the result matrix in offline reports', async () => {
  const summary = {cohort_engine: 'packed' as const, precomputed: 'intersections' as const,
    feature_matrix: {records: 2, global_variables: 3, average_variables_per_record: 2.5,
      density_percent: 100 * 5 / 6, average_shared_variables_per_pair: 2}}
  const job = {...base, result: {...base.result!, meta: {summary}}}
  const data = await collectReport(job, undefined, 'viridis', 1)
  expect(data.featureMatrix).toContainEqual(['Feature matrix density', '83.33%'])
  expect(data.scoringMethod).toBe('Packed (precomputed pair counts)')
})

it('only embeds completed plots derived from this cohort, never local paths or logs', async () => {
  const unrelated = {...linked, id: 'other', options: {'source-run': 'elsewhere'}}
  const data = await collectReport(base, undefined, 'viridis', 1, [linked, unrelated, {...linked, id: 'cancelled', status: 'cancelled'}])
  expect(data.projections.map(p => p.source)).toEqual(['source', 'linked'])
  expect(data.projections[1].parameters).toContain('seed: 42')
  expect(data.notes.join(' ')).toContain('warnings')
  expect(data.inputs).toEqual(base.fingerprints)
  expect(api.download).toHaveBeenCalledTimes(2)
  expect(standaloneReport(data)).not.toContain(path)
})

it('embeds a ranking as inert JSON with its identifiers and only the catalogued settings', async () => {
  const job = {...base, name: id, conversion: 'patient', options: {...base.options, 'sort-by': 'jaccard'},
    result: {artifacts: [file('rank.txt')], warnings: []}}
  vi.mocked(api.download).mockResolvedValue(blob('RANK\tREFERENCE(ID)\tTARGET(ID)\tWEIGHTED\tJACCARD-INDEX\tHAMMING-DISTANCE\tINTERSECT\tTARGET-VARS\n1\t' +
    id + '\tT\tFalse\t0.5\t1\t1\t2\n'))
  const data = await collectReport(job, spec, 'viridis', 1)
  expect(data.settings).toEqual([['Rank by', 'jaccard']])
  expect(data.ranking?.[0].reference).toBe(id)
  const html = standaloneReport(data)
  expect(html).not.toContain(path)
  expect(html).not.toContain(id)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  expect(doc.querySelectorAll('script')).toHaveLength(2)
  expect(doc.querySelector('img,script[src],link[href]')).toBeNull()
  expect(doc.querySelector('meta[http-equiv]')?.getAttribute('content')).toContain("default-src 'none'")
  expect(JSON.parse(doc.getElementById('data')!.textContent!)).toEqual(data)
  expect(api.matrixSummary).not.toHaveBeenCalled()
})

it('does not silently mix incompatible methods, scores, coordinates or identifiers', async () => {
  for (const data of [{method: 'umap', points}, {metric: 'jaccard', points}, {points: [points[0], points[0]]},
    {points: [points[0], {...points[1], id: 'different'}]}, {points: [points[0], {...points[1], x: null}]}]) {
    vi.mocked(api.download).mockResolvedValueOnce(blob(JSON.stringify(data)))
    await expect(collectReport(base, undefined, 'cividis', 1)).rejects.toThrow()
  }
})

it('respects the combined plot size limit and reports omissions', async () => {
  const data = await collectReport(base, undefined, 'cividis', 50 / 1048576, [linked])
  expect(data.projections.map(p => p.method)).toEqual(['MDS'])
  expect(data.notes.at(-1)).toMatch(/UMAP omitted/)
  expect(api.download).toHaveBeenCalledTimes(1)
})
