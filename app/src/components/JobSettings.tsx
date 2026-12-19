import { useEffect, useState } from 'react'
import { getJobSettings, updateJobSettings, updateOutputFolder, type JobSettings as SchedulerSettings } from '../api'
import { selectPaths } from '../desktop'
import { Cpu, Folder, FolderOpen, RotateCcw } from 'lucide-react'
import LimitSettings from './LimitSettings'
import SettingsSection from './SettingsSection'

export default function JobSettings({onChange}: {onChange?: (settings: SchedulerSettings) => void}) {
  const [settings, setSettings] = useState<SchedulerSettings>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  function receive(value: SchedulerSettings) {setSettings(value); onChange?.(value)}
  useEffect(() => {
    let current = true
    setError('')
    getJobSettings().then(value => { if (current) setSettings(value) })
      .catch((reason: Error) => { if (current) setError(reason.message) })
    return () => { current = false }
  }, [attempt])

  async function change(limit: number) {
    setSaving(true); setError('')
    try { receive(await updateJobSettings(limit)) }
    catch (reason) { setError((reason as Error).message) }
    finally { setSaving(false) }
  }
  async function changeFolder(reset = false) {
    setSaving(true); setError('')
    try {
      const selected = reset ? undefined : (await selectPaths(true))[0]
      if (reset || selected) receive(await updateOutputFolder(selected?.id || null))
    } catch (reason) {setError((reason as Error).message)}
    finally {setSaving(false)}
  }

  if (!settings) return error ? <>
    <p role="alert">{error}</p>
    <button onClick={() => setAttempt(value => value + 1)}>Retry loading settings</button>
  </> : <p role="status">Loading job settings...</p>

  const jobs = settings.maxConcurrentJobs
  return <>
    <SettingsSection title="Jobs" icon={Cpu} summary={jobs === 1 ? 'One job at a time' : `Up to ${jobs} concurrent jobs`}>
      <label className="settings-jobs">Maximum concurrent jobs
        <select value={settings.maxConcurrentJobs} disabled={saving}
          aria-describedby="job-settings-help" onChange={event => void change(Number(event.target.value))}>
          {Array.from({ length: settings.maxAllowedConcurrentJobs }, (_, index) => index + 1)
            .map(value => <option key={value} value={value}>{value}{value === 1 ? ' (default)' : ''}</option>)}
        </select>
      </label>
      <p id="job-settings-help">{settings.maxAllowedConcurrentJobs === 1
        ? 'This device runs one job at a time.'
        : `Up to ${settings.maxAllowedConcurrentJobs} jobs at once on this device. Running more jobs uses more memory.`}</p>
    </SettingsSection>
    <SettingsSection title="Default results folder" icon={Folder}
      summary={settings.defaultOutputFolder || settings.managedOutputRoot || 'Application-managed run folder'}>
      <div className="settings-actions">
        <button disabled={saving} onClick={() => void changeFolder()}><FolderOpen/>Choose results folder</button>
        {settings.defaultOutputFolder && <button disabled={saving} onClick={() => void changeFolder(true)}><RotateCcw/>Use application folder</button>}
      </div>
      <p>Each new run gets its own folder. Override it in Setup. Existing and queued runs stay in place.</p>
    </SettingsSection>
    {saving && <p role="status">Saving job settings...</p>}
    {error && <p role="alert">{error}</p>}
    <LimitSettings settings={settings} disabled={saving} onBusy={setSaving} onSaved={receive}/>
  </>
}
