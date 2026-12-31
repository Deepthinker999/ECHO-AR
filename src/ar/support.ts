/**
 * Feature checks for the optional AR and hand tracking modes.
 * Standard 3D play never calls these before the user picks one of the modes.
 */

export interface SupportResult {
  supported: boolean;
  /** Short explanation shown on the title screen when the mode cannot run. */
  reason: string;
}

/** WebXR AR needs `navigator.xr` and an `immersive-ar` capable device. */
export async function checkArSupport(): Promise<SupportResult> {
  const xr = navigator.xr as XRSystem | undefined;
  if (!xr) {
    return { supported: false, reason: 'WebXR is not available in this browser.' };
  }
  try {
    const supported = await xr.isSessionSupported('immersive-ar');
    return supported
      ? { supported: true, reason: '' }
      : { supported: false, reason: 'This device does not support WebXR AR.' };
  } catch {
    return { supported: false, reason: 'AR support could not be checked on this device.' };
  }
}

/** Hand tracking needs a camera, WebAssembly and WebGL 2. */
export function checkHandSupport(): SupportResult {
  if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
    return { supported: false, reason: 'This browser cannot open a camera.' };
  }
  if (typeof WebAssembly !== 'object') {
    return { supported: false, reason: 'This browser cannot run the hand tracking model.' };
  }
  return { supported: true, reason: '' };
}

/** Friendly text for an error thrown by a mode start function. */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
