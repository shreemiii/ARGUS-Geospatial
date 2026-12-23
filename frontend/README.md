# ARGUS Frontend

A Next.js app with two parts. The [main README](../README.md) shows how to run everything together.

| Part | Routes | Needs |
| --- | --- | --- |
| Public site, `app/(site)` | `/`, `/explore`, `/explore/[caseId]`, `/analyze`, `/method` | Nothing for the case studies. The live analysis service for `/analyze` |
| Workspace, `app/(workspace)` | `/live`, `/monitors`, `/events`, `/runs`, `/alerts`, `/account`, `/sign-in`, `/register` | The full backend |

## Run it

```bash
npm install
npm run dev
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_ARGUS_API_BASE_URL` | `http://127.0.0.1:8000` | Backend that `/api/backend/*` is forwarded to |
| `NEXT_PUBLIC_ARGUS_PUBLIC_API_URL` | `/api/backend` | Service that runs `/analyze` |
| `ARGUS_BUILD` | none | `static` writes the public site to `out/` as plain files |
| `NEXT_PUBLIC_ARGUS_WORKSPACE` | `on`, or `off` on Vercel | Turns the workspace routes on or off |

Workspace routes are named `page.workspace.tsx`, so a build without the workspace leaves them out.

## Where things are

- `src/public-site`: the globe, the image viewer, the time-lapse, charts, exports and the live analysis page.
- `public/showcase`: images and results of the ten cases, written by `backend/scripts/build_showcase.py`.
- `src/components`: the workspace. `src/api` holds its API client, which refreshes expired sessions once.
- `scripts/copy-map-worker.mjs`: copies MapLibre's worker into `public/maplibre`. Without it the maps show images but no outlines or labels.

Sessions use HTTP-only cookies and a CSRF header. No token is kept in browser storage. Animations stop when the system asks for reduced motion.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
