// True inside the App Store / Play Store app (a Capacitor build), false on the website.
// The website always shows the full header and footer; the store apps lean on the
// phone's own navigation instead, so they drop the website footer.
export function isNativeApp() {
  return typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.())
}
