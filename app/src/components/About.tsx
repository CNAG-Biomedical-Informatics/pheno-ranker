import {Fragment, useState} from 'react'
import {BookOpen, ExternalLink} from 'lucide-react'
import version from '../../../VERSION?raw'
import {openExternal} from '../desktop'
import Modal from './Modal'

const components = [
  ['Pheno-Ranker', 'Similarity analysis engine'],
  ['Plotly.js', 'Heatmaps and projections'],
  ['Cytoscape.js', 'Network visualization'],
  ['UMAP-learn', 'UMAP projections (BSD-3-Clause)'],
  ['NumPy, SciPy, scikit-learn', 'Numerical computation'],
  ['Numba, llvmlite, PyNNDescent', 'UMAP computation and neighbor search'],
  ['PDF.js', 'PDF preview'],
  ['Tauri, Rust', 'Native desktop integration'],
  ['React, Lucide', 'Interface and icons'],
  ['Mojolicious', 'Local service'],
  ['CodeMirror, Papa Parse', 'Configuration editor and table reader'],
  ['TypeScript, Vite', 'Frontend build'],
]

export default function About({logo, onClose}: {logo: string; onClose: () => void}) {
  const [error, setError] = useState('')
  const visit = (url: string) => void openExternal(url).catch(reason => setError(String(reason)))
  return <Modal title="About Pheno-Ranker" onClose={onClose} className="about-dialog">
    <div className="about-identity">
      <img src={logo} width="66" height="74" alt=""/>
      <div><strong>Pheno-Ranker Desktop</strong><span>Version {version.trim()}</span>
        <p>Compare cohorts and rank records by phenotypic or categorical similarity.</p>
      </div>
    </div>
    <div className="about-links">
      <button onClick={() => visit('https://cnag-biomedical-informatics.github.io/pheno-ranker/')}><BookOpen/>Documentation</button>
      <button onClick={() => visit('https://github.com/CNAG-Biomedical-Informatics/pheno-ranker')}>GitHub<ExternalLink/></button>
    </div>
    <section>
      <h3>Publication</h3>
      <p>Leist, I.C. et al. (2024). Pheno-Ranker: a toolkit for comparison of phenotypic data stored in GA4GH standards and beyond. <em>BMC Bioinformatics.</em></p>
      <button className="text-link" onClick={() => visit('https://doi.org/10.1186/s12859-024-05993-2')}>doi:10.1186/s12859-024-05993-2<ExternalLink/></button>
    </section>
    <details><summary>Software components</summary>
      <dl>{components.map(([name, purpose]) => <Fragment key={name}><dt>{name}</dt><dd>{purpose}</dd></Fragment>)}</dl>
    </details>
    <footer>
      <strong>Manuel Rueda, CNAG · Artistic License 2.0</strong>
      <p>Third-party components retain their own licenses. The Human Phenotype Ontology (HPO) and its annotations retain their own licensing terms and source-data requirements, including those for the OMIM and ORPHA profiles.</p>
      <button className="text-link" onClick={() => visit('https://hpo.jax.org/data/annotations')}>HPO annotations<ExternalLink/></button>
    </footer>
    {error && <p role="alert">{error}</p>}
  </Modal>
}
