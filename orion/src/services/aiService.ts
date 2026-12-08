import type { AIModel, AppSettings, Attachment, Message } from '../types';

export const AVAILABLE_MODELS: AIModel[] = [
  {
    id: 'ops-core',
    name: 'OPS Core',
    badge: 'Local',
    provider: 'local-demo',
    description: 'Local workspace mode (no API key required)',
  },
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    name: 'Nemotron 70B',
    badge: 'NVIDIA',
    provider: 'opencode',
    apiModelId: 'nvidia/llama-3.1-nemotron-70b-instruct',
    description: 'NVIDIA NIM Nemotron 70B Instruct',
  },
  {
    id: 'deepseek-ai/deepseek-r1',
    name: 'DeepSeek R1',
    badge: 'NVIDIA',
    provider: 'opencode',
    apiModelId: 'deepseek-ai/deepseek-r1',
    description: 'DeepSeek R1 reasoning via NVIDIA / OpenCode',
  },
  {
    id: 'meta/llama-3.3-70b-instruct',
    name: 'Llama 3.3 70B',
    badge: 'NVIDIA',
    provider: 'opencode',
    apiModelId: 'meta/llama-3.3-70b-instruct',
    description: 'Meta Llama 3.3 70B Instruct via NVIDIA / OpenCode',
  },
  {
    id: 'qwen/qwen2.5-coder-32b-instruct',
    name: 'Qwen 2.5 Coder',
    badge: 'NVIDIA',
    provider: 'opencode',
    apiModelId: 'qwen/qwen2.5-coder-32b-instruct',
    description: 'Qwen 2.5 Coder 32B via NVIDIA / OpenCode',
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    badge: 'OpenAI',
    provider: 'openai',
    apiModelId: 'gpt-4o-mini',
    description: 'Fast OpenAI model (requires OpenAI API key)',
  },
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    badge: 'Gemini',
    provider: 'gemini',
    apiModelId: 'gemini-2.0-flash',
    description: 'Google Gemini 2.0 Flash (requires Gemini API key)',
  },
];

export interface StreamOptions {
  messages: Message[];
  modelId: string;
  settings: AppSettings;
  webSearch: boolean;
  signal: AbortSignal;
  onChunk: (partialText: string) => void;
}

/**
 * Modular AI completion service.
 * Calls live provider APIs when an API key is configured for the chosen provider;
 * otherwise runs in transparent Local Workspace Mode with streaming output.
 */
export async function streamAIResponse({
  messages,
  modelId,
  settings,
  webSearch,
  signal,
  onChunk,
}: StreamOptions): Promise<string> {
  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const promptText = lastUserMessage?.content || '';
  const attachments = lastUserMessage?.attachments || [];

  const selectedModelMeta = AVAILABLE_MODELS.find((m) => m.id === modelId);
  const effectiveProvider =
    selectedModelMeta?.provider ?? settings.provider;

  // Live OpenAI endpoint
  if (effectiveProvider === 'openai' && settings.apiKey.trim()) {
    return await callOpenAICompatible({
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: selectedModelMeta?.apiModelId || 'gpt-4o-mini',
      providerLabel: 'OpenAI',
      messages,
      settings,
      signal,
      onChunk,
    });
  }

  // Live OpenCode / NVIDIA NIM OpenAI-compatible endpoint (routes dynamically through proxy in dev)
  if (
    effectiveProvider === 'opencode' &&
    (settings.apiKey.trim() || settings.customBaseUrl.trim())
  ) {
    const rawBase = (
      settings.customBaseUrl || 'https://integrate.api.nvidia.com/v1'
    ).replace(/\/+$/, '');
    const targetEndpoint = `${rawBase}/chat/completions`;
    const isBrowserHttp =
      typeof window !== 'undefined' && window.location.protocol.startsWith('http');

    const model =
      selectedModelMeta?.apiModelId ||
      settings.customModel.trim() ||
      'nvidia/llama-3.1-nemotron-70b-instruct';

    return await callOpenAICompatible({
      endpoint: isBrowserHttp ? '/api/proxy' : targetEndpoint,
      targetUrlHeader: isBrowserHttp ? targetEndpoint : undefined,
      model,
      providerLabel: 'OpenCode / NVIDIA',
      messages,
      settings,
      signal,
      onChunk,
    });
  }

  // Live Gemini endpoint
  if (effectiveProvider === 'gemini' && settings.apiKey.trim()) {
    return await callGemini(
      messages,
      settings,
      selectedModelMeta?.apiModelId || 'gemini-2.0-flash',
      signal,
      onChunk
    );
  }

  // Transparent Local Workspace Mode (no hardcoded fake "real AI" claims)
  const responseText = buildLocalWorkspaceResponse({
    promptText,
    modelId,
    webSearch,
    attachments,
    hasApiKey: Boolean(settings.apiKey.trim()),
    provider: settings.provider,
  });

  if (!settings.streamResponses) {
    onChunk(responseText);
    return responseText;
  }

  return await simulateTokenStream(responseText, signal, onChunk);
}

