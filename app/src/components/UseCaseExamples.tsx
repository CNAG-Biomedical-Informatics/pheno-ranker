import { FlaskConical } from 'lucide-react'
import PhenopacketStore from './PhenopacketStore'
import type {FileHandle} from '../types'

export const useCases = {
  omim: {
    label: 'OMIM disease profiles',
  },
  orpha: {
    label: 'ORPHA disease profiles',
  },
}
export type UseCaseId = keyof typeof useCases

export function useCaseOptions(operation: string): Record<string, unknown> {
  return operation === 'patient'
    ? {'include-terms': ['phenotypicFeatures'], 'sort-by': 'jaccard', 'max-out': 50, align: true}
    : {'include-terms': ['phenotypicFeatures'], 'similarity-metric-cohort': 'hamming', 'cytoscape-json': true, projection: 'mds'}
}

export default function UseCaseExamples({id, onChange, operation, loadedReference, disabled, onLoad, onStoreLoad, onBusy}: {
  id: UseCaseId | 'store'; onChange: (id: UseCaseId | 'store') => void
  operation: string; loadedReference?: string; disabled: boolean; onLoad: (id: UseCaseId) => void
  onStoreLoad: (files: FileHandle[], message: string) => void; onBusy: (busy: boolean) => void
}) {
  return <section className="conversion-card use-case-examples" aria-label="Reference use cases">
    <div className="use-case-controls">
      <label>Use case <select aria-label="Use case" disabled={disabled} value={id} onChange={event => onChange(event.target.value as UseCaseId | 'store')}>
        {Object.entries(useCases).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        <option value="store">Phenopacket Store collections</option>
      </select></label>
      {id !== 'store' && <button className={loadedReference === `${id}.pxf.json.gz` ? undefined : 'primary'} disabled={disabled} onClick={() => onLoad(id)}><FlaskConical/>Load use case</button>}
    </div>
    {id !== 'store' ? <><p>{operation === 'patient'
      ? 'Rank disease profiles by Jaccard similarity to the patient’s phenotypic features.'
      : 'Compare all disease profiles by Hamming distance across phenotypic features. This can take several minutes.'}</p>
    <p className="muted">HPO annotations, January 25, 2025.{operation === 'patient' && ' Example patient: PMID_35344616_A2, Monarch Initiative Phenopacket Corpus (BSD-3-Clause).'}</p></>
      : <PhenopacketStore operation={operation} disabled={disabled} onBusy={onBusy} onLoad={onStoreLoad}/>}
  </section>
}
