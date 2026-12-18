import {parseTable} from './results'

export type Candidate = {
  rank: number; reference: string; target: string
  jaccard: number; hamming: number; intersection: number; targetTerms: number; weighted: boolean
  fields: Record<string, string>
}

// Keep identifiers as written. Only the numeric CLI columns are space-padded.
export function candidates({headers, rows}: ReturnType<typeof parseTable>): Candidate[] | undefined {
  const keys = headers.map(header => header.trim().toUpperCase())
  if (new Set(keys).size !== keys.length) return
  const jaccard = keys.includes('JACCARD-INDEX') ? 'JACCARD-INDEX' : 'JACCARD-SIMILARITY'
  const metrics = ['RANK', jaccard, 'HAMMING-DISTANCE', 'INTERSECT', 'TARGET-VARS']
  if (![...metrics, 'REFERENCE(ID)', 'TARGET(ID)', 'WEIGHTED'].every(key => keys.includes(key))) return
  const result: Candidate[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (row.length !== keys.length) return
    const fields = Object.fromEntries(keys.map((key, index) => [key, row[index]]))
    const reference = fields['REFERENCE(ID)']
    const target = fields['TARGET(ID)']
    if (!reference || !target || seen.has(reference) || (result.length && result[0].target !== target) ||
      !/^(?:true|false)$/i.test(fields.WEIGHTED.trim()) ||
      metrics.some(key => !fields[key].trim() || !Number.isFinite(Number(fields[key])) || Number(fields[key]) < 0) ||
      Number(fields[jaccard]) > 1 || !Number.isInteger(Number(fields.RANK)) || Number(fields.RANK) < 1) return
    seen.add(reference)
    result.push({rank: Number(fields.RANK), reference, target, jaccard: Number(fields[jaccard]),
      hamming: Number(fields['HAMMING-DISTANCE']), intersection: Number(fields.INTERSECT),
      targetTerms: Number(fields['TARGET-VARS']), weighted: /^true$/i.test(fields.WEIGHTED.trim()), fields})
  }
  return result.length ? result : undefined
}

export function readRanking(text: string): Candidate[] {
  const rows = candidates(parseTable(text, 'rank.txt'))
  if (!rows) throw new Error('No consistent patient ranking found in rank.txt. Inspect the original table under Output files.')
  return rows
}

export function sharedTerms(row: Candidate) {
  // INTERSECT counts positions in the weighted binary vector, not distinct terms.
  return row.weighted ? row.intersection + ' weighted' : row.intersection + ' / ' + row.targetTerms
}
