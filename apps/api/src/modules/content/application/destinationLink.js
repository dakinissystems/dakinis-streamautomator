/**
 * Same destination checks the publisher uses, without enqueueing a doomed retry.
 */
export function destinationLinkError(platform, { integration, user } = {}) {
  const name = String(platform || '').trim().toLowerCase();
  if (name === 'instagram') return null;
  if (name === 'twitch') {
    if (integration?.accessToken || integration?.refreshToken) return null;
    return 'Twitch not linked. Connect Twitch in Settings (Twitch connect for publishing).';
  }
  if (name === 'youtube') {
    if (integration?.refreshToken) return null;
    return 'youtube not linked. Connect youtube in Settings.';
  }
  if (name === 'kick') {
    if (integration?.accessToken || integration?.refreshToken) return null;
    return 'Kick not linked. Connect Kick in Settings.';
  }
  const accessToken = integration?.accessToken
    || (name === 'twitter' ? user?.twitterAccessToken : null)
    || (name === 'discord' ? user?.discordAccessToken : null);
  if (accessToken) return null;
  return `${name} not linked. Connect ${name} in Settings.`;
}

export function firstUnlinkedRetryError(destinations = []) {
  for (const dest of destinations) {
    const error = destinationLinkError(dest.platform, dest);
    if (error) return error;
  }
  return null;
}
