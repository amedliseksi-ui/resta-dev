import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

// Örnek mimari kararlar (ileride Confluence/Teamwork Graph'tan dinamik çekilebilir)
const ARCHITECTURAL_DECISIONS = [
  {
    id: 'ADR-01',
    title: 'Offline-first & no-external-API dependency',
    keywords: ['sync', 'offline', 'local', 'api', 'external', 'third-party', 'webhook'],
    rule: 'Critical user flows must degrade gracefully offline without blocking on external APIs.',
    conflictHint: 'External API / webhook dependency detected without offline fallback.'
  },
  {
    id: 'ADR-02',
    title: 'Authentication & OAuth2 Token Handling',
    keywords: ['auth', 'login', 'token', 'password', 'jwt', 'secret', 'oauth'],
    rule: 'All authentication must go through centralized OAuth2 with encrypted token storage.',
    conflictHint: 'Custom auth/token logic may conflict with centralized OAuth2 policy.'
  },
  {
    id: 'ADR-03',
    title: 'Database & Schema Migration Policy',
    keywords: ['database', 'sql', 'migration', 'schema', 'drop', 'delete', 'table'],
    rule: 'Destructive schema changes require backward-compatible migrations and RFC approval.',
    conflictHint: 'Schema/database change detected without referenced RFC or migration plan.'
  }
];

function extractTextFromAdf(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(extractTextFromAdf).join(' ');
  let text = node.text ? `${node.text} ` : '';
  if (node.content) text += extractTextFromAdf(node.content);
  return text;
}

async function computeDriftForIssue(issueKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,labels`
  );
  if (!res.ok) {
    throw new Error(`Jira issue okunamadı (${res.status}): ${issueKey}`);
  }
  const issue = await res.json();
  const summary = issue.fields?.summary || '';
  const description = extractTextFromAdf(issue.fields?.description);
  const combined = `${summary} ${description}`.toLowerCase();

  const matches = [];
  let score = 10; // Taban düşük risk

  for (const adr of ARCHITECTURAL_DECISIONS) {
    const hitKeywords = adr.keywords.filter((kw) => combined.includes(kw));
    if (hitKeywords.length > 0) {
      score += 20 + Math.min(hitKeywords.length * 5, 15);
      matches.push({
        id: adr.id,
        title: adr.title,
        rule: adr.rule,
        conflictHint: adr.conflictHint,
        hitKeywords
      });
    }
  }

  score = Math.min(score, 95);
  const level = score >= 65 ? 'HIGH' : score >= 35 ? 'MEDIUM' : 'LOW';

  return {
    issueKey,
    summary,
    status: issue.fields?.status?.name || 'Unknown',
    driftScore: score,
    level,
    conflicts: matches,
    checkedAt: new Date().toISOString()
  };
}

async function addCommentToIssue(issueKey, text) {
  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text }]
        }
      ]
    }
  };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    throw new Error(`Yorum eklenemedi (${res.status})`);
  }
  return await res.json();
}

// Jira Issue Panel için resolver fonksiyonları
resolver.define('analyzeIssue', async (req) => {
  const issueKey = req.context?.extension?.issue?.key;
  if (!issueKey) return { error: 'Issue key bulunamadı.' };
  return await computeDriftForIssue(issueKey);
});

resolver.define('postWarningComment', async (req) => {
  const issueKey = req.context?.extension?.issue?.key;
  const { driftScore, level, summary } = req.payload || {};
  const msg = `[DriftShield Forge] Context Drift Detected — Score: ${driftScore}/100 (${level}). ${summary || 'Please review related ADRs before merging.'}`;
  await addCommentToIssue(issueKey, msg);
  return { ok: true, message: msg };
});

export const handler = resolver.getDefinitions();

// Rovo Action 1: analyze-issue-drift
export const analyzeDriftAction = async (payload) => {
  const issueKey = payload?.issueKey;
  if (!issueKey) return { error: 'issueKey gerekli' };
  return await computeDriftForIssue(issueKey);
};

// Rovo Action 2: post-drift-comment
export const postDriftCommentAction = async (payload) => {
  const { issueKey, summary } = payload || {};
  if (!issueKey || !summary) return { error: 'issueKey ve summary gerekli' };
  const msg = `[DriftShield Agent] ${summary}`;
  await addCommentToIssue(issueKey, msg);
  return { ok: true, issueKey, comment: msg };
};