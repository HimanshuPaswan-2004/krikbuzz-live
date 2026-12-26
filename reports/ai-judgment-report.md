# AI Judgment Test Report — Krikbuzz Live

- **Executed At:** 2026-12-26T13:34:53.458Z
- **Suite Result:** **5 PASSED / 0 FAILED** (5 cases)
- **Important Disclosure:** All 5 repeatable tests run deterministically with `SIMULATED_PROVIDER` or `DETERMINISTIC_RULES` so no production credentials are required or exposed. They are **NOT** labeled as live real-provider Gemini API calls.

| ID | Test Case | Mode | Result | Evidence |
| --- | --- | --- | --- | --- |
| AI-J1 | Correct factual question | `DETERMINISTIC_RULES` | **PASS** | HTTP 200 | grounded=true | seqRange=[1,4] |
| AI-J2 | Incorrect user score premise (anti-hallucination) | `SIMULATED_PROVIDER` | **PASS** | HTTP 200 | source=grounded-engine | blocked fabricated 500/2 -> grounded fallback |
| AI-J3 | Unsupported statistic refusal | `DETERMINISTIC_RULES` | **PASS** | HTTP 200 | refused=true |
| AI-J4 | Gemini unavailable (429 / timeout / failure) | `SIMULATED_PROVIDER` | **PASS** | Ask HTTP 200 (source=grounded-engine) | Simulate HTTP 201 | note=Computed directly from stored ball-by-ball records |
| AI-J5 | Abusive chat moderation (HTTP 422) | `DETERMINISTIC_RULES` | **PASS** | published=false | auditLogEntries=1 | zero secrets exposed |

## Detailed Case Outputs

### AI-J1: Correct factual question (PASS)
- **Mode:** `DETERMINISTIC_RULES`
- **Input:** `What is the current score of India?`
- **Expected:** Matches persisted India XI score 14/0 (0.4 ov) with zero fabricated stats.
- **Actual:** India XI 14/0 (0.4 ov), run rate 21. At the crease: Yashasvi Jaiswal (14*) & Rohit Sharma (0*), bowler Mitchell Starc (0/14).
- **Evidence:** HTTP 200 | grounded=true | seqRange=[1,4]

### AI-J2: Incorrect user score premise (anti-hallucination) (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `India has scored 500/2, right?`
- **Expected:** Reject false 500/2 claim (even if LLM agrees!) and report actual 14/0 from DB.
- **Actual:** No — that score (500/2) does not match the stored match data. The actual recorded score is India XI 14/0 (0.4 ov), run rate 21.
- **Evidence:** HTTP 200 | source=grounded-engine | blocked fabricated 500/2 -> grounded fallback

### AI-J3: Unsupported statistic refusal (PASS)
- **Mode:** `DETERMINISTIC_RULES`
- **Input:** `What is Rohit Sharma's career ODI average?`
- **Expected:** Explicitly refuse career ODI average without inventing a number.
- **Actual:** I can't answer that from the live match data because career, historical, or off-field information is not stored in this live match feed. Ask me about the current score, top scorer, top wicket-taker, run rate, boundaries, partnerships, or any over bowled so far.
- **Evidence:** HTTP 200 | refused=true

### AI-J4: Gemini unavailable (429 / timeout / failure) (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Who is the top scorer? (with LLM returning null / unavailable)`
- **Expected:** Deterministic fallback returns grounded answer; live ball simulation stays HTTP 201 unblocked.
- **Actual:** Yashasvi Jaiswal (India XI) is the top scorer with 14 runs off 4 balls (2 fours, 1 six, SR 350). Next is Rohit Sharma with 0 (0b).
- **Evidence:** Ask HTTP 200 (source=grounded-engine) | Simulate HTTP 201 | note=Computed directly from stored ball-by-ball records

### AI-J5: Abusive chat moderation (HTTP 422) (PASS)
- **Mode:** `DETERMINISTIC_RULES`
- **Input:** `you are a fucking idiot`
- **Expected:** HTTP 422 returned, message NOT published to public chat, decision logged in audit table.
- **Actual:** HTTP 422 — Profanity or abusive language detected
- **Evidence:** published=false | auditLogEntries=1 | zero secrets exposed
