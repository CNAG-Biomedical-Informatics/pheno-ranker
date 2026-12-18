import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {beforeEach, expect, it, vi} from 'vitest'
import * as api from '../api'
import {openExternal} from '../desktop'
import type {Job} from '../types'
import CohortInspector from './CohortInspector'
import PairComparison from './PairComparison'

vi.mock('../api', () => ({inspect: vi.fn(), extract: vi.fn()}))
vi.mock('../desktop', () => ({openExternal: vi.fn()}))

const job: Job = {
  id: 'a', created: 0, conversion: 'cohort', options: {}, sources: [], status: 'completed',
  inputs: [{role: 'reference', filename: 'example.json', path: '/example.json'}],
}
const props = {job, labels: ['OMIM:180700', 'ORPHA:72', 'case01'], choose: vi.fn(), close: vi.fn(), onCreated: vi.fn()}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.inspect).mockResolvedValue({
    neighbors: [], metric: 'hamming', records: 3, score: 0,
    terms: [{path: 'phenotypicFeatures.HP:1234567', label: 'Shared term', group: 'shared', weight: 2}],
  })
  vi.mocked(openExternal).mockResolvedValue()
})

it('uses all distinct encoded terms for both coverage denominators even when searching or filtering', async () => {
  vi.mocked(api.inspect).mockResolvedValueOnce({neighbors: [], metric: 'jaccard', records: 3, score: .4, terms: [
    {path: 'x', weight: 3, group: 'shared'}, {path: 'y', weight: 1, group: 'shared'},
    {path: 'z', weight: 1, group: 'first'}, {path: 'p', weight: 1, group: 'second'},
    {path: 'q', weight: 1, group: 'second'},
  ]})
  render(<CohortInspector {...props} ids={props.labels.slice(0, 2)}/>)
  const table = await screen.findByRole('table', {name: 'Profile coverage'})
  expect(table).toHaveTextContent('A2 / 366.7%')
  expect(table).toHaveTextContent('B2 / 450.0%')
  expect(screen.getByText(/regardless of weight/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name: 'A only 1'}))
  fireEvent.change(screen.getByRole('searchbox'), {target: {value: 'x'}})
  expect(screen.getByText('No matching terms.')).toBeInTheDocument()
  expect(table).toHaveTextContent('A2 / 366.7%B2 / 450.0%')
  expect(api.inspect).toHaveBeenCalledTimes(1)
})

it('distinguishes an empty profile from one with no overlapping terms', async () => {
  vi.mocked(api.inspect).mockResolvedValueOnce({neighbors: [], metric: 'hamming', records: 3, score: 1,
    terms: [{path: 'x', weight: 1, group: 'second'}]})
  render(<CohortInspector {...props} ids={props.labels.slice(0, 2)}/>)
  expect(await screen.findByRole('table', {name: 'Profile coverage'})).toHaveTextContent('A0 / 0N/AB0 / 10.0%')
})

it('opens only the requested public disease in the browser, without changing the selection', async () => {
  render(<CohortInspector {...props} ids={props.labels.slice(0, 2)}/>)
  expect(await screen.findByText('Shared term')).toBeInTheDocument()
  expect(api.inspect).toHaveBeenCalledWith('a', ['OMIM:180700', 'ORPHA:72'])
  expect(openExternal).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', {name: /Open ORPHA:72 in Orphanet/}))
  fireEvent.click(screen.getByRole('button', {name: /Open OMIM:180700 in OMIM/}))
  expect(vi.mocked(openExternal).mock.calls).toEqual([
    ['https://www.orpha.net/en/disease/detail/72'], ['https://omim.org/entry/180700'],
  ])
  expect(props.choose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', {name: 'ORPHA:72'}))
  expect(props.choose).toHaveBeenCalledWith(['ORPHA:72'])
})

it.each(['case01', 'patient:OMIM:180700', 'OMIM:1234', 'ORPHA:0', 'ORPHA:123?name=Alice', 'OMIM:180700/other'])(
  'does not make a browser link out of %s', id => {
    render(<CohortInspector {...props} ids={[id]}/>)
    expect(screen.queryByRole('button', {name: /external browser/})).not.toBeInTheDocument()
  })

it('only links the reference in a patient pair and surfaces browser errors', async () => {
  vi.mocked(openExternal).mockRejectedValueOnce(new Error('Browser not found'))
  render(<PairComparison job={job} reference="OMIM:180700" target="ORPHA:72" onClose={vi.fn()}/>)
  expect(screen.queryByRole('button', {name: /Open ORPHA/})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name: /Open OMIM/}))
  expect(await screen.findByText(/Browser not found/)).toBeInTheDocument()
})

it('removes records and sends only the selected IDs to the original cohort for extraction', async () => {
  const extracted = {...job, id: 'subset'}
  vi.mocked(api.extract).mockResolvedValue(extracted)
  const {rerender} = render(<CohortInspector {...props} ids={props.labels}/>)
  fireEvent.click(screen.getByRole('button', {name: 'Remove case01'}))
  const ids = props.labels.slice(0, 2)
  expect(props.choose).toHaveBeenCalledWith(ids)
  rerender(<CohortInspector {...props} ids={ids}/>)
  fireEvent.click(screen.getByRole('button', {name: 'Extract subcohort'}))
  expect(api.extract).toHaveBeenCalledWith('a', ids)
  await waitFor(() => expect(props.onCreated).toHaveBeenCalledWith(extracted))
})
