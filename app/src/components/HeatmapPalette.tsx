import {palettes, paletteNames, useExploration, type Palette} from '../exploration'

export default function HeatmapPalette() {
  const {palette, setPalette} = useExploration()
  return <label className="heatmap-palette">Heatmap palette
    <span aria-hidden="true" style={{background: 'linear-gradient(to right,' + palettes[palette].colors.join(',') + ')'}}/>
    <select value={palette} onChange={event => setPalette(event.target.value as Palette)}>
      {paletteNames.map(key => <option key={key} value={key}>{palettes[key].name}</option>)}
    </select>
  </label>
}
