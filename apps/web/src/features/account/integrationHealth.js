/**
 * Dashboard health for destinations that block publishing.
 * Uses connected-accounts flags already returned by the API.
 */
function failedPlatforms(contents) {
  const platforms = new Set();
  for (const item of Array.isArray(contents) ? contents : []) {
    if (item?.status !== 'failed' && item?.status !== 'retrying') continue;
    for (const platform of Array.isArray(item.platforms) ? item.platforms : []) {
      platforms.add(String(platform || '').toLowerCase());
    }
  }
  return platforms;
}

export function dashboardIntegrationIssues(accounts, contents = []) {
  if (!accounts || typeof accounts !== 'object') return [];
  const issues = [];
  if (accounts.twitchPublishConnected !== true) {
    issues.push({ id: 'twitch-publish', href: '/settings?tab=platforms' });
  }
  if (accounts.twitterTokenMissing) {
    issues.push({ id: 'twitter-token', href: '/settings?tab=platforms' });
  }
  if (failedPlatforms(contents).has('kick') && accounts.kick !== true) {
    issues.push({ id: 'kick-unlinked', href: '/settings?tab=platforms' });
  }
  if (failedPlatforms(contents).has('youtube') && accounts.youtube !== true) {
    issues.push({ id: 'youtube-unlinked', href: '/settings?tab=platforms' });
  }
  if (failedPlatforms(contents).has('discord') && accounts.discord !== true) {
    issues.push({ id: 'discord-unlinked', href: '/settings?tab=platforms' });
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
  if (list.includes('kick') && accounts.kick !== true) return 'kick-unlinked';
  if (list.includes('youtube') && accounts.youtube !== true) return 'youtube-unlinked';
  if (list.includes('discord') && accounts.discord !== true) return 'discord-unlinked';
  return null;
}
