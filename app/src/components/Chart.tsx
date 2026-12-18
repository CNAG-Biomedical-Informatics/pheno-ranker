import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {Maximize, PanelRightOpen, Lasso} from 'lucide-react'
import type {Job} from '../types'
import {filterEdges, parseMatrix, styleGraphEdges, type Cohort, type GraphElement} from '../results'
import {useLimits} from '../limits'
import {averageLinkage} from '../clustering'
import {cohortLookup, useExploration, heatmapScale} from '../exploration'
import HeatmapPalette from './HeatmapPalette'
import CohortInspector from './CohortInspector'
import ResultNotice from './ResultNotice'

type Point = {customdata?: string; x: string; y: string; pointNumber: number | [number, number]; curveNumber?: number}
type PlotHost = HTMLDivElement & {on?: (name: string, handler: (event: {points?: Point[]}) => void) => void}

const matrixEnd = .84

function clusterAxes(labels: string[], height: number) {
  const cells = {type: 'linear', domain: [0, matrixEnd], tickmode: 'array',
    tickvals: labels.map((_, i) => i), ticktext: labels, showticklabels: labels.length <= 60,
    tickfont: {size: 10}, automargin: true, showgrid: false, zeroline: false}
  const branch = {domain: [matrixEnd + .01, 1], range: [0, height ? height * 1.03 : 1], visible: false, fixedrange: true}
  return {
    xaxis: {...cells, range: [-.5, labels.length - .5], tickangle: -55},
    yaxis: {...cells, range: [labels.length - .5, -.5]},
    xaxis2: {...branch, anchor: 'y'},
    yaxis2: {...branch, anchor: 'x'},
  }
}

