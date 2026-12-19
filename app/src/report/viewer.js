// Embedded verbatim in a standalone file. Never interpret record data as markup.
'use strict'
const data = JSON.parse(document.getElementById('data').textContent)
const results = document.getElementById('results')
const provenance = document.getElementById('provenance')
document.getElementById('print').onclick = () => window.print()

function add(parent, tag, content, className) {
  const child = document.createElement(tag)
  if (content !== undefined) child.textContent = content
  if (className) child.className = className
  parent.append(child)
  return child
}
function table(parent, headers, rows = []) {
  const el = add(add(parent, 'div', '', 'scroll'), 'table')
  const head = el.createTHead().insertRow()
  for (const header of headers) add(head, 'th', header)
  const body = el.createTBody()
  for (const row of rows) {
    const tr = body.insertRow()
    for (const cell of row) add(tr, 'td', cell)
  }
  return {head, body}
}
function stats(items) {
  const list = add(results, 'div', '', 'stats')
  for (const [label, value] of items) add(add(list, 'div', label), 'b', value)
}
function search(parent, text) {
  const input = add(parent, 'input')
  input.type = 'search'
  input.placeholder = text
  input.setAttribute('aria-label', text)
  return input
}
function ranking(rows) {
  const weighted = rows.some(row => row.weighted)
  add(results, 'p', 'Target: ' + rows[0].target)
  stats([['Ranked records', rows.length], ['Target terms', rows[0].targetTerms],
    ['Mean Jaccard', (rows.reduce((total, row) => total + row.jaccard, 0) / rows.length).toFixed(3)],
    ['Mean Hamming', (rows.reduce((total, row) => total + row.hamming, 0) / rows.length).toFixed(2)]])
  add(results, 'p', 'Values summarize only the saved ranking. Select a reference to see all its statistics.' +
    ' Shared terms: matches / target terms.' + (weighted ? ' Scores use weights; each retained term counts once.' : ''))
  const bar = add(results, 'div', '', 'toolbar')
  const input = search(bar, 'Find reference')
  const count = add(bar, 'span')
  const previous = add(bar, 'button', 'Previous')
  const next = add(bar, 'button', 'Next')
  const columns = ['Rank', 'Reference', 'Jaccard', 'Hamming', 'Shared terms']
  const keys = ['rank', 'reference', 'jaccard', 'hamming', 'intersection']
  const {head, body} = table(results, [])
  let page = 0, index = 0, descending = false
  const size = 100
  const buttons = columns.map((label, i) => {
    const button = add(add(head, 'th'), 'button', label)
    button.onclick = () => {
      descending = i === index ? !descending : i === 2 || i === 4
      index = i
      page = 0
      render()
    }
    return button
  })
  function render(printAll = false) {
    const filtered = rows.filter(row => row.reference.toLowerCase().includes(input.value.toLowerCase()))
    const key = keys[index]
    filtered.sort((a,b) => (key === 'reference' ? a[key].localeCompare(b[key]) : a[key] - b[key]) * (descending ? -1 : 1))
    buttons.forEach((button, i) => {
      button.textContent = columns[i] + (i === index ? (descending ? ' \u2193' : ' \u2191') : '')
    })
    previous.disabled = page === 0
    next.disabled = (page + 1) * size >= filtered.length
    count.textContent = filtered.length ? (page * size + 1) + ' to ' + Math.min(filtered.length, (page + 1) * size) + ' of ' + filtered.length : 'No matches'
    body.replaceChildren()
    for (const row of printAll ? filtered : filtered.slice(page * size, (page + 1) * size)) {
      const tr = body.insertRow()
      add(tr, 'td', row.rank)
      const details = add(add(tr, 'td'), 'details')
      add(details, 'summary', row.reference)
      details.ontoggle = () => {
        if (details.open && details.childElementCount === 1) table(details, ['Field', 'Value'], Object.entries(row.fields))
      }
      const cell = add(tr, 'td')
      const progress = add(cell, 'progress')
      progress.value = row.jaccard
      progress.setAttribute('aria-label', 'Jaccard')
      cell.append(row.jaccard.toFixed(3))
      add(tr, 'td', row.hamming)
      add(tr, 'td', row.intersection + ' / ' + row.targetTerms)
    }
  }
  previous.onclick = () => { page--; render() }
  next.onclick = () => { page++; render() }
  input.oninput = () => { page = 0; render() }
  window.addEventListener('beforeprint', () => render(true))
  window.addEventListener('afterprint', () => render())
  render()
}

