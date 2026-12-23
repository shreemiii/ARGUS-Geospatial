import type { Analysis } from "./types";

export type AnalysisResult = { analysis: Analysis; images: Record<string, string> };

type Message =
  | { type: "stage"; stage: string }
  | { type: "waiting" }
  | ({ type: "result" } & AnalysisResult)
  | { type: "error"; message: string };

const UNAVAILABLE = "The analysis service is not responding. The ready-made cases under Explore still work.";

const WAKE_LIMIT_MS = 120_000;
let awake: Promise<void> | null = null;

/**
 * A free host stops the service when nobody uses it, and starting it takes up to a minute.
 * Every page calls this, so the service is usually ready before someone asks for an analysis.
 */
export function wakeService(api: string): Promise<void> {
  awake ??= (async () => {
    const deadline = Date.now() + WAKE_LIMIT_MS;
    while (Date.now() < deadline) {
      const ready = await fetch(`${api}/public/health`, { cache: "no-store" }).then((response) => response.ok, () => false);
      if (ready) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    throw new Error(UNAVAILABLE);
  })();
  awake.catch(() => {
    awake = null;
  });
  return awake;
}

/** The service answers with one JSON object per line: stages first, then a result or an error. */
export async function requestAnalysis(
  api: string,
  body: unknown,
  onStage: (stage: string) => void,
  signal: AbortSignal,
): Promise<AnalysisResult> {
  let response: Response;
  try {
    response = await fetch(`${api}/public/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    throw signal.aborted ? error : new Error(UNAVAILABLE);
  }
  if (!response.ok || !response.body) {
    const detail = await response.json().then((value) => value?.detail, () => null);
    throw new Error(typeof detail === "string" ? detail : UNAVAILABLE);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const message = JSON.parse(line) as Message;
      if (message.type === "stage") {
        onStage(message.stage);
      } else if (message.type === "result") {
        return { analysis: message.analysis, images: message.images };
      } else if (message.type === "error") {
        throw new Error(message.message);
      }
    }
    if (done) {
      throw new Error("The connection closed before the analysis finished. Please try again.");
    }
  }
}

export type FoundPlace = { name: string; longitude: number; latitude: number };

/** Place search by Photon, which uses OpenStreetMap data and needs no key. */
export async function findPlaces(query: string, signal: AbortSignal): Promise<FoundPlace[]> {
  const response = await fetch(`https://photon.komoot.io/api/?limit=5&lang=en&q=${encodeURIComponent(query)}`, { signal });
  if (!response.ok) {
    throw new Error("Place search is not responding. Click the map instead.");
  }
  const data = (await response.json()) as {
    features: { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }[];
  };
  return data.features.map(({ geometry, properties }) => ({
    name: [...new Set([properties.name, properties.city, properties.state, properties.country])].filter(Boolean).slice(0, 3).join(", "),
    longitude: geometry.coordinates[0],
    latitude: geometry.coordinates[1],
  }));
}
