import { callLlm } from './provider.js';

export interface ModerationResult {
  allowed: boolean;
  reason: string | null;
  method: 'rules' | 'llm' | 'hybrid';
}

/**
 * Fast EN + Hinglish abuse/threat/harassment filter with leetspeak normalization.
 * Blocked messages return HTTP 422 from POST /api/matches/:id/chat.
 */
const ABUSIVE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(fuck|fucker|fucking|fuk|fck|motherfucker|shit|bullshit|bitch|asshole|bastard|dickhead|cunt|whore|slut|retard)\b/i, reason: 'Profanity or abusive language detected' },
  { pattern: /\b(idiot|moron|stupid fool|shut up loser|trash player|kill yourself|kys|die you|i will kill|beat you up|rape)\b/i, reason: 'Harassment or threat detected' },
  { pattern: /\b(madarchod|behenchod|bhenchod|chutiya|bhosdike|harami|kamina|randi|gandu|laude|mc\s*bc|bc\s*mc)\b/i, reason: 'Abusive Hinglish slur detected' },
  { pattern: /\b(nigger|faggot|terrorist scum|go back to your country)\b/i, reason: 'Hate speech or slur detected' },
  { pattern: /(https?:\/\/[^\s]*(free[- ]?money|crypto[- ]?airdrop|bit\.ly|tinyurl))/i, reason: 'Suspicious spam link blocked' },
];

function normalizeForFilter(input: string): string {
  return input
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's')
    .replace(/[\*\._\-]+/g, '')
    .replace(/(.)\1{2,}/g, '$1$1')
    .trim();
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  const raw = text.trim();
  const normalized = normalizeForFilter(raw);

  // Layer 1: Deterministic zero-latency EN + Hinglish filter
  for (const rule of ABUSIVE_PATTERNS) {
    if (rule.pattern.test(raw) || rule.pattern.test(normalized)) {
      return { allowed: false, reason: rule.reason, method: 'rules' };
    }
  }

  // Layer 2: Optional LLM moderation for subtle harassment/hate speech
  const llmDecision = await callLlm({
    purpose: 'moderation',
    system:
      'You are a strict live sports chat moderator. Reply ONLY with "ALLOW" or "BLOCK: <short reason>". Block profanity, slurs, harassment, threats, hate speech, doxxing, or spam. Normal cricket banter (e.g. "what a shot!", "terrible ball", "come on India!") must be ALLOWED.',
    user: `Message: "${raw}"`,
    maxTokens: 24,
    temperature: 0,
    timeoutMs: 2500,
  });

  if (llmDecision) {
    if (llmDecision.toUpperCase().startsWith('BLOCK')) {
      const reason = llmDecision.replace(/^BLOCK:?\s*/i, '').trim() || 'Flagged by AI moderator';
      return { allowed: false, reason, method: 'hybrid' };
    }
    return { allowed: true, reason: null, method: 'hybrid' };
  }

  return { allowed: true, reason: null, method: 'rules' };
}
