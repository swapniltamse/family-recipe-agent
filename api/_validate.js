// Request validation for api/messages.js. Underscore prefix: Vercel does not deploy this as a route.
// The browser sends a kitchen id and the conversation. The server builds the system prompt itself,
// so this endpoint cannot be used as a general-purpose model proxy.
import { FAMILY_DATA } from './_family-data.js';
import { buildSystemPrompt } from './_prompt.js';

export const LIMITS = {
  MAX_MESSAGES: 20,           // conversation turns per request
  MAX_BODY_CHARS: 16_000,     // all messages together, ~4k tokens
  MAX_MESSAGE_CHARS: 4_000,   // one user message
  MAX_ASSISTANT_CHARS: 4_000, // one earlier model answer (answers are capped near 400 words)
  MAX_TOKENS_CAP: 1024,       // server-side output ceiling
};

export function findKitchen(id, data = FAMILY_DATA) {
  if (typeof id !== 'string') return null;
  return data.members.find(m => m.skill_id === id) || null;
}

// Returns { body } ready for the Anthropic API, or { error }.
export function buildUpstreamBody(req, model, data = FAMILY_DATA) {
  if (!req || typeof req !== 'object') return { error: 'Invalid body.' };

  const member = findKitchen(req.kitchen, data);
  if (!member) return { error: 'Unknown kitchen.' };

  const { messages } = req;
  if (!Array.isArray(messages) || messages.length === 0) return { error: 'messages must be a non-empty array.' };
  if (messages.length > LIMITS.MAX_MESSAGES) return { error: `Too many messages (max ${LIMITS.MAX_MESSAGES}).` };

  const clean = [];
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) {
      return { error: 'Each message needs a role of user or assistant and text content.' };
    }
    const cap = m.role === 'user' ? LIMITS.MAX_MESSAGE_CHARS : LIMITS.MAX_ASSISTANT_CHARS;
    if (m.content.length > cap) return { error: 'Message too long.' };
    clean.push({ role: m.role, content: m.content });
  }
  for (let i = 0; i < clean.length; i++) {
    if (clean[i].role !== (i % 2 === 0 ? 'user' : 'assistant')) return { error: 'Messages must alternate, starting with the user.' };
  }
  if (clean[clean.length - 1].role !== 'user') return { error: 'Conversation must end with a user message.' };
  if (JSON.stringify(clean).length > LIMITS.MAX_BODY_CHARS) return { error: 'Request body too large.' };

  const requested = Number(req.max_tokens) || LIMITS.MAX_TOKENS_CAP;
  return {
    body: {
      model,
      max_tokens: Math.max(1, Math.min(requested, LIMITS.MAX_TOKENS_CAP)),
      system: buildSystemPrompt(member, data.cuisines),
      messages: clean,
    },
  };
}
