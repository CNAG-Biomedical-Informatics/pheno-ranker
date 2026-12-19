# Precomputed disease references

Desktop and the CLI can reuse these gzip-compressed OMIM and ORPHA references.
They are not part of the CPAN distribution. Use the CLI from the same checkout:

```sh
bin/pheno-ranker --prp app/data/precomputed/omim/omim \
  -t app/engine/examples/patient.json --include-terms phenotypicFeatures \
  --sort-by jaccard --max-out 5
```

Replace `omim/omim` with `orpha/orpha` to switch references. The builder uses
`--export-compact`: each `*.ref_binary_hash.compact.json.gz` contains one
compressed packed vector per record, the bit length, and a checksum of the
ordered feature keys. The global and per-record dictionaries, coverage and
labels remain separate. The loader checks each vector against the reference
terms. For QR input, request `--export` with a separate prefix.

Rebuild from the repository root with the Desktop Python environment (Python
3.10 or later with NumPy):

```sh
app/.venv/bin/python app/scripts/build-precomputed-references.py
```

The generator uses the bundled PXF references with `phenotypicFeatures` only,
default configuration, and no custom weights, age comparison, HPO ancestor
expansion, or cohort prefixes. The reference is exported in cohort mode to
preserve numeric weights. The bundled patient is used only to validate ranking
and alignments. Rebuild after changing the reference settings or engine version.
Other input formats, configurations, or feature selections must not silently
reuse these bundles.

Each manifest records source/configuration checksums, the validation patient,
engine version, feature and record counts, and compressed/uncompressed file
checksums. Gzip timestamps are fixed for reproducible packaging. Generation
verifies that using only the gzip reference files produces the same matrix,
ranking and alignment text/CSV as a fresh run. It does not change fixtures or
the source references.

Source provenance: `share/diseases/hpo/README.md`. Patient provenance and license:
`app/engine/examples/README.md` and `app/engine/examples/LICENSE`.

Desktop uses these caches for a single bundled OMIM or ORPHA reference in both
patient and cohort modes when the settings match. Custom configuration, weights,
different term selections, other preparation settings, or multiple reference
cohorts use the original data instead. The input summary shows which route will
be used; execution checks eligibility again. Missing, outdated, or damaged caches
also fall back to the original data.

The builder adds four optional cohort files beyond the standard compact export:

- `*.hamming.matrix.txt.gz` is the finished dense Hamming matrix. Desktop
  restores it directly unless a graph must also be generated. The user's
  normal graph safeguards apply before this decision.
- `*.cohort.ref_binary_hash.json.gz` supplies the expanded vectors for QR
  tools when exports are enabled. The other four exports reuse the existing
  dictionaries, which the builder checks against the CLI output.
- `*.intersections.bin.gz` stores one shared feature count per distinct pair
  (upper triangle, no diagonal). The CLI checks the ordered IDs, packed
  profiles, payload size and checksum before using those counts for Hamming
  or Jaccard. Otherwise it compares vectors normally.
- `*.hamming.mds.json.gz` stores Desktop MDS coordinates. Reuse requires a
  matching dense Hamming matrix checksum (LF line endings), ordered IDs and
  record limit. Other projections are calculated from the requested matrix.

All four files are built from the unweighted reference without the tutorial
patient. Desktop verifies checksums before publishing the usual uncompressed
outputs. A missing or corrupt matrix or required export triggers normal CLI
execution. Patient ranking still runs against the selected target.
