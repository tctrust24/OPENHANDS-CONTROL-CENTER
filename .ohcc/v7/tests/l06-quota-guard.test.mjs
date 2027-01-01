import assert from 'node:assert/strict';
import {quotaDecision, assertFreeQuota} from '../env/quota-guard.mjs';
const cases = [
  [{confirmed:true, paid:false}, true, 'FREE_QUOTA_CONFIRMED'],
  [{confirmed:true, paid:true}, false, 'QUOTA_NOT_FREE'],
  [{confirmed:false, paid:false}, false, 'QUOTA_NOT_CONFIRMED'],
  [{confirmed:'true', paid:false}, false, 'QUOTA_NOT_CONFIRMED'],
  [{confirmed:true, paid:'false'}, false, 'QUOTA_NOT_FREE'],
  [{confirmed:1, paid:0}, false, 'QUOTA_NOT_CONFIRMED'],
  [{paid:false}, false, 'QUOTA_NOT_CONFIRMED'],
  [{confirmed:true}, false, 'QUOTA_NOT_FREE'],
  [{}, false, 'QUOTA_NOT_CONFIRMED'],
  [null, false, 'QUOTA_MISSING'],
  [undefined, false, 'QUOTA_MISSING'],
];
let passed = 0, failed = [];
for (const [input, allowed, reason] of cases) {
  const d = quotaDecision(input);
  if (d.allowed === allowed && d.reason === reason) passed += 1;
  else failed.push({input, got:d});
}
try { assertFreeQuota({confirmed:true, paid:false}); } catch { failed.push({input:'assert-free', got:'threw'}); }
try { assertFreeQuota({confirmed:true, paid:true}); failed.push({input:'assert-paid', got:'did not throw'}); } catch (e) { passed += 1; }
console.log(JSON.stringify({asserted: cases.length + 1, passed, failed}));
if (failed.length) process.exit(1);
