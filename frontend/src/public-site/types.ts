export type IndexName = "ndvi" | "ndwi" | "ndbi" | "nbr";
export type LonLat = [number, number];
export type Corners = [LonLat, LonLat, LonLat, LonLat];

export type AnalysisEvent = {
  id: string;
  geometry: { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };
  point: LonLat;
  area_m2: number;
  mean_change_score: number;
  confidence: number;
  severity: string;
  label: string;
  label_confidence: number;
  pattern: "burn_signature" | "cleared_or_built" | null;
  signals: Record<string, number>;
  indices: Record<IndexName, [number | null, number | null]>;
};

export type SceneIndices = {
  ndvi: number | null;
  ndwi: number | null;
  ndbi: number | null;
  water_fraction: number | null;
};

export type Scene = {
  item_id: string;
  acquired_at: string;
  platform: string | null;
  processing_baseline: string | null;
  area_cloud_fraction: number;
  valid_fraction: number;
  indices: SceneIndices;
};

export type Analysis = {
  corners: { before: Corners; after: Corners; change: Corners };
  before: Scene;
  after: Scene;
  summary: {
    changed_area_m2: number;
    changed_fraction: number;
    compared_area_m2: number;
    mean_change_score: number;
    event_count: number;
    events_returned: number;
    threshold: number;
    minimum_change_area_m2: number;
    score_histogram: number[];
  };
  events: AnalysisEvent[];
};

export type Frame = { image: string; acquired_at: string; corners: Corners; indices: SceneIndices };

export type CaseSummary = {
  id: string;
  title: string;
  place: string;
  theme: string;
  center: LonLat;
  size_km: number;
  headline: string;
  context: string;
  source: { label: string; url: string } | null;
  before_date: string;
  after_date: string;
  changed_area_m2: number;
  changed_fraction: number;
  event_count: number;
  frame_count: number;
};

export type CaseStudy = CaseSummary & { layers: string[]; frames: Frame[]; analysis: Analysis };
