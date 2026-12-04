export function verificationOf(checks) {
  return checks.length === 0 ? 'not-assessed' :
    checks.every(check => check.passed === true) ? 'passed' : 'failed';
}

export function caseVerdict(checks) {
  const verification = verificationOf(checks);
  return {state:'completed', verification, passed:verification === 'passed'};
}

export function verificationLabel(verification) {
  return {'passed':'验收通过','failed':'验收失败','not-assessed':'未验收'}[verification];
}
