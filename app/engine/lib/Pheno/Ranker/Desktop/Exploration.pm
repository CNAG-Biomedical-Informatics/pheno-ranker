package Pheno::Ranker::Desktop::Exploration;
use strict;
use warnings;
use Encode qw(decode FB_CROAK);
use JSON::XS ();
use Path::Tiny qw(path);
use List::Util qw(min);
use POSIX qw(isfinite);

my $json = JSON::XS->new->utf8;
my $invalid = "The saved matrix has inconsistent IDs, dimensions or scores.\n";

# These files are selected from the run's manifest, never from a browser path.
sub request {
    my ($jobs, $id, $body) = @_;
    my $job = $jobs->status($id);
    die "Select a completed cohort run.\n" unless $job->{conversion} eq 'cohort' && $job->{status} eq 'completed' && !$job->{deletedFromHistory};
    die "Provide a summary or one or two record IDs.\n" unless ref($body) eq 'HASH' && keys(%$body) == 1
        && ($body->{summary} || (ref($body->{ids}) eq 'ARRAY' && @{$body->{ids}} && @{$body->{ids}} <= 2
          && !grep { !defined || ref || !length || /[\t\r\n\0]/ } @{$body->{ids}}));
    my %files;
    for my $item (@{$job->{result}{artifacts}}) {
        next unless $item->{filename} =~ /\A(?:matrix\.(?:txt|mtx)|export\.(?:ref_hash|glob_hash|labels)\.json)\z/;
        next if $body->{summary} && $item->{filename} =~ /^export/;
        # A removed optional export must not prevent reading the saved matrix.
        my ($file) = eval { $jobs->artifact($id, $item->{id}) };
        if ($@) {
            die $@ if $item->{filename} =~ /^matrix/;
            next;
        }
        $files{$item->{filename}} = "$file";
    }
    die "No saved matrix is available.\n" unless $files{'matrix.txt'} || $files{'matrix.mtx'};
    return {files => \%files, ids => $body->{ids}, metric => $job->{options}{'similarity-metric-cohort'} || 'hamming'};
}

sub _header {
    my ($fh, $sparse) = @_;
    my $line = <$fh> // die $invalid;
    my (@labels, $entries);
    if ($sparse) {
        die $invalid unless $line =~ /^%%MatrixMarket matrix coordinate real symmetric\r?\n/;
        while (defined($line = <$fh>) && $line =~ /^%/) {
            next unless $line =~ /^% id (\d+) ([^\r\n]+)\r?\n/;
            die $invalid unless $1 == @labels + 1;
            push @labels, $2;
        }
        die $invalid unless defined $line && $line =~ /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/ && $1 == @labels && $2 == @labels;
        $entries = $3;
    } else {
        $line =~ s/\r?\n\z//;
        die $invalid unless $line =~ s/^\t//;
        @labels = split /\t/, $line, -1;
    }
    my %index;
    for my $i (0 .. $#labels) {
        my $label = decode('UTF-8', $labels[$i], FB_CROAK);
        die $invalid if !length($label) || exists $index{$label};
        $index{$label} = $i;
        $labels[$i] = $label;
    }
    die $invalid unless @labels;
    return (\@labels, \%index, $entries);
}

sub _score {
    my ($raw, $similarity) = @_;
    die $invalid unless defined $raw && $raw =~ /\A(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?\d+)?\z/i
        && isfinite(0 + $raw) && (!$similarity || $raw <= 1);
    return 0 + $raw;
}

sub check_selection {
    my ($file, $ids) = @_;
    open my $fh, '<:raw', $file or die "Cannot open the saved matrix.\n";
    my (undef, $index) = _header($fh, $file =~ /\.mtx\z/ ? 1 : 0);
    close $fh;
    die "Select records from this matrix.\n" if grep {!exists $index->{$_}} @$ids;
}

