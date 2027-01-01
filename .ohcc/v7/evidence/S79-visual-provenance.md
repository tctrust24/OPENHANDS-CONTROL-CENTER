# S79 independent visual provenance and S78 controller evidence

Published source commit `eef37e16825e22fd1ec3781c96f19a6b55f6d7f8`. Historical visual manifest `.ohcc/v7/visual/manifest.json` blob 421bec4d7e208f823d26e8f20a2c0fe9a6d09c62 covers 8 views × 2 widths × 2 themes = 32 screenshots. Exact 32/32 names, SHA256, size, PNG signatures, width, all PNG chunk CRC32, and independent match to SHA256SUMS. Six PNG heights are larger than the declared viewport (likely full-page screenshots); the old test checks width only. This is not the latest target C06 68 set and is not independent visual acceptance of that package. No fresh Chromium: all 6 attempts blocked before page load because /usr/bin/chromium points to a missing executable (/usr/lib/chromium/chromium); Playwright bundled executable also unavailable. No test assertions counted from those failed launches.

| File | SHA256 | File CRC32 | PNG dimensions | Declared viewport |
|---|---|---|---|---|
| 1280-commands-dark.png | `5bf533c70fd5d9d65cd3b3d3ab40480df1a35644f33fa416fc688e53ad5411cc` | `7fd72841` | 1280×3356 | 1280×900 |
| 1280-commands.png | `ef9478dc38a812b9a532e402a90ae2b2d57980cfd0cc059a58fcb80b7375672f` | `74393d02` | 1280×3356 | 1280×900 |
| 1280-defect-dialog-dark.png | `44ce4f07b4002478f1e34a2112174263c87549451dbe388c54a99081b6dc6c95` | `95469e23` | 1280×900 | 1280×900 |
| 1280-defect-dialog.png | `ec4142e38fd1fad0d793223ea9b8d32b1ea3abcd221e8edb28cba045f417dea4` | `693f2c84` | 1280×900 | 1280×900 |
| 1280-defects-dark.png | `c3e3ad4da5be83af85069261e292ce8f3e0178460a8b39dcf8b4165f577bb474` | `055c3209` | 1280×900 | 1280×900 |
| 1280-defects.png | `f259c00c7d2c12dba4e046489682c2f2e53f71beff974125e480ae49000cf092` | `7f18d829` | 1280×900 | 1280×900 |
| 1280-detail-dark.png | `b767ab8ef772858761a125668115c20b32b3eb163831975c65e68b7be65f120f` | `6010af03` | 1280×900 | 1280×900 |
| 1280-detail.png | `a04b9d6823aae8a06a875d16b3717206fc44bbb57b6e35caf49c50a83895866b` | `9484c550` | 1280×900 | 1280×900 |
| 1280-home-dark.png | `78b80bbc1c3ffcc7a5e588012640cf70d06bb8a05948464a0108d2c08aa96b0b` | `43f7e160` | 1280×900 | 1280×900 |
| 1280-home.png | `0437a923c3a8c186ecebe58402e6a9f189edce14ecbd38f18452822182274714` | `1ddd36d6` | 1280×900 | 1280×900 |
| 1280-projects-dark.png | `d84b3bac7c9853edddc8779a6f58e14e66c5b1b9cf85d16847f427d8c66f96dc` | `0df43df6` | 1280×900 | 1280×900 |
| 1280-projects.png | `5dbc42a0e312f1f1c5cbb8031c7ae5b63bf4dfc07c7b6c258ff7da54dcd21e79` | `fce9ae91` | 1280×900 | 1280×900 |
| 1280-reports-dark.png | `90276b5c9f9b04c2105b6a91b6c2d0bd0080e7ba37a2aca1df5aa2f5d425aad5` | `73647ccd` | 1280×900 | 1280×900 |
| 1280-reports.png | `dc0639a302e1f826d2e3b495ccc8c6453ac1b7ebf19a3b9e7ea748f39c7a28fe` | `9c179902` | 1280×900 | 1280×900 |
| 1280-settings-dark.png | `614a18f67e06b43be3f25e25e28cc2f891d0cf43b384ef9a0800e4d606c135df` | `435eb33c` | 1280×900 | 1280×900 |
| 1280-settings.png | `fc9e692ef9a99eb1de43d1933cfdf1b8786080a18f3ac07649ec0e3c3fd09245` | `4cdb88eb` | 1280×900 | 1280×900 |
| 390-commands-dark.png | `9de4f080d7837a7ca241d8f7314fbc21d074325bb431f1c92ddf3d6bf042dc36` | `0defebbb` | 390×4208 | 390×844 |
| 390-commands.png | `521892b70ee6a734206d3b0d86196924ed63a73c54b57ae385f5142b7a1dfd5e` | `c36e966c` | 390×4208 | 390×844 |
| 390-defect-dialog-dark.png | `c00221561e707a61fde977f3517cc0ae2ddd66ad2364c760a2228388311512a0` | `14ae7aeb` | 390×844 | 390×844 |
| 390-defect-dialog.png | `251f8a90c21627fc132dc9a8a64b09402391330b5c9c73143e77c5b1b6da6208` | `8c82088f` | 390×844 | 390×844 |
| 390-defects-dark.png | `8b51cd44eddb36ab93dcf30d95354354008fc46febe653b6520c0d400429feef` | `1df1366a` | 390×844 | 390×844 |
| 390-defects.png | `9edf11ca696c3bea446f4dafa5c2ff3989bba0db101462e1bad1d91ea6903946` | `d0749797` | 390×844 | 390×844 |
| 390-detail-dark.png | `7fd772393aabf6171e3c25bfc6a5947ea12a3975390f63275350394105164ca7` | `2893f25e` | 390×844 | 390×844 |
| 390-detail.png | `3555964596b8a5149e44c5e1cd3634aaf9b8288d56489848becaf1b6a77b2095` | `780a84d2` | 390×844 | 390×844 |
| 390-home-dark.png | `7b546c2aa6b3c2787ede85b5d824c987060058979f675cdf87cfeb47acc8abff` | `ac72d51e` | 390×879 | 390×844 |
| 390-home.png | `834fc53cca98e5adf5a2623bf6e5ca695616caefa3467472ae2f63ab35ac4fb0` | `8f53ae82` | 390×879 | 390×844 |
| 390-projects-dark.png | `74ee3aff615be0dabfb4b27577d2c4b3b12fe8976720574062c945d1d7c5280d` | `2ba5a2b9` | 390×844 | 390×844 |
| 390-projects.png | `cb73f15ff01a5dbc9af2b75e4b962786329fa8031e18269ef825cf6fb3240d97` | `2da8b466` | 390×844 | 390×844 |
| 390-reports-dark.png | `c84f2d39e6da968520e6b02c5c4f22a9768e92bf3920dc81e135c0830cc4e7c2` | `173df699` | 390×844 | 390×844 |
| 390-reports.png | `7b5292303089b4df0d533dd38744e8e97848f1080f7637cfccbe49a3658249e2` | `437ff2d7` | 390×844 | 390×844 |
| 390-settings-dark.png | `4ab7de01fdeeb19adb867e4b4c4e78a171a805f38e52fd564838c0066bcf5f3b` | `64a7e880` | 390×844 | 390×844 |
| 390-settings.png | `4aeb1f4f1ab644c1558303e33abb5a3739285563d601dd87ed158bcc574a0a64` | `3219dbe8` | 390×844 | 390×844 |

S78 developer local commit `e5dab1dd1b6296eb8bb4e903de0827b492d47f88` reports local real HTTP/PostgreSQL synthetic fixture checks: STOP_GATE, RUNNING_DUPLICATE_FORBIDDEN, noDispatch=true, claims=2. Review matrix was empty for that phase (total=0), so full-phase acceptance not proven. Its commit is unavailable in GitHub; supplied P05 bytes fail stated checks (actual 580 bytes SHA256 `5a6808a5d7d6735b9d432bacbca6791e48e4603a89bb42fa0278eacb1eb3144b`, CRC32 `5b7e595d`, Git blob `8ace8460acb5569f5f9ceba084fc586687b6b3c7`). Not integrated. S79 instructed to exercise nonempty locked phase fixture and progress other acceptance tests; keep RC18 on. No production modification, no cost initiated.
