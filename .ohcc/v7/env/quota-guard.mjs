// L06: the analyzer may run only on an explicitly confirmed free quota.
// Strict booleans: anything that is not literally true/false is refused.
export function quotaDecision(quota) {
  if (!quota || typeof quota !== 'object') return {allowed:false, reason:'QUOTA_MISSING'};
  if (quota.confirmed !== true) return {allowed:false, reason:'QUOTA_NOT_CONFIRMED'};
  if (quota.paid !== false) return {allowed:false, reason:'QUOTA_NOT_FREE'};
  return {allowed:true, reason:'FREE_QUOTA_CONFIRMED'};
}
export function assertFreeQuota(quota) {
  const d = quotaDecision(quota);
  if (!d.allowed) throw new Error('Квота анализатора не подтверждена: ' + d.reason);
  return d;
}