sub inspect {
    my ($request) = @_;
    my ($files, $ids, $metric) = @{$request}{qw(files ids metric)};
    my $similarity = $metric eq 'jaccard';
    my $sparse = exists $files->{'matrix.mtx'};
    open my $fh, '<:raw', $files->{$sparse ? 'matrix.mtx' : 'matrix.txt'} or die "Cannot open the saved matrix.\n";
    my ($labels, $index, $entries) = _header($fh, $sparse);
    my $n = @$labels;
    die "Record not found in this matrix.\n" if $ids && grep {!exists $index->{$_}} @$ids;
    my $selected = $ids ? $index->{$ids->[0]} : undef;
    my (@scores, @matrix, %histogram, $lowest, $highest);
    my ($count, $sum) = (0, 0);
    my $keep_matrix = !$ids && $n <= 100;
    my $accumulate = sub {
        my ($value) = @_;
        $lowest = $value if !defined($lowest) || $value < $lowest;
        $highest = $value if !defined($highest) || $value > $highest;
        $sum += $value;
        $count++;
        $histogram{$similarity ? min(9, int($value * 10)) : $value}++;
    };
    if ($sparse) {
        # The CLI writes the upper triangle only; omitted entries are zero.
        @scores = (0) x $n if $ids;
        @matrix = map {[(0) x $n]} 1 .. $n if $keep_matrix;
        my ($row, $column) = (-1, -1);
        while (my $line = <$fh>) {
            die $invalid unless $line =~ /\A(\d+) (\d+) (\S+)\s*\z/;
            my ($i, $j, $raw) = ($1 - 1, $2 - 1, $3);
            die $invalid if $i < 0 || $i > $j || $j >= $n || $i < $row || ($i == $row && $j <= $column);
            ($row, $column) = ($i, $j);
            $entries--;
            if ($ids) {
                last if $i > $selected;
                next unless $i == $selected || $j == $selected;
                $scores[$i == $selected ? $j : $i] = _score($raw, $similarity);
            } else {
                my $value = _score($raw, $similarity);
                $matrix[$i][$j] = $matrix[$j][$i] = $value if $keep_matrix;
                $accumulate->($value) unless $i == $j;
            }
        }
        die $invalid if !$ids && $entries;
        my $zeros = $n * ($n - 1) / 2 - $count;
        if (!$ids && $zeros) {
            $count += $zeros;
            $histogram{0} += $zeros;
            $lowest = 0;
            $highest //= 0;
        }
    } else {
        for my $i (0 .. $#$labels) {
            my $line = <$fh> // die $invalid;
            next if $ids && $i != $selected;
            $line =~ s/\r?\n\z//;
            my ($name, @row) = split /\t/, $line, -1;
            die $invalid unless @row == $n && decode('UTF-8', $name, FB_CROAK) eq $labels->[$i];
            if ($ids) {
                @scores = map { _score($_, $similarity) } @row;
                last;
            }
            push @matrix, [map { _score($_, $similarity) } @row] if $keep_matrix;
            for my $j ($i + 1 .. $#$labels) {
                $accumulate->(_score($row[$j], $similarity));
            }
        }
        die $invalid if !$ids && defined <$fh>;
    }
    close $fh;
    if (!$ids) {
        my $step = $similarity ? 0.1 : int(($highest // 0) / 20) + 1;
        my @bins = (0) x ($similarity ? 10 : int(($highest // 0) / $step) + 1);
        for my $key (keys %histogram) {
            $bins[$similarity ? $key : int($key / $step)] += $histogram{$key};
        }
        return {metric => $metric, records => $n, pairs => $count, min => $lowest, max => $highest,
            mean => $count ? $sum / $count : undef, bins => \@bins, step => $step,
            ($keep_matrix ? (labels => $labels, matrix => \@matrix) : ())};
    }
    my @nearest = sort { ($similarity ? $scores[$b] <=> $scores[$a] : $scores[$a] <=> $scores[$b]) || $a <=> $b }
        grep {$_ != $selected} 0 .. $#$labels;
    splice @nearest, 10 if @nearest > 10;
    my $result = {metric => $metric, records => $n,
        neighbors => [map {+{id => $labels->[$_], score => $scores[$_]}} @nearest]};
    $result->{score} = $scores[$index->{$ids->[1]}] if @$ids == 2;
    if ($files->{'export.ref_hash.json'} && $files->{'export.glob_hash.json'}) {
        $result->{terms} = eval { _terms($files, $ids) };
        if ($@) {
            delete $result->{terms};
            $result->{note} = 'Term details are unavailable. Check the retained feature files.';
        }
    }
    return $result;
}

# Use exact exported feature keys, restricted to the actual comparison vector.
# A record can contain more features than were retained by --max-number-vars.
sub _terms {
    my ($files, $ids) = @_;
    my %data;
    for my $kind (qw(glob_hash ref_hash labels)) {
        my $file = $files->{"export.$kind.json"} or next;
        next if $kind eq 'labels' && -s $file > 32 * 1024 * 1024;
        die "Large feature export\n" if -s $file > 32 * 1024 * 1024;
        $data{$kind} = $json->decode(path($file)->slurp_raw);
        die "Invalid feature export\n" unless ref $data{$kind} eq 'HASH';
    }
    my ($first, $second) = @{$data{ref_hash}}{@$ids};
    die "Missing record\n" unless ref($first) eq 'HASH' && (@$ids == 1 || ref($second) eq 'HASH');
    $second ||= {};
    my %keys = (%$first, %$second);
    my @terms;
    for my $key (sort keys %keys) {
        next unless exists $data{glob_hash}{$key};
        my $label = $data{labels}{$key};
        my $weight = $data{glob_hash}{$key};
        die "Invalid term\n" if ref($label) || !defined($weight) || ref($weight) || $weight !~ /^\d+$/;
        next if $weight == 0;
        push @terms, {path => $key, label => $label, weight => 0 + $weight,
            group => !exists($first->{$key}) ? 'second' : exists($second->{$key}) ? 'shared' : 'first'};
        die "Too many features\n" if @terms > 20_000;
    }
    return \@terms;
}

1;
