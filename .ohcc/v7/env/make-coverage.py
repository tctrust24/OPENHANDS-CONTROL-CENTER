"""Map every matrix step to the criteria it exercises and report which criteria have no
server-level step. Criterion ids appear in step descriptions (for example "G04/G06", "C06/C07").
"""
import glob
import json
import re

stamped = sorted(glob.glob('.ohcc/v7/evidence/env-qa-2026*T*Z.json'))
matrix_path = stamped[-1] if stamped else sorted(glob.glob('.ohcc/v7/evidence/env-qa-*.json'))[-1]
matrix = json.load(open(matrix_path))
acc = json.load(open('.ohcc/v7/acceptance.json'))['criteria']
ids = {c['id'] for c in acc}
pattern = re.compile(r'\b([A-L]\d{2})\b')

steps_for = {cid: [] for cid in ids}
for step in matrix['steps']:
    text = (step.get('description') or '') + ' ' + (step.get('command') or '')
    for cid in set(pattern.findall(text)) & ids:
        steps_for[cid].append({'step': step['id'], 'state': step.get('state', 'PASS'),
                               'assertions': step.get('assertions', 0)})

status = {c['id']: c['status'] for c in acc}
rows = []
for cid in sorted(ids):
    steps = steps_for[cid]
    proven = [s for s in steps if s['state'] == 'PASS']
    if status[cid] == 'PASS':
        bucket = 'OWNER_PASS'
    elif proven:
        bucket = 'SERVER_STEP'
    else:
        bucket = 'NO_SERVER_STEP'
    rows.append({'id': cid, 'acceptance': status[cid], 'bucket': bucket, 'steps': steps,
                 'assertions': sum(s['assertions'] for s in proven)})

summary = {}
for r in rows:
    summary[r['bucket']] = summary.get(r['bucket'], 0) + 1

out = {'schema': 'ohcc.cc7.coverage.v1', 'matrix': matrix_path, 'commit': matrix.get('commit'),
       'steps': len(matrix['steps']), 'assertions': matrix.get('total_assertions'),
       'summary': summary, 'criteria': rows}
open('.ohcc/v7/evidence/CC7-COVERAGE.json', 'w').write(json.dumps(out, ensure_ascii=False, indent=2) + '\n')

lines = ['# Критерии, явно названные в шагах матрицы', '',
         'Полное соответствие критерий→команда лежит в `OPEN-97.json`; этот файл только',
         'показывает шаги, где идентификатор критерия назван в описании.', '',
         'Матрица: `%s` (commit %s, шагов %d, assertions %s)' % (matrix_path, matrix.get('commit'), len(matrix['steps']), matrix.get('total_assertions')), '',
         'Итог: ' + ', '.join('%s=%d' % kv for kv in sorted(summary.items())), '']
for r in rows:
    if r['bucket'] == 'NO_SERVER_STEP':
        lines.append('- **%s** — нет серверного шага (acceptance %s)' % (r['id'], r['acceptance']))
open('.ohcc/v7/evidence/CC7-COVERAGE.md', 'w').write('\n'.join(lines) + '\n')
print(json.dumps({'matrix': matrix_path, 'summary': summary}, ensure_ascii=False))
print('no server step:', [r['id'] for r in rows if r['bucket'] == 'NO_SERVER_STEP'])
