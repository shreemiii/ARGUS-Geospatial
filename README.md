# ARGUS

**See what changed, anywhere on Earth.** Pick a place and two dates. ARGUS finds two clear satellite images, outlines everything that changed between them, and shows the measurements behind each outline.

**[Open the live demo](https://argus-earth.onrender.com)** · [Ten real cases](https://argus-earth.onrender.com/explore/) · [Analyze your own place](https://argus-earth.onrender.com/analyze/) · [How it works](https://argus-earth.onrender.com/method/)

[![CI](https://github.com/shreemiii/ARGUS-Geospatial/actions/workflows/ci.yml/badge.svg)](https://github.com/shreemiii/ARGUS-Geospatial/actions/workflows/ci.yml)

![The ARGUS home page: a turning globe with ten marked case studies](docs/images/home.jpg)

## Who it is for

| If you work in | You can use ARGUS to |
| --- | --- |
| Insurance and disaster response | Measure the burned or flooded area after an event, before anyone reaches the site |
| Construction and real estate | Follow a building site from orbit and see when ground was broken |
| Water and agriculture | Track how far a reservoir has shrunk, or where fields were cleared |
| Environment and research | Find forest loss, and export the outlines to any mapping tool |

## What you can do

- **Explore ten real cases**, including the Lahaina fire, the Kakhovka dam breach, Lake Mead's decline and the building of Giga Texas. Each fact links to its source.
- **Drag to compare** the two images in natural color, infrared or short-wave light, and zoom in on any outline.
- **Open the evidence** for a change: size, location, four light measurements before and after, and how confident the detector is.
- **Play a time-lapse** of up to nine dates and see how greenness and open water moved.
- **Analyze your own place**, live. Search or click a map, choose two dates, and the result arrives in under a minute. No account is needed.
- **Keep a watchlist**, share a link to any analysis, and export outlines as GeoJSON or CSV.
- **Run your own workspace** with accounts, scheduled monitoring, alerts, and road, building, population and land cover context.

| Evidence for one change | Time-lapse |
| --- | --- |
| ![A change at Giga Texas with its measurements](docs/images/giga-texas.jpg) | ![Nine dates of the same site](docs/images/time-lapse.jpg) |
| **Live analysis** | **Water lost at Lake Mead** |
| ![A live analysis of Paradise, California](docs/images/analyze.jpg) | ![Before and after at Lake Mead](docs/images/lake-mead.jpg) |

## How it works

```mermaid
flowchart LR
    A[Place and two dates] --> B[Find the clearest<br/>Sentinel-2 scenes]
    B --> C[Read six light bands<br/>and mask clouds]
    C --> D[Score every<br/>10 m pixel]
    D --> E[Outline the<br/>changed areas]
    E --> F[Name each change<br/>from its light]
    F --> G[Map, evidence,<br/>exports]
```

1. **Images.** Sentinel-2 passes over most land every few days. ARGUS searches Microsoft's Planetary Computer and takes the clearest scene in each window that covers the whole area.
2. **Clean data.** Clouds, shadows and snow are masked. In 2022 the satellite's data format changed, so ARGUS corrects for that. Without the correction, every comparison across 2022 looks like a change.
3. **Detection.** Each pixel gets a score from how much its color and greenness moved. Open water on both dates is left out, because sun glint on waves is not a change.
4. **Names.** Four standard measurements (NDVI, NDWI, NDBI and NBR) decide between vegetation, water, bare ground and built area. If they disagree, ARGUS says it is uncertain.

The full workspace adds a queue of background jobs, PostGIS storage and a scheduler:

```mermaid
flowchart TD
    web[Next.js site and workspace] --> api[FastAPI]
    api --> db[(PostgreSQL + PostGIS)]
    api --> redis[(Redis)]
    beat[Celery scheduler] --> redis
    redis --> worker[Celery worker]
    worker --> stac[Planetary Computer]
    worker --> osm[OpenStreetMap, Census, WorldCover]
    worker --> db
```

## Run it yourself

You need [Docker](https://docs.docker.com/get-docker/). No keys, accounts or paid services.

```bash
git clone https://github.com/shreemiii/ARGUS-Geospatial.git
cd ARGUS-Geospatial
docker compose up --build
```

Open http://localhost:3000. The workspace is at http://localhost:3000/monitors, and the API reference is at http://localhost:8000/docs.

<details>
<summary><b>Develop without rebuilding containers</b></summary>

You need Python 3.11 or newer and Node 22.

```bash
cp .env.example .env
docker compose up -d db redis

cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload
```

In a second terminal, from `backend`, start the worker:

```bash
celery -A app.tasks.celery_app:celery_app worker --pool=solo -Q monitoring
```

In a third terminal, from `frontend`:

```bash
npm install
npm run dev
```

`pip install -e ".[semantic]"` adds an optional neural network that compares image patches. It is several gigabytes, and ARGUS works without it.

</details>

<details>
<summary><b>Host the public site for free</b></summary>

The public site needs no database. [render.yaml](render.yaml) describes two free Render services: a static website, and the live analysis service it calls. In Render, choose **New > Blueprint** and pick your fork. If Render gives your analysis service a different address, update `NEXT_PUBLIC_ARGUS_PUBLIC_API_URL`.

The static site is always on. The analysis service sleeps after 15 quiet minutes and needs about a minute to start again.

</details>

## Tests

```bash
cd backend && python -m pytest -q
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
```

There are 466 backend tests and 82 frontend tests. GitHub runs all of them on every pull request.

## Built with

| Part | Tools |
| --- | --- |
| Imagery | Sentinel-2, Planetary Computer STAC, rasterio, NumPy, Shapely, PyProj |
| Backend | Python, FastAPI, SQLAlchemy, PostgreSQL, PostGIS, Redis, Celery |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS, MapLibre GL |
| Delivery | Docker Compose, GitHub Actions, Vercel |

More detail: [backend and API](backend/README.md) and [frontend](frontend/README.md).

## Limits

- A pixel covers 10 by 10 meters. ARGUS sees buildings and fields, not cars or people.
- It shows that a surface changed, not why. The stories in the case studies come from the linked sources.
- Seasons change plants. Compare the same month in different years.
- Clouds can hide a place for weeks.
- Confidence describes how strong the evidence is. It is not a probability.

## Data and credits

Contains modified Copernicus Sentinel data, served by Microsoft Planetary Computer. Map images by [EOX Sentinel-2 cloudless](https://s2maps.eu) and NASA Blue Marble. Labels © [OpenMapTiles](https://openmaptiles.org), data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Population: U.S. Census Bureau. Land cover: ESA WorldCover.

Licensed under the terms in [LICENSE](LICENSE).
