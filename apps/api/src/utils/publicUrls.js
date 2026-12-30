/**
 * Public URLs for OAuth redirect_uri and post-login redirects.
 * In production, never fall back to localhost when env is missing (Railway / hosted deploy). */

function trimUrl(url = '') {
  return String(url || '').trim().replace(/\/$/, '');
}

function isLocalhost(url) {
  return /localhost|127\.0\.0\.1/i.test(url);
}

function isSupabaseHost(url) {
  return url.includes('supabase.co');
}

function hostedEnvironmentName() {
  return String(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_ENVIRONMENT || '')
    .trim()
    .toLowerCase();
}

function isHostedProduction() {
  const railwayEnv = hostedEnvironmentName();
  if (railwayEnv) return railwayEnv === 'production';
  return process.env.NODE_ENV === 'production';
}

function requireBackendPublicUrl() {
  const url = getBackendPublicUrl();
  if (!url) {
    throw new Error('Public API URL is not configured for this environment');
  }
  return url;
}

/**
 * OAuth callback base (no trailing slash). Priority:
 * TWITCH_OAUTH_REDIRECT_BASE_URL → BACKEND_URL → PUBLIC_API_URL → RAILWAY_PUBLIC_DOMAIN
 */
export function getBackendPublicUrl() {
  const isProd = process.env.NODE_ENV === 'production';
  const candidates = [
    process.env.TWITCH_OAUTH_REDIRECT_BASE_URL,
    process.env.BACKEND_URL,
    process.env.PUBLIC_API_URL,
    process.env.API_PUBLIC_URL,
  ]
    .map(trimUrl)
    .filter(Boolean);

  for (const url of candidates) {
    if (isSupabaseHost(url)) continue;
    if (isProd && isLocalhost(url)) continue;
    return url;
  }

  if (isProd) {
    const railway = trimUrl(process.env.RAILWAY_PUBLIC_DOMAIN).replace(/^https?:\/\//i, '');
    if (railway) return `https://${railway}`;
    if (isHostedProduction()) return 'https://api.streamautomator.com';
    return '';
  }

  return 'http://localhost:5000';
}

export function getEventSubCallbackUrl() {
  return `${requireBackendPublicUrl()}/api/webhooks/twitch/eventsub`;
}

export function getYoutubeRedirectUri() {
  const override = String(process.env.YOUTUBE_REDIRECT_URI || '').trim();
  if (override) return override;
  return `${requireBackendPublicUrl()}/api/youtube/callback`;
}

export function getKickRedirectUri() {
  const override = String(process.env.KICK_REDIRECT_URI || '').trim();
  if (override) return override;
  return `${requireBackendPublicUrl()}/api/kick/callback`;
}

/**
 * Frontend origin for redirects after OAuth (no trailing slash).
 */
export function getFrontendPublicUrl() {
  const raw = trimUrl(
    process.env.FRONTEND_URL || process.env.PUBLIC_FRONTEND_URL || process.env.FRONTEND_URLS?.split(',')[0]
  );
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && (!raw || isLocalhost(raw))) {
    if (isHostedProduction()) return 'https://streamautomator.com';
    return '';
  }
  return raw || 'http://localhost:3000';
}