async function callOpenAICompatible({
  endpoint,
  targetUrlHeader,
  model,
  providerLabel,
  messages,
  settings,
  signal,
  onChunk,
}: {
  endpoint: string;
  targetUrlHeader?: string;
  model: string;
  providerLabel: string;
  messages: Message[];
  settings: AppSettings;
  signal: AbortSignal;
  onChunk: (partialText: string) => void;
}): Promise<string> {
  const payloadMessages = [
    { role: 'system', content: settings.systemPrompt },
    ...messages.map((m) => {
      const imageAtts = (m.attachments || []).filter((a) => a.dataUrl?.startsWith('data:image/'));
      if (imageAtts.length === 0) {
        return { role: m.role, content: m.content };
      }
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content || 'Analyze the attached image.' },
          ...imageAtts.map((img) => ({
            type: 'image_url',
            image_url: { url: img.dataUrl! },
          })),
        ],
      };
    }),
  ];

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }
  if (targetUrlHeader) {
    headers['x-target-url'] = targetUrlHeader;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: settings.temperature,
      stream: settings.streamResponses,
      messages: payloadMessages,
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${providerLabel} API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  if (!settings.streamResponses || !res.body) {
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '';
    onChunk(content);
    return content;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    for (const line of chunk.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data: ') || trimmed === 'data: [DONE]') continue;
      try {
        const json = JSON.parse(trimmed.slice(6));
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) {
          accumulated += delta;
          onChunk(accumulated);
        }
      } catch {
        // ignore partial SSE JSON
      }
    }
  }

  return accumulated;
}

async function callGemini(
  messages: Message[],
  settings: AppSettings,
  model: string,
  signal: AbortSignal,
  onChunk: (partialText: string) => void
): Promise<string> {
  const contents = messages.map((m) => {
    const parts: Array<Record<string, unknown>> = [
      { text: m.content || '(attachment)' },
    ];
    for (const att of m.attachments || []) {
      if (att.dataUrl?.startsWith('data:image/')) {
        const [meta, b64] = att.dataUrl.split(',', 2);
        const mimeType = meta.match(/^data:([^;]+)/)?.[1] || 'image/png';
        if (b64) {
          parts.push({ inlineData: { mimeType, data: b64 } });
        }
      }
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: settings.systemPrompt }] },
      contents,
      generationConfig: { temperature: settings.temperature },
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = await res.json();
  const fullText =
    data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') ||
    '';

  if (!settings.streamResponses) {
    onChunk(fullText);
    return fullText;
  }

  return await simulateTokenStream(fullText, signal, onChunk);
}

async function simulateTokenStream(
  fullText: string,
  signal: AbortSignal,
  onChunk: (partialText: string) => void
): Promise<string> {
  const tokens = fullText.match(/\S+\s*|\n+/g) || [fullText];
  let current = '';

  for (let i = 0; i < tokens.length; i++) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    current += tokens[i];
    onChunk(current);
    await new Promise((resolve) => setTimeout(resolve, 18));
  }
  return current;
}

function buildLocalWorkspaceResponse({
  promptText,
  modelId,
  webSearch,
  attachments,
  hasApiKey,
  provider,
}: {
  promptText: string;
  modelId: string;
  webSearch: boolean;
  attachments: Attachment[];
  hasApiKey: boolean;
  provider: string;
}): string {
  const model = AVAILABLE_MODELS.find((m) => m.id === modelId) || AVAILABLE_MODELS[0];
  const lines: string[] = [];

  lines.push(`**OPSai Local Workspace** · \`${model.name}\``);

  if (webSearch) {
    lines.push('- **Web Search**: Toggle enabled (connect a search/API provider in Settings for live web results).');
  }

  if (attachments.length > 0) {
    lines.push(
      `- **Attachments (${attachments.length})**: ${attachments
        .map((a) => `\`${a.name}\` (${a.size})`)
        .join(', ')}`
    );
  }

  lines.push('');
  if (promptText.trim()) {
    lines.push(`You asked:\n> ${promptText.trim()}`);
  } else {
    lines.push('Received your uploaded attachment(s).');
  }

  lines.push('');
  lines.push(
    `\`\`\`typescript\n// Modular AI Provider Configuration (${provider})\nexport const opsaiSession = {\n  model: "${model.id}",\n  liveApiConfigured: ${hasApiKey},\n  status: "ready",\n};\n\`\`\``
  );

  lines.push(
    '\nTo receive live LLM responses, open **Settings → Models & API**, select **OpenAI** or **Gemini**, and add your API key.'
  );

  return lines.join('\n');
}
