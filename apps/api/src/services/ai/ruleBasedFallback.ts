import type {
  AISuggestionItem,
  AuditCategory,
  AuditIssue,
  SuggestionCategory,
} from '@flowpilot/shared';
import type { AuditEngineOutput } from '../audit/auditEngine.service';
import type { AIProvider, AIStructuredOutput } from './aiProvider';

function mapCategory(cat: AuditCategory): SuggestionCategory {
  switch (cat) {
    case 'seo':
      return 'SEO';
    case 'performance':
      return 'Speed';
    case 'accessibility':
      return 'Accessibility';
    case 'content':
      return 'Content';
    case 'technical':
      return 'Speed';
  }
}

function mapImpact(severity: AuditIssue['severity']): 'high' | 'medium' | 'low' {
  switch (severity) {
    case 'critical':
      return 'high';
    case 'warning':
      return 'medium';
    case 'info':
      return 'low';
  }
}

function mapEffort(issue: AuditIssue): 'high' | 'medium' | 'low' {
  if (issue.category === 'seo' || issue.category === 'content') {
    return 'low';
  }
  if (issue.category === 'accessibility') {
    return 'low';
  }
  return 'medium';
}

/**
 * Deterministic rule-based suggestion generator.
 * Derives recommendations strictly from saved audit issues and scores.
 */
export class RuleBasedFallbackProvider implements AIProvider {
  public readonly providerName = 'rule-based-fallback' as const;
  public readonly modelName = 'deterministic-rules-v1';

  isConfigured(): boolean {
    return true;
  }

  async generateSuggestions(
    report: AuditEngineOutput
  ): Promise<AIStructuredOutput> {
    const suggestions: AISuggestionItem[] = report.issues
      .slice(0, 10)
      .map((issue) => ({
        category: mapCategory(issue.category),
        title: issue.title,
        impact: mapImpact(issue.severity),
        effort: mapEffort(issue),
        rationale: `${issue.description} (Affected URL: ${issue.affectedUrl})`,
        steps: [
          issue.recommendation,
          `Re-run the FlowPilot audit on ${report.targetUrl} to confirm the check passes.`,
        ],
      }));

    if (suggestions.length === 0) {
      suggestions.push({
        category: 'SEO',
        title: 'Maintain current technical and SEO baseline',
        impact: 'low',
        effort: 'low',
        rationale: `All evaluated checks passed with an overall score of ${report.overallScore}/100.`,
        steps: [
          'Keep scheduled monitoring active to catch regressions after deployments.',
          'Configure PAGESPEED_API_KEY if you want Lighthouse Core Web Vitals included.',
        ],
      });
    }

    const criticalCount = report.issues.filter(
      (i) => i.severity === 'critical'
    ).length;
    const warningCount = report.issues.filter(
      (i) => i.severity === 'warning'
    ).length;

    const summary =
      report.issues.length === 0
        ? `Rule-based analysis of ${report.finalUrl} (overall score ${report.overallScore}/100): no failing checks detected across the crawled pages.`
        : `Rule-based analysis of ${report.finalUrl} (overall score ${report.overallScore}/100) found ${criticalCount} critical and ${warningCount} warning issue(s). Prioritise the high-impact items below first.`;

    return {
      summary,
      suggestions,
    };
  }
}
