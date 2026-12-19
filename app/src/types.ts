export type OptionDefinition = {
  name: string; label: string; description?: string
  visibleWhen?: Record<string, string[]>
  kind: 'boolean' | 'integer' | 'number' | 'select' | 'string' | 'multiselect'
  values?: string[]; default?: string | number | boolean | string[]
  minimum?: number; maximum?: number
}
export type FileDefinition = {name: string; label: string; required: boolean; multiple: boolean; accept?: string[]}
export type Operation = {id: string; label: string; description: string; available: boolean; options: OptionDefinition[]; input: {files: FileDefinition[]}}
export type FileHandle = {id: string; filename: string; directory: boolean; bytes: number; displayPath?: string; sourceRun?: string; edited?: boolean}
export type OutputFile = {id: string; filename: string; kind: string; mediaType: string; bytes: number}
export type RunSummary = {
  feature_matrix: {
    records: number; global_variables: number; average_variables_per_record: number | null
    density_percent: number | null; average_shared_variables_per_pair: number | null
  }
  cohort_engine?: 'packed' | 'inverted'
  precomputed?: 'matrix' | 'intersections'
}
export type PairAlignmentRow = {ref: string; tar: string; weight: string; distance: number; path: string; label: string; entity: string}
export type Job = {
  id: string; name?: string; conversion: string; created: number; finished?: number; rerunOf?: string
  status: 'queued' | 'running' | 'cancelling' | 'completed' | 'failed' | 'cancelled' | 'interrupted'
  sources: string[]; options: Record<string, unknown>; message?: string
  directory?: string; outputDirectory?: string; queuePosition?: number
  started?: number; stage?: string; safety?: SafetyAssessment; engineVersion?: string
  inputs?: {role: string; filename: string; path: string}[]
  fingerprints?: {filename: string; role: string; sha256: string}[]
  result?: {artifacts: OutputFile[]; warnings: string[]; notes?: string[]; meta?: {summary?: RunSummary}}
}
export type SafetyAssessment = {recordCount?: number | null; possibleEdges?: number | null; skipGraph?: boolean; warnings: string[]; notes?: string[]}
export type Preview = {text: string; data?: unknown; truncated: boolean; kind?: string}
export type Project = {
  file: FileHandle
  settings: {conversion: string; options: Record<string, unknown>; output: Record<string, unknown>}
  files: Record<string, FileHandle[]>; destination?: FileHandle
  missing: {role: string; path: string}[]; runs: string[]
}
