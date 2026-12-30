"""Build the CC7 queue: all 109 criteria with their current proof class and the next test to run.

Classes:
  OWNER_PASS            acceptance PASS; only regression is allowed
  SERVER_PROVEN         OPEN, proof already runs real HTTP/PostgREST/PostgreSQL or Chromium
  MODULE_ONLY           OPEN, proof is a module/unit run: needs a server-level test
  EXTERNAL_BLOCKED      OPEN, needs a credential, paid provider or an interactive human
"""
import json
import re

ROOT = '.'
acc = json.load(open(ROOT + '/.ohcc/v7/acceptance.json'))['criteria']
table = {r['id']: r for r in json.load(open(ROOT + '/.ohcc/v7/evidence/developer-verification.json'))['criteria']}

SERVER_MARKERS = ('cc7-defect-db', 'defects-server', 'answer-artifact-http', 'integration-real-rest',
                  'http-github-integration', 'builds-persistence', 'renders-browser', 'catalog-browser',
                  'criteria-kinds', 'cc7-gap-criteria', 'cc7-ui-evidence', 'qa-runner.sh')
EXTERNAL = {
    'A02': 'production Supabase project sync: needs owner write access, no paid change allowed',
    'H04': 'native voice messages: needs the paid STT provider or the owner quota',
    'I02': 'real GitHub write: no write credential in the sandbox',
}

rows = []
for c in acc:
    cid = c['id']
    row = table.get(cid, {})
    verdict = row.get('verdict')
    cmds = row.get('commands') or []
    if c['status'] == 'PASS' or verdict == 'ACCEPTED_BY_OWNER':
        klass, action = 'OWNER_PASS', 'regression only; never re-close'
    elif cid in EXTERNAL:
        klass, action = 'EXTERNAL_BLOCKED', EXTERNAL[cid]
    elif any(m in ' '.join(cmds) for m in SERVER_MARKERS):
        klass, action = 'SERVER_PROVEN', 'keep in the matrix; independent acceptance pending'
    else:
        klass, action = 'MODULE_ONLY', 'write a real HTTP/PostgREST/PostgreSQL test'
    rows.append({'id': cid, 'requirement': c['requirement'], 'acceptance': c['status'],
                 'verdict': verdict, 'class': klass, 'commands': cmds, 'next': action})

order = {'MODULE_ONLY': 0, 'EXTERNAL_BLOCKED': 1, 'SERVER_PROVEN': 2, 'OWNER_PASS': 3}
rows.sort(key=lambda r: (order[r['class']], r['id']))
summary = {}
for r in rows:
    summary[r['class']] = summary.get(r['class'], 0) + 1

out = {'schema': 'ohcc.cc7.queue.v1', 'total': len(rows), 'summary': summary, 'criteria': rows}
open(ROOT + '/.ohcc/v7/evidence/CC7-QUEUE-109.json', 'w').write(json.dumps(out, ensure_ascii=False, indent=2) + '\n')

lines = ['# Очередь CC7: 109 критериев', '', 'Итог по классам: ' + ', '.join('%s=%d' % kv for kv in sorted(summary.items())), '']
for r in rows:
    lines.append('- **%s** (%s, %s) %s — %s' % (r['id'], r['acceptance'], r['class'], r['requirement'], r['next']))
open(ROOT + '/.ohcc/v7/evidence/CC7-QUEUE-109.md', 'w').write('\n'.join(lines) + '\n')
print(json.dumps({'summary': summary, 'total': len(rows)}, ensure_ascii=False))
print('first module-only:', [r['id'] for r in rows if r['class'] == 'MODULE_ONLY'][:15])
