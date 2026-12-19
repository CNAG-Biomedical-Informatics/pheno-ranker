<p align="center">
  <img src="docs-site/static/img/iconhex.svg" width="104" alt="Pheno-Ranker">
</p>

<h1 align="center">Pheno-Ranker</h1>

<p align="center">
  Compare phenotypic and clinical records at scale.
  <strong>Explore a cohort</strong> or <strong>find the closest matches to a patient</strong>.
</p>

<p align="center">
  <a href="Changes"><img src="https://img.shields.io/badge/version-1.09-blue" alt="Version 1.09"></a>
  <a href="https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/build-and-test.yml"><img src="https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/build-and-test.yml/badge.svg" alt="Linux and macOS tests"></a>
  <a href="https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/build-and-test-windows.yml"><img src="https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/build-and-test-windows.yml/badge.svg" alt="Windows tests"></a>
  <a href="https://coveralls.io/github/CNAG-Biomedical-Informatics/pheno-ranker?branch=main"><img src="https://coveralls.io/repos/github/CNAG-Biomedical-Informatics/pheno-ranker/badge.svg?branch=main" alt="Coverage Status"></a>
  <a href="https://doi.org/10.1186/s12859-024-05993-2"><img src="https://img.shields.io/badge/DOI-10.1186%2Fs12859--024--05993--2-blue" alt="DOI: 10.1186/s12859-024-05993-2"></a>
  <a href="https://opensource.org/licenses/Artistic-2.0"><img src="https://img.shields.io/badge/License-Artistic%202.0-0298c3.svg" alt="Artistic License 2.0"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/CNAG-Biomedical-Informatics/pheno-ranker/releases/latest">🖥️ Download Desktop</a></strong> ·
  <a href="https://cnag-biomedical-informatics.github.io/pheno-ranker/desktop">Desktop guide</a> ·
  <a href="https://cnag-biomedical-informatics.github.io/pheno-ranker/video-tutorials">Video tutorials</a> ·
  <a href="https://cnag-biomedical-informatics.github.io/pheno-ranker/">📘 Documentation</a> ·
  <a href="#command-line">Command line</a>
</p>

<p align="center">
  <a href="https://cnag-biomedical-informatics.github.io/pheno-ranker/desktop#explore-results">
    <img src="docs-site/static/img/desktop-clustered.png" width="100%" alt="Pheno-Ranker Desktop showing a clustered heatmap of 36 records and the terms shared by two selected records.">
  </a>
</p>

## Try Pheno-Ranker Desktop

[Install Desktop](https://cnag-biomedical-informatics.github.io/pheno-ranker/desktop#install-desktop) on Windows, macOS, or Linux.
Analyses run locally. The installer includes the analysis engine and example data.

1. Choose **Cohort comparison** and select **Examples > Load example**.
2. Select **Run analysis**. In **Heatmap**, enable **Cluster rows and columns**.
3. Click a cell to compare two records in the **Inspector**. The pair shown above
   shares **73 terms**. Two terms occur only in the first record and four only
   in the second, giving a Hamming distance of **6**.

To try [Patient ranking](https://cnag-biomedical-informatics.github.io/pheno-ranker/patient),
open **Use cases** and choose ORPHA or OMIM. Select **Load use case**, then
**Run analysis**. Click a disease ID to see which terms match the example
patient and which differ.

## Supported Data

Use Beacon Friendly Format (BFF), Phenopackets (PXF), or generic JSON for
other categorical data. For tables, choose **Tools > CSV / TSV preparation**
in Desktop. Both analysis modes support Hamming distance and Jaccard similarity.

Similarity results support research and exploration, not clinical diagnosis.

## Command Line

For scripts and batch jobs, the CLI uses the same analysis engine as Desktop.
With the CLI installed, try the [example data](examples/quickstart/) from the repository root:

```bash
# Compare all 36 records with each other
pheno-ranker -r examples/quickstart/individuals.json -o matrix.txt

# Rank those records against one patient
pheno-ranker -r examples/quickstart/individuals.json -t examples/quickstart/patient.json -o rank.txt
```

[💻 CLI Installation](https://cnag-biomedical-informatics.github.io/pheno-ranker/download-and-installation#command-line-interface) ·
[📖 CLI Usage](https://cnag-biomedical-informatics.github.io/pheno-ranker/usage/) ·
[📓 Google Colab](https://colab.research.google.com/drive/1n3Etu4fnwuDWNveSMb1SzuN50O2a05Rg) ·
[📦 CPAN](https://metacpan.org/pod/Pheno::Ranker) ·
[🐳 Docker](https://hub.docker.com/r/manuelrueda/pheno-ranker/tags)

## Citation

If you use Pheno-Ranker in published work, please cite:

Leist, I.C. et al. (2024). *Pheno-Ranker: a toolkit for comparison of phenotypic data stored in GA4GH standards and beyond*. BMC Bioinformatics. <https://doi.org/10.1186/s12859-024-05993-2>

## Author and License

Manuel Rueda, PhD. [CNAG](https://www.cnag.eu).

Pheno-Ranker is distributed under the [Artistic License 2.0](LICENSE).
Third-party components and datasets retain their own licensing terms.

---

[![CPAN Publish](https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/cpan-publish.yml/badge.svg)](https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/cpan-publish.yml)
[![Kwalitee Score](https://cpants.cpanauthors.org/dist/Pheno-Ranker.svg)](https://cpants.cpanauthors.org/dist/Pheno-Ranker)
[![Docker Build](https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/docker-build-multi-arch.yml/badge.svg)](https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/docker-build-multi-arch.yml)
[![Docker Pulls](https://badgen.net/docker/pulls/manuelrueda/pheno-ranker?icon=docker&label=pulls)](https://hub.docker.com/r/manuelrueda/pheno-ranker/)
[![Docker Image Size](https://badgen.net/docker/size/manuelrueda/pheno-ranker?icon=docker&label=image%20size)](https://hub.docker.com/r/manuelrueda/pheno-ranker/)
[![Documentation Status](https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/documentation.yml/badge.svg)](https://github.com/cnag-biomedical-informatics/pheno-ranker/actions/workflows/documentation.yml)
