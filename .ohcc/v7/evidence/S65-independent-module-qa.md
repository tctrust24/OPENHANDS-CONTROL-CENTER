# S65 independent module QA

Tested published GitHub commit: `eef37e16825e22fd1ec3781c96f19a6b55f6d7f8` (ohcc-v7-development). All six files retrieved by exact commit ref, Git blob SHA-1 recomputed and matched. Tests executed locally with Node v24.24.0, no live external calls or paid resources. Three suites passed; 19 unique criterion IDs covered by module assertions, not full product acceptance. Latest OpenHands local HEAD is unavailable in GitHub; no new final PASS is assigned, no owner attestation or production action. Live adapter did not run.

## Verified source blobs

- `.ohcc/v7/tests/controller-criteria.test.mjs`: `c9eb86c5e8b3ec803e210ce69650df9911590577`
- `.ohcc/v7/tests/ai-adapter.test.mjs`: `4c7d312c7914543a7a4164f0f0b1c4ecc6c731ae`
- `.ohcc/v7/tests/teams-criteria.test.mjs`: `f56bbe01e221b2ecba9b7d3bdc64ebe001585ed1`
- `supabase/functions/openhands-control-center/v7/teams.mjs`: `0cd3fb6a326314eb98460c3c7436f6f1fc4566a7`
- `supabase/functions/openhands-control-center/v7/controller.mjs`: `d24d33d016873332ec382aefc690c07b2142c649`
- `supabase/functions/openhands-control-center/v7/ai-adapter.mjs`: `9ae62cea48055e70c028ccb20fc1858f2a52781c`

## Actual local output

```text
dccaa7044c2faf94d56ee379c3f22830d3257287198bd2056817b249c50196c1  .ohcc/v7/tests/ai-adapter.test.mjs
cb566c2ac6869561c9ea1988bf91edc27803d990ef7f3e4abeb9078ed5d3eb53  .ohcc/v7/tests/controller-criteria.test.mjs
3ae07e451e758683d50ee0df8f1955cadf474a4db1090cdf79c8b3e0bca49444  .ohcc/v7/tests/teams-criteria.test.mjs
003f01fce67cf2717c57d032e95ab87f01b185b45eee97672979e97b283b4a0b  supabase/functions/openhands-control-center/v7/ai-adapter.mjs
69ae3eb40610851465007779281f95597a73a04f8ea313863f27a3fb2d7e6318  supabase/functions/openhands-control-center/v7/controller.mjs
38aafeef27685c8a49728c09e7c57889c58045ad93b02d5fc4fcb2ce42c9db31  supabase/functions/openhands-control-center/v7/teams.mjs
=== .ohcc/v7/tests/ai-adapter.test.mjs ===
PASS I04 the offline analyser needs no key, no network and is deterministic
PASS I05 an answer is analysed for contradictions, unsupported claims and blockers
PASS I06 a claim with a real log is accepted and an empty claim is not
PASS I10 the product works with no external AI at all
PASS L06 a missing key, a missing model and a paid configuration are refused
PASS L07 no paid fallback exists: the key stays in a header and a refused adapter never calls out
{"live":"NOT_RUN","reason":"no external endpoint configured; offline analyser is the product default"}
{"criteria":6,"ids":["I04","I05","I06","I10","L06","L07"],"checks":["I04","I05","I06","I10","L06","L07"]}
=== .ohcc/v7/tests/controller-criteria.test.mjs ===
PASS I01 a finished phase advances to the next one without waiting an hour
PASS I02 the team is chosen from the criterion block, not from a person
PASS I03 an instruction can be addressed to a single criterion
PASS I06 contradicting claims for one commit are detected deterministically
PASS I07 manual and AUTO modes are distinct and AUTO needs the owner plan
PASS I08 LOCKS and STOP-GATE stop every production action
PASS I09 a RUNNING environment is never duplicated and a confirmed check is not repeated
PASS I10 the controller runs without any external AI
PASS I04 a free-AI step is refused until the quota is confirmed
{"criteria":9,"ids":["I01","I02","I03","I06","I07","I08","I09","I10","I04"]}
=== .ohcc/v7/tests/teams-criteria.test.mjs ===
PASS C01 four complex teams exist, each with a role, outputs and owned criteria
PASS C02 38 engineering directions are present, unique and owned
PASS C03 the GitHub standard accepts a good change and refuses a bad one
PASS C04 control logic exists before design and does not depend on it
PASS C08 each stage and each criterion carries its own task and team
PASS C09 specialised criteria are routed to specialised teams, never to one generic owner
PASS C10 the admission gate admits only a complete package and names every gap
{"criteria":7,"ids":["C01","C02","C03","C04","C08","C09","C10"]}

```
