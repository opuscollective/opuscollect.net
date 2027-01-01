/** Where things stand on the planet the shader draws (src/lib/auth-earth.ts), worked out the same way it does. Pure; `tests/population.test.ts`. */
const R = Math.PI / 180;
export type Pose = [lon: number, lean: number, roll: number];

/** A place on the ball as seen: x right and y up from the planet's middle in radii, and z toward us (below 0 it is behind). */
export function project(lat: number, lng: number, [lon, lean, roll]: Pose): { x: number; y: number; z: number } {
  const a = lat * R, l = lng * R - lon, X = Math.cos(a) * Math.sin(l), Y = Math.sin(a), Z = Math.cos(a) * Math.cos(l);
  const ty = Y * Math.cos(lean) - Z * Math.sin(lean), z = Y * Math.sin(lean) + Z * Math.cos(lean);
  return { x: X * Math.cos(roll) - ty * Math.sin(roll), y: ty * Math.cos(roll) + X * Math.sin(roll), z };
}
/** How the planet must stand for a place to be seen straight above its middle, `up` radii from it. Level, so north stays up. */
export const facing = (lat: number, lng: number, up: number): Pose => [lng * R, lat * R - Math.asin(Math.max(-0.98, Math.min(0.98, up))), 0];
/** The same direction, said as the nearest turn from `a`: the planet never goes the long way round. */
export const nearTurn = (a: number, b: number) => b + Math.round((a - b) / (2 * Math.PI)) * 2 * Math.PI;
/** Which meridian shows both places at once; the first alone when they are too far apart. Degrees. */
export function between(lng: number, other: number): number {
  const d = ((other - lng + 540) % 360) - 180;
  return Math.abs(d) <= 136 ? lng + d / 2 : lng;
}
