import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';
import useBaseUrl from '@docusaurus/useBaseUrl';
import styles from './index.module.css';

export default function Home() {
  const objectiveUrl = useBaseUrl('/img/pheno-ranker-objective.svg');
  const heatmapUrl = useBaseUrl('/img/desktop-clustered.png');

  return (
    <Layout
      title="Pheno-Ranker"
      description="Phenotypic similarity analysis for cohort comparison and patient ranking, with Desktop and CLI interfaces">
      <main className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <div>
              <h1>Pheno-Ranker</h1>
              <p className={styles.claim}>
                Compare records across cohorts or rank reference records by
                similarity to one patient.
              </p>
              <p className={styles.lede}>
                Explore phenotypic, clinical and other categorical data in
                Pheno-Ranker Desktop. Compare profiles locally using Hamming
                distance or Jaccard similarity. For scripts and batch jobs,
                the CLI uses the same analysis engine.
              </p>
              <div className={styles.actions}>
                <a className={styles.download}
                  href="https://github.com/CNAG-Biomedical-Informatics/pheno-ranker/releases">
                  Download Desktop
                </a>
                <Link className={styles.action} to="/desktop">
                  Desktop guide
                </Link>
              </div>
              <div className={styles.links}>
                <Link to="/other-formats">Supported inputs</Link>
                <Link to="/download-and-installation#command-line-interface">CLI installation</Link>
                <Link to="/citation">Publication</Link>
              </div>
            </div>

            <figure className={styles.objectiveFigure}>
              <img
                className={styles.objective}
                src={objectiveUrl}
                alt="Structured phenotypic and clinical records are compared by Pheno-Ranker to produce rankings and matrices"
              />
              <figcaption>
                Cohort comparison produces a matrix. Patient ranking orders
                reference records by their similarity to the target.
              </figcaption>
            </figure>
          </div>
        </section>

        <section className={styles.example}>
          <div className={styles.instructions}>
            <h2>Compare 36 example records</h2>
            <p>
              In <Link to="/cohort">Cohort comparison</Link>, choose
              <strong> Examples &gt; Load example</strong>, then <strong>Run analysis</strong>.
            </p>
            <p>
              Open <strong>Heatmap</strong> and select <strong>Cluster rows and columns</strong>.
              Click a cell to see which terms the two records share and where they differ.
            </p>
            <p>
              To compare one patient with disease profiles instead, try
              the <Link to="/omim-database">ORPHA and OMIM example</Link>.
            </p>
          </div>
          <figure className={styles.heatmap}>
            <a href={heatmapUrl} aria-label="View the clustered heatmap at full size">
              <img src={heatmapUrl} alt="Desktop heatmap with two records selected and their shared and differing terms in the Inspector" />
            </a>
            <figcaption>
              The selected records share 73 terms. Two occur only in the first
              record and four only in the second, giving a Hamming distance of 6.
            </figcaption>
          </figure>
          <p className={styles.scopeNote}>
            Similarity scores describe the recorded features. They do not establish a diagnosis.
          </p>
        </section>
      </main>
    </Layout>
  );
}
