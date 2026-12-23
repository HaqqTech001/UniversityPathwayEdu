/**
 * The automatic PWA install notice is intentionally disabled.
 * Keep this component as a no-op so existing imports remain compatible.
 * Do not intercept `beforeinstallprompt`; browser installation remains available
 * through the browser's own install controls when supported.
 */
export default function PwaInstallPrompt() {
  return null;
}
