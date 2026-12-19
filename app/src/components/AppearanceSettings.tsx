import {Monitor, Moon, Palette, Sun} from 'lucide-react'
import {paletteNames, palettes, useExploration} from '../exploration'
import SettingsSection from './SettingsSection'

const themes = [
  {value: 'light', label: 'Light', icon: Sun},
  {value: 'dark', label: 'Dark', icon: Moon},
  {value: 'system', label: 'System', icon: Monitor},
]

export default function AppearanceSettings({theme, onChange}: {theme: string; onChange: (value: string) => void}) {
  const {palette, setPalette} = useExploration()
  const themeName = themes.find(item => item.value === theme)?.label || 'System'
  return <SettingsSection title="Appearance" icon={Palette} initiallyOpen
    summary={`${themeName} theme · ${palettes[palette].name}`}>
    <fieldset className="settings-choices">
      <legend>Theme</legend>
      <div>
        {themes.map(({value, label, icon: Icon}) => <label key={value}>
          <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => onChange(value)}/>
          <Icon aria-hidden="true"/>{label}
        </label>)}
      </div>
    </fieldset>
    <fieldset className="settings-choices">
      <legend>Heatmap palette</legend>
      <div>
        {paletteNames.map(key => <label key={key}>
          <input type="radio" name="palette" value={key} checked={palette === key} onChange={() => setPalette(key)}/>
          <span aria-hidden="true" style={{background: 'linear-gradient(to right,' + palettes[key].colors.join(',') + ')'}}/>
          {palettes[key].name}
        </label>)}
      </div>
    </fieldset>
  </SettingsSection>
}
