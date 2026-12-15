// Request validation for api/messages.js. Underscore prefix: Vercel does not deploy this as a route.

export const LIMITS = {
  MAX_MESSAGES: 20,         // conversation turns per request
  MAX_BODY_CHARS: 16_000,   // all messages together, ~4k tokens
  MAX_MESSAGE_CHARS: 4_000, // one user message
  MAX_SYSTEM_CHARS: 8_000,  // the kitchen prompt built by web/app.js
  MAX_TOKENS_CAP: 1024,     // server-side output ceiling
};

// Every prompt web/app.js builds starts with this line. Anything else is not this site.
export const SYSTEM_PREFIX = 'You are a recipe assistant trained on ';

// Validates the browser's request and returns the exact body to send upstream, or an error string.
export function buildUpstreamBody(body, model) {
  if (!body || typeof body !== 'object') return { error: 'Invalid body.' };

  const { system, messages } = body;
  if (typeof system !== 'string' || !system.startsWith(SYSTEM_PREFIX) || system.length > LIMITS.MAX_SYSTEM_CHARS) {
    return { error: 'Unsupported request.' };
  }
  if (!Array.isArray(messages) || messages.length === 0) return { error: 'messages must be a non-empty array.' };
  if (messages.length > LIMITS.MAX_MESSAGES) return { error: `Too many messages (max ${LIMITS.MAX_MESSAGES}).` };

  const clean = [];
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) {
      return { error: 'Each message needs a role of user or assistant and text content.' };
    }
    if (m.role === 'user' && m.content.length > LIMITS.MAX_MESSAGE_CHARS) return { error: 'Message too long.' };
    clean.push({ role: m.role, content: m.content });
  }
  if (clean[0].role !== 'user' || clean[clean.length - 1].role !== 'user') {
    return { error: 'Conversation must start and end with a user message.' };
  }
  if (JSON.stringify(clean).length > LIMITS.MAX_BODY_CHARS) return { error: 'Request body too large.' };

  const requested = Number(body.max_tokens) || LIMITS.MAX_TOKENS_CAP;
  // Only these four fields go upstream: no tools, no streaming, no client-picked model.
  return {
    body: {
      model,
      max_tokens: Math.max(1, Math.min(requested, LIMITS.MAX_TOKENS_CAP)),
      system,
      messages: clean,
    },
  };
}
