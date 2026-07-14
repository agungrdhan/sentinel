import { describe, expect, test } from 'vitest';
import {
  buildEvalRequest,
  buildTestRequest,
  classifyProviderError,
  evalExportScale,
  maskKey,
  parseEvalText,
  parseProviderErrorMessage,
  PROVIDERS
} from './providers';

const PNG_B64 = 'iVBORw0KGgo=';

describe('providers (FR-10 / AGU-14, FR-07 / AGU-11)', () => {
  test('registry lists the three mockup providers in order', () => {
    expect(PROVIDERS.map((p) => p.id)).toEqual(['anthropic', 'openai', 'gemini']);
    expect(PROVIDERS.map((p) => p.label)).toEqual(['Claude', 'OpenAI', 'Gemini']);
  });

  describe('maskKey', () => {
    test('keeps prefix and last 3 characters only', () => {
      expect(maskKey('sk-ant-api03-abcdefgh1234567890xyz3a9')).toBe('sk-ant-••••3a9');
      expect(maskKey('AIzaSyD-abcdefgh1234')).toBe('AIzaSyD-••••234');
    });

    test('short keys are fully masked', () => {
      expect(maskKey('abc')).toBe('••••');
    });
  });

  describe('buildTestRequest', () => {
    test('anthropic test posts a 1-token message with key headers', () => {
      const req = buildTestRequest('anthropic', 'sk-ant-test');
      expect(req.url).toBe('https://api.anthropic.com/v1/messages');
      expect(req.method).toBe('POST');
      expect(req.headers['x-api-key']).toBe('sk-ant-test');
      expect(req.headers['anthropic-version']).toBe('2023-06-01');
      expect(req.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
      expect(JSON.parse(req.body!)).toMatchObject({ model: 'claude-opus-4-8', max_tokens: 1 });
    });

    test('openai test lists models with bearer auth', () => {
      const req = buildTestRequest('openai', 'sk-test');
      expect(req.url).toBe('https://api.openai.com/v1/models');
      expect(req.method).toBe('GET');
      expect(req.headers['Authorization']).toBe('Bearer sk-test');
      expect(req.body).toBeUndefined();
    });

    test('gemini test lists models with key in query', () => {
      const req = buildTestRequest('gemini', 'AIza-test');
      expect(req.url).toBe('https://generativelanguage.googleapis.com/v1beta/models?key=AIza-test');
      expect(req.method).toBe('GET');
    });
  });

  describe('buildEvalRequest', () => {
    test('anthropic eval sends image + prompt as vision content', () => {
      const req = buildEvalRequest('anthropic', 'sk-ant-test', PNG_B64, 'RUBRIC');
      const body = JSON.parse(req.body!);
      expect(body.model).toBe('claude-opus-4-8');
      expect(body.messages[0].content[0]).toEqual({
        type: 'image',
        source: { type: 'base64', media_type: 'image/png', data: PNG_B64 }
      });
      expect(body.messages[0].content[1]).toEqual({ type: 'text', text: 'RUBRIC' });
    });

    test('openai eval sends a data-url image message', () => {
      const req = buildEvalRequest('openai', 'sk-test', PNG_B64, 'RUBRIC');
      const body = JSON.parse(req.body!);
      expect(req.url).toBe('https://api.openai.com/v1/chat/completions');
      expect(body.messages[0].content[0].image_url.url).toBe(`data:image/png;base64,${PNG_B64}`);
    });

    test('gemini eval sends inline_data parts', () => {
      const req = buildEvalRequest('gemini', 'AIza-test', PNG_B64, 'RUBRIC');
      const body = JSON.parse(req.body!);
      expect(req.url).toContain('generateContent');
      expect(body.contents[0].parts[0].inline_data).toEqual({
        mime_type: 'image/png',
        data: PNG_B64
      });
    });
  });

  describe('parseEvalText', () => {
    test('extracts text from each provider response shape', () => {
      expect(
        parseEvalText('anthropic', {
          content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'OUT' }]
        })
      ).toBe('OUT');
      expect(
        parseEvalText('openai', { choices: [{ message: { content: 'OUT' } }] })
      ).toBe('OUT');
      expect(
        parseEvalText('gemini', {
          candidates: [{ content: { parts: [{ text: 'OUT' }] } }]
        })
      ).toBe('OUT');
    });

    test('unexpected shapes return null instead of throwing', () => {
      expect(parseEvalText('anthropic', {})).toBeNull();
      expect(parseEvalText('openai', { choices: [] })).toBeNull();
      expect(parseEvalText('gemini', null)).toBeNull();
    });
  });

  describe('classifyProviderError', () => {
    test('maps status codes to the error kinds with hints', () => {
      expect(classifyProviderError(401)).toMatchObject({ kind: 'invalid-key' });
      expect(classifyProviderError(403)).toMatchObject({ kind: 'invalid-key' });
      expect(classifyProviderError(429)).toMatchObject({ kind: 'rate-limited' });
      expect(classifyProviderError(404)).toMatchObject({ kind: 'model-unavailable' });
      expect(classifyProviderError(null)).toMatchObject({ kind: 'network' });
      expect(classifyProviderError(500)).toMatchObject({ kind: 'server' });
    });

    // AGU-34: a 400 is OUR request being rejected, not a provider outage —
    // "try again shortly" was a lie for identical input.
    test('400 is classified as a rejected request, not a retryable server error', () => {
      const error = classifyProviderError(400);
      expect(error.kind).toBe('bad-request');
      expect(error.hint).not.toMatch(/try again shortly/i);
    });

    test('every classification carries a remediation hint', () => {
      for (const status of [400, 401, 429, 404, 500, null]) {
        const result = classifyProviderError(status);
        expect(result.message.length).toBeGreaterThan(0);
        expect(result.hint.length).toBeGreaterThan(0);
      }
    });
  });

  // AGU-34: surface the provider's own explanation instead of discarding it.
  describe('parseProviderErrorMessage', () => {
    test('extracts error.message from all three provider envelopes', () => {
      expect(
        parseProviderErrorMessage({ error: { message: 'image exceeds 8000 pixels' } })
      ).toBe('image exceeds 8000 pixels');
      expect(parseProviderErrorMessage({ error: { message: 'Invalid model' } })).toBe('Invalid model');
    });

    test('unexpected shapes return null', () => {
      expect(parseProviderErrorMessage(null)).toBeNull();
      expect(parseProviderErrorMessage({})).toBeNull();
      expect(parseProviderErrorMessage({ error: 'string' })).toBeNull();
      expect(parseProviderErrorMessage({ error: { message: 42 } })).toBeNull();
    });
  });

  // AGU-34: bound the export's LONG edge — a 1024px-wide export of a tall
  // scrolling frame can exceed provider dimension/payload limits (400).
  describe('evalExportScale', () => {
    test('scales the long edge down to the cap', () => {
      expect(evalExportScale(1024, 8192)).toBeCloseTo(1568 / 8192, 5);
      expect(evalExportScale(4000, 1000)).toBeCloseTo(1568 / 4000, 5);
    });

    test('never upscales small frames', () => {
      expect(evalExportScale(375, 812)).toBe(1);
      expect(evalExportScale(1568, 1568)).toBe(1);
    });
  });
});
