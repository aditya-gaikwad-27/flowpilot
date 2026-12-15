import type {
  PlanId,
  RunStatus,
  ScheduleIntervalMinutes,
  SubscriptionStatus,
  UserRole,
  WebsiteStatus,
} from './plans';

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiErrorDetail;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isDisabled: boolean;
  planId: PlanId;
  subscriptionStatus: SubscriptionStatus;
  createdAt: string;
}

export interface SubscriptionDto {
  id: string;
  userId: string;
  planId: PlanId;
  status: SubscriptionStatus;
  provider: 'razorpay' | 'mock';
  providerSubscriptionId?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd: boolean;
  failureReason?: string;
  updatedAt: string;
}

export interface WebsiteDto {
  id: string;
  userId: string;
  name: string;
  originalUrl: string;
  normalizedUrl: string;
  status: WebsiteStatus;
  scheduleIntervalMinutes: ScheduleIntervalMinutes;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: RunStatus | null;
  lastScore: number | null;
  createdAt: string;
  updatedAt: string;
}

export type AuditCategory =
  | 'seo'
  | 'performance'
  | 'accessibility'
  | 'content'
  | 'technical';

export type IssueSeverity = 'critical' | 'warning' | 'info';

export type CheckStatus = 'pass' | 'fail' | 'warning' | 'skipped' | 'error';

export interface AuditCheckResult {
  id: string;
  category: AuditCategory;
  name: string;
  status: CheckStatus;
  score: number | null; // 0-100 when evaluated, null when skipped/error
  evidence: Record<string, unknown>;
  message: string;
  url: string;
  fetchedAt: string;
}

export interface AuditIssue {
  category: AuditCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  affectedUrl: string;
  recommendation: string;
}

export interface AuditCategoryScores {
  seo: number | null;
  performance: number | null;
  accessibility: number | null;
  content: number | null;
  technical: number | null;
}

export interface CrawledPageSummary {
  url: string;
  finalUrl: string;
  statusCode: number | null;
  responseTimeMs: number | null;
  sizeBytes: number | null;
  blockedByRobots: boolean;
  error?: string;
}

export interface AuditReportDto {
  id: string;
  runId: string;
  websiteId: string;
  targetUrl: string;
  finalUrl: string;
  fetchedAt: string;
  overallScore: number;
  categoryScores: AuditCategoryScores;
  pagesCrawled: CrawledPageSummary[];
  checks: AuditCheckResult[];
  issues: AuditIssue[];
}

export type SuggestionCategory = 'SEO' | 'Speed' | 'Accessibility' | 'Content';
export type ImpactEffort = 'high' | 'medium' | 'low';

export interface AISuggestionItem {
  category: SuggestionCategory;
  title: string;
  impact: ImpactEffort;
  effort: ImpactEffort;
  rationale: string;
  steps: string[];
}

export type AIProviderName =
  | 'groq'
  | 'gemini'
  | 'openrouter'
  | 'rule-based-fallback';

export interface AISuggestionsDto {
  id: string;
  runId: string;
  websiteId: string;
  provider: AIProviderName;
  model: string;
  isRuleBasedFallback: boolean;
  summary: string;
  suggestions: AISuggestionItem[];
  createdAt: string;
}

export interface AuditRunDto {
  id: string;
  websiteId: string;
  userId: string;
  trigger: 'scheduled' | 'manual';
  status: RunStatus;
  priority: number;
  attempts: number;
  scheduledFor: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
  overallScore: number | null;
  createdAt: string;
}
