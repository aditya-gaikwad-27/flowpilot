import { env } from '../../config/env';
import { AISuggestionModel } from '../../models/AISuggestion.model';
import type { AuditRunDocument } from '../../models/AuditRun.model';
import { logger } from '../../utils/logger';
import type { AuditEngineOutput } from '../audit/auditEngine.service';
import type { AIProvider, AIProviderResult } from './aiProvider';
import {
  GeminiAIProvider,
  GroqAIProvider,
  OpenRouterAIProvider,
} from './llmProviders';
import { RuleBasedFallbackProvider } from './ruleBasedFallback';

const fallbackProvider = new RuleBasedFallbackProvider();

function selectProviderChain(overrideProvider?: AIProvider): AIProvider[] {
  if (overrideProvider) {
    return [overrideProvider, fallbackProvider];
  }

  const groq = new GroqAIProvider();
  const gemini = new GeminiAIProvider();
  const openrouter = new OpenRouterAIProvider();

  switch (env.AI_PROVIDER) {
    case 'groq':
      return [groq, fallbackProvider];
    case 'gemini':
      return [gemini, fallbackProvider];
    case 'openrouter':
      return [openrouter, fallbackProvider];
    case 'fallback':
      return [fallbackProvider];
    case 'auto':
    default:
      return [groq, gemini, openrouter, fallbackProvider];
  }
}

export const aiSuggestionService = {
  async generateSuggestions(
    report: AuditEngineOutput,
    overrideProvider?: AIProvider
  ): Promise<AIProviderResult> {
    const chain = selectProviderChain(overrideProvider);

    for (const provider of chain) {
      if (!provider.isConfigured()) {
        continue;
      }

      try {
        const output = await provider.generateSuggestions(report);
        const isFallback = provider.providerName === 'rule-based-fallback';
        return {
          provider: provider.providerName,
          model: provider.modelName,
          isRuleBasedFallback: isFallback,
          summary: output.summary,
          suggestions: output.suggestions,
        };
      } catch (err) {
        logger.warn('AI provider failed; trying next fallback', {
          provider: provider.providerName,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const fb = await fallbackProvider.generateSuggestions(report);
    return {
      provider: 'rule-based-fallback',
      model: fallbackProvider.modelName,
      isRuleBasedFallback: true,
      summary: fb.summary,
      suggestions: fb.suggestions,
    };
  },

  async generateAndSaveForRun(input: {
    run: AuditRunDocument;
    report: AuditEngineOutput;
    aiEnabled: boolean;
    overrideProvider?: AIProvider;
  }): Promise<AIProviderResult | null> {
    if (!input.aiEnabled) {
      return null;
    }

    const result = await this.generateSuggestions(
      input.report,
      input.overrideProvider
    );

    await AISuggestionModel.findOneAndUpdate(
      { runId: input.run._id },
      {
        $setOnInsert: {
          runId: input.run._id,
          websiteId: input.run.websiteId,
          userId: input.run.userId,
          provider: result.provider,
          modelName: result.model,
          isRuleBasedFallback: result.isRuleBasedFallback,
          summary: result.summary,
          suggestions: result.suggestions,
        },
      },
      { upsert: true, new: true }
    );

    return result;
  },
};
