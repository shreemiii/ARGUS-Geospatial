const RADIANS = Math.PI / 180;
/** Sentinel-2 orbit: sun-synchronous, 786 km up, one lap in about 100.6 minutes. */
const INCLINATION = 98.62 * RADIANS;
const PERIOD_MINUTES = 100.6;
const EARTH_TURN_PER_MINUTE = 360 / 1436.07;

/** The line on the ground below the satellite. Longitudes keep counting past 180 so the line never jumps. */
export function groundTrack(startLongitude: number, laps: number, stepDegrees = 3): [number, number][] {
  const points: [number, number][] = [];
  let previous: number | null = null;
  for (let angle = 0; angle <= 360 * laps; angle += stepDegrees) {
    const u = angle * RADIANS;
    const latitude = Math.asin(Math.sin(INCLINATION) * Math.sin(u)) / RADIANS;
    const along = Math.atan2(Math.cos(INCLINATION) * Math.sin(u), Math.cos(u)) / RADIANS;
    const turned = (angle / 360) * PERIOD_MINUTES * EARTH_TURN_PER_MINUTE;
    let longitude = startLongitude + along - turned;
    if (previous !== null) {
      longitude -= Math.round((longitude - previous) / 360) * 360;
    }
    previous = longitude;
    points.push([longitude, latitude]);
  }
  return points;
}
