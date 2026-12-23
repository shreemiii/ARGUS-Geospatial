# Contributing to ARGUS

Thanks for contributing.

## Local setup

`docker compose up --build` runs everything. To develop without rebuilding containers, follow "Develop without rebuilding containers" in the [README](README.md#run-it-yourself).

## Branching

- Branch from `main`.
- Use focused commits with descriptive messages.
- Keep pull requests scoped to one concern when possible.

## Testing before PR

Run from `backend/`:

- `python -m pytest -q`

Run from `frontend/`:

- `npm run typecheck && npm run lint && npm test && npm run build`

Include test notes in the PR.

## Secrets and data safety

- Never commit `.env`, credentials, tokens, or signed URLs.
- Never commit generated raster artifacts, local caches, or temporary live-validation outputs.
- Keep provider query/output dumps out of version control unless intentionally sanitized for fixtures.

## Geospatial/source attribution

- Preserve attribution when using OSM, Census, Sentinel, and related public sources.
- Keep provider usage aligned with each source terms/licensing.

## Semantic safety

- Do not describe spatial overlap/proximity as confirmed physical damage.
- Use language such as “intersects,” “overlaps,” or “near detected change.”
