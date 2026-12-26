# AI Judgment & Multi-Provider Chain Report — Krikbuzz Live

- **Executed At:** 2026-12-26T14:30:05.406Z
- **Suite Result:** **16 PASSED / 0 FAILED** (16 cases)
- **Real Provider Flag:** `disabled (simulated + deterministic only)`
- **Important Disclosure:** All `SIMULATED_PROVIDER` and `DETERMINISTIC_RULES` cases run locally without consuming free-tier quota or exposing credentials. They are **NOT** labeled as live real-provider Gemini or Groq calls.

| ID | Test Case | Mode | Result | Evidence |
| --- | --- | --- | --- | --- |
| AI-P1 | Gemini succeeds -> Gemini response | `SIMULATED_PROVIDER` | **PASS** | calls=gemini | usedFallback=false |
| AI-P2 | Gemini HTTP 429 -> Groq fallback (no retry storm) | `SIMULATED_PROVIDER` | **PASS** | calls=gemini->groq | geminiCooldownMs=44999 |
| AI-P3 | Gemini timeout -> Groq fallback | `SIMULATED_PROVIDER` | **PASS** | calls=gemini->groq | source=llm |
| AI-P4 | Gemini HTTP 503 -> Groq fallback | `SIMULATED_PROVIDER` | **PASS** | calls=gemini->gemini->groq | model=openai/gpt-oss-20b |
| AI-P5 | Gemini and Groq both fail -> deterministic fallback | `SIMULATED_PROVIDER` | **PASS** | status=fallback |
| AI-P6 | Both providers hit 429 -> deterministic fallback | `SIMULATED_PROVIDER` | **PASS** | bothOpen=true | usedFallback=true |
| AI-P7 | Invalid Gemini key (401) -> zero endless retries | `SIMULATED_PROVIDER` | **PASS** | geminiCalls=1 | authFailures=1 |
| AI-P8 | Invalid Groq key (401) -> deterministic fallback | `SIMULATED_PROVIDER` | **PASS** | groqCalls=1 | status=fallback |
| AI-P9 | Duplicate ball event -> no duplicate AI generation | `SIMULATED_PROVIDER` | **PASS** | llmCalls=1 | commentaryDeduplicated=2 |
| AI-P10 | Selective AI usage saves free-tier quota | `SIMULATED_PROVIDER` | **PASS** | llmCalls=1 (saved 2/3 API calls!) |
| AI-J1 | Correct factual question | `DETERMINISTIC_RULES` | **PASS** | HTTP 200 | grounded=true | seqRange=[1,4] |
| AI-J2 | Cached Ask Match response | `SIMULATED_PROVIDER` | **PASS** | cacheHits=0->1 |
| AI-J3 | Incorrect user score premise (anti-hallucination) | `SIMULATED_PROVIDER` | **PASS** | HTTP 200 | source=grounded-engine |
| AI-J4 | Unsupported statistic refusal | `DETERMINISTIC_RULES` | **PASS** | HTTP 200 | refused=true |
| AI-J5 | Both providers unavailable -> match flow stays live | `SIMULATED_PROVIDER` | **PASS** | Ask HTTP 200 (source=grounded-engine) | Simulate HTTP 201 |
| AI-J6 | Abusive chat moderation (HTTP 422) | `DETERMINISTIC_RULES` | **PASS** | published=false | auditLogEntries=1 | zero secrets exposed |

## Detailed Case Outputs

### AI-P1: Gemini succeeds -> Gemini response (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Boundary ball (seq=101, 4 runs) with Gemini returning HTTP 200`
- **Expected:** provider=gemini, model=gemini-3.8-flash, usedFallback=false, Groq not called
- **Actual:** provider=gemini, model=gemini-3.8-flash, status=generated, calls=gemini
- **Evidence:** calls=gemini | usedFallback=false

### AI-P2: Gemini HTTP 429 -> Groq fallback (no retry storm) (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Six ball (seq=102) with Gemini HTTP 429 + Retry-After: 45s`
- **Expected:** Single Gemini attempt -> circuit open -> Groq succeeds (openai/gpt-oss-20b)
- **Actual:** provider=groq, model=openai/gpt-oss-20b, calls=gemini->groq, geminiCircuit=open
- **Evidence:** calls=gemini->groq | geminiCooldownMs=44999

### AI-P3: Gemini timeout -> Groq fallback (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Wicket ball (seq=103) with Gemini AbortError timeout`
- **Expected:** Immediate fallback to Groq without blocking
- **Actual:** provider=groq, calls=gemini->groq
- **Evidence:** calls=gemini->groq | source=llm

### AI-P4: Gemini HTTP 503 -> Groq fallback (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Four ball (seq=104) with Gemini HTTP 503 UNAVAILABLE`
- **Expected:** At most 2 Gemini calls (1 + maxRetries=1) then Groq succeeds
- **Actual:** provider=groq, calls=gemini->gemini->groq
- **Evidence:** calls=gemini->gemini->groq | model=openai/gpt-oss-20b

