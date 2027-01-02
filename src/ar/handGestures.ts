/**
 * Pure hand gesture helpers. No camera or rendering code lives here, so the
 * classifier can be checked on its own with plain landmark data.
 *
 * Landmarks follow the MediaPipe hand layout: 21 points, index 0 is the wrist.
 * `x` and `y` are normalized image coordinates (0..1, y grows down).
 */

export interface HandPoint {
  x: number;
  y: number;
  z?: number;
}

export type GestureName = 'none' | 'pinch' | 'palm' | 'point' | 'fist';

export interface GestureResult {
  gesture: GestureName;
  /** 0..1. How closed the thumb and index tips are (1 = touching). */
  pinchStrength: number;
}

/** Standard skeleton connections between the 21 landmarks. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const WRIST = 0;
const THUMB_TIP = 4;
const THUMB_IP = 3;
const INDEX_TIP = 8;
const PINKY_MCP = 17;
const MIDDLE_MCP = 9;

function distance(a: HandPoint, b: HandPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Finger extended test: the tip is farther from the wrist than the middle joint.
 * This works for any hand size and does not depend on left/right handedness.
 */
function fingerExtended(points: readonly HandPoint[], tip: number, pip: number): boolean {
  const wrist = points[WRIST];
  return distance(points[tip], wrist) > distance(points[pip], wrist) * 1.08;
}

function thumbExtended(points: readonly HandPoint[]): boolean {
  // A thumb that is out to the side is farther from the pinky base than its own joint.
  return distance(points[THUMB_TIP], points[PINKY_MCP]) > distance(points[THUMB_IP], points[PINKY_MCP]) * 1.08;
}

/**
 * Classify one hand.
 * - pinch: thumb tip and index tip touch (the other fingers must not all be open)
 * - point: only the index finger is up
 * - palm:  at least four fingers are up
 * - fist:  the four fingers (not the thumb) are folded down
 * - none:  anything else
 * A "hold" is the same gesture kept steady for a short time; the mode that owns
 * the hand tracks that over time.
 */
export function classifyGesture(points: readonly HandPoint[]): GestureResult {
  if (!points || points.length < 21) return { gesture: 'none', pinchStrength: 0 };

  const handSize = distance(points[WRIST], points[MIDDLE_MCP]);
  if (handSize < 1e-5) return { gesture: 'none', pinchStrength: 0 };

  const pinchRatio = distance(points[THUMB_TIP], points[INDEX_TIP]) / handSize;
  const pinchStrength = clamp01(1 - pinchRatio / 0.55);

  const index = fingerExtended(points, 8, 6);
  const middle = fingerExtended(points, 12, 10);
  const ring = fingerExtended(points, 16, 14);
  const pinky = fingerExtended(points, 20, 18);
  const thumb = thumbExtended(points);

  // Thumb and index tips touch: a pinch. An open palm and a point gesture keep
  // the two tips far apart, so this test can run first.
  if (pinchRatio < 0.3) {
    return { gesture: 'pinch', pinchStrength };
  }

  const extended = [index, middle, ring, pinky, thumb].filter(Boolean).length;

  if (index && !middle && !ring && !pinky) {
    return { gesture: 'point', pinchStrength };
  }

  if (index && middle && ring && pinky) {
    return { gesture: 'palm', pinchStrength };
  }

  if (extended >= 4) {
    return { gesture: 'palm', pinchStrength };
  }

  if (!index && !middle && !ring && !pinky) {
    return { gesture: 'fist', pinchStrength };
  }

  return { gesture: 'none', pinchStrength };
}
