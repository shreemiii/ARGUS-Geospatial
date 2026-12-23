import type { StyleSpecification } from "maplibre-gl";

import { pickerStyle } from "@/public-site/map-style";

export const ARGUS_API_PROXY_BASE = "/api/backend";
export const DEFAULT_MONITOR_LIMIT = 50;
export const DEFAULT_LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 100;
export const DEFAULT_EVENT_BUFFER_M = 100;

// Satellite imagery and labels from providers that need no key.
export const MAP_STYLE: StyleSpecification = pickerStyle();
