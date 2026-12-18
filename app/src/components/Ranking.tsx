import {Fragment, useDeferredValue, useState} from 'react'
import {ChevronRight, ChevronDown, ArrowDown, ArrowUp} from 'lucide-react'
import type {Job} from '../types'
import {sharedTerms, type Candidate} from '../ranking'
import {useLimits} from '../limits'
import PairComparison from './PairComparison'

const columns = [
  ['rank', 'Rank'], ['reference', 'Reference'], ['jaccard', 'Jaccard'],
  ['hamming', 'Hamming'], ['intersection', 'Shared terms'],
] as const
type SortKey = typeof columns[number][0]

export default function Ranking({job, rows, onFull}: {job: Job; rows: Candidate[]; onFull: () => void}) {
  const [sort, setSort] = useState<{key: SortKey; descending: boolean}>({key: 'rank', descending: false})
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState('')
  const [pair, setPair] = useState<Candidate>()
  const [page, setPage] = useState(0)
  const {tableRows} = useLimits()
  const search = useDeferredValue(query).trim().toLowerCase()
  if (pair) return <PairComparison job={job} reference={pair.reference} target={pair.target} onClose={() => setPair(undefined)}/>
  const filtered = rows.filter(row => row.reference.toLowerCase().includes(search))
  filtered.sort((a, b) => {
    const key = sort.key
    const order = key === 'reference' ? a.reference.localeCompare(b.reference, undefined, {numeric: true}) : a[key] - b[key]
    return (sort.descending ? -order : order) || a.rank - b.rank
  })
  const offset = page * tableRows
  const aligned = job.result?.artifacts.some(file => file.filename === 'alignment.target.csv')
  const weighted = rows.some(row => row.weighted)
  return <section aria-label="Patient ranking" className="ranking">
    <div className="result-actions">
      <strong>Target: {rows[0].target}</strong>
      <span>{search ? filtered.length + ' of ' : ''}{rows.length} ranked</span>
      <button onClick={onFull}>Full table</button>
      <input type="search" aria-label="Filter ranked references" placeholder="Find reference" value={query} onChange={event => {
        setQuery(event.target.value); setPage(0)
      }}/>
    </div>
    <p className="alignment-note">{aligned && 'Select a reference to see its alignment. '}
      {weighted ? 'Intersection counts weighted positions, not individual terms.' : 'Shared terms: matches / target terms.'}</p>
    <div className="data-scroll"><table className="result-table ranking-table">
      <thead><tr>{columns.map(([key, title]) => <th key={key} aria-sort={sort.key !== key ? 'none' : sort.descending ? 'descending' : 'ascending'}>
        <button onClick={() => {setSort({key, descending: sort.key === key ? !sort.descending : ['jaccard', 'intersection'].includes(key)}); setPage(0)}}>
          {weighted && key === 'intersection' ? 'Intersection' : title}{sort.key === key && (sort.descending ? <ArrowDown/> : <ArrowUp/>)}
        </button>
      </th>)}<th>Statistics</th></tr></thead>
      <tbody>{filtered.slice(offset, offset + tableRows).map(row => {
        const open = expanded === row.reference
        return <Fragment key={row.reference}>
          <tr data-open={open || undefined}>
            <td>{row.rank}</td>
            <td>{aligned ? <button className="pair-link" onClick={() => setPair(row)}>{row.reference}</button> : row.reference}</td>
            <td><span className="similarity-score"><span aria-hidden="true"><i style={{width: row.jaccard * 100 + '%'}}/></span>{row.jaccard.toFixed(3)}</span></td>
            <td>{row.hamming}</td><td>{sharedTerms(row)}</td>
            <td><button className="stats-button" aria-label={'Statistics for ' + row.reference} aria-expanded={open} onClick={() => setExpanded(open ? '' : row.reference)}>
              {open ? <ChevronDown/> : <ChevronRight/>}Details
            </button></td>
          </tr>
          {open && <tr><td colSpan={6}><dl className="rank-details">
            {Object.entries(row.fields).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value.trim()}</dd></div>)}
          </dl></td></tr>}
        </Fragment>
      })}</tbody>
    </table></div>
    {!filtered.length && <p className="alignment-note">No matching references.</p>}
    {filtered.length > tableRows && <div className="result-actions">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      {offset + 1} to {Math.min(offset + tableRows, filtered.length)} of {filtered.length}
      <button disabled={offset + tableRows >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>
}
