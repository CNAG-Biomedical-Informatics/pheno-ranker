use strict;
use warnings;
use lib qw(lib app/engine/lib);
use Test::More;
use File::Temp qw(tempdir);
use File::Spec::Functions qw(catfile);
use Digest::SHA qw(sha256_hex);
use Path::Tiny qw(path);
use IO::Uncompress::Gunzip qw(gunzip $GunzipError);
use JSON::XS qw(decode_json);
use Pheno::Ranker::Compare::Compact qw(load_reference);
use Pheno::Ranker::Compare::Packed qw(prepare_cohort);
use Pheno::Ranker::Compare::Prepare qw(feature_matrix_stats);
use Pheno::Ranker::Desktop::ReferenceCache;
use Pheno::Ranker::Desktop::Service qw(execute_files example_files);

my $tmp = tempdir(CLEANUP => 1);
for my $dataset (qw(omim orpha)) {
    my $dir = path('app', 'data', 'precomputed', $dataset);
    my $manifest = decode_json($dir->child('manifest.json')->slurp_raw);
    is $manifest->{formatVersion}, 2, "$dataset compact bundle version";
    is sha256_hex(path($manifest->{source})->slurp_raw), $manifest->{sourceSha256}, "$dataset source matches manifest";
    is sha256_hex(path('share/conf/config.yaml')->slurp_raw), $manifest->{configSha256}, "$dataset config matches manifest";
    my %data;
    for my $kind (qw(glob_hash ref_hash ref_binary_hash.compact coverage_stats labels)) {
        my $name = "$dataset.$kind.json.gz";
        my $bytes = $dir->child($name)->slurp_raw;
        is sha256_hex($bytes), $manifest->{files}{$name}{sha256}, "$dataset $kind compressed checksum";
        my $plain;
        gunzip \$bytes => \$plain or die $GunzipError;
        is sha256_hex($plain), $manifest->{files}{$name}{uncompressedSha256}, "$dataset $kind content checksum";
        $data{$kind} = decode_json($plain);
    }
    is_deeply [sort keys %{$data{labels}}], [sort keys %{$data{glob_hash}}], "$dataset labels match vector keys";
    my $weights = JSON::XS::encode_json([values %{$data{glob_hash}}]);
    unlike $weights, qr/"/, "$dataset cohort export preserves numeric weights";
    is scalar(keys %{$data{ref_hash}}), $manifest->{coverage}{cohort_size}, "$dataset reference count matches";
    is_deeply $manifest->{coverage}, $data{coverage_stats}, "$dataset manifest matches coverage export";
    my $stats = feature_matrix_stats($data{glob_hash}, $data{ref_hash});
    for my $field (keys %$stats) {
        cmp_ok abs($data{coverage_stats}{feature_matrix}{$field} - $stats->{$field}), '<', 1e-10,
            "$dataset $field matches retained variables";
    }
    my $compact = $data{'ref_binary_hash.compact'};
    is $compact->{bit_length}, $manifest->{globalFeatureCount}, "$dataset compact vector width";
    is_deeply [sort keys %{$compact->{vectors}}], [sort keys %{$data{ref_hash}}], "$dataset vector IDs match";
    for my $kind (qw(intersections.bin hamming.mds.json hamming.matrix.txt cohort.ref_binary_hash.json)) {
        my $name = "$dataset.$kind.gz";
        is sha256_hex($dir->child($name)->slurp_raw), $manifest->{files}{$name}{sha256}, "$dataset $kind checksum";
    }
    my ($rows) = load_reference($compact, $data{glob_hash}, $data{ref_hash});
    my $cache = prepare_cohort($rows, 'hamming', "$dir/$dataset.ref_binary_hash.compact.json.gz");
    ok $cache->{cached_pairs}, "$dataset uses cached intersections";
    my $plain = prepare_cohort($rows, 'hamming', undef, 'packed');
    my $auto = prepare_cohort($rows, 'hamming');
    is $auto->{engine}, 'inverted', "$dataset auto indexes sparse vectors without pair cache";
    my $last = $#{$cache->{ids}};
    for my $pair ([0,1], [1,$last], [$last,0], [$last-1,$last], [123,456]) {
        is $cache->{score}->(@$pair), $plain->{score}->(@$pair), "$dataset pair @$pair matches packed scoring";
        is $auto->{row}->($pair->[0],0)->[$pair->[1]], $cache->{score}->(@$pair),
            "$dataset uncached automatic scoring matches stored counts";
    }
    my $json;
    gunzip "$dir/$dataset.hamming.mds.json.gz" => \$json or die $GunzipError;
    my $plot = decode_json($json);
    is_deeply [map { $_->{id} } @{$plot->{points}}], $cache->{ids}, "$dataset MDS order matches matrix";
    is $plot->{metric}, 'hamming', "$dataset bundled projection uses Hamming";
    {
        my $out = path(tempdir(CLEANUP => 1));
        my $source = example_files($dataset, 'cohort')->{reference};
        my %options = ('include-terms'=>['phenotypicFeatures'], 'similarity-metric-cohort'=>'hamming',
            'matrix-format'=>'dense', 'cohort-engine'=>'auto', export=>JSON::XS::true, 'cytoscape-json'=>JSON::XS::true, projection=>'mds');
        no warnings 'redefine';
        local *Pheno::Ranker::Desktop::Service::_run_command = sub { die 'unexpected computation' };
        my $result = execute_files('cohort', {options=>\%options},
            {reference=>[{path=>$source,filename=>"$dataset.pxf.json.gz"}]}, {directory=>"$out"});
        my $run = decode_json($out->child('run.json')->slurp_raw);
        is_deeply $run->{commands}, [], "$dataset default job requires no CLI or Python process";
        is $run->{precomputedMatrix}, uc($dataset), "$dataset loaded finished matrix";
        is_deeply $result->{meta}{summary}, {precomputed=>'matrix',feature_matrix=>$data{coverage_stats}{feature_matrix}},
            "$dataset shows statistics without invoking an engine";
        is_deeply $run->{summary}, $result->{meta}{summary}, "$dataset same summary on disk";
        is $run->{precomputedMds}, uc($dataset), "$dataset loaded finished MDS";
        is $out->child('mds.json')->slurp_raw, $json, "$dataset published MDS is unchanged";
        ok !-e $out->child('graph.json') && @{$result->{notes}}, "$dataset honors graph limit";
        my %outputs = ('matrix.txt'=>'hamming.matrix.txt', 'export.ref_binary_hash.json'=>'cohort.ref_binary_hash.json',
            map {("export.$_.json"=>"$_.json")} qw(glob_hash ref_hash coverage_stats labels));
        for my $file (sort keys %outputs) {
            open my $fh, '<', $out->child($file) or die $!;
            my $sha = Digest::SHA->new(256)->addfile($fh)->hexdigest;
            close $fh;
            is $sha, $manifest->{files}{"$dataset.$outputs{$file}.gz"}{uncompressedSha256},
                "$dataset $file matches CLI output";
        }
    }
    my $output = catfile($tmp, "$dataset.rank.txt");
    my $status;
    {
        local *STDOUT;
        local *STDERR;
        open STDOUT, '>', catfile($tmp, "$dataset.stdout") or die $!;
        open STDERR, '>', catfile($tmp, "$dataset.stderr") or die $!;
        $status = system $^X, catfile('bin', 'pheno-ranker'), '--precomputed-ref-prefix', "$dir/$dataset",
            '--target', catfile('app', 'engine', 'examples', 'patient.json'), '--include-terms', 'phenotypicFeatures',
            '--sort-by', 'jaccard', '--max-out', '5', '--out-file', $output, '--no-color';
    }
    is $status, 0, "$dataset compressed bundle executes";
    like path($output)->slurp_raw, qr/PMID_35344616_A2/, "$dataset ranking contains example patient";
}
{
    my $dir = path($tmp);
    my $prefix = $dir->child('demo');
    my $matrix = $dir->child('matrix.txt');
    my $mds = $dir->child('mds.json');
    my $text = "\ta\tb\na\t0\t1\nb\t1\t0\n";
    $matrix->spew_raw($text =~ s/\n/\r\n/gr);
    my $plot = '{"metric":"hamming","method":"mds","points":[{"id":"a","x":0,"y":0},{"id":"b","x":1,"y":0}]}';
    require IO::Compress::Gzip;
    my $compressed;
    IO::Compress::Gzip::gzip(\$plot => \$compressed) or die 'gzip failed';
    my $file = $dir->child('demo.hamming.mds.json.gz');
    $file->spew_raw($compressed);
    $dir->child('manifest.json')->spew_raw(JSON::XS::encode_json({
        hammingMatrixSha256 => sha256_hex($text),
        files => {$file->basename => {sha256=>sha256_hex($compressed),uncompressedSha256=>sha256_hex($plot)}}
    }));
    my $restore = sub { Pheno::Ranker::Desktop::ReferenceCache::restore_mds(
        {mode=>'cached', prefix=>"$prefix"}, $_[0], $_[1], "$matrix", "$mds") };
    ok $restore->('hamming',2), 'matching matrix uses cached MDS across line endings';
    is $mds->slurp_raw, $plot, 'precomputed plot restored without modification';
    $mds->remove;
    ok !$restore->('jaccard',2), 'different metric must project again';
    ok !$restore->('hamming',1), 'configured MDS limit respected';
    $matrix->spew_raw($text =~ s/1/2/gr);
    ok !$restore->('hamming',2), 'changed matrix must project again';
    $matrix->spew_raw($text);
    $file->spew_raw('corrupt');
    ok !$restore->('hamming',2), 'damaged asset falls back to projection';
    ok !-e $mds, 'no partial output after fallback';
}
done_testing;
