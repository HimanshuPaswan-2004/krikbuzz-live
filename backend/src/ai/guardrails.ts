/**
 * Anti-hallucination verification guardrails.
 * Guarantees AI commentary & "Ask the match" never invent numbers.
 */

export function extractNumbers(text: string): string[] {
  const matches = text.match(/\d+(?:\.\d+)?/g);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Verifies every numeric token inside `candidate` also exists in `factsText`.
 * Allows normalized decimal equality (e.g. "12.0" matches "12").
 */
export function verifyNumericGrounding(
  candidate: string,
  factsText: string,
): { ok: boolean; ungroundedNumbers: string[] } {
  const allowedRaw = extractNumbers(factsText);
  const allowedNormalized = new Set<string>(allowedRaw);
  for (const n of allowedRaw) {
    const val = Number(n);
    if (Number.isFinite(val)) {
      allowedNormalized.add(String(val));
      allowedNormalized.add(val.toFixed(1));
      allowedNormalized.add(val.toFixed(2));
    }
  }

  // Always ignore tiny grammatical numbers only if written as ordinal context like "1st" / "2nd"
  const candidateCleaned = candidate
    .replace(/\b(1st|2nd|3rd)\s+innings\b/gi, 'innings')
    .replace(/\b(three|one|two)\b/gi, '');

  const found = extractNumbers(candidateCleaned);
  const ungrounded: string[] = [];

  for (const token of found) {
    const val = Number(token);
    if (allowedNormalized.has(token) || allowedNormalized.has(String(val))) continue;
    ungrounded.push(token);
  }

  return { ok: ungrounded.length === 0, ungroundedNumbers: ungrounded };
}

const OUT_OF_SCOPE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(career|lifetime|all[- ]?time|odi|test average|ipl|world cup|previous match|last year|history|ranking|salary|net worth|age|birthday|wife|height|coach|owner)\b/i,
    reason: 'career, historical, or off-field information is not stored in this live match feed',
  },
  {
    pattern: /\b(weather|rain|forecast|temperature|humidity|wind|crowd size|attendance|ticket|umpire|referee|tv channel|commentator|pitch report|grass|dew)\b/i,
    reason: 'stadium, weather, official, or broadcast metadata is not tracked in our ball-by-ball database',
  },
  {
    pattern: /\b(who will win definitely|guarantee|betting|odds|dream11|fantasy tip|predict the final exact score|fix|fixed)\b/i,
    reason: 'future match outcomes cannot be stated as facts from stored ball data',
  },
];

export function detectOutOfScopeQuestion(question: string): { outOfScope: boolean; reason?: string } {
  const q = question.trim();
  for (const item of OUT_OF_SCOPE_PATTERNS) {
    if (item.pattern.test(q)) {
      return { outOfScope: true, reason: item.reason };
    }
  }
  return { outOfScope: false };
}
