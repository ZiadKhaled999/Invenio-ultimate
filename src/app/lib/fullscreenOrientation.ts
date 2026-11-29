/**
 * Utilities for entering fullscreen and locking horizontal (landscape)
 * orientation on phone viewports, with clean unlock on exit.
 */

export function isPhoneDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPod|Android.*Mobile|Windows Phone|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  const hasCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const shortSide = Math.min(
    window.screen?.width || window.innerWidth,
    window.screen?.height || window.innerHeight
  );
  return hasCoarsePointer && shortSide > 0 && shortSide <= 600;
}

export function isPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.screen?.orientation?.type) {
    return window.screen.orientation.type.startsWith('portrait');
  }
  if (window.matchMedia) {
    return window.matchMedia('(orientation: portrait)').matches;
  }
  return window.innerHeight > window.innerWidth;
}

export function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  return (
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenEnabled?: boolean;
    mozFullScreenEnabled?: boolean;
    msFullscreenEnabled?: boolean;
  };
  return Boolean(
    document.fullscreenEnabled ||
      doc.webkitFullscreenEnabled ||
      doc.mozFullScreenEnabled ||
      doc.msFullscreenEnabled
  );
}

export async function lockLandscapeOrientation(): Promise<boolean> {
  if (!isPhoneDevice()) return false;
  const orientation = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
    | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
    | undefined;
  if (!orientation || typeof orientation.lock !== 'function') return false;
  try {
    await orientation.lock('landscape');
    return true;
  } catch {
    try {
      await orientation.lock('landscape-primary');
      return true;
    } catch {
      return false;
    }
  }
}

export function unlockOrientation(): void {
  const orientation = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
    | (ScreenOrientation & { unlock?: () => void })
    | undefined;
  if (!orientation || typeof orientation.unlock !== 'function') return;
  try {
    orientation.unlock();
  } catch {
    /* noop */
  }
}

export async function requestElementFullscreen(el: HTMLElement): Promise<boolean> {
  if (getFullscreenElement()) return true;
  const target = el as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
    mozRequestFullScreen?: () => Promise<void> | void;
    msRequestFullscreen?: () => Promise<void> | void;
  };
  const fn =
    target.requestFullscreen ||
    target.webkitRequestFullscreen ||
    target.mozRequestFullScreen ||
    target.msRequestFullscreen;

  if (typeof fn !== 'function') return false;
  try {
    const res = fn.call(target);
    if (res && typeof (res as Promise<void>).then === 'function') {
      await res;
    }
    return Boolean(getFullscreenElement());
  } catch {
    return false;
  }
}

export async function exitFullscreenAndUnlock(): Promise<void> {
  unlockOrientation();
  if (typeof document === 'undefined' || !getFullscreenElement()) return;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
    mozCancelFullScreen?: () => Promise<void> | void;
    msExitFullscreen?: () => Promise<void> | void;
  };
  const fn =
    document.exitFullscreen ||
    doc.webkitExitFullscreen ||
    doc.mozCancelFullScreen ||
    doc.msExitFullscreen;
  if (typeof fn === 'function') {
    try {
      const res = fn.call(document);
      if (res && typeof (res as Promise<void>).then === 'function') {
        await res;
      }
    } catch {
      /* noop */
    }
  }
}
