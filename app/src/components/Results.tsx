import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { Job, Operation, OutputFile, RunSummary } from '../types'
import {featureMatrixRows, scoringMethod} from '../featureMatrix'
import {compatibleOperations} from '../handoffs'
import * as api from '../api'
import {compareCells, filterResultRows, parseMatrixTable, parseTable} from '../results'
import Chart from './Chart'
import ResultNotice from './ResultNotice'
import {cohortMetric, ExplorationContext, useExploration} from '../exploration'
import Ranking from './Ranking'
import {candidates} from '../ranking'
import PairComparison from './PairComparison'
import PdfPreview from './PdfPreview'
import PlotFrame from './PlotFrame'
import OutputFiles, {CompactFilePicker} from './OutputFiles'
import { isAdvancedOutput } from '../outputFiles'
import summaryNavigation from '../report/summaryNavigation.js?raw'
import { Download, ArrowRight, FolderOpen } from 'lucide-react'

import {useLimits} from '../limits'

function FeatureMatrix({summary}: {summary: RunSummary}) {
  const method = scoringMethod(summary)
  return <section className="feature-matrix">
    <header><h2>Reference cohort</h2>{method && <span>{method}</span>}</header>
    <table aria-label="Reference cohort statistics"><tbody>
      {featureMatrixRows(summary).map(([label, value]) => <tr key={label}>
        <th scope="row">{label}</th><td>{value}</td>
      </tr>)}
    </tbody></table>
    <p>Density is the percentage of present variables across all reference records. Each variable counts once, regardless of weight.</p>
  </section>
}

