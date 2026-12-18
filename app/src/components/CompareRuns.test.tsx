import {fireEvent, render, screen} from '@testing-library/react'
import {beforeEach, expect, it, vi} from 'vitest'
import * as api from '../api'
import {changedSettings, mismatch, rankChanges} from '../comparison'
import {readRanking, sharedTerms} from '../ranking'
import type {Job} from '../types'
import CompareRuns from './CompareRuns'

vi.mock('../api', () => ({download: vi.fn(), inspect: vi.fn(), matrixSummary: vi.fn()}))
const reference = {role: 'reference', filename: 'input.json', sha256: 'a'.repeat(64)}
const target = {role: 'target', filename: 'target.json', sha256: 'b'.repeat(64)}
const patient: Job = {
  id: 'a', created: 0, conversion: 'patient', options: {'sort-by': 'hamming'}, sources: [], status: 'completed',
  fingerprints: [reference, target],
  result: {warnings: [], artifacts: [{id: 'rank', filename: 'rank.txt', bytes: 450, kind: 'txt', mediaType: 'text/plain'}]},
}
const later = {...patient, id: 'b', options: {'sort-by': 'jaccard'}}
const header = 'RANK\tREFERENCE(ID)\tTARGET(ID)\tWEIGHTED\tJACCARD-INDEX\tHAMMING-DISTANCE\tINTERSECT\tTARGET-VARS\n'
const first = '1\t001\tT\tFalse\t 0.125\t 7\t1\t3\n'
const second = '2\t002\tT\tFalse\t 0.200\t 8\t2\t3\n'
const before = header + first + second
const after = header + second.replace('2\t002', '1\t002') + '2\t003\tT\tFalse\t 0.130\t 10\t2\t3\n'
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.download).mockImplementation(async id => ({text: async () => id === 'a' ? before : after} as Blob))
})

it('preserves leading zeros and distinguishes weighted positions from distinct terms', () => {
  const [unweighted] = readRanking(before)
  expect(unweighted.reference).toBe('001')
  expect(sharedTerms(unweighted)).toBe('1 / 3')
  expect(sharedTerms(readRanking((header + first).replace('False', 'True').replace('7\t1', '7\t8'))[0])).toBe('8 weighted')
  expect(() => readRanking(header + first + first)).toThrow(/ranking/)
  expect(() => readRanking(header + first.replace('0.125', 'NaN'))).toThrow(/ranking/)
  expect(() => readRanking(header + first + second.replace('\tT\t', '\tU\t'))).toThrow(/ranking/)
  expect(() => rankChanges(readRanking(before), readRanking(after.replaceAll('\tT\t', '\tU\t')))).toThrow(/target IDs/)
})

it('reports gains, reverses direction on swap and never fabricates a rank for missing candidates', async () => {
  render(<CompareRuns job={later} alternatives={[patient]}/>)
  expect(await screen.findByText('Rank changes for T')).toBeInTheDocument()
  expect(screen.getAllByText('Not listed')).toHaveLength(2)
  expect(screen.getByText('002').closest('tr')).toHaveTextContent('+1')
  fireEvent.change(screen.getByLabelText('Show'), {target: {value: 'up'}})
  expect(screen.queryByText('001')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name: 'Swap A and B'}))
  expect((await screen.findByText('002')).closest('tr')).toHaveTextContent('-1')
})

it('checks content, input order and prefixes rather than inferring identity from filenames', () => {
  const changed = {...reference, sha256: 'c'.repeat(64)}
  expect(mismatch(patient, {...later, fingerprints: [{...reference, filename: 'renamed'}, target]})).toBe('')
  expect(mismatch(patient, {...later, fingerprints: [reference]})).toMatch(/Target/)
  expect(mismatch({...patient, fingerprints: [target, reference, changed]}, {...later, fingerprints: [target, changed, reference]})).toMatch(/Reference/)
  expect(mismatch(patient, {...later, options: {'append-prefixes': ['X']}})).toMatch(/prefixes/)
  expect(mismatch(patient, {...later, fingerprints: [changed, target]})).toMatch(/Reference/)
  const weights = {...changed, role: 'weights', filename: 'weights.yml'}
  expect(changedSettings(patient, {...later, fingerprints: [reference, target, weights]}))
    .toContainEqual({label: 'Weights', before: 'Default', after: weights.filename + ' · ' + weights.sha256})
})

it('prefers the source run over another compatible baseline after a rerun', () => {
  render(<CompareRuns job={{...later, rerunOf: patient.id}} alternatives={[{...patient, id: 'alternative'}, patient]}/>)
  expect(screen.getByLabelText('Compare with')).toHaveValue(patient.id)
})

it('compares settings but never fetches a ranking when the target differs', () => {
  render(<CompareRuns job={{...later, fingerprints: [reference, {...target, sha256: 'f'.repeat(64)}]}} alternatives={[patient]}/>)
  expect(screen.getByText(/Target files differ/)).toBeInTheDocument()
  expect(screen.getByText('jaccard')).toBeInTheDocument()
  expect(api.download).not.toHaveBeenCalled()
})

it('uses the original score in each matrix and summarizes all pairs on demand', async () => {
  const a = {...patient, conversion: 'cohort', options: {'similarity-metric-cohort': 'hamming'}, fingerprints: [reference]}
  const b = {...a, id: 'b', options: {'similarity-metric-cohort': 'jaccard'}}
  vi.mocked(api.inspect).mockImplementation(async id => ({
    records: 3, metric: id === 'a' ? 'hamming' : 'jaccard', neighbors: [{id: '002', score: id === 'a' ? 3 : .8}],
  }))
  vi.mocked(api.matrixSummary).mockResolvedValue({metric: 'hamming', records: 3, pairs: 3, mean: 5, max: 8, min: 2, step: 1, bins: []})
  render(<CompareRuns job={b} alternatives={[a]}/>)
  fireEvent.change(screen.getByLabelText('Record ID'), {target: {value: '001'}})
  fireEvent.click(screen.getByRole('button', {name: 'Compare neighbors'}))
  expect(await screen.findAllByText('002')).toHaveLength(2)
  expect(api.inspect).toHaveBeenCalledWith('a', ['001'])
  expect(api.inspect).toHaveBeenCalledWith('b', ['001'])
  expect(screen.getByText('0.8').closest('li')).toHaveClass('common-neighbor')
  expect(api.matrixSummary).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', {name: 'Summarize both matrices'}))
  expect(await screen.findAllByText('5.000')).toHaveLength(2)
  expect(screen.getAllByText('8')).toHaveLength(2)
})
