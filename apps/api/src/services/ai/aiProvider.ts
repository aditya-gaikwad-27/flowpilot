import type { AIProviderName, AISuggestionItem } from '@flowpilot/shared';
import { z } from 'zod';
import type { AuditEngineOutput } from '../audit/auditEngine.service';

export const aiSuggestionItemSchema = z.object({
  category: z.enum(['SEO', 'Speed', 'Accessibility', 'Content']),
  title: z.string().min(3).max(160),
  impact: z.enum(['high', 'medium', 'low']),
  effort: z.enum(['high', 'medium', 'low']),
  rationale: z.string().min(5).max(600),
  steps: z.array(z.string().min(3).max(300)).min(1).max(6),
});

export const aiStructuredOutputSchema = z.object({
  summary: z.string().min(10).max(800),
  suggestions: z.array(aiSuggestionItemSchema).min(1).max(12),
});

export type AIStructuredOutput = z.infer<typeof aiStructuredOutputSchema>;

export interface AIProviderResult {
  provider: AIProviderName;
  model: string;
  isRuleBasedFallback: boolean;
  summary: string;
  suggestions: AISuggestionItem[];
}

export interface AIProvider {
  readonly providerName: AIProviderName;
  readonly modelName: string;
  isConfigured(): boolean;
  generateSuggestions(report: AuditEngineOutput): Promise<AIStructuredOutput>;
}

export function buildAuditPrompt(report: AuditEngineOutput): string {
  const compactReport = {
    targetUrl: report.targetUrl,
    finalUrl: report.finalUrl,
    overallScore: report.overallScore,
    categoryScores: report.categoryScores,
    checks: report.checks.map((c) => ({
      id: c.id,
      category: c.category,
      status: c.status,
      score: c.score,
      message: c.message,
      evidence: c.evidence,
    })),
    issues: report.issues,
  };

  return [
    'You are a senior website performance, technical SEO, and accessibility consultant.',
    'Analyze the structured JSON website audit report below (do NOT invent metrics outside the report).',
    'Return ONLY valid JSON matching this exact shape with no markdown or extra commentary:',
    '{',
    '  "summary": "2-3 sentence executive summary grounded in the measured audit scores and issues",',
    '  "suggestions": [',
    '    {',
    '      "category": "SEO" | "Speed" | "Accessibility" | "Content",',
    '      "title": "Actionable recommendation title",',
    '      "impact": "high" | "medium" | "low",',
    '      "effort": "high" | "medium" | "low",',
    '      "rationale": "Why this matters based on the audit findings",',
    '      "steps": ["Concrete step 1", "Concrete step 2"]',
    '    }',
    '  ]',
    '}',
    '',
    `AUDIT_REPORT_JSON:\n${JSON.stringify(compactReport)}`,
  ].join('\n');
}

function normalizeCategory(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const v = raw.trim().toLowerCase();
  if (v === 'seo') return 'SEO';
  if (v === 'speed' || v === 'performance' || v === 'technical' || v === 'security') {
    return 'Speed';
  }
  if (v === 'accessibility' || v === 'a11y') return 'Accessibility';
  if (v === 'content' || v === 'structure') return 'Content';
  return raw;
}

export function parseAndValidateAIJson(rawText: string): AIStructuredOutput {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  const parsed = JSON.parse(cleaned) as {
    summary?: unknown;
    suggestions?: Array<Record<string, unknown>>;
  };
  if (Array.isArray(parsed?.suggestions)) {
    parsed.suggestions = parsed.suggestions.map((item) =>
      item && typeof item === 'object'
        ? { ...item, category: normalizeCategory(item.category) }
        : item
    );
  }
  return aiStructuredOutputSchema.parse(parsed);
}
