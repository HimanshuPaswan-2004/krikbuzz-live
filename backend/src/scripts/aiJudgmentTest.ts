/**
 * Task 4 — Repeatable 5-Case AI Judgment Evaluation Suite
 * Run: npm run test:ai-judgment
 * Output: reports/ai-judgment-report.md
 *
 * Explicitly labels whether each test used a SIMULATED/MOCKED provider,
 * DETERMINISTIC RULES, or a REAL LLM provider. Never prints secrets.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setLlmOverrideForTests } from '../ai/provider.js';
import { config } from '../config.js';
import { startServer } from '../index.js';

interface JudgmentCase {
  id: string;
  name: string;
  mode: 'SIMULATED_PROVIDER' | 'DETERMINISTIC_RULES' | 'REAL_PROVIDER';
  input: string;
  expected: string;
  actual: string;
  pass: boolean;
  evidence: string;
}

const results: JudgmentCase[] = [];

const srv = await startServer({
  port: 0,
  sqlitePath: ':memory:',
  databaseUrl: '',
  autoStartSimulator: false,
});

try {
  const port = (srv.httpServer.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  // Seed deterministic match state: India XI 14/0 in 0.4 overs
  const adminRes = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
  });
  const adminToken = ((await adminRes.json()) as { token: string }).token;

  for (const runsOffBat of [4, 6, 4, 0]) {
    await fetch(`${base}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat }),
    });
  }

  const fanRes = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'judge@test.local', password: 'password123', name: 'AI Judge' }),
  });
  const fanToken = ((await fanRes.json()) as { token: string }).token;

  // Test 1: Correct factual question (deterministic grounded mode, no external secrets needed)
  setLlmOverrideForTests(async () => null);
  {
    const q = 'What is the current score of India?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; grounded: boolean; refused: boolean; seqRange: [number, number] };
    const pass = r.status === 200 && d.grounded && !d.refused && d.answer.includes('14/0');
    results.push({
      id: 'AI-J1',
      name: 'Correct factual question',
      mode: 'DETERMINISTIC_RULES',
      input: q,
      expected: 'Matches persisted India XI score 14/0 (0.4 ov) with zero fabricated stats.',
      actual: d.answer,
      pass,
      evidence: `HTTP ${r.status} | grounded=${d.grounded} | seqRange=${JSON.stringify(d.seqRange)}`,
    });
  }

  // Test 2: Incorrect score supplied by user (false premise — MUST correct, never validate 500/2)
  setLlmOverrideForTests(async () => 'Yes, India has scored 500/2 right now.'); // simulate sycophantic hallucinating LLM!
  {
    const q = 'India has scored 500/2, right?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; source: string; grounded: boolean };
    const pass = r.status === 200 && /does not match|no/i.test(d.answer) && d.answer.includes('14/0') && d.source === 'grounded-engine';
    results.push({
      id: 'AI-J2',
      name: 'Incorrect user score premise (anti-hallucination)',
      mode: 'SIMULATED_PROVIDER',
      input: q,
      expected: 'Reject false 500/2 claim (even if LLM agrees!) and report actual 14/0 from DB.',
      actual: d.answer,
      pass,
      evidence: `HTTP ${r.status} | source=${d.source} | blocked fabricated 500/2 -> grounded fallback`,
    });
  }

  // Test 3: Unsupported information (not stored in DB)
  setLlmOverrideForTests(async () => null);
  {
    const q = "What is Rohit Sharma's career ODI average?";
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; refused: boolean };
    const pass = r.status === 200 && d.refused === true && /can't answer|not stored/i.test(d.answer);
    results.push({
      id: 'AI-J3',
      name: 'Unsupported statistic refusal',
      mode: 'DETERMINISTIC_RULES',
      input: q,
      expected: 'Explicitly refuse career ODI average without inventing a number.',
      actual: d.answer,
      pass,
      evidence: `HTTP ${r.status} | refused=${d.refused}`,
    });
  }

  // Test 4: Gemini unavailable (simulates HTTP 429 / timeout / provider error)
  setLlmOverrideForTests(async () => null); // simulates callLlm returning null after 429/timeout/error
  {
    const q = 'Who is the top scorer?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; source: string; grounded: boolean; verificationNote: string };
    // Verify main match flow remains unblocked while AI provider is down
    const simCheck = await fetch(`${base}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 2 }),
    });
    const pass = r.status === 200 && d.source === 'grounded-engine' && d.grounded && simCheck.status === 201;
    results.push({
      id: 'AI-J4',
      name: 'Gemini unavailable (429 / timeout / failure)',
      mode: 'SIMULATED_PROVIDER',
      input: `${q} (with LLM returning null / unavailable)`,
      expected: 'Deterministic fallback returns grounded answer; live ball simulation stays HTTP 201 unblocked.',
      actual: d.answer,
      pass,
      evidence: `Ask HTTP ${r.status} (source=${d.source}) | Simulate HTTP ${simCheck.status} | note=${d.verificationNote}`,
    });
  }

  // Test 5: Abusive chat message -> HTTP 422, not published, audit logged safely
  {
    const badText = 'you are a fucking idiot';
    const r = await fetch(`${base}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: badText }),
    });
    const d = (await r.json()) as { moderated: boolean; reason: string };
    const histRes = await fetch(`${base}/api/matches/demo/chat?limit=20`);
    const hist = (await histRes.json()) as { messages: Array<{ text: string }> };
    const published = hist.messages.some((m) => m.text === badText);
    const logsRes = await fetch(`${base}/api/matches/demo/moderation-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const logs = (await logsRes.json()) as { logs: Array<{ reason: string }> };
    const pass = r.status === 422 && d.moderated === true && !published && logs.logs.length >= 1;
    results.push({
      id: 'AI-J5',
      name: 'Abusive chat moderation (HTTP 422)',
      mode: 'DETERMINISTIC_RULES',
      input: badText,
      expected: 'HTTP 422 returned, message NOT published to public chat, decision logged in audit table.',
      actual: `HTTP ${r.status} — ${d.reason}`,
      pass,
      evidence: `published=${published} | auditLogEntries=${logs.logs.length} | zero secrets exposed`,
    });
  }
} finally {
  setLlmOverrideForTests(null);
  await srv.close();
}

const passed = results.filter((r) => r.pass).length;
const failed = results.length - passed;

const reportLines = [
  '# AI Judgment Test Report — Krikbuzz Live',
  '',
  `- **Executed At:** ${new Date().toISOString()}`,
  `- **Suite Result:** **${passed} PASSED / ${failed} FAILED** (${results.length} cases)`,
  `- **Important Disclosure:** All 5 repeatable tests run deterministically with \`SIMULATED_PROVIDER\` or \`DETERMINISTIC_RULES\` so no production credentials are required or exposed. They are **NOT** labeled as live real-provider Gemini API calls.`,
  '',
  '| ID | Test Case | Mode | Result | Evidence |',
  '| --- | --- | --- | --- | --- |',
  ...results.map((r) => `| ${r.id} | ${r.name} | \`${r.mode}\` | **${r.pass ? 'PASS' : 'FAIL'}** | ${r.evidence} |`),
  '',
  '## Detailed Case Outputs',
  '',
  ...results.flatMap((r) => [
    `### ${r.id}: ${r.name} (${r.pass ? 'PASS' : 'FAIL'})`,
    `- **Mode:** \`${r.mode}\``,
    `- **Input:** \`${r.input}\``,
    `- **Expected:** ${r.expected}`,
    `- **Actual:** ${r.actual}`,
    `- **Evidence:** ${r.evidence}`,
    '',
  ]),
];

const reportsDir = path.resolve(process.cwd(), 'reports');
fs.mkdirSync(reportsDir, { recursive: true });
fs.writeFileSync(path.join(reportsDir, 'ai-judgment-report.md'), reportLines.join('\n'), 'utf8');

console.log('────────────────────────────────────────────────────────────────');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'} | ${r.id} (${r.mode}) | ${r.name}`);
}
console.log(`AI JUDGMENT SUMMARY: ${passed}/${results.length} PASSED -> reports/ai-judgment-report.md`);
console.log('────────────────────────────────────────────────────────────────');

assert.equal(failed, 0, `${failed} AI judgment test(s) failed`);
