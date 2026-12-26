# Load Test Report — Krikbuzz Live

- **Environment:** `LOCAL`
- **Target:** `ws://127.0.0.1:3000/ws?matchId=demo`
- **Health Check:** HTTP 200 (ok)
- **Timestamp:** 2026-12-26T13:35:18.982Z → 2026-12-26T13:35:33.719Z
- **Config:** `50` clients · `14s` · mode `churn` · reconnect churn `20%`

## Summary Metrics

| Metric | Value |
| --- | --- |
| Connection success rate | **100%** (50/50) |
| Unexpected disconnects | 0 |
| Reconnection success rate | **100%** (10/10) |
| Total balls received | 300 |
| Event sequence gaps | **0** |
| Duplicate event count | **0** |
| Errors / Error rate | 0 (0%) |
| Server fan-out duration | N/A (pass ADMIN_TOKEN env var) |

## Latency Measurements (`p50 / p95 / p99`)

| Measurement | Result |
| --- | --- |
| Connection establishment | 19.26 / 20.53 / 20.73 ms (max 20.73 ms, n=50) |
| WS Ping/Pong RTT (`performance.now()`) | 3.15 / 6.78 / 8.03 ms (max 8.03 ms, n=60) |
| Ball fan-out delivery spread | 1.45 / 3.12 / 3.41 ms (max 3.5 ms, n=290) |
| Same-host clock delta | 5 / 7 / 7 ms (max 7 ms, n=296) |

## Methodology Notes

- performance.now() monotonic high-resolution clock
- Clock delta is valid only because client & server share localhost clock.
- Not queried (set ADMIN_TOKEN env var to include)
