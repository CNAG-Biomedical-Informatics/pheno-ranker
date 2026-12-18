package Pheno::Ranker::Desktop::Subcohort;

use strict;
use warnings;
use File::Copy qw(copy);
use File::Temp ();
use JSON::XS ();
use Digest::SHA ();
use Path::Tiny qw(path);
use Pheno::Ranker::Desktop::Exploration ();
use Pheno::Ranker::Desktop::SavedInputs ();

sub prepare {
    my ($jobs, $id, $ids) = @_;
    my $source = $jobs->status($id);
    die "Select a completed cohort run.\n" unless $source->{conversion} eq 'cohort' && $source->{status} eq 'completed' && !$source->{deletedFromHistory};
    my %requested;
    die "Select unique record IDs from one cohort.\n" unless ref($ids) eq 'ARRAY' && @$ids
        && !grep { !defined || ref || !length || /[\t\r\n\0]/ || $requested{$_}++ } @$ids;
    my ($matrix) = grep {$_->{filename} =~ /^matrix\.(txt|mtx)$/} @{$source->{result}{artifacts}};
    die "Missing comparison matrix.\n" unless $matrix;
    my ($file) = $jobs->artifact($id, $matrix->{id});
    Pheno::Ranker::Desktop::Exploration::check_selection("$file", $ids);

    my $files = Pheno::Ranker::Desktop::SavedInputs::manifest($jobs, $source, qw(reference config weights));
    die "Extraction needs the original reference records, not only precomputed vectors.\n" unless $files->{reference};
    return ($files, {ids => $ids, prefixes => $source->{options}{'append-prefixes'} || []});
}

sub extract {
    my ($files, $selection, $dir) = @_;
    require Pheno::Ranker::Config;
    require Pheno::Ranker::IO;
    my $temp = File::Temp->newdir(DIR => path($dir)->parent->stringify);
    my (@sources, $key);
    $key = 'id';
    for my $role (qw(config weights reference)) {
        for my $entry (@{$files->{$role} || []}) {
            my ($ext) = $entry->{filename} =~ /(\.(?:json|ya?ml)(?:\.gz)?)\z/;
            die "Unsupported source file format.\n" unless $ext;
            my $name = $role eq 'reference' ? "reference$ext" : "subcohort_$role$ext";
            my $file = path($role eq 'reference' ? "$temp" : $dir, $name);
            # Verify the exact bytes that will be parsed, not a path that
            # might have changed since the user queued the extraction.
            copy($entry->{path}, "$file") or die "Cannot read the original $role file.\n";
            die "The $role file has changed since the original run. Repeat the analysis before extracting records.\n"
                unless Digest::SHA->new(256)->addfile("$file")->hexdigest eq $entry->{sha256};
            if ($role eq 'reference') {
                push @sources, Pheno::Ranker::IO::io_yaml_or_json({mode => 'read', filepath => "$file"});
                $file->remove;
            } elsif ($role eq 'config') {
                $key = Pheno::Ranker::Config->new(file => "$file")->primary_key;
            }
        }
    }
    my $rows = Pheno::Ranker::IO::append_and_rename_primary_key({
        ref_data => \@sources, primary_key => $key, append_prefixes => $selection->{prefixes},
    });
    my %wanted = map {$_ => 1} @{$selection->{ids}};
    my @selected;
    for my $row (@$rows) {
        my $id = $row->{$key};
        next unless defined $id && exists $wanted{$id};
        die "A selected identifier occurs more than once in the original records.\n" unless $wanted{$id}--;
        push @selected, $row;
    }
    die "The selected IDs do not match the original records.\n" unless @selected == keys %wanted;
    path($dir, 'subcohort.json')->spew_raw(JSON::XS->new->utf8->canonical->pretty->encode(\@selected));
}

1;
