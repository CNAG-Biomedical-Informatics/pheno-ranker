import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import RunProjections from './RunProjections'
import * as api from '../api'
import type { Job } from '../types'

vi.mock('../api', () => ({request: vi.fn(), preview: vi.fn()}))
const source: Job = {id: 'source', name: 'ORPHA', conversion: 'cohort', created: 0, status: 'completed', sources: [], options: {}, result: {warnings: [], artifacts: [{id: 'matrix', filename: 'matrix.txt', bytes: 100, kind: 'txt', mediaType: 'text/plain'}]}}
it('submits a linked UMAP projection without resubmitting cohort inputs', async () => {
  const created = {...source, id: 'projection', conversion: 'projection', status: 'queued' as const}
  vi.mocked(api.request).mockResolvedValue(created)
  const onCreated = vi.fn()
  render(<RunProjections job={source} runs={[source]} onSelect={vi.fn()} onCreated={onCreated}/>)
  expect(screen.getByRole('button', {name: 'Add MDS or UMAP plot'})).toHaveClass('primary')
  fireEvent.click(screen.getByRole('button', {name: 'Add MDS or UMAP plot'}))
  expect(screen.getByText(/uses the saved matrix/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Method'), {target: {value: 'umap'}})
  expect(screen.getByRole('button', {name: 'Create plot'})).toHaveClass('primary')
  fireEvent.click(screen.getByRole('button', {name: 'Create plot'}))
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created))
  expect(api.request).toHaveBeenCalledWith('/api/jobs/source/projections', {projection: 'umap', 'n-neighbors': 30, 'min-dist': .3, seed: 42})
})
it('links a projection back to its source and hides creation without a dense matrix', () => {
  const select = vi.fn()
  const {rerender} = render(<RunProjections job={{...source, conversion: 'projection', options: {'source-run': 'source', projection: 'umap'}}} runs={[source]} onSelect={select} onCreated={vi.fn()}/>)
  fireEvent.click(screen.getByRole('button', {name: 'ORPHA'}))
  expect(select).toHaveBeenCalledWith('source')
  rerender(<RunProjections job={{...source, result: {warnings: [], artifacts: []}}} runs={[]} onSelect={select} onCreated={vi.fn()}/>)
  expect(screen.queryByRole('button', {name: 'Add MDS or UMAP plot'})).not.toBeInTheDocument()
})

it('shortens the source label but navigates with the full run ID', () => {
  const id = 'aefa2a27-7dfd-423f-b862-bbe3b21b276c'
  const job = {...source, conversion: 'projection', options: {'source-run': id}}
  const props = {job, onSelect: vi.fn(), onCreated: vi.fn()}
  const {rerender} = render(<RunProjections {...props} runs={[{...source, id, name: ''}]}/>)
  fireEvent.click(screen.getByRole('button', {name: 'aefa2a27'}))
  expect(props.onSelect).toHaveBeenCalledWith(id)
  rerender(<RunProjections {...props} runs={[]}/>)
  expect(screen.getByText(/aefa2a27 \(not in run history\)/)).toBeInTheDocument()
})

function withPlot(job: Job, method: 'umap' | 'mds', bytes = 5000): Job {
  return {...job, result: {warnings: [], artifacts: [...(job.result?.artifacts ?? []),
    {id: method, filename: method + '.json', bytes, kind: 'json', mediaType: 'application/json'}]}}
}

it('only offers a new UMAP plot after MDS, and does not repeat identical UMAP settings', () => {
  const job = withPlot(source, 'mds')
  const umap: Job = {id: 'second', conversion: 'projection', created: 1, status: 'queued',
    sources: [], options: {'source-run': job.id, projection: 'umap'}}
  const props = {job, onSelect: vi.fn(), onCreated: vi.fn()}
  const {rerender} = render(<RunProjections {...props} runs={[job]}/>)
  fireEvent.click(screen.getByRole('button', {name: 'Add UMAP plot'}))
  expect(screen.queryByLabelText('Method')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Neighbours')).toBeInTheDocument()
  rerender(<RunProjections {...props} runs={[job, umap]}/>)
  expect(screen.queryByRole('button', {name: /Add|Create/})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name: /UMAP.*queued/}))
  expect(props.onSelect).toHaveBeenCalledWith('second')
  rerender(<RunProjections {...props} runs={[job, withPlot({...umap, status: 'completed'}, 'umap')]}/>)
  expect(screen.getByRole('button', {name: 'Adjust UMAP'})).toBeInTheDocument()
  expect(screen.getByRole('button', {name: 'Create plot'})).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Random seed'), {target: {value: '1'}})
  expect(screen.getByRole('button', {name: 'Create plot'})).toBeEnabled()
})

it('allows retrying a skipped or failed MDS plot but not an active or completed one', async () => {
  const job = withPlot(source, 'mds', 230)
  vi.mocked(api.preview).mockResolvedValue({text: '{"skipped":true}', truncated: false})
  const props = {job, onSelect: vi.fn(), onCreated: vi.fn()}
  const linked: Job = {id: 'retry', conversion: 'projection', status: 'failed', created: 1,
    sources: [], options: {'source-run': job.id, projection: 'mds'}}
  const {rerender} = render(<RunProjections {...props} runs={[job, linked]}/>)
  expect(await screen.findByRole('button', {name: 'Add MDS or UMAP plot'})).toBeInTheDocument()
  for (const status of ['queued', 'running', 'cancelling'] as const) {
    rerender(<RunProjections {...props} runs={[job, {...linked, status}]}/>)
    expect(screen.getByRole('button', {name: 'Add UMAP plot'})).toBeInTheDocument()
  }
  rerender(<RunProjections {...props} runs={[job, withPlot({...linked, status: 'completed'}, 'mds')]}/>)
  expect(screen.getByRole('button', {name: 'Add UMAP plot'})).toBeInTheDocument()
  expect(api.preview).toHaveBeenCalledWith('source', 'mds')
})

it('does not offer UMAP on a two-record matrix or mistake a small plot for a notice', async () => {
  vi.mocked(api.preview).mockResolvedValue({data: {points: [{id: 'a'}, {id: 'b'}]}, text: '', truncated: false})
  const small = {...source, safety: {recordCount: 2, warnings: []}}
  const props = {runs: [], onSelect: vi.fn(), onCreated: vi.fn()}
  const {rerender} = render(<RunProjections {...props} job={small}/>)
  expect(screen.getByRole('button', {name: 'Add MDS plot'})).toBeInTheDocument()
  rerender(<RunProjections {...props} job={withPlot(small, 'mds', 230)}/>)
  await waitFor(() => expect(api.preview).toHaveBeenCalledWith('source', 'mds'))
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
