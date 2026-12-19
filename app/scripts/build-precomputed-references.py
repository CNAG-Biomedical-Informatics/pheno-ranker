#!/usr/bin/env python3
"""Rebuild and verify the offline Desktop disease-reference bundles."""
import argparse
import base64
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import zlib

import numpy as np

KINDS = ('glob_hash', 'ref_hash', 'ref_binary_hash.compact', 'coverage_stats', 'labels')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def normalized(path):
    """Keep bundled text in LF form; Desktop restores native line endings."""
    return path.read_bytes().replace(b'\r\n', b'\n')


def compress(raw, level):
    payload = gzip.compress(raw, compresslevel=level, mtime=0)
    return payload, {'sha256': hashlib.sha256(payload).hexdigest(), 'bytes': len(payload),
                     'uncompressedSha256': hashlib.sha256(raw).hexdigest(), 'uncompressedBytes': len(raw)}


def cohort_assets(root, work, perl, prefix, environment):
    """Capture the default Desktop outputs and derive counts for other metrics."""
    matrix = work / 'matrix.txt'
    subprocess.run([perl, str(root / 'bin/pheno-ranker'), '--no-color',
                    '--precomputed-ref-prefix', str(prefix),
                    '--include-terms', 'phenotypicFeatures', '--export', 'export',
                    '--similarity-metric-cohort', 'hamming', '-o', 'reused.txt'],
                   cwd=work, env=environment, check=True)
    if normalized(matrix) != normalized(work / 'reused.txt'):
        raise ValueError('Reused matrix differs from the original cohort')
    # The four dictionaries already shipped with the reference must double as
    # standard exports. Only the expanded QR vectors need a separate gzip file.
    for kind in ('glob_hash', 'ref_hash', 'coverage_stats', 'labels'):
        with gzip.open(f'{prefix}.{kind}.json.gz') as stream:
            if stream.read() != normalized(work / f'export.{kind}.json'):
                raise ValueError(f'Compact and standard {kind} differ')
    with gzip.open(f'{prefix}.ref_binary_hash.compact.json.gz') as stream:
        compact = json.load(stream)
    # Desktop verifies the matrix with LF line endings on every platform.
    with matrix.open(encoding='utf-8') as stream:
        header = stream.readline()
        ids = header.rstrip('\n').split('\t')[1:]
        vectors = compact['vectors']
        if len(ids) != len(vectors) or set(ids) != set(vectors):
            raise ValueError('Matrix and compact reference IDs differ')
        # Bind the row order and binary profiles, not just the number of records.
        identity = hashlib.sha256()
        totals = []
        for label in ids:
            packed = zlib.decompress(base64.b64decode(vectors[label]))
            identity.update(label.encode('utf-8') + b'\0' + packed)
            totals.append(int.from_bytes(packed, 'big').bit_count())
        totals = np.array(totals, dtype=np.int64)
        pairs = bytearray()
        for index, label in enumerate(ids):
            row = stream.readline()
            name, values = row.split('\t', 1)
            distances = np.fromstring(values, dtype=np.int64, sep='\t')
            if name != label or len(distances) != len(ids) or distances[index] != 0:
                raise ValueError('Invalid Hamming matrix')
            # H = |A| + |B| - 2*shared. Store only i < j, never the diagonal.
            twice = totals[index] + totals[index+1:] - distances[index+1:]
            if np.any(twice % 2) or np.any(twice < 0) or np.any(twice > 510):
                raise ValueError('Shared feature count is not an unsigned byte')
            pairs.extend((twice // 2).astype(np.uint8).tobytes())
        if stream.readline():
            raise ValueError('Unexpected extra matrix rows')
    header = b'PRIC1' + identity.digest() + hashlib.sha256(pairs).digest()
    print(f'{prefix.name}: {len(pairs):,} intersections; computing Hamming MDS', flush=True)
    subprocess.run([sys.executable, str(root / 'app/engine/python/worker.py'),
                    'mds', '--metric', 'hamming', '--input', str(matrix)],
                   cwd=work, env=environment, check=True)
    projection = normalized(work / 'mds.json')
    if [p['id'] for p in json.loads(projection)['points']] != ids:
        raise ValueError('MDS and matrix IDs differ')
    return {'intersections.bin': header + pairs, 'hamming.mds.json': projection,
            'hamming.matrix.txt': normalized(matrix),
            'cohort.ref_binary_hash.json': normalized(work / 'export.ref_binary_hash.json')}


def build(root, destination, perl, dataset):
    source = root / f'share/diseases/hpo/{dataset}.pxf.json.gz'
    patient = root / 'app/engine/examples/patient.json'
    environment = {**os.environ, 'PERL_HASH_SEED': '0', 'PERL_PERTURB_KEYS': '0'}
    with tempfile.TemporaryDirectory(prefix=f'pheno-{dataset}-') as temporary:
        work = Path(temporary)
        prefix = work / dataset
        common = [perl, str(root / 'bin/pheno-ranker'), '--target', str(patient),
                  '--include-terms', 'phenotypicFeatures', '--sort-by', 'jaccard',
                  '--max-out', '5', '--no-color']

        def run(name, args):
            start = time.perf_counter()
            subprocess.run(common + args + ['--align', str(work / name),
                           '--out-file', str(work / f'{name}.rank.txt')],
                           cwd=work, env=environment, check=True, capture_output=True)
            print(f'{dataset} {name}: {time.perf_counter() - start:.2f}s', flush=True)

        # A patient run can stringify weights when preparing alignments. Build
        # the reference and the complete matrix together, without a target.
        subprocess.run([perl, str(root / 'bin/pheno-ranker'), '--no-color',
                        '--reference', str(source), '--include-terms', 'phenotypicFeatures',
                        '--similarity-metric-cohort', 'hamming', '--export-compact', str(prefix),
                        '--out-file', 'matrix.txt'], cwd=work, env=environment, check=True)
        run('fresh', ['--reference', str(source)])
        global_keys = set(json.loads(Path(f'{prefix}.glob_hash.json').read_text()))
        labels = json.loads(Path(f'{prefix}.labels.json').read_text())
        if set(labels) != global_keys:
            raise ValueError('Label keys differ from the global dictionary')
        metadata = {
            'formatVersion': 2, 'dataset': dataset,
            'engineVersion': (root / 'VERSION').read_text().strip(),
            'source': str(source.relative_to(root)), 'sourceSha256': digest(source),
            'configSha256': digest(root / 'share/conf/config.yaml'),
            'validationTarget': str(patient.relative_to(root)), 'validationTargetSha256': digest(patient),
            'settings': {'include-terms': ['phenotypicFeatures']},
            'coverage': json.loads(Path(f'{prefix}.coverage_stats.json').read_text()),
            'globalFeatureCount': len(global_keys), 'files': {},
        }
        compressed = {}
        for kind in KINDS:
            plain = Path(f'{prefix}.{kind}.json')
            name = f'{dataset}.{kind}.json.gz'
            compressed[name], metadata['files'][name] = compress(normalized(plain), 9)
            Path(f'{plain}.gz').write_bytes(compressed[name])
            plain.unlink()

        # Only gzip files remain: exercise the exact bundle shipped to Desktop.
        run('cached', ['--precomputed-ref-prefix', str(prefix)])
        for suffix in ('rank.txt', 'txt', 'csv', 'target.csv'):
            if (work / f'fresh.{suffix}').read_bytes() != (work / f'cached.{suffix}').read_bytes():
                raise ValueError(f'{dataset}: fresh/cached {suffix} differs')
        assets = cohort_assets(root, work, perl, prefix, environment)
        for suffix, raw in assets.items():
            name = f'{dataset}.{suffix}.gz'
            compressed[name], metadata['files'][name] = compress(raw, 6)
        metadata['hammingMatrixSha256'] = metadata['files'][f'{dataset}.hamming.matrix.txt.gz']['uncompressedSha256']
        output = destination / dataset
        output.mkdir(parents=True, exist_ok=True)
        for name, payload in compressed.items():
            (output / name).write_bytes(payload)
        (output / 'manifest.json').write_text(json.dumps(metadata, indent=2, sort_keys=True) + '\n')
        # A v1 vector file alongside v2 would make the CLI prefix ambiguous.
        (output / f'{dataset}.ref_binary_hash.json.gz').unlink(missing_ok=True)
        print(f'{dataset}: verified ranking and all alignment formats; {sum(map(len, compressed.values())) / 1024**2:.2f} MiB', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--output', type=Path)
    parser.add_argument('--perl', default='perl')
    args = parser.parse_args()
    root = args.root.resolve()
    destination = args.output.resolve() if args.output else root / 'app/data/precomputed'
    for dataset in ('omim', 'orpha'):
        build(root, destination, args.perl, dataset)
