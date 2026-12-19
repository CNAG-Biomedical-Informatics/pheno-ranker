package Pheno::Ranker::Desktop::ReferenceCache;
use strict;
use warnings;
use Cwd qw(abs_path);
use File::Spec::Functions qw(catfile);
use File::Temp ();
use Digest::SHA qw(sha256_hex);
use IO::Uncompress::Gunzip qw(gunzip);
use Path::Tiny qw(path);
use JSON::XS qw(decode_json);
use Pheno::Ranker::Version;

sub plan {
    my ($root, $operation, $files, $options) = @_;
    return {} unless $operation =~ /\A(?:patient|cohort)\z/;
    my @references = @{$files->{reference} || []};
    my @datasets = grep {
        my $source = abs_path(catfile($root, 'share', 'diseases', 'hpo', "$_.pxf.json.gz"));
        defined($source) && grep { (abs_path($_->{path}) || '') eq $source } @references;
    } qw(omim orpha);
    return {} unless @datasets;
    my $result = {dataset => join(' + ', map {uc} @datasets), mode => 'raw'};
    my $rebuild = sub { +{%$result, reason => $_[0]} };
    return $rebuild->('Multiple reference cohorts are selected.') if @references != 1 || @{$files->{precomputed} || []};
    return $rebuild->('A custom configuration or weights file is selected.')
      if @{$files->{config} || []} || @{$files->{weights} || []};
    my $terms = $options->{'include-terms'} || [];
    return $rebuild->('The selected terms differ from the bundled phenotypic features.')
      unless ref($terms) eq 'ARRAY' && @$terms == 1 && $terms->[0] eq 'phenotypicFeatures';

    # Only known comparison/output settings can bypass reference preparation.
    my %compatible = map {$_ => 1} qw(include-terms sort-by max-out align export
        similarity-metric-cohort cohort-engine matrix-format max-matrix-records-in-ram
        cytoscape-json graph-stats allow-large-graph graph-min-weight graph-max-weight
        projection mds n-neighbors min-dist seed);
    for my $key (sort keys %$options) {
        next if $compatible{$key};
        my $value = $options->{$key};
        next if ref($value) eq 'ARRAY' && !@$value;
        next if JSON::XS::is_bool($value) && !$value;
        return $rebuild->("The $key setting requires reference preparation.");
    }
    my $dataset = $datasets[0];
    my $dir = path($root, 'app', 'data', 'precomputed', $dataset);
    my $valid = eval {
        my $manifest = decode_json($dir->child('manifest.json')->slurp_raw);
        die 'format' unless ($manifest->{formatVersion} || 0) == 2 && $manifest->{dataset} eq $dataset;
        die 'ambiguous vectors' if -e $dir->child("$dataset.ref_binary_hash.json.gz")
            || -e $dir->child("$dataset.ref_binary_hash.json");
        die 'version' unless $manifest->{engineVersion} eq $Pheno::Ranker::Version::VERSION;
        die 'source' unless sha256_hex(path($references[0]{path})->slurp_raw) eq $manifest->{sourceSha256};
        die 'config' unless sha256_hex(path($root, 'share', 'conf', 'config.yaml')->slurp_raw) eq $manifest->{configSha256};
        for my $kind (qw(glob_hash ref_hash ref_binary_hash.compact coverage_stats labels)) {
            my $name = "$dataset.$kind.json.gz";
            die 'unverified input' if -e $dir->child("$dataset.$kind.json");
            die 'bundle' unless sha256_hex($dir->child($name)->slurp_raw) eq $manifest->{files}{$name}{sha256};
        }
        1;
    };
    return $rebuild->('The bundled cache is unavailable or does not match the current reference and engine.') unless $valid;
    return {%$result, mode => 'cached', prefix => "$dir/$dataset"};
}