function plot(width, height, label) {
  const canvas = add(results, 'canvas')
  canvas.width = width
  canvas.height = height
  canvas.setAttribute('aria-label', label)
  canvas.setAttribute('role', 'img')
  return {canvas, ctx: canvas.getContext('2d'), output: add(results, 'output')}
}
function pointer(canvas, event) {
  const rect = canvas.getBoundingClientRect()
  return [(event.clientX - rect.left) / rect.width * canvas.width, (event.clientY - rect.top) / rect.height * canvas.height]
}
function histogram(summary, similarity) {
  add(results, 'h2', 'Pairwise score distribution')
  add(results, 'p', 'Unique pairs only, excluding self-comparisons. Hover over a bar to see its count.')
  const {bins, step} = summary
  const {canvas, ctx, output} = plot(960, 270, 'Number of pairs in each score interval')
  const width = 870 / bins.length
  const highest = Math.max(1, ...bins)
  const format = value => similarity ? value.toFixed(1) : String(value)
  ctx.font = '14px sans-serif'
  ctx.textAlign = 'center'
  for (let i = 0; i < bins.length; i++) {
    const x = 56 + width * i
    const height = 190 * bins[i] / highest
    ctx.fillStyle = '#3669a7'
    ctx.fillRect(x, 222 - height, width - 3, height)
    ctx.fillStyle = '#292927'
    if (bins[i] && (width > 60 || String(bins[i]).length < 5)) ctx.fillText(bins[i].toLocaleString(), x + width / 2, 214 - height)
    ctx.fillText(format(i * step), x + width / 2, 246)
  }
  canvas.onpointermove = event => {
    const i = Math.floor((pointer(canvas, event)[0] - 56) / width)
    if (i < 0 || i >= bins.length) return
    const range = similarity ? format(i * step) + ' to ' + (i === bins.length - 1 ? '1.0' : '<' + format((i + 1) * step))
      : step === 1 ? String(i) : (i * step) + ' to ' + ((i + 1) * step - 1)
    output.textContent = range + ': ' + bins[i].toLocaleString() + ' pairs'
  }
  const details = add(results, 'details')
  add(details, 'summary', 'Counts by score interval')
  table(details, ['From (inclusive)', similarity ? 'To (exclusive except 1.0)' : 'To (inclusive)', 'Pairs'],
    bins.map((n, i) => [format(i * step), format((i + 1) * step - (similarity ? 0 : 1)), n]))
}
function heatmap({matrix, labels, max}, similarity) {
  add(results, 'h2', 'Comparison matrix')
  add(results, 'p', 'Move over a cell or select two records to read their original score.')
  const bar = add(results, 'div', '', 'toolbar')
  const selectors = ['Record A', 'Record B'].map((name, i) => {
    const select = add(bar, 'select')
    select.setAttribute('aria-label', name)
    for (const id of labels) add(select, 'option', id)
    select.selectedIndex = Math.min(i, labels.length - 1)
    return select
  })
  const n = labels.length
  const {canvas, ctx, output} = plot(n, n, 'Matrix in saved record order')
  canvas.className = 'matrix'
  matrix.forEach((row, i) => row.forEach((value, j) => {
    ctx.fillStyle = data.colors[Math.round(value / (similarity ? 1 : max || 1) * (data.colors.length - 1))]
    ctx.fillRect(j, i, 1, 1)
  }))
  function show() {
    const [a, b] = selectors.map(select => select.selectedIndex)
    output.textContent = labels[a] + ' / ' + labels[b] + ': ' + matrix[a][b]
  }
  selectors.forEach(select => { select.onchange = show })
  canvas.onpointermove = event => {
    const [x,y] = pointer(canvas, event)
    selectors[0].selectedIndex = Math.min(n - 1, Math.max(0, Math.floor(y)))
    selectors[1].selectedIndex = Math.min(n - 1, Math.max(0, Math.floor(x)))
    show()
  }
  show()
}

