package Pheno::Ranker::Compare::Packed;

use strict;
use warnings;
use feature 'bitwise';
no warnings 'experimental::bitwise';
use Sort::Naturally qw(nsort);
use Digest::SHA qw(sha256);
use IO::Uncompress::Gunzip ();
use Pheno::Ranker::Compare::Compact qw(is_compact);

use Exporter 'import';
our @EXPORT_OK = qw(prepare_cohort);

sub _intersections {
    my ( $file, $ids, $packed ) = @_;
    return unless defined $file && $file =~ s/\.ref_binary_hash\.compact\.json(?:\.gz)?\z/.intersections.bin.gz/;
    return unless -f $file;

    # Optional PRIC1 sidecar: one byte per unordered pair, in matrix order.
    # Bind the counts to the actual packed profiles AND their ordered IDs.
    # A missing, stale or damaged sidecar simply uses normal packed scoring.
    my $n = @$ids;
    my $size = $n * ( $n - 1 ) / 2;
    my $stream = IO::Uncompress::Gunzip->new( $file, Transparent => 0, Strict => 1 ) or return;
    my ( $header, $pairs );
    return unless $stream->read( $header, 69 ) == 69;
    my ( $magic, $identity, $checksum ) = unpack 'a5a32a32', $header;
    return unless $magic eq 'PRIC1';
    my $hash = Digest::SHA->new(256);
    for my $i ( 0 .. $#$ids ) {
        my $id = $ids->[$i];
        utf8::encode($id);
        $hash->add( $id, "\0", $packed->[$i] );
    }
    return unless $hash->digest eq $identity;
    return unless $stream->read( $pairs, $size + 1 ) == $size && $stream->close;
    return unless sha256($pairs) eq $checksum;
    return \$pairs;
}

sub prepare_cohort {
    my ( $records, $metric, $file ) = @_;
    my @ids = nsort( keys %$records );
    my ( $width, @packed );

    # Pack the weighted bits once, in matrix/graph order. Check widths first:
    # '1' and '10' would otherwise both pack to the same zero-padded byte.
    # Padding contributes no set bits to either XOR or AND.
    if ( is_compact($records) ) {
        @packed = map { $records->{$_}{packed} } @ids;
    }
    else {
        for my $id (@ids) {
            my $bits = $records->{$id}{binary_digit_string_weighted};
            die "Invalid binary vector for <$id>\n"
              unless defined $bits && !ref($bits) && $bits !~ /[^01]/;
            $width //= length($bits);
            die "Binary vectors must have the same length\n" if length($bits) != $width;
            push @packed, pack( 'B*', $bits );
        }
    }

    # The metric takes row indices, so the inner loop never packs a string
    # or looks up a record. %32b* counts the set bits in a byte string.
    my $score;
    my $pairs = is_compact($records) ? _intersections( $file, \@ids, \@packed ) : undef;
    if ($pairs) {
        # Row i contains columns i+1 .. N-1 of the upper triangle. Precompute
        # its base minus i+1 so that the byte for (i,j) is at base[i] + j.
        my $n = @ids;
        my @base = map { $_ * ( 2 * $n - $_ - 1 ) / 2 - $_ - 1 } 0 .. $#ids;
        my @counts = map { scalar unpack( '%32b*', $_ ) } @packed;
        my $hamming = $metric eq 'hamming';
        die "Unknown cohort metric: $metric\n" unless $hamming || $metric eq 'jaccard';
        $score = sub {
            my ( $i, $j ) = @_;
            my $shared = vec( $$pairs, $i < $j ? $base[$i] + $j : $base[$j] + $i, 8 );
            my $sum = $counts[$i] + $counts[$j];
            return $sum - 2 * $shared if $hamming;
            my $union = $sum - $shared;
            return sprintf( '%.6f', $union ? $shared / $union : 0 );
        };
    }
    elsif ( $metric eq 'hamming' ) {
        $score = sub {
            return scalar unpack( '%32b*', $packed[$_[0]] ^. $packed[$_[1]] );
        };
    }
    elsif ( $metric eq 'jaccard' ) {
        # |A union B| = |A| + |B| - |A intersection B|. Only the intersection
        # needs to be counted per pair; the two individual counts are reused.
        my @counts = map { scalar unpack( '%32b*', $_ ) } @packed;
        $score = sub {
            my ( $i, $j ) = @_;
            my $shared = unpack( '%32b*', $packed[$i] &. $packed[$j] );
            my $union = $counts[$i] + $counts[$j] - $shared;
            return sprintf( '%.6f', $union ? $shared / $union : 0 );
        };
    }
    else {
        die "Unknown cohort metric: $metric\n";
    }

    return {
        ids      => \@ids,
        score    => $score,
        cached_pairs => !!$pairs,
        diagonal => $metric eq 'jaccard' ? 1 : 0,
    };
}

1;
