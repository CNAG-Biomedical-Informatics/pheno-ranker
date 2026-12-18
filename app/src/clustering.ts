type Merge = {left: number; right: number; height: number}

// Both triangles represent the same distances. Keep one working copy so
// updating a cluster never changes the scores displayed in the heatmap.
function index(i: number, j: number) {
  return i > j ? i * (i - 1) / 2 + j : j * (j - 1) / 2 + i
}

export function averageLinkage(values: number[][], metric: string) {
  const n = values.length
  const similarity = metric === 'jaccard'
  if (!similarity && metric !== 'hamming') throw new Error('Unsupported clustering metric')
  if (!n || values.some((row, i) => row.length !== n || row[i] !== Number(similarity))) {
    throw new Error('Clustering requires a square matrix with the expected diagonal.')
  }
  const distances = new Float64Array(n * (n - 1) / 2)
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      const score = values[i][j]
      if (!Number.isFinite(score) || score < 0 || (similarity && score > 1) || score !== values[j][i]) {
        throw new Error('Clustering requires a symmetric matrix with valid scores.')
      }
      distances[index(i, j)] = similarity ? 1 - score : score
    }
  }

  // A nearest-neighbor chain finds mutual neighbors without rescanning all
  // pairs at every merge. Prefer the previous neighbor when distances tie.
  const sizes = new Int32Array(n).fill(1)
  const nodes = values.map((_, i) => i)
  const chain: number[] = []
  const merges: Merge[] = []
  while (merges.length < n - 1) {
    if (!chain.length) chain.push(0) // Always retain the lower slot of each pair.
    const a = chain[chain.length - 1]
    const previous = chain.at(-2)
    let b = previous ?? -1
    let height = b === -1 ? Infinity : distances[index(a, b)]
    for (let k = 0; k < n; k++) {
      if (!sizes[k] || k === a) continue
      const d = distances[index(a, k)]
      if (d < height) { b = k; height = d }
    }
    if (b !== previous) {
      chain.push(b)
      continue
    }
    chain.length -= 2
    const left = Math.min(a, b)
    const right = Math.max(a, b)
    const size = sizes[left] + sizes[right]
    for (let k = 0; k < n; k++) {
      if (!sizes[k] || k === left || k === right) continue
      const slot = index(left, k)
      distances[slot] = (distances[slot] * sizes[left] + distances[index(right, k)] * sizes[right]) / size
    }
    merges.push({left: nodes[left], right: nodes[right], height})
    nodes[left] = n + merges.length - 1
    sizes[left] = size
    sizes[right] = 0
  }
  return dendrogram(n, merges)
}

function dendrogram(n: number, merges: Merge[]) {
  const order: number[] = []
  const stack = [2 * n - 2]
  while (stack.length) {
    const node = stack.pop()!
    if (node < n) order.push(node)
    else stack.push(merges[node - n].right, merges[node - n].left)
  }
  const centers = new Float64Array(2 * n - 1)
  const heights = new Float64Array(2 * n - 1)
  order.forEach((leaf, i) => { centers[leaf] = i })
  // Each U-shaped branch is separated by a gap in a single Plotly line trace.
  const positions: (number | null)[] = []
  const levels: (number | null)[] = []
  merges.forEach(({left, right, height}, i) => {
    const l = centers[left], r = centers[right]
    centers[n + i] = (l + r) / 2
    heights[n + i] = height
    positions.push(l, l, r, r, null)
    levels.push(heights[left], height, height, heights[right], null)
  })
  return {order, positions, levels, height: heights[2 * n - 2]}
}