export default function Results({job, sourceJob, operations = [], onReuse, onSave, onOpenFolder, onCreated}: {job: Job; onCreated?: (job: Job) => void; sourceJob?: Job; operations?: Operation[]; onReuse: (artifact: OutputFile) => Promise<void>; onSave: (artifact: OutputFile) => Promise<void>; onOpenFolder?: () => Promise<void>}) {
  const limits = useLimits()
  const exploration = useExploration()
  const previewLimit = limits.previewMiB * 1024 * 1024
  const artifacts = job.result?.artifacts || []
  const summary = job.result?.meta?.summary
  const largeMatrix = job.conversion === 'cohort' ? artifacts.find(item => /^matrix\.(txt|mtx)$/.test(item.filename) && item.bytes > previewLimit) : undefined
  const [selection, setSelection] = useState('')
  const [fullRanking, setFullRanking] = useState(false)
  const [pair, setPair] = useState<{reference: string; target: string}>()
  const [cohortView, setCohortView] = useState(() => largeMatrix ? 'summary' : job.conversion === 'cohort' && artifacts.some(item => item.filename === 'matrix.txt') ? 'heatmap' : 'files')
  const visualFiles: Record<string, string> = {mds: 'mds.json', umap: 'umap.json', network: 'graph.json', heatmap: 'matrix.txt'}
  const visual = job.conversion === 'cohort' && cohortView !== 'files'
  const artifact = visual ? artifacts.find(item => item.filename === visualFiles[cohortView]) : artifacts.find(item => item.id === selection) || artifacts.find(item => /^(rank|matrix)\./.test(item.filename)) || artifacts.find(item => item.filename === 'simulated.json') || artifacts.find(item => !isAdvancedOutput(item))
  const [preview, setPreview] = useState<{id: string; text?: string; image?: string; report?: string; error?: string}>()
  const previewId = artifact && artifact.kind !== 'pdf' && artifact.bytes <= previewLimit ? job.id + ':' + artifact.id : ''
  const {text = '', image, report, error} = preview?.id === previewId ? preview : {}
  const loading = !!previewId && preview?.id !== previewId
  const [view, setView] = useState(job.conversion === 'projection' ? 'plot' : 'table')
  const [query, setQuery] = useState('')
  const [differencesOnly, setDifferencesOnly] = useState(false)
  const deferredQuery = useDeferredValue(query)
  const [sort, setSort] = useState<{column: number; reverse: boolean}>()
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.dataset.theme === 'dark'))
    observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']})
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    setPreview(undefined); setSort(undefined); setQuery(''); setDifferencesOnly(false)
    if (!artifact || !previewId) return
    let current = true; let url = ''
    api.download(job.id, artifact.id).then(async blob => {
      if (!current) return
      if (artifact.kind === 'png' || artifact.kind === 'html') {
        // Only the embedded preview needs local scrolling. Keep the saved HTML unchanged.
        const summary = job.conversion === 'summary' && artifact.filename === 'summary.html'
        const content = summary ? new Blob([blob, '<script>', summaryNavigation, '</script>'], {type: 'text/html'}) : blob
        url = URL.createObjectURL(content)
        setPreview(artifact.kind === 'png' ? {id: previewId, image: url} : {id: previewId, report: url})
      } else {
        const value = await blob.text()
        if (current) setPreview({id: previewId, text: value})
      }
    }).catch(reason => {if (current) setPreview({id: previewId, error: String(reason)})})
    return () => {current = false; if (url) URL.revokeObjectURL(url)}
  }, [previewId])
  const tabular = artifact && (/\.(csv|tsv)$/.test(artifact.filename) || /^(rank|matrix)\.txt$/.test(artifact.filename))
  const tableFile = tabular && !visual && view !== 'plot' ? artifact.filename : ''
  // Job polling and filter keystrokes must not reparse a multi-megabyte file.
  const {table, ranking, parseError} = useMemo(() => {
    if (!text || !tableFile) return {}
    try {
      const table = tableFile === 'matrix.txt' ? parseMatrixTable(text, limits.matrixRows, limits.matrixColumns) : parseTable(text, tableFile)
      return {table, ranking: job.conversion === 'patient' && tableFile === 'rank.txt' ? candidates(table) : undefined}
    } catch (reason) {return {parseError: String(reason)}}
  }, [text, tableFile, limits.matrixRows, limits.matrixColumns, job.conversion])
  const distanceColumn = artifact?.filename === 'rank.txt' ? -1 : table?.headers.findIndex(header => header.toLowerCase() === 'hamming-distance') ?? -1
  const filtered = table && (!ranking || fullRanking) ? filterResultRows(table.rows, deferredQuery, distanceColumn, differencesOnly) : []
  if (sort) filtered.sort((a, b) => compareCells(a[sort.column] || '', b[sort.column] || '') * (sort.reverse ? -1 : 1))
  const plotted = artifact && (artifact.filename === 'matrix.txt' || /^(mds|umap)\.json$/.test(artifact.filename) || (artifact.kind === 'json' && text.includes('"elements"')))
  const referenceColumn = table?.headers.indexOf('REFERENCE(ID)') ?? -1
  const targetColumn = table?.headers.indexOf('TARGET(ID)') ?? -1
  function chooseFile(id: string) {setSelection(id); setView('table')}
  if (pair) return <PairComparison key={`${pair.reference}:${pair.target}`} job={job} {...pair} onClose={() => setPair(undefined)}/>
  return <>{job.conversion === 'cohort' && <nav className="cohort-views" aria-label="Cohort result views">{[...(largeMatrix || summary?.feature_matrix ? [['summary', 'Summary']] : []), ['files', 'Output files'], ...['mds', 'umap'].filter(name => artifacts.some(item => item.filename === visualFiles[name])).map(name => [name, name.toUpperCase()]), ['network', 'Network'], ['heatmap', 'Heatmap']].map(([id, title]) => <button key={id} aria-pressed={cohortView === id} onClick={() => setCohortView(id)}>{title}</button>)}</nav>}
    {job.conversion === 'patient' && summary?.feature_matrix && <details className="reference-summary">
      <summary>Reference cohort statistics</summary><FeatureMatrix summary={summary}/>
    </details>}
    {visual && cohortView === 'summary' ? <>
      {summary?.feature_matrix && <FeatureMatrix summary={summary}/>}
      {largeMatrix && <ResultNotice title="Analysis complete" label="Completed analysis summary">
      <p>Your full matrix is saved. It exceeds the preview limit, but you can save a copy or browse the other outputs.</p>
      <p className="result-notice-meta">{largeMatrix.filename} · {(largeMatrix.bytes / 1024 / 1024).toFixed(1)} MiB · {artifacts.length} output files</p>
      <div className="result-actions"><button onClick={() => void onSave(largeMatrix)}><Download/>Save matrix as...</button>
        {onOpenFolder && <button onClick={() => void onOpenFolder()}><FolderOpen/>Open output folder</button>}
        <button onClick={() => setCohortView('files')}>Browse output files</button></div>
    </ResultNotice>}</> : visual && !artifact ? <ResultNotice title={cohortView === 'network' ? 'No graph exported' : 'No dense matrix available'}><p>{cohortView === 'network' ? job.safety?.skipGraph ? 'Optional graph export was omitted using the calculation limits recorded for this run. Adjust the graph export limit in Settings for new runs. Matrix results remain complete.' : 'Enable Export graph in cohort run settings, then run the analysis again. Use minimum or maximum edge weights to limit large graphs.' : 'The heatmap requires dense matrix format. Matrix Market output remains available under Output files.'}</p></ResultNotice> : <div className="output-workspace">
    {!visual && <OutputFiles artifacts={artifacts} selected={artifact?.id} onSelect={chooseFile}/>}
    {!visual && !artifact && <p className="muted">{artifacts.length ? 'Open Advanced files to inspect supporting outputs.' : 'No output files are available.'}</p>}
    <div className="output-preview">{artifact && <>
      {!visual && <div className="result-actions">
        {job.conversion === 'patient' && <CompactFilePicker artifacts={artifacts} selected={artifact.id} onSelect={chooseFile}/>}
        <strong>{artifact.filename}</strong><button onClick={() => void onSave(artifact)}><Download/>Save as...</button>
        {!!compatibleOperations(job, artifact, operations).length && <button onClick={() => void onReuse(artifact)}><ArrowRight/>Use as input</button>}
        {plotted && !visual && artifact.bytes <= previewLimit && <button aria-pressed={view === 'plot'} onClick={() => setView(view === 'plot' ? 'table' : 'plot')}>{view === 'plot' ? 'Show data' : 'Show plot'}</button>}
      </div>}
      {artifact.bytes > previewLimit && <ResultNotice title="Output saved; preview unavailable"><p>This file exceeds the {limits.previewMiB} MiB preview limit. Adjust it in Settings or use Save as to open the full output externally.</p><p className="result-notice-meta">{artifact.filename} · {(artifact.bytes / 1024 / 1024).toFixed(1)} MiB</p>{onOpenFolder && <button onClick={() => void onOpenFolder()}><FolderOpen/>Open output folder</button>}</ResultNotice>}
      {loading && <p role="status">Loading output...</p>}
      {(error || parseError) && <p role="alert">{error || parseError}</p>}
      {image && <img className="result-image" src={image} alt="Phenotype summary or QR output" />}
      {report && <PlotFrame key={`${job.id}:${artifact.id}`} title="Phenotype summary report"><iframe className="result-report" src={report} sandbox={job.conversion === 'summary' ? 'allow-scripts' : ''} title="Phenotype summary report" /></PlotFrame>}
      {artifact.kind === 'pdf' && artifact.bytes <= previewLimit && <PdfPreview key={`${job.id}:${artifact.id}`} jobId={job.id} artifactId={artifact.id} filename={artifact.filename}/>}
      {text && (visual || view === 'plot') && plotted ? <PlotFrame key={`${job.id}:${artifact.id}`} actions={visual && <button onClick={() => void onSave(artifact)} title={artifact.filename}><Download/>Save as...</button>} title={artifact.filename === 'umap.json' ? 'UMAP' : artifact.filename === 'mds.json' ? 'MDS' : artifact.filename === 'matrix.txt' ? 'Heatmap' : 'Network'}><ExplorationContext.Provider value={exploration}><Chart text={text} filename={artifact.filename} metric={cohortMetric(job)} dark={dark} job={sourceJob || job} onCreated={onCreated}/></ExplorationContext.Provider></PlotFrame>
        : ranking && !fullRanking ? <Ranking job={job} rows={ranking} onFull={() => setFullRanking(true)}/>
        : table ? <>{ranking && <div className="result-actions"><button onClick={() => setFullRanking(false)}>Compact ranking</button></div>}{distanceColumn >= 0 && <p className="alignment-note">Each row records a term's reference and target values, configured weight, and exact contribution to Hamming distance.</p>}
          <div className="result-actions"><span>{artifact.filename === 'matrix.txt' ? `Preview of the first ${limits.matrixRows} rows and ${limits.matrixColumns} data columns. Filtering and sorting apply only to this preview; full output is retained.` : `${filtered.length} rows; showing up to ${limits.tableRows}. Full output is retained.`}</span>
          {distanceColumn >= 0 && <label><input type="checkbox" checked={differencesOnly} onChange={event => setDifferencesOnly(event.target.checked)} /> Differences only</label>}
          <input aria-label="Filter output rows" placeholder="Filter records or terms" value={query} onChange={event => setQuery(event.target.value)} /></div>
          <div className="data-scroll"><table className="result-table"><thead><tr>{table.headers.map((header, index) => <th key={index}><button onClick={() => setSort({column: index, reverse: sort?.column === index && !sort.reverse})}>{header}{sort?.column === index ? sort.reverse ? ' (descending)' : ' (ascending)' : ''}</button></th>)}</tr></thead>
          <tbody>{filtered.slice(0, artifact.filename === 'matrix.txt' ? limits.matrixRows : limits.tableRows).map((row, index) => <tr key={index}>{row.map((value, cell) => <td key={cell}>{job.conversion === 'patient' && cell === referenceColumn && targetColumn >= 0 ? <button className="pair-link" title="Inspect this pair by entity" onClick={() => setPair({reference: value, target: row[targetColumn]})}>{value}</button> : value}</td>)}</tr>)}</tbody></table></div></>
        : text && <pre>{text.slice(0, 262144)}{text.length > 262144 ? '\n[Text preview limited to 256 KiB]' : ''}</pre>}
    </>}</div>
  </div>}</>
}
