export const REPOSITORY = "https://github.com/shreemiii/ARGUS-Geospatial";

/** The account-based workspace needs PostGIS, Redis and Celery, so the public site leaves it out. */
export const WORKSPACE_ENABLED = process.env.NEXT_PUBLIC_ARGUS_WORKSPACE !== "off";

export const PUBLIC_API = (process.env.NEXT_PUBLIC_ARGUS_PUBLIC_API_URL ?? "/api/backend").replace(/\/+$/, "");
