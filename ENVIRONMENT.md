# Development environment

Verified on Ubuntu 26.04 with Node 24.22.1 and npm 11.19.1. Dependencies are pinned in package.json and package-lock.json. Use `npm ci` for a reproducible install.

`npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` check the local foundation. Vite builds assets under `/HomeStock/`. The initial Ionic JavaScript bundle triggers Vite's size warning.

## Browser smoke test

The test starts a temporary Vite preview on `127.0.0.1:4173` and closes it at the end. Build before running it.

```sh
npm run build
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/playwright"
npx playwright install chromium --only-shell
npm run test:e2e
```

On this lab host, Chromium also needs Ubuntu libraries extracted to the project cache. Use `LD_LIBRARY_PATH="$PWD/.cache/chromium-libs/usr/lib/x86_64-linux-gnu" npm run test:e2e`. The extracted packages are libatk1.0-0t64, libatk-bridge2.0-0t64, libxdamage1, libasound2t64, libatspi2.0-0t64, and libxres1. No system packages were installed.

## Local release

The production build generates the web app manifest assets and a service worker that precaches the built files. It does not require a Workbox/Vite PWA plugin. The service worker requires HTTPS or localhost. Android installation, mobile keyboard behavior and update acceptance still need a real-device check. The eventual Pages publishing workflow is separate from the Vite base setting.