# Stream into a private staging directory: a damaged export must not leave
# a matrix or a mixture of cached and freshly generated files in the job.
sub _unpack {
    my ($source, $entry, $output) = @_;
    die 'missing cached output' unless $entry && -f $source && -s $source == $entry->{bytes};
    open my $in, '<:raw', $source or die $!;
    die 'compressed checksum' unless Digest::SHA->new(256)->addfile($in)->hexdigest eq $entry->{sha256};
    seek $in, 0, 0 or die $!;
    my $gzip = IO::Uncompress::Gunzip->new($in, Strict => 1, Transparent => 0, BlockSize => 131072)
        or die 'invalid gzip';
    open my $out, '>:raw', $output or die $!;
    my $hash = Digest::SHA->new(256);
    my $size = 0;
    while (1) {
        my $length = $gzip->read(my $chunk, 524288);
        die 'gzip read failed' unless defined $length && $length >= 0;
        last unless $length;
        $size += $length;
        die 'oversized output' if $size > $entry->{uncompressedBytes};
        $hash->add($chunk);
        $chunk =~ s/\n/\r\n/g if $^O eq 'MSWin32';
        print {$out} $chunk or die $!;
    }
    close $out or die $!;
    die 'incomplete output' unless $gzip->close && $size == $entry->{uncompressedBytes};
    die 'output checksum' unless $hash->hexdigest eq $entry->{uncompressedSha256};
}

sub restore_cohort {
    my ($plan, $options, $directory) = @_;
    return unless ($plan->{mode} || '') eq 'cached'
        && ($options->{'cohort-engine'} // 'auto') eq 'auto'
        && ($options->{'similarity-metric-cohort'} // 'hamming') eq 'hamming'
        && ($options->{'matrix-format'} // 'dense') eq 'dense'
        && !$options->{'cytoscape-json'} && !$options->{'graph-stats'};

    my $prefix = path($plan->{prefix});
    my %outputs = ('matrix.txt' => 'hamming.matrix.txt');
    if ($options->{export}) {
        $outputs{"export.$_.json"} = "$_.json" for qw(glob_hash ref_hash coverage_stats labels);
        $outputs{'export.ref_binary_hash.json'} = 'cohort.ref_binary_hash.json';
    }
    my $stage = File::Temp->newdir(DIR => $directory);
    my $digest = eval {
        my $manifest = decode_json($prefix->sibling('manifest.json')->slurp_raw);
        for my $name (sort keys %outputs) {
            my $source = path("$prefix.$outputs{$name}.gz");
            my $entry = $manifest->{files}{$source->basename};
            _unpack($source, $entry, catfile("$stage", $name));
            die 'matrix mismatch' if $name eq 'matrix.txt'
                && $entry->{uncompressedSha256} ne $manifest->{hammingMatrixSha256};
        }
        $manifest->{hammingMatrixSha256};
    };
    return unless $digest;
    for my $name (keys %outputs) {
        rename catfile("$stage", $name), catfile($directory, $name) or die "Cannot publish $name: $!";
    }
    return $digest;
}

# A plot is specific to the metric, profile order and matrix values. Verify
# the actual output, not merely the requested settings. Normalize Windows
# line endings without loading the entire matrix into memory.
sub restore_mds {
    my ($plan, $metric, $limit, $matrix, $output, $verified_digest) = @_;
    return unless $metric eq 'hamming' && ($plan->{mode} || '') eq 'cached';
    my $prefix = path($plan->{prefix});
    my $raw;
    my $valid = eval {
        my $manifest = decode_json($prefix->sibling('manifest.json')->slurp_raw);
        my $file = path("$prefix.hamming.mds.json.gz");
        my $entry = $manifest->{files}{$file->basename};
        die 'missing plot' unless $entry && -f $file;
        my $bytes = $file->slurp_raw;
        die 'plot checksum' unless sha256_hex($bytes) eq $entry->{sha256};
        gunzip \$bytes => \$raw, Transparent => 0, Strict => 1 or die 'gzip';
        die 'plot data' unless sha256_hex($raw) eq $entry->{uncompressedSha256};
        my $plot = decode_json($raw);
        die 'plot type' unless $plot->{method} eq 'mds' && $plot->{metric} eq $metric;
        open my $fh, '<:raw', $matrix or die $!;
        my $header = <$fh>;
        $header =~ s/\r?\n\z/\n/;
        my $points = $plot->{points};
        die 'plot IDs' unless @$points <= $limit
          && $header eq join("\t", '', map { $_->{id} } @$points) . "\n";
        # A restored matrix was just hashed as it was written.
        if (!$verified_digest) {
            my $hash = Digest::SHA->new(256)->add($header);
            while (my $row = <$fh>) {
                $row =~ s/\r\n\z/\n/;
                $hash->add($row);
            }
            $verified_digest = $hash->hexdigest;
        }
        close $fh or die $!;
        $verified_digest eq $manifest->{hammingMatrixSha256};
    };
    return unless $valid;
    path($output)->spew_raw($raw);
    return 1;
}

1;
