/** Capture Chromium's one-use prompt before the lazily loaded app can mount. */
export const INSTALL_CAPTURE_SCRIPT =
  'addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.tornikaInstallPrompt=e})';
