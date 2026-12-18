import {useState} from 'react'
import {ExternalLink} from 'lucide-react'
import {openExternal} from '../desktop'

function entryFor(id: string) {
  const omim = /^OMIM:([1-9][0-9]{5})$/.exec(id)
  if (omim) return {name: 'OMIM', url: 'https://omim.org/entry/' + omim[1]}
  const orpha = /^ORPHA:([1-9][0-9]{0,8})$/.exec(id)
  if (orpha) return {name: 'Orphanet', url: 'https://www.orpha.net/en/disease/detail/' + orpha[1]}
}

export default function DiseaseLink({id}: {id: string}) {
  const [error, setError] = useState('')
  const entry = entryFor(id)
  if (!entry) return null
  const label = 'Open ' + id + ' in ' + entry.name + ' (external browser)'
  return <>
    <button type="button" className="disease-link" title={label} aria-label={label} onClick={() => {
      setError('')
      void openExternal(entry.url).catch(reason => setError(String(reason)))
    }}><ExternalLink aria-hidden="true"/></button>
    {error && <span role="alert">{error}</span>}
  </>
}
