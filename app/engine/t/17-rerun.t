use strict;
use warnings;
use lib qw(lib app/engine/lib);
use File::Spec;
use File::Temp qw(tempdir);
use JSON::XS qw(encode_json);
use Path::Tiny qw(path);
use Test::Mojo;
use Test::More;
use Time::HiRes qw(time sleep);

my $tmp = tempdir(CLEANUP => 1);
local $ENV{PHENO_RANKER_STATE_DIR} = "$tmp/runs";
local $ENV{PHENO_RANKER_API_TOKEN} = 'p' x 32;
local $ENV{PHENO_RANKER_LOCAL_TOKEN} = 's' x 32;
require './app/engine/main.pl';
my $t = Test::Mojo->new(main::app());
my $auth = {Authorization => 'Bearer ' . $ENV{PHENO_RANKER_API_TOKEN}};
sub select_files {
    $t->post_ok('/api/inputs/local' => {%$auth, 'X-Pheno-Ranker-Local' => $ENV{PHENO_RANKER_LOCAL_TOKEN}}
        => json => {paths => [map {"$_"} @_] })->status_is(201);
    return [map {$_->{id}} @{$t->tx->res->json('/data')}];
}
sub run {
    my ($operation, $files, $options, $expected) = @_;
    $t->post_ok('/api/jobs' => $auth => json => {conversion => $operation, input => {files => $files}, options => $options})->status_is(202);
    my $id = $t->tx->res->json('/data/id') or die $t->tx->res->body;
    my $end = time + 30;
    my $status;
    do {
        die 'worker timeout' if time > $end;
        sleep .05;
        $status = $t->ua->get("/api/jobs/$id" => $auth)->result->json('/data');
    } while ($status->{status} =~ /^(queued|running|cancelling)$/);
    is($status->{status}, $expected || 'completed', "$operation ends correctly") or diag $status->{message};
    return $status;
}
sub restore {
    my ($id) = @_;
    $t->post_ok("/api/jobs/$id/setup" => $auth => json => {})->status_is(200);
    my $data = $t->tx->res->json('/data') or die $t->tx->res->body;
    my $files = $data->{files};
    my %handles = map {$_ => [map {$_->{id}} @{$files->{$_}}]} keys %$files;
    return ($data, \%handles);
}

my @refs;
for my $name (qw(left right)) {
    my $file = path($tmp, $name, 'records.json');
    $file->parent->mkpath;
    $file->spew_raw(encode_json([{code => '001', group => $name}, {code => '002', group => 'other'}]));
    push @refs, $file;
}
my $config = path($tmp, 'custom.yaml');
my $weights = path($tmp, 'weights.yaml');
$config->spew_raw("format: JSON\nprimary_key: code\nallowed_terms: [code, group]\n");
$weights->spew_raw("group: 3\r\n");
my $options = {'append-prefixes' => ['a', 'b'], projection => 'none', 'similarity-metric-cohort' => 'hamming'};
my $first = run('cohort', {reference => select_files(@refs), config => select_files($config),
    weights => select_files($weights)}, $options);
my $id = $first->{id};
my $url = "/api/jobs/$id/setup";
$t->post_ok($url => json => {})->status_is(401);
$t->post_ok($url => $auth => json => {path => "$config"})->status_is(422);
$config->spew_raw("changed\n");
$weights->remove;
my ($setup, $handles) = restore($id);
is_deeply($setup->{options}, $options, 'restores analysis options');
is($setup->{conversion}, 'cohort', 'cohort restored');
is_deeply([map {File::Spec->canonpath($_->{displayPath})} @{$setup->{files}{reference}}],
    [map {File::Spec->canonpath("".$_->realpath)} @refs],
    'keeps the original order of references with identical filenames');
is($setup->{files}{config}[0]{filename}, 'custom.yaml', 'uses original config name');
is($setup->{files}{weights}[0]{sourceRun}, $id, 'saved settings identify their source');
$t->get_ok("/api/inputs/$handles->{weights}[0]/preview" => $auth)->status_is(200)->json_is('/data/text', "group: 3\r\n");
$t->get_ok('/api/jobs' => $auth)->status_is(200);
is(scalar @{$t->tx->res->json('/data')}, 1, 'opening setup does not launch a new job');
my $rerun = run('cohort', $handles, {%$options, 'similarity-metric-cohort' => 'jaccard'});
is($rerun->{rerunOf}, $id, 'records the source run');
is_deeply($rerun->{fingerprints}, $first->{fingerprints}, 'same data and settings snapshots');
$t->get_ok("/api/jobs/$id" => $auth)->status_is(200)->json_is('/data/options', $options);
my ($again) = restore($rerun->{id});
is($again->{files}{config}[0]{filename}, 'custom.yaml', 'snapshots do not accumulate prefixes');

my $target = path($tmp, 'target.json');
$target->spew_raw(encode_json({code => 'patient', group => 'other'}));
my $patient = run('patient', {%$handles, target => select_files($target)}, {'append-prefixes' => ['a','b']});
my ($patient_setup) = restore($patient->{id});
is($patient_setup->{files}{target}[0]{filename}, 'target.json', 'patient target restored');
$target->remove;
$t->post_ok("/api/jobs/$patient->{id}/setup" => $auth => json => {})->status_is(422)->json_like('/error/message', qr/target\.json/);
$refs[0]->append_raw(' ');
$t->post_ok($url => $auth => json => {})->status_is(422)->json_like('/error/message', qr/records\.json has changed/);
my $failed = run('cohort', $handles, $options, 'failed');
like($failed->{message}, qr/has changed/, 'detects changes between restoring and running');
$t->post_ok("/api/jobs/$failed->{id}/setup" => $auth => json => {})->status_is(422);
done_testing;
