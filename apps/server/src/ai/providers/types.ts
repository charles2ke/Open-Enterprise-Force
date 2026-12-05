export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type LlmMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls?: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface LlmTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools: LlmTool[];
}

export interface LlmResponse {
  text: string | null;
  toolCalls: LlmToolCall[];
}

export interface LlmProvider {
  readonly name: 'openai' | 'anthropic' | 'ergo';
  readonly model: string;
  complete(req: LlmRequest): Promise<LlmResponse>;
}

export interface ProviderOptions {
  apiKey: string | null;
  /** Supplies a fresh key for each call instead of `apiKey`, e.g. short-term Amazon Bedrock tokens from AWS credentials. */
  apiKeyProvider?: () => Promise<string>;
  baseUrl: string;
  model: string;
  /** Output token limit of each call, reasoning included; unset leaves the provider's default. */
  maxTokens?: number | null;
  /** Reasoning effort for reasoning models on OpenAI-compatible APIs; unset leaves the model's default. */
  reasoningEffort?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** The key to send with the next call. */
export async function apiKeyFor(opts: ProviderOptions): Promise<string | null> {
  return opts.apiKeyProvider ? opts.apiKeyProvider() : opts.apiKey;
}

/**
 * For a response cut off by the output token limit before it had an answer, or with tool calls whose arguments may
 * be incomplete and must not run.
 */
export function outputLimitError(maxTokens: number | null | undefined): Error {
  return new Error(`The model reached its output token limit${maxTokens ? ` (${maxTokens} tokens)` : ''} before it finished; raise TITO_AI_MAX_TOKENS`);
}

export function parseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function postJson(opts: ProviderOptions, url: string, headers: Record<string, string>, body: unknown, label: string): Promise<unknown> {
  const doFetch = opts.fetchImpl ?? fetch;
  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      // OpenAI-style APIs nest the message under "error"; AWS services such as Amazon Bedrock put it at the top level.
      const j = JSON.parse(text) as { error?: { message?: string } | string; message?: unknown };
      detail = typeof j.error === 'string' ? j.error : (j.error?.message ?? (typeof j.message === 'string' ? j.message : detail));
    } catch {
      // keep raw text
    }
    throw new Error(`${label} API error ${res.status}: ${detail}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${label} API returned invalid JSON`);
  }
}
