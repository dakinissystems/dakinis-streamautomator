/**
 * Dashboard health for destinations that block publishing.
 * Uses connected-accounts flags already returned by the API.
 */
export function dashboardIntegrationIssues(accounts) {
  if (!accounts || typeof accounts !== 'object') return [];
  const issues = [];
  if (accounts.twitchPublishConnected !== true) {
    issues.push({ id: 'twitch-publish', href: '/settings?tab=platforms' });
  }
  if (accounts.twitterTokenMissing) {
    issues.push({ id: 'twitter-token', href: '/settings?tab=platforms' });
  }
  return issues;
}

/**
 * Frontend retry guard. Fail-open when connected-accounts is missing:
 * the API remains the authority and must reject unlinked destinations with 409.
 */
export function frontendRetryBlockReason(platforms, accounts) {
  if (!accounts || typeof accounts !== 'object') return null;
  const list = Array.isArray(platforms)
    ? platforms.map((platform) => String(platform || '').toLowerCase())
    : [];
  if (list.includes('twitch') && accounts.twitchPublishConnected !== true) return 'twitch-publish';
  if (list.includes('twitter') && accounts.twitterTokenMissing) return 'twitter-token';
  return null;
}
