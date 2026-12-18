import {useEffect, useState} from 'react'
import {ArrowDown, ArrowUp, ArrowRight, ArrowLeftRight} from 'lucide-react'
import * as api from '../api'
import {changedSettings, mismatch, nameOf, rankChanges, savedRanking, type RankChange} from '../comparison'
import {metricTitle, useExploration, type MatrixSummary, type Inspection} from '../exploration'
import {useLimits} from '../limits'
import type {Job, Operation} from '../types'

type Pair = {a: Job; b: Job}

function PatientComparison({a, b}: Pair) {
  const {previewMiB, tableRows} = useLimits()
  const [rows, setRows] = useState<RankChange[]>()
  const [query, setQuery] = useState('')
  const [direction, setDirection] = useState('all')
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => {
    let current = true
    Promise.all([savedRanking(a, previewMiB), savedRanking(b, previewMiB)]).then(([before, after]) => {
      if (current) setRows(rankChanges(before, after))
    }).catch(reason => {if (current) setError(String(reason))})
    return () => {current = false}
  }, [a.id, b.id, previewMiB])
  if (error) return <p role="alert">{error}</p>
  if (!rows) return <p role="status">Reading rankings...</p>
  const visible = rows.filter(row => row.reference.toLowerCase().includes(query.trim().toLowerCase()) &&
    (direction === 'all' || (row.change === undefined ? 'missing' : row.change > 0 ? 'up' : row.change < 0 ? 'down' : 'same') === direction))
  const offset = page * tableRows
  return <section>
    <h2>Rank changes for {rows[0].after?.target}</h2>
    <p className="muted">Positive values mean a higher rank in B. Ties can change order. “Not listed” refers to the saved ranking, not the full cohort.</p>
    <div className="result-actions">
      <label>Show <select value={direction} onChange={event => {setPage(0); setDirection(event.target.value)}}>
        <option value="all">All references</option><option value="up">Gained positions</option><option value="down">Lost positions</option>
        <option value="same">Unchanged rank</option><option value="missing">Listed in one run</option>
      </select></label>
      <span>{visible.length} of {rows.length}</span>
      <input type="search" aria-label="Filter compared references" placeholder="Find reference" value={query} onChange={event => {setPage(0); setQuery(event.target.value)}}/>
    </div>
    <div className="data-scroll"><table className="result-table">
      <thead><tr>{['Reference', 'Rank A', 'Rank B', 'Change', 'Jaccard A / B', 'Hamming A / B'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{visible.slice(offset, offset + tableRows).map(({reference, before, after, change}) => <tr key={reference}>
        <td>{reference}</td><td>{before?.rank ?? 'Not listed'}</td><td>{after?.rank ?? 'Not listed'}</td>
        <td>{change === undefined ? 'N/A' : change > 0 ? <strong className="rank-up"><ArrowUp/>+{change}</strong>
          : change < 0 ? <strong className="rank-down"><ArrowDown/>{change}</strong> : '0'}</td>
        <td>{before?.jaccard.toFixed(3) ?? '-'} / {after?.jaccard.toFixed(3) ?? '-'}</td>
        <td>{before?.hamming ?? '-'} / {after?.hamming ?? '-'}</td>
      </tr>)}</tbody>
    </table></div>
    {visible.length > tableRows && <div className="result-actions">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      {offset + 1} to {Math.min(offset + tableRows, visible.length)} of {visible.length}
      <button disabled={offset + tableRows >= visible.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>
}

function CohortComparison({a, b}: Pair) {
  const {selection} = useExploration()
  const selected = [a.id, b.id].includes(selection.source) ? selection.ids[0] : ''
  const [record, setRecord] = useState(selected || '')
  const [summaries, setSummaries] = useState<MatrixSummary[]>()
  const [reading, setReading] = useState(false)
  const [query, setQuery] = useState(selected || '')
  const [results, setResults] = useState<Inspection[]>()
  const [error, setError] = useState('')
  const [summaryError, setSummaryError] = useState('')
  useEffect(() => {
    if (!query) return
    let current = true
    setResults(undefined); setError('')
    const timer = setTimeout(() => {
      Promise.all([a, b].map(run => api.inspect(run.id, [query]))).then(data => {
        if (current) setResults(data)
      }).catch(reason => {if (current) setError(String(reason))})
    }, 80)
    return () => {clearTimeout(timer); current = false}
  }, [a.id, b.id, query])
  async function summarize() {
    setReading(true); setSummaryError('')
    try {setSummaries(await Promise.all([a, b].map(run => api.matrixSummary(run.id))))}
    catch (reason) {setSummaryError(String(reason))} finally {setReading(false)}
  }
  return <section>
    <h2>Nearest neighbors</h2>
    <form className="result-actions" onSubmit={event => {event.preventDefault(); setQuery(record)}}>
      <label>Record ID <input value={record} required onChange={event => setRecord(event.target.value)}/></label>
      <button disabled={!record} className="primary">Compare neighbors</button>
    </form>
    {error ? <p role="alert">{error}</p> : query && !results ? <p role="status">Reading matrix rows...</p> : null}
    {results && <><p>Closest records to <strong>{query}</strong> in each run. Shared neighbors are highlighted.</p>
      <div className="compare-pair">{results.map((result, index) => <div key={index}>
        <h3>{index ? 'B' : 'A'} · {metricTitle(result.metric)}</h3>
        <ol>{result.neighbors.map(({id, score}) => <li key={id}
          className={results[1 - index].neighbors.some(item => item.id === id) ? 'common-neighbor' : undefined}>
          <div><button onClick={() => {setRecord(id); setQuery(id)}}>{id}</button><strong>{score}</strong></div>
        </li>)}</ol>
      </div>)}</div></>}
    <h2>All pairs</h2>
    {summaryError && <p role="alert">{summaryError}</p>}
    {summaries ? <div className="data-scroll"><table className="result-table">
      <thead><tr>{['Run', 'Metric', 'Records', 'Pairs', 'Minimum', 'Mean', 'Maximum'].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{summaries.map((summary, i) => <tr key={i}>
        <td>{i ? 'B' : 'A'}</td><td>{metricTitle(summary.metric)}</td>
        <td>{summary.records}</td><td>{summary.pairs.toLocaleString()}</td>
        <td>{summary.min ?? '-'}</td><td>{summary.mean?.toFixed(3) ?? '-'}</td><td>{summary.max ?? '-'}</td>
      </tr>)}</tbody>
    </table></div> : <button disabled={reading} onClick={() => void summarize()}>{reading ? 'Reading matrices...' : 'Summarize both matrices'}</button>}
    <p className="muted">Self-comparisons are excluded. Compare scores only with the same metric and weights.</p>
  </section>
}

export default function CompareRuns({job, alternatives, spec}: {job: Job; alternatives: Job[]; spec?: Operation}) {
  const [baseline, setBaseline] = useState(() => {
    const source = alternatives.find(other => other.id === job.rerunOf && !mismatch(other, job))
    return (source || alternatives.find(other => !mismatch(other, job)) || alternatives[0]).id
  })
  const [swap, setSwap] = useState(false)
  const other = alternatives.find(run => run.id === baseline) || alternatives[0]
  const [a, b] = swap ? [job, other] : [other, job]
  const changes = changedSettings(a, b, spec)
  const reason = mismatch(a, b)
  return <section className="compare-runs">
    <h1>Compare {job.conversion === 'patient' ? 'patient' : 'cohort'} runs</h1>
    <div className="compare-select">
      <label>Compare with <select value={other.id} onChange={event => setBaseline(event.target.value)}>
        {alternatives.map(item => <option key={item.id} value={item.id}>{nameOf(item)} · {new Date(item.created * 1000).toLocaleString()}</option>)}
      </select></label>
      <button onClick={() => setSwap(!swap)}><ArrowLeftRight/>Swap A and B</button>
    </div>
    <div className="compare-direction"><strong>A: {nameOf(a)}</strong><ArrowRight/><strong>B: {nameOf(b)}</strong></div>
    {changes.length ? <details open={changes.length <= 4}>
      <summary>Different settings ({changes.length})</summary>
      <table className="settings-diff"><thead><tr><th>Setting</th><th>A</th><th>B</th></tr></thead>
        <tbody>{changes.map(change => <tr key={change.label}><td>{change.label}</td><td>{change.before}</td><td>{change.after}</td></tr>)}</tbody>
      </table>
    </details> : <p className="muted">No differences in the recorded settings.</p>}
    {reason ? <p className="result-notice" role="status">{reason} Select runs with matching inputs to compare individual results.</p> :
      job.conversion === 'patient' ? <PatientComparison key={a.id + b.id} a={a} b={b}/> : <CohortComparison key={a.id + b.id} a={a} b={b}/>}
  </section>
}
