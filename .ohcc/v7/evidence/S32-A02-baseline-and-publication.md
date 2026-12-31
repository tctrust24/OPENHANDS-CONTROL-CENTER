# A02 — read-only baseline and the authorised publication workflow

A02 asks for the deployed function and the repository to be shown to be in step. It cannot be
closed from this sandbox: synchronising them needs the production service credential and a
deployment action, and both are inside the STOP-GATE. What can be done without a write is done
here, and the write is specified exactly so the owner can run it.

## 1. The production baseline, as read

| field | value | source |
| --- | --- | --- |
| project | `TELEGRAM-CONTROL-CENTER` | authorised read |
| project ref | `ebhvdcncwxymbonwonzh` | authorised read |
| function | `openhands-control-center` | authorised read |
| deployed version | `44` | authorised read |
| `index.ts` size | `114258` bytes | authorised read |
| `index.ts` sha256 | `a113103ae355e487d1cd8f409f24efdab6776ba90f16c70ec61c60cccccebfa5` | authorised read |
| migrations | 4 (old) | authorised read |
| tables | 9 `ohcc_*` tables | authorised read |

That tuple is the RC18 pin. It is a fact about production, not a claim about the repository.

## 2. The repository candidate, as measured here

```
$ stat -c%s supabase/functions/openhands-control-center/index.ts
163689
$ sha256sum supabase/functions/openhands-control-center/index.ts
8c17f5454f8a221696847bacf78ab9e8d616e1a7757c40e193c8ebbac8aaf3ef
$ git log -1 --format='%h %s' -- supabase/functions/openhands-control-center/index.ts
298cc9c Answer limit, report parts and G05 bytes aligned with the controller tests
```

So production carries RC18 (`114258` bytes, `a113103a…`) and the branch carries the later
development head (`163689` bytes, `8c17f545…`). They differ by design; nothing in this session
wrote to either.

## 3. Read-only comparison the owner can run any time

No write, no deploy, no key material leaves the machine. Pick one reader:

```bash
# A. Supabase CLI (owner's own token, read-only download of the deployed body)
supabase functions download openhands-control-center \
  --project-ref ebhvdcncwxymbonwonzh --out /tmp/prod-fn
stat -c%s /tmp/prod-fn/index.ts && sha256sum /tmp/prod-fn/index.ts

# B. Management API (read-only)
curl -sS -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/ebhvdcncwxymbonwonzh/functions/openhands-control-center/body" \
  -o /tmp/prod-fn/index.ts
stat -c%s /tmp/prod-fn/index.ts && sha256sum /tmp/prod-fn/index.ts

# C. Local pin check without any network
printf '%s  %s\n' a113103ae355e487d1cd8f409f24efdab6776ba90f16c70ec61c60cccccebfa5 \
  supabase/functions/openhands-control-center/index.ts | sha256sum -c -
```

The result is read as: `114258`/`a113103a…` = production still runs the RC18 pin;
anything else = production has moved and the pin in this document is stale.

## 4. Authorised publication workflow (owner only, not executed here)

Preconditions, all of them, in this order:

1. Independent acceptance `109/109` is recorded by the controller.
2. The STOP-GATE is lifted in writing by the owner.
3. A backup of the current production body exists outside this sandbox:
   `sha256 a113103a…` saved with its version number `44`.
4. Migrations `5+` (if any) are applied first to a staging project, never to production in the
   same step as the function.

Then, and only then, the publication itself:

```bash
# 1. freeze: record the current pin
supabase functions list --project-ref ebhvdcncwxymbonwonzh > /tmp/pre-deploy-functions.txt

# 2. stage: deploy the candidate to a staging project first and smoke it there
supabase functions deploy openhands-control-center --project-ref <staging-ref> --no-verify-jwt=false

# 3. production deploy, pinned to the accepted commit, with the same secrets set already in place
git -C /path/to/checkout checkout <accepted-commit>
supabase functions deploy openhands-control-center --project-ref ebhvdcncwxymbonwonzh

# 4. verify the pin moved to the intended sha
supabase functions download openhands-control-center --project-ref ebhvdcncwxymbonwonzh --out /tmp/post-fn
sha256sum /tmp/post-fn/index.ts   # must equal the accepted candidate sha256

# 5. smoke: webhook answers, menu answers, no 5xx
curl -sS -o /dev/null -w '%{http_code}\n' -X POST \
  "https://ebhvdcncwxymbonwonzh.supabase.co/functions/v1/openhands-control-center/webhook" \
  -H "X-Telegram-Bot-Api-Secret-Token: $TELEGRAM_WEBHOOK_SECRET" -d '{}'
```

Rollback, prepared before step 3 and used without thinking if step 4 or 5 fails:

```bash
# redeploy the saved RC18 body as a new version, then re-verify the pin
supabase functions deploy openhands-control-center --project-ref ebhvdcncwxymbonwonzh \
  --file /tmp/backup-rc18/index.ts
sha256sum /tmp/backup-rc18/index.ts   # must be a113103a…
```

Nothing above is run by this agent, and `main` is not touched by any step: the deploy takes the
body from a checked-out commit, it does not require a branch change.

## 5. Status

`A02` stays `BLOCKED`. The blocking part is exactly step 3 of section 4 (a production write with
the service credential). The comparison in section 3 is reproducible today and needs no
credential beyond the owner's own read token.
