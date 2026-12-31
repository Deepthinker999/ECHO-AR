/**
 * Feature checks for the optional AR and hand tracking modes.
 * Standard 3D play never calls these before the user picks one of the modes.
 */

export interface SupportResult {
  supported: boolean;
  /** Short explanation shown on the title screen when the mode cannot run. */
  reason: string;
}

/**
 * AR view works in two ways: WebXR AR when the device supports it, or a camera
 * AR view (rear camera behind the live game) on any device with a camera.
 */
export async function checkArSupport(): Promise<SupportResult> {
  const hasCamera = typeof navigator.mediaDevices?.getUserMedia === 'function';
  const xr = navigator.xr as XRSystem | undefined;
  if (xr) {
    try {
      if (await xr.isSessionSupported('immersive-ar')) return { supported: true, reason: '' };
    } catch {
      // Keep checking the camera fallback below.
    }
  }
  if (hasCamera) {
    return { supported: true, reason: 'Camera AR view on this device.' };
  }
  return { supported: false, reason: 'This device has no WebXR AR and no camera for AR view.' };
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
