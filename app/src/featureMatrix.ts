import type {RunSummary} from './types'

export function featureMatrixRows(summary: RunSummary): [string, string][] {
  const matrix = summary.feature_matrix
  const decimal = (n: number | null, digits: number) => n === null ? 'N/A' : n.toFixed(digits)
  const density = matrix.density_percent
  return [
    ['Records', matrix.records.toLocaleString('en-US')],
    ['Global variables', matrix.global_variables.toLocaleString('en-US')],
    ['Average variables per record', decimal(matrix.average_variables_per_record, 1)],
    ['Feature matrix density', density === null ? 'N/A' : density > 0 && density < 0.01 ? '<0.01%' : density.toFixed(2) + '%'],
    ['Average shared variables per pair', decimal(matrix.average_shared_variables_per_pair, 2)],
  ]
}

export function scoringMethod(summary: RunSummary) {
  if (summary.precomputed === 'matrix') return 'Precomputed matrix'
  if (summary.precomputed === 'intersections') return 'Packed (precomputed pair counts)'
  if (summary.cohort_engine === 'inverted') return 'Inverted index'
  if (summary.cohort_engine === 'packed') return 'Packed vectors'
}