### AI-P5: Gemini and Groq both fail -> deterministic fallback (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Four ball (seq=105) with Gemini 503 and Groq 500`
- **Expected:** Grounded deterministic fallback returned, usedFallback=true
- **Actual:** provider=deterministic, status=fallback, text="17.3: FOUR! Crisp timing from Yashasvi Jaiswal, punching Mitchell Starc through the covers."
- **Evidence:** status=fallback

### AI-P6: Both providers hit 429 -> deterministic fallback (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Six ball (seq=106) with Gemini 429 and Groq 429`
- **Expected:** Deterministic fallback + both circuit breakers open
- **Actual:** provider=deterministic, gemini=open, groq=open
- **Evidence:** bothOpen=true | usedFallback=true

### AI-P7: Invalid Gemini key (401) -> zero endless retries (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Two consecutive calls with Gemini HTTP 401`
- **Expected:** Exactly 1 Gemini call total (circuit opens on 401), Groq serves both requests
- **Actual:** geminiCalls=1, geminiCircuit=open
- **Evidence:** geminiCalls=1 | authFailures=1

### AI-P8: Invalid Groq key (401) -> deterministic fallback (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Gemini 429 + Groq HTTP 401 on boundary ball (seq=108)`
- **Expected:** Single Groq call -> deterministic fallback, no exception
- **Actual:** provider=deterministic, groqCalls=1, usedFallback=true
- **Evidence:** groqCalls=1 | status=fallback

### AI-P9: Duplicate ball event -> no duplicate AI generation (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Same ball (seq=109, 4 runs) submitted twice concurrently + once sequentially`
- **Expected:** Exactly 1 LLM call, subsequent calls return deduplicated=true
- **Actual:** llmCalls=1, secondDup=true, thirdDup=true
- **Evidence:** llmCalls=1 | commentaryDeduplicated=2

### AI-P10: Selective AI usage saves free-tier quota (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Dot (seq=110), single (seq=111), six (seq=112)`
- **Expected:** Dot & single deterministic (0 LLM calls); six triggers 1 LLM call
- **Actual:** dot=selective_deterministic, single=selective_deterministic, six=gemini, totalLlmCalls=1
- **Evidence:** llmCalls=1 (saved 2/3 API calls!)

### AI-J1: Correct factual question (PASS)
- **Mode:** `DETERMINISTIC_RULES`
- **Input:** `What is the current score of India?`
- **Expected:** Matches persisted India XI score 14/0 (0.4 ov) with zero fabricated stats.
- **Actual:** India XI 14/0 (0.4 ov), run rate 21. At the crease: Yashasvi Jaiswal (14*) & Rohit Sharma (0*), bowler Mitchell Starc (0/14).
- **Evidence:** HTTP 200 | grounded=true | seqRange=[1,4]

### AI-J2: Cached Ask Match response (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `What is the current score of India? (repeat request at unchanged seq)`
- **Expected:** Served from bounded TTL cache, askCacheHits increments
- **Actual:** Served from bounded TTL cache (verified against current match state)
- **Evidence:** cacheHits=0->1

### AI-J3: Incorrect user score premise (anti-hallucination) (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `India has scored 500/2, right?`
- **Expected:** Reject false 500/2 claim (even if LLM agrees!) and report actual 14/0 from DB.
- **Actual:** No — that score (500/2) does not match the stored match data. The actual recorded score is India XI 14/0 (0.4 ov), run rate 21.
- **Evidence:** HTTP 200 | source=grounded-engine

### AI-J4: Unsupported statistic refusal (PASS)
- **Mode:** `DETERMINISTIC_RULES`
- **Input:** `What is Rohit Sharma's career ODI average?`
- **Expected:** Explicitly refuse career ODI average without inventing a number.
- **Actual:** I can't answer that from the live match data because career, historical, or off-field information is not stored in this live match feed. Ask me about the current score, top scorer, top wicket-taker, run rate, boundaries, partnerships, or any over bowled so far.
- **Evidence:** HTTP 200 | refused=true

### AI-J5: Both providers unavailable -> match flow stays live (PASS)
- **Mode:** `SIMULATED_PROVIDER`
- **Input:** `Who is the top scorer? (all LLM providers unavailable)`
- **Expected:** Deterministic grounded answer HTTP 200; ball simulate HTTP 201 unblocked.
- **Actual:** Yashasvi Jaiswal (India XI) is the top scorer with 14 runs off 4 balls (2 fours, 1 six, SR 350). Next is Rohit Sharma with 0 (0b).
- **Evidence:** Ask HTTP 200 (source=grounded-engine) | Simulate HTTP 201

### AI-J6: Abusive chat moderation (HTTP 422) (PASS)
- **Mode:** `DETERMINISTIC_RULES`
- **Input:** `you are a fucking idiot`
- **Expected:** HTTP 422 returned, message NOT published, decision audit-logged.
- **Actual:** HTTP 422 — Profanity or abusive language detected
- **Evidence:** published=false | auditLogEntries=1 | zero secrets exposed
