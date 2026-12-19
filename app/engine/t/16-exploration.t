use strict;
use warnings;
use lib qw(lib app/engine/lib);
use Test::More;
use File::Temp qw(tempdir);
use Path::Tiny qw(path);
use JSON::XS qw(encode_json);
use Pheno::Ranker::Desktop::Exploration;
use Pheno::Ranker::Desktop::Jobs;
use Time::HiRes qw(time sleep);
use Cwd qw(abs_path);

my $tmp = tempdir(CLEANUP => 1);
my $dense = path($tmp, 'matrix.txt');
my $mtx = path($tmp, 'matrix.mtx');
my $id = "A:\x{e9}";
$dense->spew_utf8("\t001\t1\t$id\r\n001\t0\t0\t5\r\n1\t0\t0\t5\r\n$id\t5\t5\t0\r\n");
$mtx->spew_utf8("%%MatrixMarket matrix coordinate real symmetric\n% id 1 001\n% id 2 1\n% id 3 $id\n   3  3  2\n1 3 5\n2 3 5\n");
my $path = 'phenotypicFeatures.HP:1';
my %features = (
    glob_hash => {$path => '3', 'sex.a' => 1, 'sex.b' => 1, disabled => 0},
    ref_hash => {'001' => {$path => 1, 'sex.a' => 1, omitted => 1, disabled => 1}, '1' => {$path => 1, 'sex.b' => 1, disabled => 1}},
    labels => {$path => 'Exact label', 'phenotypicFeatures.HP:10' => 'Wrong'},
);
my %files;
for my $name (keys %features) {
    my $file = path($tmp, "export.$name.json");
    $file->spew_raw(encode_json($features{$name}));
    $files{$file->basename} = "$file";
}
sub inspect {
    my ($file, $metric, @ids) = @_;
    Pheno::Ranker::Desktop::Exploration::inspect({metric => $metric,
        files => {%files, $file->basename => "$file"}, ids => @ids ? \@ids : undef});
}
for my $file ($dense, $mtx) {
    my $pair = inspect($file, 'hamming', '001', '1');
    is($pair->{score}, 0, 'zero score is retained');
    is_deeply($pair->{neighbors}, [{id => '1', score => 0}, {id => $id, score => 5}], 'nearest by distance; ID strings are distinct');
    is_deeply($pair->{terms}, [
        {group => 'shared', label => 'Exact label', path => $path, weight => 3},
        {group => 'first', label => undef, path => 'sex.a', weight => 1},
        {group => 'second', label => undef, path => 'sex.b', weight => 1},
    ], 'exact key only; excludes zero weights and terms outside global vector');
    is_deeply(inspect($file, 'hamming', $id)->{neighbors}, [{id => '001', score => 5}, {id => '1', score => 5}], 'ties in file order');
    my $stats = inspect($file, 'hamming');
    is($stats->{pairs}, 3, 'unordered pairs only');
    is($stats->{mean}, 10 / 3, 'mean includes implicit zeros');
    is_deeply($stats->{bins}, [1,0,0,0,0,2], 'histogram includes zero and maximum');
    is_deeply($stats->{matrix}, [[0,0,5],[0,0,5],[5,5,0]], 'small matrix preserved');
    eval {inspect($file, 'hamming', 'unknown')};
    like($@, qr/not found/, 'unknown ID rejected');
}
$dense->spew_utf8("\t001\t1\t$id\n001\t1\t0.5\t1\n1\t0.5\t1\t0.5\n$id\t1\t0.5\t1\n");
is(inspect($dense,'jaccard','001')->{neighbors}[0]{id}, $id, 'similarity sorts descending');
is_deeply(inspect($dense,'jaccard')->{bins}, [0,0,0,0,0,2,0,0,0,1], 'similarity of one in final bin');
my $state = path($tmp,'state');
my $job_id = 'f7a28c33-7857-4304-bbda-8ec4148a0d19';
my $dir = $state->child($job_id);
$dir->mkpath;
$dir->child('status.json')->spew_raw(encode_json({id => $job_id, conversion => 'cohort', status => 'completed',
    created => time, directory => "$tmp", options => {'similarity-metric-cohort' => 'jaccard'},
    result => {artifacts => [{id => 'dense', filename => 'matrix.txt', bytes => -s $dense}]}}));
