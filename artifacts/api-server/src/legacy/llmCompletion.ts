/**
 * Replacement for @rocketnew/llm-sdk's completion(): calls the provider's API
 * directly with the user's own key and returns an OpenAI-style response.
 */

interface CompletionArgs {
  provider: string;
  model: string;
  messages: { role: string; content: any }[];
  api_key: string;
  stream?: boolean;
  [key: string]: any;
}

const OPENAI_COMPATIBLE: Record<string, string> = {
  OPEN_AI: 'https://api.openai.com/v1',
  PERPLEXITY: 'https://api.perplexity.ai',
  GEMINI: 'https://generativelanguage.googleapis.com/v1beta/openai',
};

class LlmError extends Error {
  constructor(message: string, public statusCode: number, public llmProvider: string) {
    super(message);
  }
}

async function anthropic({ model, messages, api_key, stream, provider, ...params }: CompletionArgs) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': api_key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: params.max_tokens ?? 4096,
      ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
      ...(system ? { system } : {}),
      messages: messages.filter((m) => m.role !== 'system'),
    }),
  });
  const data: any = await res.json();
  if (!res.ok) throw new LlmError(data?.error?.message ?? res.statusText, res.status, provider);
  const content = (data.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  return {
    id: data.id,
    object: 'chat.completion',
    model: data.model,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: data.stop_reason }],
    usage: data.usage,
  };
}

async function openAiCompatible({ provider, model, messages, api_key, stream, ...params }: CompletionArgs) {
  const res = await fetch(`${OPENAI_COMPATIBLE[provider]}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${api_key}` },
    body: JSON.stringify({ model, messages, ...params, stream: false }),
  });
  const data: any = await res.json();
  if (!res.ok) throw new LlmError(data?.error?.message ?? res.statusText, res.status, provider);
  return data;
}

export async function completion(args: CompletionArgs): Promise<any> {
  const result = args.provider === 'ANTHROPIC' ? await anthropic(args) : await openAiCompatible(args);
  if (!args.stream) return result;
  // Streaming callers receive the full answer as a single OpenAI-style delta chunk.
  return (async function* () {
    yield {
      id: result.id,
      object: 'chat.completion.chunk',
      model: result.model,
      choices: [{ index: 0, delta: { role: 'assistant', content: result.choices?.[0]?.message?.content ?? '' } }],
    };
  })();
}
