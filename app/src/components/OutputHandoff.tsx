import {useState} from 'react'
import Modal from './Modal'
import type { Operation, OutputFile } from '../types'
export default function OutputHandoff({artifact, operations, onUse, onClose}: {
  artifact: OutputFile; operations: Operation[]
  onUse: (operation: string, role: string) => Promise<void>; onClose: () => void
}) {
  const initial = operations.find(item => item.id === 'cohort') || operations[0]
  const [operation, setOperation] = useState(initial?.id ?? '')
  const [role, setRole] = useState(initial?.input.files[0]?.name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const spec = operations.find(item => item.id === operation)
  return <Modal title="Use output in another operation" onClose={onClose} busy={busy} className="handoff-modal">
    <p className="modal-filename">{artifact.filename}</p>
    <label>Operation <select value={operation} disabled={busy} onChange={event => {
      const id = event.target.value; setOperation(id); setRole(operations.find(item => item.id === id)?.input.files[0]?.name || '')
    }}>{operations.filter(item => item.input.files.length).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    <label>Input role <select value={role} disabled={busy} onChange={event => setRole(event.target.value)}>
      {spec?.input.files.map(item => <option key={item.name} value={item.name}>{item.label}</option>)}
    </select></label>
    <p className="muted">This selects the existing output file. It does not move or alter it.</p>
    {error && <p role="alert">{error}</p>}
    <div className="modal-actions"><button className="primary" disabled={busy || !role} onClick={async () => {setBusy(true); try {await onUse(operation, role); onClose()} catch (reason) {setError(String(reason)); setBusy(false)}}}>Use selected output</button>
      <button disabled={busy} onClick={onClose}>Cancel</button></div>
  </Modal>
}
