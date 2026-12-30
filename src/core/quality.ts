/**
 * Quality presets. Mobile / low-power devices get fewer objects, lower pixel ratio
 * and no shadow maps. Desktop gets the full scene.
 */

export type QualityLevel = 'low' | 'high';

export interface QualitySettings {
  level: QualityLevel;
  pixelRatio: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  conifers: number;
  broadleaf: number;
  rocks: number;
  bushes: number;
  fireflies: number;
}

const LOW: Omit<QualitySettings, 'level'> = {
  pixelRatio: 1.25,
  antialias: false,
  shadows: false,
  shadowMapSize: 1024,
  conifers: 95,
  broadleaf: 55,
  rocks: 45,
  bushes: 120,
  fireflies: 55,
};

const HIGH: Omit<QualitySettings, 'level'> = {
  pixelRatio: 2,
  antialias: true,
  shadows: true,
  shadowMapSize: 2048,
  conifers: 175,
  broadleaf: 95,
  rocks: 75,
  bushes: 230,
  fireflies: 110,
};

export function detectQuality(): QualitySettings {
  const params = new URLSearchParams(window.location.search);
  const forced = params.get('quality');

  if (forced === 'high') return { level: 'high', ...HIGH };
  if (forced === 'low') return { level: 'low', ...LOW };

  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 600;
  const isLow = coarse || cores <= 4 || smallScreen;

  return isLow ? { level: 'low', ...LOW } : { level: 'high', ...HIGH };
}

/** Device pixel ratio limited by the quality preset. */
export function pixelRatioFor(quality: QualitySettings): number {
  return Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
}
