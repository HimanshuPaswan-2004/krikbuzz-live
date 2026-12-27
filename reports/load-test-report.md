# Load Test Report — Krikbuzz Live

- **Environment:** `PUBLIC_REMOTE`
- **Target:** `wss://43.204.231.44.nip.io/ws?matchId=demo`
- **Health Check:** HTTP 200 (ok)
- **Timestamp:** 2026-12-27T08:51:10.802Z → 2026-12-27T08:51:26.563Z
- **Config:** `50` clients · `15s` · mode `churn` · reconnect churn `20%`

## Summary Metrics

| Metric | Value |
| --- | --- |
| Connection success rate | **100%** (50/50) |
| Unexpected disconnects | 0 |
| Reconnection success rate | **100%** (10/10) |
| Total balls received | 250 |
| Event sequence gaps | **0** |
| Duplicate event count | **0** |
| Errors / Error rate | 0 (0%) |
| Server fan-out duration | N/A (pass ADMIN_TOKEN env var) |

## Latency Measurements (`p50 / p95 / p99`)

| Measurement | Result |
| --- | --- |
| Connection establishment | 209.58 / 221.15 / 229.65 ms (max 229.65 ms, n=50) |
| WS Ping/Pong RTT (`performance.now()`) | 19.83 / 21.59 / 22.92 ms (max 22.92 ms, n=60) |
| Ball fan-out delivery spread | 7.95 / 15.38 / 16.64 ms (max 17.22 ms, n=235) |
| Same-host clock delta | Omitted (cross-machine target) |

## Methodology Notes

- performance.now() monotonic high-resolution clock
- Clock delta omitted for cross-machine target; rely on Ping/Pong RTT and fan-out spread.
- Not queried (set ADMIN_TOKEN env var to include)