require Test::Mojo;
local $ENV{PHENO_RANKER_API_TOKEN} = 'p' x 32;
local $ENV{PHENO_RANKER_STATE_DIR} = "$state";
require './app/engine/main.pl';
my $t = Test::Mojo->new(main::app());
my $auth = {Authorization => 'Bearer ' . $ENV{PHENO_RANKER_API_TOKEN}};
my $url = "/api/jobs/$job_id/inspect";
$t->post_ok($url => json => {ids => ['001']})->status_is(401);
$t->post_ok($url => $auth => json => {path => "$dense"})->status_is(422);
$t->post_ok($url => $auth => json => {ids => ['001',$id]})->status_is(200)->json_is('/data/score',1)->json_is('/data/neighbors/0/id',$id);
$t->post_ok($url => $auth => json => {summary => 1})->status_is(200)->json_is('/data/pairs',3);
$dense->append_raw("bad\n");
$t->post_ok($url => $auth => json => {summary => 1})->status_is(422);
eval {inspect($dense,'jaccard')};
like($@, qr/inconsistent/, 'no statistics from a malformed matrix');

my $jobs = Pheno::Ranker::Desktop::Jobs->new(root => "$tmp/jobs", worker => abs_path('app/engine/worker.pl'));
END { $jobs->shutdown if $jobs }
sub finish {
    my ($job, $expected) = @_;
    my $end = time + 30;
    while ($jobs->status($job->{id})->{status} =~ /^(queued|running|cancelling)$/) {
        die 'worker timeout' if time > $end;
        $jobs->poll;
        sleep .03;
    }
    my $result = $jobs->status($job->{id});
    is($result->{status}, $expected || 'completed', "$result->{conversion} ends correctly") or diag $result->{message};
    return $result;
}
my @inputs;
for my $name (qw(left right)) {
    my $file = path($tmp, "$name.json");
    $file->spew_raw(encode_json([{code => '001', group => $name, nested => [{a => 'preserved'}]}, {code => '002', group => 'other'}]));
    push @inputs, $jobs->register_file("$file")->{id};
}
my $config = path($tmp,'example_config.yaml');
$config->spew_raw("format: JSON\nprimary_key: code\nallowed_terms: [code, group, nested]\nindexed_terms: [nested]\n");
my $job = finish($jobs->submit({conversion => 'cohort', options => {'append-prefixes' => ['a','b'], projection => 'none'},
    input => {files => {reference => \@inputs, config => [$jobs->register_file("$config")->{id}]}}}));
$config->spew_raw("changed\n");
sub extract {
    $jobs->submit({conversion => 'subcohort', input => {files => {}}, options => {'source-run' => $job->{id}, ids => [@_]}});
}
eval {extract('001')};
like($@, qr/from this matrix/, 'no unprefixed guessing');
eval {extract('a_001','a_001')};
like($@, qr/unique/, 'repeated selection rejected');
my $subset = finish(extract('b_001','a_001'));
is_deeply(JSON::XS::decode_json(path($subset->{directory},'subcohort.json')->slurp_raw), [
    {code => 'a_001', group => 'left', nested => [{a => 'preserved'}]},
    {code => 'b_001', group => 'right', nested => [{a => 'preserved'}]},
], 'selection uses full matching records and configured identifiers in source order');
is(path($subset->{directory},'subcohort_config.yaml')->slurp_raw, "format: JSON\nprimary_key: code\nallowed_terms: [code, group, nested]\nindexed_terms: [nested]\n", 'saved config travels with subset');
path($tmp,'left.json')->append_raw(" ");
like(finish(extract('a_001'),'failed')->{message}, qr/has changed/, 'changed input cannot silently produce a different subset');
done_testing;
