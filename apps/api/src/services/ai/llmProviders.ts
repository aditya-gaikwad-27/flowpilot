import { env } from '../../config/env';
import type { AuditEngineOutput } from '../audit/auditEngine.service';
import {
  buildAuditPrompt,
  parseAndValidateAIJson,
  type AIProvider,
  type AIStructuredOutput,
} from './aiProvider';

const AI_TIMEOUT_MS = 30_000;

async function postOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  prompt: string,
  extraHeaders: Record<string, string> = {}
): Promise<AIStructuredOutput> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You respond strictly with valid JSON matching the requested schema.',
          },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`HTTP ${res.status}: ${txt.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Empty completion content');
    }
    return parseAndValidateAIJson(content);
  } finally {
    clearTimeout(timer);
  }
}

export class GroqAIProvider implements AIProvider {
  public readonly providerName = 'groq' as const;
  public get modelName(): string {
    return env.GROQ_MODEL;
  }
  isConfigured(): boolean {
    return Boolean(env.GROQ_API_KEY);
  }
  async generateSuggestions(
    report: AuditEngineOutput
  ): Promise<AIStructuredOutput> {
    return postOpenAICompatible(
      'https://api.groq.com/openai/v1/chat/completions',
      env.GROQ_API_KEY,
      env.GROQ_MODEL,
      buildAuditPrompt(report)
    );
  }
}

export class OpenRouterAIProvider implements AIProvider {
  public readonly providerName = 'openrouter' as const;
  public get modelName(): string {
    return env.OPENROUTER_MODEL;
  }
  isConfigured(): boolean {
    return Boolean(env.OPENROUTER_API_KEY);
  }
  async generateSuggestions(
    report: AuditEngineOutput
  ): Promise<AIStructuredOutput> {
    return postOpenAICompatible(
      'https://openrouter.ai/api/v1/chat/completions',
      env.OPENROUTER_API_KEY,
      env.OPENROUTER_MODEL,
      buildAuditPrompt(report),
      { 'HTTP-Referer': env.FRONTEND_URL, 'X-Title': 'FlowPilot' }
    );
  }
}

export class GeminiAIProvider implements AIProvider {
  public readonly providerName = 'gemini' as const;
  public get modelName(): string {
    return env.GEMINI_MODEL;
  }
  isConfigured(): boolean {
    return Boolean(env.GEMINI_API_KEY);
  }
  async generateSuggestions(
    report: AuditEngineOutput
  ): Promise<AIStructuredOutput> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        env.GEMINI_MODEL
      )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

      const res = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildAuditPrompt(report) }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`Gemini HTTP ${res.status}: ${txt.slice(0, 200)}`);
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error('Gemini returned empty response');
      }
      return parseAndValidateAIJson(text);
    } finally {
      clearTimeout(timer);
    }
  }
}
