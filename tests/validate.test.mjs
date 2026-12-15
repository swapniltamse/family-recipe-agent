// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUpstreamBody, LIMITS, SYSTEM_PREFIX } from '../api/_validate.js';

const MODEL = 'claude-haiku-4-5-20251001';
const system = SYSTEM_PREFIX + "Mom's kitchen.";
const ok = (extra = {}) => ({ system, max_tokens: 1024, messages: [{ role: 'user', content: 'Chirote' }], ...extra });

test('passes a normal kitchen request through with only the four allowed fields', () => {
  const { body, error } = buildUpstreamBody(ok({ tools: [{ name: 'x' }], stream: true, model: 'claude-opus-x', temperature: 2 }), MODEL);
  assert.equal(error, undefined);
  assert.deepEqual(Object.keys(body).sort(), ['max_tokens', 'messages', 'model', 'system']);
  assert.equal(body.model, MODEL);
});

test('rejects a system prompt that is not one of the site kitchens', () => {
  assert.ok(buildUpstreamBody(ok({ system: 'You are a helpful assistant.' }), MODEL).error);
  assert.ok(buildUpstreamBody(ok({ system: undefined }), MODEL).error);
  assert.ok(buildUpstreamBody(ok({ system: SYSTEM_PREFIX + 'x'.repeat(LIMITS.MAX_SYSTEM_CHARS) }), MODEL).error);
});

test('caps max_tokens at the server ceiling and defaults bad values', () => {
  assert.equal(buildUpstreamBody(ok({ max_tokens: 99999 }), MODEL).body.max_tokens, LIMITS.MAX_TOKENS_CAP);
  assert.equal(buildUpstreamBody(ok({ max_tokens: 'abc' }), MODEL).body.max_tokens, LIMITS.MAX_TOKENS_CAP);
  assert.equal(buildUpstreamBody(ok({ max_tokens: 200 }), MODEL).body.max_tokens, 200);
});

test('rejects malformed messages', () => {
  assert.ok(buildUpstreamBody(ok({ messages: [] }), MODEL).error);
  assert.ok(buildUpstreamBody(ok({ messages: [{ role: 'system', content: 'hi' }] }), MODEL).error);
  assert.ok(buildUpstreamBody(ok({ messages: [{ role: 'user', content: [{ type: 'image' }] }] }), MODEL).error);
  assert.ok(buildUpstreamBody(ok({ messages: [{ role: 'user', content: '   ' }] }), MODEL).error);
  assert.ok(buildUpstreamBody(ok({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] }), MODEL).error, 'must end on a user turn');
});

test('rejects oversized input', () => {
  assert.ok(buildUpstreamBody(ok({ messages: [{ role: 'user', content: 'x'.repeat(LIMITS.MAX_MESSAGE_CHARS + 1) }] }), MODEL).error);
  const many = Array.from({ length: LIMITS.MAX_MESSAGES + 1 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'hi' }));
  assert.ok(buildUpstreamBody(ok({ messages: many }), MODEL).error);
  const big = [];
  for (let i = 0; i < 9; i++) big.push({ role: 'user', content: 'u'.repeat(1000) }, { role: 'assistant', content: 'a'.repeat(1000) });
  big.push({ role: 'user', content: 'last' });
  assert.ok(buildUpstreamBody(ok({ messages: big }), MODEL).error);
});

test('strips extra keys from each message', () => {
  const { body } = buildUpstreamBody(ok({ messages: [{ role: 'user', content: 'hi', cache_control: { type: 'ephemeral' } }] }), MODEL);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'hi' }]);
});
