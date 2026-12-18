import {createContext, useContext, useState} from 'react'
import type {Job} from './types'
import {download} from './api'
import {collectionCohorts, recordCohort} from './results'

export async function cohortLookup(job: Job, useCollections = true) {
  const file = useCollections && job.result?.artifacts.find(item => item.filename === 'collection-labels.json')
  if (file && file.bytes <= 8 * 1024 * 1024) {
    const metadata = JSON.parse(await (await download(job.id, file.id)).text())
    if (metadata.format === 'pheno-ranker-phenopacket-store' && metadata.membership &&
      Object.values(metadata.membership).every(value => typeof value === 'string')) {
      const membership = collectionCohorts(metadata.membership)
      return (id: string) => membership.get(id) || recordCohort(id, job)
    }
  }
  return (id: string) => recordCohort(id, job)
}

export function linkedPlots(job: Job, runs: Job[]) {
  return runs.filter(run => run.conversion === 'projection' && run.options['source-run'] === job.id)
}

export const palettes = {
  viridis: {name: 'Viridis', colors: ['#440154', '#443983', '#31688e', '#21918c', '#35b779', '#90d743', '#fde725']},
  spectral: {name: 'Blue to red (documentation)', colors: ['#4575b4', '#91bfdb', '#e0f3f8', '#ffffbf', '#fee090', '#fc8d59', '#d73027']},
  cividis: {name: 'Cividis', colors: ['#00204c', '#213f6e', '#555b6c', '#7d7c78', '#a69d75', '#d4c55e', '#ffea46']},
}
export type Palette = keyof typeof palettes
export const paletteNames = Object.keys(palettes) as Palette[]
export function savedPalette(): Palette {
  const name = localStorage.getItem('ranker-heatmap') as Palette
  return paletteNames.includes(name) ? name : 'viridis'
}
export function heatmapScale(name: Palette) {
  const colors = palettes[name].colors
  return colors.map((color, i) => [i / (colors.length - 1), color])
}

export type Inspection = {
  metric: string; records: number; score?: number; note?: string
  neighbors: {id: string; score: number}[]
  terms?: {path: string; label?: string; weight: number; group: 'first' | 'second' | 'shared'}[]
}
export type MatrixSummary = {
  metric: string; records: number; pairs: number; min: number | null; max: number | null; mean: number | null
  bins: number[]; step: number; labels?: string[]; matrix?: number[][]
}
export type Selection = {source: string; ids: string[]; open: boolean}
export function useExplorationState() {
  const [selection, select] = useState<Selection>({source: '', ids: [], open: false})
  const [palette, changePalette] = useState<Palette>(savedPalette)
  function setPalette(value: Palette) {
    localStorage.setItem('ranker-heatmap', value)
    changePalette(value)
  }
  return {selection, select, palette, setPalette}
}
export const ExplorationContext = createContext<ReturnType<typeof useExplorationState> | null>(null)
export function useExploration() {
  const fallback = useExplorationState()
  return useContext(ExplorationContext) || fallback
}

export function cohortMetric(job: Job) {
  return String(job.options.metric || job.options['similarity-metric-cohort'] || 'hamming')
}
export function metricTitle(metric: string) {
  return metric === 'jaccard' ? 'Jaccard similarity' : 'Hamming distance'
}
