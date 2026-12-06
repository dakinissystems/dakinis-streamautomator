/**
 * OBS Browser Source opened without ?key= — guide to Settings → Bots → Overlays.
 * Keep copy short: overlays are often tiny in OBS.
 */
export const OVERLAY_MISSING_KEY_HINT =
  'Add ?key=… from Settings → Bots → Overlays. Generate a key there and paste the full OBS Browser Source URL.';

export function overlayMissingKeyMessage(hasKey) {
  return hasKey ? '' : OVERLAY_MISSING_KEY_HINT;
}