export default function Chart({text, filename, metric, dark, job, onCreated}: {text: string; filename: string; metric: string; dark: boolean; job: Job; onCreated?: (job: Job) => void}) {
  const limits = useLimits()
  const host = useRef<PlotHost>(null)
  const {selection, select, palette} = useExploration()
  const enabled = job.conversion === 'cohort'
  const ids = selection.source === job.id ? selection.ids : []
  const open = enabled && selection.source === job.id && selection.open
  const [records, setRecords] = useState<string[]>([])
  const highlight = useRef<(ids: string[]) => void>(() => {})
  const lasso = useRef<() => void>(() => {})
  function choose(values: string[], show = true) {
    select({source: job.id, ids: [...new Set(values)], open: show})
  }
  const picked = useEffectEvent((values: string[]) => { if (enabled) choose(values) })
  const syncSelection = useEffectEvent(() => highlight.current(ids))
  useEffect(() => {syncSelection()}, [selection.ids, selection.source])
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [threshold, setThreshold] = useState('')
  const [layout, setLayout] = useState('cose')
  const [labels, setLabels] = useState(false)
  const [clustered, setClustered] = useState(false)
  const [details, setDetails] = useState('')
  const [counts, setCounts] = useState('')
  const [cohorts, setCohorts] = useState<Cohort[]>([])
  const [legendOverride, setLegendOverride] = useState<boolean>()
  const showLegend = legendOverride ?? cohorts.length <= 12
  const cohortKey = JSON.stringify([job.id, job.fingerprints, job.options['append-prefixes'], job.result?.artifacts])
  const graphView = useRef<ReturnType<(typeof import('cytoscape'))['default']> | null>(null)
  const projection = /^(mds|umap)\.json$/.test(filename)
  const method = filename === 'umap.json' ? 'UMAP' : 'MDS'
  const graph = filename.endsWith('.json') && !projection
  const scale = projection || graph ? undefined : palette
  const cluster = !!scale && clustered
  useEffect(() => {
    let stale = false
    let dispose = () => {}
    setError('')
    setNote('')
    const element = host.current!
    async function render() {
      const cohortFor = await cohortLookup(job, graph || projection)
      if (stale) return
      if (graph) {
        const value = JSON.parse(text)
        if (!value.elements?.nodes || !value.elements?.edges) throw new Error('Not a Cytoscape graph')
        const nodes = (value.elements.nodes as GraphElement[]).map(node => ({...node, data: {...node.data, cohortColor: cohortFor(String(node.data.id)).color}}))
        setCohorts([...new Map(nodes.map(node => {const cohort = cohortFor(String(node.data.id)); return [cohort.key, cohort]})).values()])
        setRecords(nodes.map(node => String(node.data.id)))
        const edges = filterEdges(styleGraphEdges(value.elements.edges, metric, dark), metric, threshold === '' ? undefined : Number(threshold))
        if (nodes.length > limits.graphNodes || edges.length > limits.graphEdges) {setNote(`This graph exceeds the configured preview limit of ${limits.graphNodes.toLocaleString()} nodes or ${limits.graphEdges.toLocaleString()} edges. Adjust these limits in Settings or save the full graph.`); return}
        const {default: cytoscape} = await import('cytoscape')
        if (stale) return
        setCounts(`${nodes.length} records · ${edges.length} of ${value.elements.edges.length} exported edges`)
        setDetails('Select a record or edge to inspect it.')
        const view = cytoscape({container: element, elements: [...nodes, ...edges], layout: {name: layout, animate: false, fit: true, padding: 28, nodeRepulsion: 5000, idealEdgeLength: 70, edgeElasticity: 80},
          autounselectify: true,
          style: [{selector: 'node', style: {'background-color': 'data(cohortColor)', label: labels ? 'data(id)' : '', color: dark ? '#e1e5ec' : '#203650', 'font-size': 10,
              width: 18, height: 18, 'border-width': 1.5, 'border-color': dark ? '#272b32' : '#fff', 'text-wrap': 'wrap', 'text-max-width': 96, 'text-valign': 'bottom', 'text-halign': 'center', 'text-margin-y': 8}},
            {selector: 'edge', style: {'line-color': 'data(edgeColor)', width: 'data(edgeWidth)', opacity: 'data(edgeOpacity)', 'curve-style': 'bezier', 'font-size': 9, color: dark ? '#e1e5ec' : '#203650', 'text-background-color': dark ? '#272b32' : '#fff', 'text-background-opacity': .9, 'text-background-padding': 2, 'text-rotation': 'autorotate', 'text-margin-y': -4}},
            {selector: 'node.chosen', style: {label: 'data(id)', 'border-color': '#c98538', 'border-width': 3, 'overlay-color': '#fca5a5', 'overlay-opacity': .12}},
            {selector: 'edge.chosen', style: {label: 'data(weight)', 'line-color': dark ? '#5eead4' : '#0f766e', opacity: .95, 'overlay-color': '#99f6e4', 'overlay-opacity': .18}}]})
        graphView.current = view
        highlight.current = values => {
          const selected = new Set(values)
          view.batch?.(() => view.elements().forEach(item => {
            const data = item.data()
            const chosen = data.source === undefined ? selected.has(String(data.id)) :
              selected.size === 2 && selected.has(String(data.source)) && selected.has(String(data.target))
            item.toggleClass('chosen', chosen)
          }))
        }
        syncSelection()
        view.on('tap', 'node, edge', event => {
          const data = event.target.data()
          picked(data.source === undefined ? [String(data.id)] : [String(data.source), String(data.target)])
          setDetails(data.source !== undefined ? `${data.source} ↔ ${data.target}: ${metric === 'jaccard' ? 'similarity' : 'distance'} ${data.weight}` : String(data.id))
        })
        const resize = new ResizeObserver(() => {view.resize(); view.fit()})
        resize.observe(element)
        dispose = () => {resize.disconnect(); view.destroy(); graphView.current = null}
      } else {
        let data: unknown[]
        let title: string
        let traces: string[][] = []
        let axis: string[] = []
        let tree: ReturnType<typeof averageLinkage> | undefined
        if (projection) {
          const value = JSON.parse(text)
          if (value.skipped) {setNote(value.message || `${method} was omitted for this cohort size. Matrix results remain available.`); return}
          const groups = new Map<string, {cohort: Cohort; points: {id: string; x: number; y: number}[]}>()
          for (const point of value.points) {
            const cohort = cohortFor(point.id)
            if (!groups.has(cohort.key)) groups.set(cohort.key, {cohort, points: []})
            groups.get(cohort.key)!.points.push(point)
          }
          traces = [...groups.values()].map(({points}) => points.map(point => String(point.id)))
          setRecords(traces.flat())
          setCohorts([...groups.values()].map(group => group.cohort))
          data = [...groups.values()].map(({cohort, points}) => ({type: 'scatter', name: cohort.label, mode: labels ? 'markers+text' : 'markers', textposition: 'top center', x: points.map(p => p.x), y: points.map(p => p.y),
            customdata: points.map(p => String(p.id)), text: points.map(p => p.id),
            selected: {marker: {size: 13, opacity: 1}}, unselected: {marker: {opacity: .35}},
            hovertemplate: '%{text}<extra>%{fullData.name}</extra>', marker: {color: cohort.color, size: 9}}))
          title = `${method} (2D projection)`
        } else {
          if ((text.split('\n', 1)[0].split('\t').length - 1) > limits.heatmapRecords) {setNote(`This matrix exceeds the configured heatmap limit of ${limits.heatmapRecords.toLocaleString()} records. Adjust it in Settings or save the full matrix.`); return}
          const matrix = parseMatrix(text, limits.heatmapRecords)
          if (cluster && matrix.labels.length > 1) tree = averageLinkage(matrix.values, metric)
          const order = tree?.order
          axis = order ? order.map(i => matrix.labels[i]) : matrix.labels
          const cells = order ? order.map(i => order.map(j => matrix.values[i][j])) : matrix.values
          const ticks = tree ? axis.map((_, i) => i) : axis
          setRecords(axis)
          data = [{type: 'heatmap', x: ticks, y: ticks, z: cells, colorscale: heatmapScale(scale!), colorbar: {thickness: 14},
            hovertemplate: '%{x}<br>%{y}<br>%{z}<extra></extra>'}]
          if (tree) {
            const branch = {type: 'scatter', mode: 'lines', hoverinfo: 'skip',
              line: {color: dark ? '#b1c2d5' : '#546b82', width: 1.25, simplify: false}}
            data.push({...branch, x: tree.positions, y: tree.levels, yaxis: 'y2'},
              {...branch, x: tree.levels, y: tree.positions, xaxis: 'x2'})
          }
          title = metric === 'jaccard' ? 'Jaccard similarity (higher is closer)' : 'Hamming distance (lower is closer)'
        }
        const {default: Plotly} = await import('plotly.js-dist-min')
        if (stale) return
        const resize = new ResizeObserver(() => {
          // A pending resize can finish after the expanded view has closed.
          if (stale || !element.isConnected || !element.clientWidth || !element.clientHeight) return
          void Plotly.Plots.resize(element).catch(reason => {
            if (!stale && element.isConnected && element.clientWidth && element.clientHeight) setError(String(reason))
          })
        })
        dispose = () => {resize.disconnect(); Plotly.purge(element)}
        await Plotly.newPlot(element, data, {title, showlegend: false, autosize: true, paper_bgcolor: 'transparent', plot_bgcolor: 'transparent',
          ...(projection ? {xaxis: {title: `${method} 1`, zeroline: false}, yaxis: {title: `${method} 2`, scaleanchor: 'x', scaleratio: 1, zeroline: false}, dragmode: 'lasso'} : tree ? clusterAxes(axis, tree.height) : {
            xaxis: {type: 'category', showticklabels: axis.length <= 60, tickangle: -55, automargin: true, tickfont: {size: 10}},
            yaxis: {type: 'category', showticklabels: axis.length <= 60, autorange: 'reversed', automargin: true, tickfont: {size: 10}},
          }),
          font: {color: dark ? '#e1e5ec' : '#203650'}, margin: {t: 55, l: 80, r: 30, b: 90}},
        {responsive: false, displaylogo: false})
        if (stale) return
        resize.observe(element)
        element.on?.('plotly_click', event => {
          const point = event.points?.[0]
          if (!point) return
          if (projection && point.customdata !== undefined) picked([point.customdata])
          if (!projection && !point.curveNumber && Array.isArray(point.pointNumber)) {
            const [row, column] = point.pointNumber
            if (axis[row] !== undefined && axis[column] !== undefined) picked([axis[row], axis[column]])
          }
        })
        if (projection) {
          lasso.current = () => {void Plotly.relayout(element, {dragmode: 'lasso'})}
          element.on?.('plotly_selected', event => {
            if (event?.points?.length) picked(event.points.flatMap(point => point.customdata === undefined ? [] : [point.customdata]))
          })
        }
        highlight.current = values => {
          const selected = new Set(values)
          if (projection) {
            void Plotly.restyle(element, {selectedpoints: traces.map(ids =>
              selected.size ? ids.flatMap((id, i) => selected.has(id) ? [i] : []) : null)})
          } else {
            // One range per contiguous selection, never an N-by-N overlay.
            const ranges: number[][] = []
            axis.forEach((id, i) => {
              if (!selected.has(id)) return
              const range = ranges.at(-1)
              if (range && range[1] === i - 1) range[1] = i
              else ranges.push([i, i])
            })
            const mark = {type: 'rect', line: {color: dark ? '#fff' : '#171717', width: 1.5}, fillcolor: 'rgba(255,255,255,0.12)'}
            const extent = tree ? matrixEnd : 1
            void Plotly.relayout(element, {shapes: ranges.flatMap(([start, end]) => [
              {...mark, xref: 'x', yref: 'paper', x0: start - .5, x1: end + .5, y0: 0, y1: extent},
              {...mark, yref: 'y', xref: 'paper', y0: start - .5, y1: end + .5, x0: 0, x1: extent},
            ])})
          }
        }
        syncSelection()
      }
    }
    void render().catch(reason => {if (!stale) setError(String(reason))})
    return () => {stale = true; highlight.current = () => {}; lasso.current = () => {}; dispose()}
  }, [text, filename, metric, threshold, dark, graph, layout, labels, cohortKey, limits, scale, cluster])
  return <>{note && <ResultNotice title="Interactive preview omitted"><p>{note}</p></ResultNotice>}{graph && <div className="result-actions"><label>{metric === 'jaccard' ? 'Minimum similarity' : 'Maximum distance'}
    <input type="number" min="0" max={metric === 'jaccard' ? 1 : undefined} step="any" value={threshold} onChange={event => setThreshold(event.target.value)} /></label>
    <label>Layout <select value={layout} onChange={event => setLayout(event.target.value)}><option value="cose">Force-directed</option><option value="circle">Circle</option><option value="grid">Grid</option></select></label>
    <button title="Fit network" aria-label="Fit network" onClick={() => graphView.current?.fit()}><Maximize/></button><span>{counts}</span></div>}
    {!note && <div className="result-actions chart-options">
      {scale && <HeatmapPalette/>}
      {scale && records.length > 1 && <label title="Average-linkage hierarchical clustering">
        <input type="checkbox" checked={clustered} onChange={event => setClustered(event.target.checked)}/>Cluster rows and columns</label>}
      {projection && <button onClick={() => lasso.current()} title="Drag around records to select a group"><Lasso/>Lasso</button>}
      {(graph || projection) && <label><input type="checkbox" checked={labels} onChange={event => setLabels(event.target.checked)}/>Show record labels</label>}
      {cohorts.length > 0 && <label><input type="checkbox" checked={showLegend} onChange={event => setLegendOverride(event.target.checked)}/>Show legend ({cohorts.length})</label>}
      {enabled && <button className="inspector-toggle" aria-expanded={open} onClick={() => choose(ids, !open)}><PanelRightOpen/>Inspector{ids.length ? ' (' + ids.length + ')' : ''}</button>}
    </div>}
    {!note && showLegend && cohorts.length > 0 && <div className="entity-legend plot-legend" aria-label="Source cohorts">{cohorts.map(cohort => <span key={cohort.key}><i style={{backgroundColor: cohort.color}}/>{cohort.label}</span>)}</div>}
    {!note && (graph ? <p className="alignment-note" role="status">{details} Filters apply only to exported edges.</p> : projection && <p className="alignment-note">{method === 'UMAP' ? 'UMAP emphasizes local neighborhoods.' : 'MDS represents pairwise distances in two dimensions.'} {metric === 'jaccard' ? 'Jaccard similarity is converted to distance as 1 − similarity.' : 'Distances use the exported Hamming values.'} Click a record or drag a lasso around a group.</p>)}
    {error && <p role="alert">{error}</p>}
    <div className="chart-inspection">
      <div className="result-chart" hidden={!!note} ref={host} aria-label={graph ? 'Comparison graph' : projection ? `${method} plot` : 'Distance or similarity heatmap'} />
      {!note && open && <CohortInspector job={job} labels={records} ids={ids} choose={choose} close={() => choose(ids, false)} onCreated={onCreated}/>}
    </div></>
}
