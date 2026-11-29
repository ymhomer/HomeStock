# HomeStock
HomeStock is a local-first household inventory PWA project. The current checkout provides an empty-by-default inventory with item search, nested spaces, exact stock and batches, expiry and low-stock reminders, activity, and JSON backup and restore.

## Local setup

Run `npm ci` from this directory. See [ENVIRONMENT.md](ENVIRONMENT.md) for the tested Node version and browser checks.

- `npm run dev` starts the local Vite server. Open the `/HomeStock/` path.
- `npm run lint`, `npm run typecheck`, and `npm test` check the source and storage smoke test.
- `npm run build` writes the static build to `dist/`.

The production build includes an installable manifest and a scoped offline cache. You can use the app in a browser without installing it. See [implemented and pending features](docs/IMPLEMENTATION.md).

The product specifications and v0.5 reference are in [docs/handover](docs/handover/README.md).
