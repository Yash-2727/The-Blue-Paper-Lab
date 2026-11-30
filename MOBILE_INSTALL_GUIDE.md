# Blue Paper Lab v1.7.5 — Install on a mobile phone

This package is an installable Progressive Web App (PWA). It retains the existing application screens and workflow and adds an app manifest, home-screen icon, standalone launch and offline caching for the app shell. It is **not a compiled native APK or iOS IPA**.

## Publish it once
1. Extract this ZIP.
2. Upload the contents of `Blue_Paper_Lab_v1_7_5/` to a static HTTPS host such as Cloudflare Pages.
3. Ensure `index.html` is at the published site root.
4. Open the HTTPS URL on your phone.

Cloudflare Pages guide: https://developers.cloudflare.com/pages/

## Android installation
1. Open the HTTPS URL in Chrome.
2. Open the three-dot menu and choose **Install app** or **Add to Home screen**.
3. Confirm, then launch Blue Paper Lab from the home-screen icon.
4. Grant camera permission when prompted.

## iPhone installation
1. Open the HTTPS URL in Safari.
2. Tap Share → **Add to Home Screen** → Add.
3. Launch it from the home screen and grant camera permission.

## Data and backend limitations
- Browser LocalStorage records remain in the browser/device profile where they were created. They do not automatically move from your PC to your phone.
- This package does not add cloud sync or user login.
- The existing API bridge points to `http://127.0.0.1:3000/api`. On a phone, that address means the phone itself, not your PC. Unless a backend is separately deployed and `window.TBPL_API_BASE` is configured to its HTTPS API URL, the app uses local browser storage.
- Do not expose the development backend publicly without authentication, authorization, HTTPS, secrets management, backups and production hardening.
- The service worker caches the app shell and static reference assets. It deliberately does not cache API responses, customer records or uploaded images.
- Camera access requires HTTPS (or localhost) and permission. Focus/torch support varies by device.
