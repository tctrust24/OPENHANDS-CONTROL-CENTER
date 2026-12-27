# OHCC 3.5 — stop alerts verification (2026-12-27)
- Backend production ACTIVE version 17 (server commit 21d1dbe913d283dbdf86b14a9d037f0f42e0dc2b).
- UI commit 9aa1ef68d0d6564ec3366b3aff3de1572e830cbf. Published Pages HTTP 200, notification UI present (pg_net request 1724).
- SQL migration + isolated cron job 3, every minute. Existing EDS job unchanged. Automatic run 11:13 UTC succeeded; HTTP request 1723 returned 200, scanned 26, detected 0, delivered 0.
- Real Telegram diagnostic on live observed PAUSED sandbox: request 1720 HTTP 200, delivered 1, Telegram message_id 2, journal SENT. Explicitly diagnostic, not real stop transition.
- Live baseline observed 26, 22 PAUSED, 25 execution UNKNOWN, 8 repository identities unavailable. Monitor labels unknown execution honestly; no inferred FINISHED.
- Transaction rolled back test: RUNNING -> FINISHED yields one notification, repeated FINISHED zero.
- Mock tests: 25 Mini App commands, 25 Telegram routes, write gates, timeout, notification authentication and dedup, delivery; no actual developer mutation.
- No native outgoing OpenHands Cloud webhook registration verified. This is a one-minute read-only polling fallback, not native webhook. May miss transitions between polls. No real stop/resume production E2E performed; EDS_AUTO and APPROVED_ONLY retained, no new environments or paid services enabled.
