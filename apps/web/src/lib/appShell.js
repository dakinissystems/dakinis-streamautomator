const MINIMAL_SHELL_PATHS = ['/login', '/auth/callback', '/auth/hub-sso'];

/** Login, Hub SSO, and OBS overlays render without the app chrome. */
export function dakinisMinimalShell(pathname) {
  const path = String(pathname || '');
  if (MINIMAL_SHELL_PATHS.includes(path)) return true;
  return path === '/overlay' || path.startsWith('/overlay/');
}

export function dakinisOverlayShell(pathname) {
  const path = String(pathname || '');
  return path === '/overlay' || path.startsWith('/overlay/');
}
