# Portable free bootstrap for the controller

No token, no secret, no paid service. Every artifact below is a public download pinned by
SHA256, or an apt package pinned to a snapshot.

## Pinned downloads, hashes measured in this sandbox

| item | version | source | sha256 |
| --- | --- | --- | --- |
| Deno | 2.9.10 | `https://github.com/denoland/deno/releases/download/v2.9.10/deno-x86_64-unknown-linux-gnu.zip` | `8ce63c0f2940d01c56d01c24669876398f2308ace98791f0648e882e09cb2b63` |
| PostgREST | 12.2.3 | `https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz` | `9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c` |

Extracted binaries, for cross-checking after unpacking:

| file | sha256 |
| --- | --- |
| `bin/postgrest` | `870a77f49508479bc87c5504b6b0c3715c7220926932d916b0d73952b297c617` |
| `bin/deno` | check with `bin/deno --version` -> `deno 2.9.10 (stable, release, x86_64-unknown-linux-gnu)` |

## apt packages, pinned to snapshot.debian.org

`chromium-sandbox=156.0.8078.129-1~deb13u1`, `postgresql-17=17.12-0+deb13u1`,
`postgresql-client-17=17.12-0+deb13u1`, `unzip=6.0-29+deb13u1`, `sqlite3=3.46.1-7+deb13u2`.
`bootstrap.sh` writes the snapshot URL into `/etc/apt/sources.list.d/` before installing.

## Node and Playwright

Node v24.22.3 comes from the base image. Playwright 1.66.1 and its Chromium build 1260 live in
`$PREFIX/nodeqa`; the browser is fetched from the public Playwright CDN. Nothing there needs a
login.

## Run order

```
bash .ohcc/v7/env/bootstrap.sh                    # idempotent, verifies each pin
bash .ohcc/v7/env/qa-runner.sh                    # 68 steps, disposable database
node .ohcc/v7/env/make-direct-matrix.mjs          # 82 criteria -> exact PASS lines
```

`bootstrap.sh` is idempotent: it re-checks versions and hashes and only installs what is
missing. It refuses to continue when a checksum differs. It never writes credentials; the
stamp file `$PREFIX/bootstrap-stamp.json` records versions and `failures: 0`.