function projection({method, source, parameters, points}) {
  add(results, 'h2', method + ' projection')
  if (parameters || source !== data.run) add(results, 'p', [parameters, source !== data.run ? 'Linked run: ' + source.slice(0, 8) : ''].filter(Boolean).join(' · '))
  const groups = new Map(points.map(point => [point.group, point.color]))
  const legend = add(results, 'details')
  legend.open = groups.size <= 12
  add(legend, 'summary', groups.size === 1 ? 'Source cohort' : 'Source groups (' + groups.size + ')')
  const list = add(legend, 'div', '', 'plot-legend')
  for (const [label, color] of groups) {
    const item = add(list, 'span', label)
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    dot.setAttribute('width', '12')
    dot.setAttribute('height', '12')
    dot.setAttribute('aria-hidden', 'true')
    const circle = document.createElementNS(dot.namespaceURI, 'circle')
    circle.setAttribute('cx', '6')
    circle.setAttribute('cy', '6')
    circle.setAttribute('r', '5')
    circle.setAttribute('fill', color)
    dot.append(circle)
    item.prepend(dot)
  }
  const toolbar = add(results, 'div', '', 'toolbar')
  const input = search(toolbar, 'Find projected record')
  const matches = add(toolbar, 'span')
  const {canvas, ctx, output} = plot(960, 520, method + ' projection of ' + points.length + ' records')
  const extent = key => points.reduce(([lo, hi], point) => [Math.min(lo, point[key]), Math.max(hi, point[key])], [Infinity, -Infinity])
  const [left, right] = extent('x')
  const [bottom, top] = extent('y')
  const scale = Math.min(912 / (right - left || 1), 472 / (top - bottom || 1))
  const coords = points.map(p => ({...p, px: 480 + (p.x - (right + left) / 2) * scale, py: 260 - (p.y - (top + bottom) / 2) * scale}))
  function draw() {
    ctx.clearRect(0,0,960,520)
    const filter = input.value.toLowerCase()
    let count = 0
    for (const point of coords) {
      const match = point.id.toLowerCase().includes(filter)
      if (match) count++
      ctx.fillStyle = point.color
      ctx.globalAlpha = match ? .85 : .08
      ctx.beginPath()
      ctx.arc(point.px,point.py,match && filter ? 6 : points.length > 1000 ? 2 : 4,0,Math.PI * 2)
      ctx.fill()
    }
    matches.textContent = count + ' of ' + points.length + ' records'
  }
  input.oninput = draw
  canvas.onpointermove = event => {
    const [x,y] = pointer(canvas, event)
    let distance = 144, closest
    for (const point of coords) {
      const d = (point.px - x) ** 2 + (point.py - y) ** 2
      if (d < distance) {closest = point; distance = d}
    }
    output.textContent = closest ? closest.id + ' · ' + closest.group + ' (' + closest.x.toFixed(3) + ', ' + closest.y.toFixed(3) + ')' : ''
  }
  draw()
}
function cohort(summary) {
  const similarity = summary.metric === 'jaccard'
  add(results, 'p', similarity ? 'Jaccard similarity: higher is closer.' : 'Hamming distance: lower is closer.')
  stats([['Records',summary.records.toLocaleString()], ['Pairs',summary.pairs.toLocaleString()],
    ['Minimum',summary.min ?? '-'], ['Mean',summary.mean?.toFixed(3) ?? '-'], ['Maximum',summary.max ?? '-']])
  if (data.projections.length) add(results, 'p', 'Search by record ID or hover over a point. Plot coordinates are not pairwise scores.')
  for (const item of data.projections) projection(item)
  if (summary.pairs) histogram(summary, similarity)
  if (summary.matrix) heatmap(summary, similarity)
  else add(results, 'p', 'For cohorts above 100 records the full matrix is not embedded in this report.')
}

add(results,'h1',data.mode === 'patient' ? 'Patient ranking' : 'Cohort comparison')
if (data.name) add(results, 'p', data.name)
for (const note of data.notes) add(results, 'p', note)
if (data.ranking) ranking(data.ranking)
else cohort(data.matrix)
if (data.featureMatrix) {
  add(results, 'h2', 'Reference cohort')
  table(results, ['Feature matrix (before weighting)', 'Value'], data.featureMatrix)
  if (data.scoringMethod) add(results, 'p', 'Comparison: ' + data.scoringMethod)
}
add(provenance, 'h2', 'Run provenance')
add(provenance, 'p', 'Pheno-Ranker ' + data.version + ' · ' + data.date + ' · ' + data.run.slice(0, 8))
if (data.inputs.length) table(provenance, ['Input role','Filename','SHA-256'], data.inputs.map(item => [item.role, item.filename, item.sha256]))
else add(provenance, 'p', 'Input checksums were not recorded for this run.')
const options = add(provenance, 'details')
add(options, 'summary', 'Recorded settings')
table(options, ['Setting','Value'],data.settings)
