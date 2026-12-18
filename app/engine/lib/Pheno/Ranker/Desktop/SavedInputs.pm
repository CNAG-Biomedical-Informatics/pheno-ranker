package Pheno::Ranker::Desktop::SavedInputs;

use strict;
use warnings;
use Digest::SHA ();
use Path::Tiny qw(path);

# Match by role and position, not basename: different cohorts can share a filename.
sub manifest {
    my ($jobs, $source, @roles) = @_;
    my $dir = $jobs->_directory($source->{id});
    my %files;
    for my $role (@roles) {
        my @inputs = grep {$_->{role} eq $role} @{$source->{inputs} || []};
        my @hashes = grep {$_->{role} eq $role} @{$source->{fingerprints} || []};
        die "This run has no verified source files.\n" unless @hashes == @inputs;
        for my $input (@inputs) {
            my $hash = shift @hashes;
            my $name = $input->{filename};
            die "Source file identity is unavailable.\n" unless defined($name) && length($name)
                && $name eq $hash->{filename} && $hash->{sha256} =~ /\A[0-9a-f]{64}\z/ && $name !~ m{[/\\\0]};
            my $file = $role eq 'config' || $role eq 'weights'
                ? '' . $dir->child("snapshot-$role-$name") : $input->{path};
            push @{$files{$role}}, {path => $file, filename => $name, sha256 => $hash->{sha256}};
        }
    }
    return \%files;
}

sub prepare {
    my ($jobs, $id) = @_;
    my $source = $jobs->status($id);
    die "Select a completed cohort or patient analysis.\n"
        unless $source->{id} eq $id && $source->{conversion} =~ /\A(?:patient|cohort)\z/
            && $source->{status} eq 'completed' && !$source->{deletedFromHistory};
    my $files = manifest($jobs, $source, qw(reference target precomputed config weights));
    die "The original inputs are not available for this run.\n"
        unless ($files->{reference} || $files->{precomputed})
            && ($source->{conversion} ne 'patient' || $files->{target});

    # AppImage mount paths can change between launches. Only rebind a bundled
    # example with the same relative path, and still require its saved digest.
    for my $role (qw(reference target)) {
        for my $entry (@{$files->{$role} || []}) {
            my $old = $entry->{path};
            next if -e $old || -l $old;
            $old =~ tr{\\}{/};
            next unless $old =~ m{/(t/data/(?:individuals|patient)\.json|app/engine/examples/patient\.json|share/diseases/hpo/(?:omim|orpha)\.pxf\.json\.gz)\z};
            my $relative = $1;
            require Pheno::Ranker::Desktop::Service;
            $entry->{path} = '' . path(Pheno::Ranker::Desktop::Service::root(), split m{/}, $relative);
        }
    }
    return ($source, $files);
}

# Executed in the background worker, so checking large cohorts never blocks the API.
sub verify {
    my ($files) = @_;
    for my $role (sort keys %$files) {
        for my $entry (@{$files->{$role}}) {
            my ($file, $name) = @{$entry}{qw(path filename)};
            die "Cannot open the saved $role file ($name). Restore it or select new inputs in Setup.\n"
                unless -f $file && !-l $file && -r $file;
            die "$name has changed since this run. Select it in Setup to use the new version.\n"
                unless Digest::SHA->new(256)->addfile($file, 'b')->hexdigest eq $entry->{sha256};
        }
    }
    return 1;
}

sub grant {
    my ($jobs, $source, $files) = @_;
    my %handles;
    for my $role (keys %$files) {
        for my $entry (@{$files->{$role}}) {
            my $handle = $jobs->register_file($entry->{path});
            $jobs->{saved_inputs}{$handle->{id}} = {
                filename => $entry->{filename}, sha256 => $entry->{sha256}, sourceRun => $source->{id},
            };
            $handle->{filename} = $entry->{filename};
            $handle->{sourceRun} = $source->{id};
            push @{$handles{$role}}, $handle;
        }
    }
    return {conversion => $source->{conversion}, options => $source->{options}, files => \%handles};
}

1;
