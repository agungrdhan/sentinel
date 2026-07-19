/**
 * FR-10 (AGU-14) / FR-07 (AGU-11): multi-provider BYO-key adapters.
 * Pure request builders and response parsers - the main thread performs
 * the actual fetch, so keys travel only to the selected provider over HTTPS.
 */

export type ProviderId = 'anthropic' | 'openai' | 'gemini';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Shown as the key input placeholder, e.g. "sk-ant-…". */
  keyHint: string;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'anthropic', label: 'Claude', keyHint: 'sk-ant-…' },
  { id: 'openai', label: 'OpenAI', keyHint: 'sk-…' },
  { id: 'gemini', label: 'Gemini', keyHint: 'AIza…' }
];

/** Vision-capable model per provider, used for both test and eval. */
const MODELS: Record<ProviderId, string> = {
  anthropic: 'claude-opus-4-8',
  openai: 'gpt-4o',
  gemini: 'gemini-2.0-flash'
};

export interface HttpRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

/** Mask for display: keep a short prefix and the last 3 chars. */
export function maskKey(key: string): string {
  if (key.length < 12) return '••••';
  return `${key.slice(0, 7)}-••••${key.slice(-3)}`.replace(/--/, '-');
}

const JSON_HEADERS = { 'content-type': 'application/json' };

const anthropicHeaders = (key: string) => ({
  ...JSON_HEADERS,
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  // Required for fetch from the plugin sandbox (browser-context CORS).
  'anthropic-dangerous-direct-browser-access': 'true'
});

/** Cheapest possible authenticated call, for Test Connection. */
export function buildTestRequest(provider: ProviderId, key: string): HttpRequest {
  switch (provider) {
    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        headers: anthropicHeaders(key),
        body: JSON.stringify({
          model: MODELS.anthropic,
          max_tokens: 1,
          messages: [{ role: 'user', content: 'ping' }]
        })
      };
    case 'openai':
      return {
        url: 'https://api.openai.com/v1/models',
        method: 'GET',
        headers: { Authorization: `Bearer ${key}` }
      };
    case 'gemini':
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
        method: 'GET',
        headers: {}
      };
  }
}

/** Vision request: the exported screen PNG + the heuristic rubric. */
export function buildEvalRequest(
  provider: ProviderId,
  key: string,
  imageBase64: string,
  prompt: string
): HttpRequest {
  switch (provider) {
    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        method: 'POST',
        headers: anthropicHeaders(key),
        body: JSON.stringify({
          model: MODELS.anthropic,
          max_tokens: 4096,
          thinking: { type: 'adaptive' },
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: { type: 'base64', media_type: 'image/png', data: imageBase64 }
                },
                { type: 'text', text: prompt }
              ]
            }
          ]
        })
      };
    case 'openai':
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: { ...JSON_HEADERS, Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: MODELS.openai,
          max_tokens: 4096,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: `data:image/png;base64,${imageBase64}` } },
                { type: 'text', text: prompt }
              ]
            }
          ]
        })
      };
    case 'gemini':
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${MODELS.gemini}:generateContent?key=${encodeURIComponent(key)}`,
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { inline_data: { mime_type: 'image/png', data: imageBase64 } },
                { text: prompt }
              ]
            }
          ]
        })
      };
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Pull the model's text out of each provider's response envelope. */
export function parseEvalText(provider: ProviderId, response: unknown): string | null {
  try {
    const r = response as any;
    switch (provider) {
      case 'anthropic': {
        const block = r?.content?.find((b: any) => b?.type === 'text');
        return typeof block?.text === 'string' ? block.text : null;
      }
      case 'openai': {
        const text = r?.choices?.[0]?.message?.content;
        return typeof text === 'string' ? text : null;
      }
      case 'gemini': {
        const text = r?.candidates?.[0]?.content?.parts?.find(
          (p: any) => typeof p?.text === 'string'
        )?.text;
        return typeof text === 'string' ? text : null;
      }
    }
  } catch {
    return null;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * AGU-34: all three providers wrap failures as { error: { message } } -
 * surface their own explanation instead of discarding it.
 */
export function parseProviderErrorMessage(response: unknown): string | null {
  const message = (response as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === 'string' && message.length > 0 ? message : null;
}

/**
 * AGU-34: bound the eval export's long edge. 1568px is comfortably inside
 * every provider's dimension/payload limits and enough detail for a
 * heuristic read; never upscale.
 */
export const EVAL_MAX_LONG_EDGE_PX = 1568;

export function evalExportScale(width: number, height: number): number {
  const longEdge = Math.max(width, height);
  return longEdge <= EVAL_MAX_LONG_EDGE_PX ? 1 : EVAL_MAX_LONG_EDGE_PX / longEdge;
}

export type ProviderErrorKind =
  | 'invalid-key'
  | 'rate-limited'
  | 'model-unavailable'
  | 'bad-request'
  | 'network'
  | 'server';

export interface ProviderError {
  kind: ProviderErrorKind;
  message: string;
  hint: string;
}

/** Map an HTTP status (null = fetch failed) to the FR-10 error taxonomy. */
export function classifyProviderError(status: number | null): ProviderError {
  if (status === null) {
    return {
      kind: 'network',
      message: 'Could not reach the provider.',
      hint: 'Check your internet connection and any VPN/firewall, then try again.'
    };
  }
  if (status === 401 || status === 403) {
    return {
      kind: 'invalid-key',
      message: `Invalid key (${status}).`,
      hint: 'Check the key was pasted in full and matches the selected provider.'
    };
  }
  if (status === 429) {
    return {
      kind: 'rate-limited',
      message: 'Rate limited (429).',
      hint: 'Wait a minute and try again, or check your plan limits with the provider.'
    };
  }
  if (status === 404) {
    return {
      kind: 'model-unavailable',
      message: 'Model unavailable (404).',
      hint: 'Your key may not have access to the vision model this plugin uses.'
    };
  }
  if (status === 400) {
    return {
      kind: 'bad-request',
      message: 'The provider rejected the request (400).',
      hint: 'Usually an oversized screen image or unsupported input - the provider’s message above has the specifics.'
    };
  }
  return {
    kind: 'server',
    message: `Provider error (${status}).`,
    hint: 'This is on the provider side - try again shortly.'
  };
}
