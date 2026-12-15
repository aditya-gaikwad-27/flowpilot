import type {
  AuditCategory,
  AuditCategoryScores,
  AuditCheckResult,
} from '@flowpilot/shared';

const CATEGORY_WEIGHTS: Record<AuditCategory, number> = {
  seo: 0.25,
  performance: 0.2,
  accessibility: 0.2,
  content: 0.15,
  technical: 0.2,
};

/**
 * Computes deterministic category scores (0-100) and overall weighted score (0-100).
 * Checks with status 'skipped' or 'error' (or score === null) are strictly excluded
 * from the scoring denominator so missing optional checks (e.g. PageSpeed without API key)
 * never distort or penalize the measured score.
 */
export function computeAuditScores(checks: AuditCheckResult[]): {
  categoryScores: AuditCategoryScores;
  overallScore: number;
} {
  const categories: AuditCategory[] = [
    'seo',
    'performance',
    'accessibility',
    'content',
    'technical',
  ];

  const categoryScores: AuditCategoryScores = {
    seo: null,
    performance: null,
    accessibility: null,
    content: null,
    technical: null,
  };

  for (const cat of categories) {
    const evaluated = checks.filter(
      (c) =>
        c.category === cat &&
        c.status !== 'skipped' &&
        c.status !== 'error' &&
        c.score !== null
    );
    if (evaluated.length > 0) {
      const sum = evaluated.reduce((acc, c) => acc + (c.score ?? 0), 0);
      categoryScores[cat] = Math.round(sum / evaluated.length);
    }
  }

  let weightedSum = 0;
  let activeWeightSum = 0;
  for (const cat of categories) {
    const score = categoryScores[cat];
    if (score !== null) {
      weightedSum += score * CATEGORY_WEIGHTS[cat];
      activeWeightSum += CATEGORY_WEIGHTS[cat];
    }
  }

  const overallScore =
    activeWeightSum > 0 ? Math.round(weightedSum / activeWeightSum) : 0;

  return { categoryScores, overallScore };
}
