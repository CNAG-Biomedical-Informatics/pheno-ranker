import { useEffect, useRef, useState } from 'react'
import { basicSetup } from 'codemirror'
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { yaml } from '@codemirror/lang-yaml'
import { indentUnit, HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { openSearchPanel } from '@codemirror/search'
import { setDiagnostics } from '@codemirror/lint'
import { Check, Save, Search } from 'lucide-react'
import Modal from './Modal'

export function errorLine(message: string): number | undefined {
  const found = message.match(/\bline\s*:\s*(\d+)|\bline\s+(\d+)\s*,?\s+column/i)
  const line = Number(found?.[1] || found?.[2])
  return line > 0 ? line : undefined
}
export default function YamlEditor({ title, value, filename, dirty, onClose, onChange, onValidate, onSave }: {
  title: string; onClose: () => void
  value: string; filename?: string; dirty: boolean; onChange: (value: string) => void
  onValidate: (value: string) => Promise<void>; onSave: (value: string) => Promise<string | null>
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const change = useRef(onChange); change.current = onChange
  const editable = useRef(new Compartment())
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [notice, setNotice] = useState('')
  const [line, setLine] = useState<number>()
  const empty = !value.split('\n').some(row => row.trim() && !row.trimStart().startsWith('#'))
  function createState(doc: string) {
    return EditorState.create({doc, extensions: [
      basicSetup, yaml(), indentUnit.of('  '), keymap.of([indentWithTab]),
      editable.current.of(EditorView.editable.of(true)),
      syntaxHighlighting(HighlightStyle.define([
        {tag: [tags.propertyName, tags.attributeName], color: 'var(--desk-accent)'},
        {tag: [tags.string], color: 'var(--desk-success)'},
        {tag: [tags.number, tags.bool, tags.null], color: 'var(--desk-warning)'},
        {tag: tags.comment, color: 'var(--desk-muted)', fontStyle: 'italic'},
      ])),
      EditorView.contentAttributes.of({'aria-label': 'YAML editor', 'aria-multiline': 'true', role: 'textbox'}),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) { change.current(update.state.doc.toString()); setProblem(''); setNotice(''); setLine(undefined) }
      }),
    ]})
  }
  useEffect(() => {
    const view = new EditorView({state: createState(value), parent: host.current!})
    editor.current = view
    const focus = requestAnimationFrame(() => view.focus())
    return () => { cancelAnimationFrame(focus); view.destroy(); editor.current = null }
  }, [])
  useEffect(() => {
    if (editor.current) editor.current.dispatch(setDiagnostics(editor.current.state, []))
    if (editor.current && editor.current.state.doc.toString() !== value) {
      // Loading another document must not let Undo restore the previous YAML.
      editor.current.setState(createState(value)); setProblem(''); setNotice(''); setLine(undefined)
    }
  }, [value])
  useEffect(() => {
    editor.current?.dispatch({effects: editable.current.reconfigure(EditorView.editable.of(!busy))})
    if (!busy && problem) editor.current?.focus()
  }, [busy, problem])
  async function action(validate: boolean) {
    if (busy) return
    setBusy(true); setProblem(''); setNotice(''); setLine(undefined)
    editor.current?.dispatch(setDiagnostics(editor.current.state, []))
    try {
      if (validate) await onValidate(value)
      else { const saved = await onSave(value); if (saved) setNotice(`Saved to ${saved}`) }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setProblem(message)
      const at = errorLine(message)
      if (editor.current && at) {
        const view = editor.current
        // A parser can report the line after the last line at end of input.
        const location = view.state.doc.line(Math.min(at, view.state.doc.lines))
        setLine(location.number)
        view.dispatch(setDiagnostics(view.state, [{from: location.from, to: location.to, severity: 'error', message}]))
        view.dispatch({selection: {anchor: location.from}, scrollIntoView: true})
      }
    } finally { setBusy(false) }
  }
  return <Modal title={title} className="yaml-editor" busy={busy} onClose={onClose}>
    <p>{filename && <strong>{filename} · </strong>}Changes apply to a copy only.</p>
    <div className="mapping-actions">
      <button onClick={() => { if (editor.current) openSearchPanel(editor.current) }}><Search aria-hidden="true" />Find</button>
      <button disabled={busy || !value.trim()} onClick={() => void action(false)}><Save aria-hidden="true" />Save as...</button>
      {dirty && <small>Edited</small>}
    </div>
    {problem && <div className="mapping-error" role="alert">{line ? <>
      <button onClick={() => { if (editor.current) { const at = editor.current.state.doc.line(line).from; editor.current.dispatch({selection: {anchor: at}, scrollIntoView: true}); editor.current.focus() } }}>Go to line {line}</button>
      <details><summary>{problem.match(/The problem:\s*([^\n]+)/)?.[1]?.trim() || 'YAML validation error'}</summary><pre>{problem}</pre></details>
    </> : problem}</div>}
    {notice && <p role="status">{notice}</p>}
    <div ref={host} className="mapping-code-editor" />
    <div className="modal-actions">
      <button className="primary" disabled={busy || empty} onClick={() => void action(true)}><Check aria-hidden="true"/>{busy ? 'Working...' : 'Validate and use copy'}</button>
      <button disabled={busy} onClick={onClose}>Cancel</button>
    </div>
  </Modal>
}
