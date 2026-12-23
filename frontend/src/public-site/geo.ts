import type { AnalysisEvent, Corners, LonLat } from "./types";

/** Every layer is drawn into this many units, whatever its size in pixels. */
export const UNITS = 1000;

type Point = [number, number];

/** Longitude/latitude to viewer units. The corners belong to the image that fills the viewer. */
export function makeProjector(corners: Corners): (point: LonLat | number[]) => Point {
  const [topLeft, topRight, , bottomLeft] = corners;
  const ax = topRight[0] - topLeft[0];
  const ay = topRight[1] - topLeft[1];
  const bx = bottomLeft[0] - topLeft[0];
  const by = bottomLeft[1] - topLeft[1];
  const determinant = ax * by - ay * bx;

  return (point) => {
    const dx = point[0] - topLeft[0];
    const dy = point[1] - topLeft[1];
    return [((dx * by - dy * bx) / determinant) * UNITS, ((ax * dy - ay * dx) / determinant) * UNITS];
  };
}

/** SVG matrix that places a unit image so its corners line up with the reference image. */
export function placeImage(image: Corners, reference: Corners): string {
  const project = makeProjector(reference);
  const origin = project(image[0]);
  const right = project(image[1]);
  const down = project(image[3]);
  const values = [
    (right[0] - origin[0]) / UNITS,
    (right[1] - origin[1]) / UNITS,
    (down[0] - origin[0]) / UNITS,
    (down[1] - origin[1]) / UNITS,
    origin[0],
    origin[1],
  ];
  return `matrix(${values.map((value) => Number(value.toFixed(5))).join(" ")})`;
}

export type Shape = { path: string; box: [number, number, number, number] };

export function eventShape(event: AnalysisEvent, project: (point: number[]) => Point): Shape {
  const polygons = event.geometry.type === "Polygon" ? [event.geometry.coordinates] : event.geometry.coordinates;
  const box: Shape["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  const path = polygons
    .flat()
    .map((ring) => {
      const points = ring.map((coordinate) => {
        const [x, y] = project(coordinate);
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
        return `${x.toFixed(1)} ${y.toFixed(1)}`;
      });
      return `M${points.join("L")}Z`;
    })
    .join("");
  return { path, box };
}

/** The part of the scene on screen: its centre and width, in viewer units. */
export type View = { x: number; y: number; width: number };

export const MAXIMUM_ZOOM = 10;

/** Keep the view inside the image. `aspect` is the width of the viewer divided by its height. */
export function clampView(view: View, aspect: number): View {
  const widest = Math.min(UNITS, UNITS * aspect);
  const width = Math.min(widest, Math.max(widest / MAXIMUM_ZOOM, view.width));
  const height = width / aspect;
  const limit = (value: number, half: number) => Math.min(UNITS - half, Math.max(half, value));
  return { x: limit(view.x, width / 2), y: limit(view.y, height / 2), width };
}

export function fullView(aspect: number): View {
  return clampView({ x: UNITS / 2, y: UNITS / 2, width: UNITS * 10 }, aspect);
}

export function viewForBox(box: Shape["box"], aspect: number): View {
  const width = Math.max((box[2] - box[0]) * 2.2, (box[3] - box[1]) * 2.2 * aspect, UNITS / 5);
  return clampView({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, width }, aspect);
}

/** Zoom while the point under the cursor stays where it is. `fx` and `fy` are fractions of the viewer. */
export function zoomAt(view: View, factor: number, fx: number, fy: number, aspect: number): View {
  const pointX = view.x + (fx - 0.5) * view.width;
  const pointY = view.y + ((fy - 0.5) * view.width) / aspect;
  const { width } = clampView({ ...view, width: view.width / factor }, aspect);
  return clampView({ x: pointX - (fx - 0.5) * width, y: pointY - ((fy - 0.5) * width) / aspect, width }, aspect);
}
