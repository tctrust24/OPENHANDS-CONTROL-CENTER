# Version evidence: options for the owner (proposal, not a decision)

The QA binding verifies that the version declared by `.ohcc/report.json` equals the version
read from the build manifest at the tested commit. Which manifest counts is an owner
decision; until then the check stays fail-closed (a project without the chosen manifest
cannot reach VERIFIED).

## Option A - root `package.json` (current behaviour)

- The handler reads `package.json` at `testedCommit` and compares `version`.
- Pros: already implemented and tested; standard for Node/Deno projects; one canonical file.
- Cons: not every repository has one (OHCC itself does not); a monorepo needs a rule for
  which package is authoritative; JSON is mutable without review unless protected.
- Mitigations if chosen: document the requirement in the project onboarding; allow an
  explicit `"ohcc": {"version": "..."}` key to pin the authoritative version; reject a
  missing or non-string version (already the case).

## Option B - dedicated `.ohcc/version.json`

- New artifact `{"schema":"ohcc.version.v1","version":"7.0.0","build":"<sha>"}` committed
  next to `.ohcc/plan.json` and `.ohcc/report.json`.
- Pros: explicit, independent of language tooling, works for any repository, easy to bind
  to a commit, can carry the build identifier the report claims.
- Cons: a second source of truth that can drift from the real build unless generated; new
  schema to validate and review; not implemented yet.

## Option C - signed release tag or release asset

- The version is the tag/asset name of an immutable release object (for example
  `v7.0.0` tag pointing at the tested commit), verified through the GitHub API.
- Pros: strongest evidence, signed and immutable, no repository file to maintain.
- Cons: requires a release process and owner signing keys; heavier for pre-release QA;
  GitHub API calls per verification; not implemented yet.

## Recommendation

Keep Option A as the interim rule (implemented, fail-closed) and adopt Option B for
projects without a root `package.json`, so no project is blocked by tooling choice. Option C
can be layered later for releases without changing the binding contract (the manifest
reader becomes one more evidence source). Nothing is imposed globally: the owner picks one
option, and the handler gains a single configuration point.

## What is NOT decided here

- No new default is applied to other projects.
- No production schema or handler behaviour changes beyond the already-tested
  `package.json` check.
- The choice, and any migration of existing projects, belongs to the owner.
