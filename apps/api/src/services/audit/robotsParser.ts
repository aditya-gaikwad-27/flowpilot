export interface RobotsRules {
  found: boolean;
  statusCode: number | null;
  sitemaps: string[];
  allowsPath: (pathWithQuery: string) => boolean;
  rawDirectivesCount: number;
}

interface RuleEntry {
  type: 'allow' | 'disallow';
  pattern: string;
}

/**
 * Parses robots.txt for our specific User-Agent ("FlowPilotAudit") and wildcard "*".
 * Specific agent groups take precedence over "*" if present, matching standard robots.txt semantics.
 */
export function parseRobotsTxt(
  content: string,
  userAgent = 'FlowPilotAudit',
  statusCode: number | null = 200
): RobotsRules {
  const lines = content.split(/\r?\n/);
  const targetUa = userAgent.split('/')[0]?.toLowerCase() ?? 'flowpilotaudit';

  const specificRules: RuleEntry[] = [];
  const wildcardRules: RuleEntry[] = [];
  const sitemaps: string[] = [];

  let currentAgents: string[] = [];
  let seenNonAgentDirective = false;
  let directiveCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.split('#')[0]?.trim() ?? '';
    if (!line) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();

    if (key === 'user-agent') {
      if (seenNonAgentDirective) {
        currentAgents = [];
        seenNonAgentDirective = false;
      }
      currentAgents.push(val.toLowerCase());
      directiveCount += 1;
      continue;
    }

    if (key === 'sitemap') {
      if (val) sitemaps.push(val);
      directiveCount += 1;
      continue;
    }

    if (key === 'disallow' || key === 'allow') {
      seenNonAgentDirective = true;
      directiveCount += 1;
      const matchesSpecific = currentAgents.some(
        (ua) => ua === targetUa || ua.includes(targetUa)
      );
      const matchesWildcard = currentAgents.includes('*');

      if (matchesSpecific) {
        specificRules.push({ type: key, pattern: val });
      } else if (matchesWildcard) {
        wildcardRules.push({ type: key, pattern: val });
      }
    }
  }

  const activeRules = specificRules.length > 0 ? specificRules : wildcardRules;

  const allowsPath = (pathWithQuery: string): boolean => {
    if (activeRules.length === 0) return true;
    // Longest matching rule wins; Allow wins ties over Disallow
    let bestMatch: RuleEntry | null = null;
    for (const rule of activeRules) {
      if (!rule.pattern) continue; // Empty Disallow means allow all
      if (pathMatches(pathWithQuery, rule.pattern)) {
        if (
          !bestMatch ||
          rule.pattern.length > bestMatch.pattern.length ||
          (rule.pattern.length === bestMatch.pattern.length &&
            rule.type === 'allow')
        ) {
          bestMatch = rule;
        }
      }
    }
    return bestMatch ? bestMatch.type === 'allow' : true;
  };

  return {
    found: true,
    statusCode,
    sitemaps,
    allowsPath,
    rawDirectivesCount: directiveCount,
  };
}

function pathMatches(path: string, pattern: string): boolean {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  const anchored = pattern.endsWith('$')
    ? `^${escaped.slice(0, -2)}$`
    : `^${escaped}`;
  try {
    return new RegExp(anchored).test(path);
  } catch {
    return path.startsWith(pattern);
  }
}
