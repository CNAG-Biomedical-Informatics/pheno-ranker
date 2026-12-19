import React from 'react';
import {Redirect, useLocation} from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';

export default function CohortBenchmarksRedirect() {
  const {hash} = useLocation();
  const target = hash === '#reading-the-summary'
    ? '/cohort#read-the-results'
    : hash === '#omim-and-orpha'
      ? '/omim-database#reference-cohorts'
      : '/algorithm#step-5-compute-metrics';
  return <Redirect to={useBaseUrl(target)} />;
}
