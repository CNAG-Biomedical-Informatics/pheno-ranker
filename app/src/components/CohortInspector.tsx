import {useEffect, useState} from 'react'
import {ArrowLeft, Group, PanelRightClose, Search, X} from 'lucide-react'
import * as api from '../api'
import {metricTitle, type Inspection} from '../exploration'
import type {Job} from '../types'
import DiseaseLink from './DiseaseLink'

type EncodedTerms = NonNullable<Inspection['terms']>

function PairCoverage({shared, first, second, weighted}: {
  shared: number; first: number; second: number; weighted: boolean
}) {
  return <>
    <table className="pair-coverage" aria-label="Profile coverage">
      <thead><tr><th>Profile</th><th>Shared / total</th><th>Coverage</th></tr></thead>
      <tbody>{[first, second].map((total, i) => <tr key={i}>
        <th scope="row">{i ? 'B' : 'A'}</th><td>{shared} / {total}</td>
        <td>{total ? (100 * shared / total).toFixed(1) + '%' : 'N/A'}</td>
      </tr>)}</tbody>
    </table>
    {weighted && <p>Coverage counts each variable once, regardless of weight.</p>}
  </>
}

function Terms({terms, pair}: {terms: EncodedTerms; pair: boolean}) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const groups = [['shared', 'Shared'], ['first', 'A only'], ['second', 'B only']] as const
  const counts = {shared: 0, first: 0, second: 0}
  for (const term of terms) counts[term.group]++
  const matching = terms.filter(term => (!group || term.group === group) &&
    ((term.label || '') + ' ' + term.path).toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="inspect-terms">
    {pair && <PairCoverage shared={counts.shared} first={counts.shared + counts.first}
      second={counts.shared + counts.second} weighted={terms.some(term => term.weight !== 1)}/>}
    <h3>Encoded terms <span>{terms.length}</span></h3>
    {pair && <div className="inspect-groups">{groups.map(([id, name]) =>
      <button key={id} aria-pressed={group === id} onClick={() => setGroup(group === id ? '' : id)}>
        {name} {counts[id]}
      </button>)}</div>}
    <input type="search" aria-label="Find encoded term" placeholder="Find term or path" value={query} onChange={event => setQuery(event.target.value)}/>
    <ul>{matching.slice(0, 100).map(term => <li key={term.path}>
      {pair && <b>{term.group === 'shared' ? 'A + B' : term.group === 'first' ? 'A' : 'B'}</b>}
      {term.label && <strong>{term.label}</strong>}
      {term.weight !== 1 && <span> Weight: {term.weight}</span>}
      <code>{term.path}</code>
    </li>)}</ul>
    {matching.length > 100 && <p>Showing 100 of {matching.length}. Refine the search to see others.</p>}
    {!matching.length && <p>No matching terms.</p>}
  </section>
}

function InspectScores({jobId, ids, choose}: {jobId: string; ids: string[]; choose: (ids: string[]) => void}) {
  const [result, setResult] = useState<Inspection>()
  const [error, setError] = useState('')
  const [first, second] = ids
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      api.inspect(jobId, ids).then(data => {if (current) setResult(data)})
        .catch(reason => {if (current) setError(String(reason))})
    }, 80)
    return () => {current = false; clearTimeout(timer)}
  }, [jobId, first, second])
  if (error) return <p role="alert">{error}</p>
  if (!result) return <p role="status">Reading matrix...</p>
  return <>
    {result.score !== undefined && <div className="inspect-score">{metricTitle(result.metric)} <strong>{result.score}</strong></div>}
    {!second && result.neighbors.length > 0 && <section>
      <h3>Nearest neighbors</h3>
      <p>{metricTitle(result.metric)} · {result.metric === 'jaccard' ? 'highest first' : 'lowest first'}</p>
      {result.neighbors.map(({id, score}) => <button className="neighbor" key={id} onClick={() => choose([first, id])}>
        <span>{id}</span><strong>{score}</strong>
      </button>)}
    </section>}
    {result.terms ? <Terms terms={result.terms} pair={!!second}/> :
      <p>{result.note || 'Enable Retain intermediate files on a new run to see its encoded terms.'}</p>}
  </>
}

export default function CohortInspector({job, labels, ids, choose, close, onCreated}: {
  job: Job; labels: string[]; ids: string[]; choose: (ids: string[]) => void; close: () => void; onCreated?: (job: Job) => void
}) {
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const matching = labels.filter(label => label.toLowerCase().includes(query.trim().toLowerCase()))
  const canExtract = job.inputs?.some(file => file.role === 'reference') && onCreated
  async function extract() {
    setBusy(true); setError('')
    try {
      const result = await api.extract(job.id, ids)
      onCreated?.(result)
    } catch (reason) {setError(String(reason))} finally {setBusy(false)}
  }
  return <aside aria-label="Cohort inspector" className="cohort-inspector">
    <header><h2>Inspector</h2>
      {!!ids.length && <button onClick={() => choose([])} title="Clear selection" aria-label="Clear selection"><X/></button>}
      <button aria-label="Collapse inspector" title="Collapse inspector" onClick={close}><PanelRightClose/></button>
    </header>
    {!ids.length ? <>
      <label className="inspect-find"><Search/><input autoFocus type="search" placeholder="Find a record" aria-label="Find a record" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <p>{matching.length} records{matching.length > 50 ? ' · first 50 shown' : ''}</p>
      {matching.slice(0, 50).map(id => <button className="neighbor" key={id} onClick={() => choose([id])}>{id}</button>)}
    </> : <>
      {ids.length <= 2 ? <>
        {ids.length === 2 && <button className="back-neighbors" onClick={() => choose([ids[0]])}><ArrowLeft/>Neighbors of A</button>}
        {ids.map((id, i) => <div key={id} className="inspect-id"><b>{i ? 'B' : 'A'}</b>
          <button title="Inspect this record" onClick={() => choose([id])}>{id}</button>
          <DiseaseLink id={id}/></div>)}
      </> : <h3>{ids.length} selected records</h3>}
      {ids.length > 1 && <section>
        {canExtract ? <><button className="primary" disabled={busy} onClick={() => void extract()}><Group/>{busy ? 'Preparing...' : 'Extract subcohort'}</button>
          <p>Save the selected records in a new run, then choose <strong>Use in analysis</strong>. The records include fields excluded from comparison.</p></> :
          <p>Extraction requires the original cohort run and reference files.</p>}
        {error && <p role="alert">{error}</p>}
      </section>}
      {ids.length > 2 ? <div>
        <p>Remove records to refine the selection.</p>
        {ids.slice(0, 100).map(id => <div key={id} className="selected-record">
          <span>{id}</span><button aria-label={'Remove ' + id} onClick={() => choose(ids.filter(value => value !== id))}><X/></button>
        </div>)}
        {ids.length > 100 && <p>Showing 100 of {ids.length} selected.</p>}
      </div> : <InspectScores key={JSON.stringify([job.id, ids])} jobId={job.id} ids={ids} choose={choose}/>}
    </>}
  </aside>
}
