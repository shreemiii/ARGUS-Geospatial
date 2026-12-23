import type { AnalysisEvent, IndexName } from "./types";

export type FamilyId = "vegetation-loss" | "vegetation-gain" | "water" | "surface" | "unclear";

export const FAMILIES: Record<FamilyId, { name: string; color: string }> = {
  "vegetation-loss": { name: "Vegetation lost", color: "#b98a2a" },
  water: { name: "Water", color: "#3d8fe0" },
  surface: { name: "Built or bare ground", color: "#c9609f" },
  "vegetation-gain": { name: "Vegetation gained", color: "#2f9a63" },
  unclear: { name: "Not certain", color: "#a8b6cc" },
};

export const FAMILY_ORDER = Object.keys(FAMILIES) as FamilyId[];

const LABELS: Record<string, { name: string; family: FamilyId }> = {
  vegetation_decrease: { name: "Vegetation lost", family: "vegetation-loss" },
  vegetation_increase: { name: "Vegetation gained", family: "vegetation-gain" },
  water_expansion: { name: "Water gained", family: "water" },
  water_contraction: { name: "Water lost", family: "water" },
  built_area_increase: { name: "More built or bare surface", family: "surface" },
  built_area_decrease: { name: "Less built or bare surface", family: "surface" },
  bare_ground_increase: { name: "More bare ground", family: "surface" },
  bare_ground_decrease: { name: "Less bare ground", family: "surface" },
  mixed_change: { name: "Mixed change", family: "unclear" },
};

export function describeLabel(label: string): { name: string; family: FamilyId } {
  return LABELS[label] ?? { name: "Not certain", family: "unclear" };
}

export function eventName(event: Pick<AnalysisEvent, "label">): string {
  return describeLabel(event.label).name;
}

/** A second reading of the same signals. It is a hint for a reviewer, never the name of the change. */
export function eventHint(event: Pick<AnalysisEvent, "label" | "pattern">): { name: string; detail: string } | null {
  if (event.label !== "vegetation_decrease" && describeLabel(event.label).family !== "surface") {
    return null;
  }
  if (event.pattern === "burn_signature") {
    return {
      name: "Burn-like signal",
      detail: "The burn index fell by an amount typical of a fire. Freshly cleared soil can look the same.",
    };
  }
  if (event.pattern === "cleared_or_built") {
    return {
      name: "Cleared or built over",
      detail: "Green ground became bright, bare or built. These sensors cannot separate bare soil from a new building.",
    };
  }
  return null;
}

const EXPLANATIONS: Record<string, string> = {
  vegetation_decrease: "Plants reflected much less near-infrared light on the second date.",
  vegetation_increase: "Plants reflected much more near-infrared light on the second date.",
  water_expansion: "The water index rose past the level of open water, or close to it.",
  water_contraction: "The surface was open water on the first date. On the second, the water index is far lower.",
  mixed_change: "Two different signals are equally strong, so ARGUS does not pick one.",
  uncertain: "Something changed, but no signal is strong enough to name it. ARGUS says so instead of guessing.",
};

export function eventExplanation(event: Pick<AnalysisEvent, "label">): string {
  return EXPLANATIONS[event.label] ?? "Short-wave infrared light shifted in the direction of the named surface.";
}

export const INDEX_NAMES: Record<IndexName, { name: string; short: string; detail: string }> = {
  ndvi: { name: "Greenness", short: "NDVI", detail: "High over healthy plants" },
  ndwi: { name: "Water", short: "NDWI", detail: "Above zero over open water" },
  ndbi: { name: "Built or bare", short: "NDBI", detail: "High over concrete and dry soil" },
  nbr: { name: "Burn", short: "NBR", detail: "Drops sharply after fire" },
};
