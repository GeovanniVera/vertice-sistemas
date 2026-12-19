export type FocusMode = 'scene' | 'room' | 'overview';

export interface SmoothCamState {
  x: number;
  y: number;
  initialized: boolean;
}

export interface CameraTransform {
  camScale: number;
  camX: number;
  camY: number;
}

export interface CameraParams {
  focusMode: FocusMode;
  povTiles: number;
  tileSize: number;
  cols: number;
  curRows: number;
  curFloor: 'B1' | 'P1' | 'P2' | 'P3';
  canvasWidth: number;
  canvasHeight: number;
  playerX: number;
  playerY: number;
  smoothCam: SmoothCamState;
}

const POV_STORAGE_KEY = 'vertice_pov_tiles';

export function loadSavedPovTiles(): number {
  const saved = Number(localStorage.getItem(POV_STORAGE_KEY));
  return Number.isFinite(saved) && saved >= 10 && saved <= 28 ? saved : 16;
}

export function savePovTiles(next: number): number {
  const clamped = Math.max(10, Math.min(28, next));
  localStorage.setItem(POV_STORAGE_KEY, String(clamped));
  return clamped;
}

/**
 * Computes viewport scale and world-space offset for POV/scene, room, and overview modes.
 */
export function computeCameraTransform({
  focusMode,
  povTiles,
  tileSize,
  cols,
  curRows,
  curFloor,
  canvasWidth,
  canvasHeight,
  playerX,
  playerY,
  smoothCam,
}: CameraParams): CameraTransform {
  const worldW = cols * tileSize;
  const worldH = curRows * tileSize;

  if (focusMode === 'room') {
    if (curFloor !== 'B1' && playerY < 8.5) {
      const roomW = cols * tileSize;
      const roomH = 9 * tileSize;
      const camScale = Math.min(canvasWidth / roomW, canvasHeight / roomH) * 0.94;
      const viewW = canvasWidth / camScale;
      const viewH = canvasHeight / camScale;
      return {
        camScale,
        camX: -(viewW - roomW) / 2,
        camY: -(viewH - roomH) / 2,
      };
    }

    const isRight = playerX >= 16.5;
    const isBottom = curFloor === 'B1' && playerY >= 16.5;
    const roomCols = 17;
    const roomRows = isBottom ? 11 : 17;
    const roomX0 = (isRight ? 16 : 0) * tileSize;
    const roomY0 = (curFloor === 'B1' ? (isBottom ? 16 : 0) : 8) * tileSize;
    const roomW = roomCols * tileSize;
    const roomH = roomRows * tileSize;
    const camScale = Math.min(canvasWidth / roomW, canvasHeight / roomH) * 0.94;
    const viewW = canvasWidth / camScale;
    const viewH = canvasHeight / camScale;
    return {
      camScale,
      camX: roomX0 - (viewW - roomW) / 2,
      camY: roomY0 - (viewH - roomH) / 2,
    };
  }

  const camScale =
    focusMode === 'scene'
      ? Math.max(0.45, Math.min(2.2, canvasWidth / (povTiles * tileSize)))
      : Math.min(canvasWidth / worldW, canvasHeight / worldH) * 0.94;
  const viewW = canvasWidth / camScale;
  const viewH = canvasHeight / camScale;

  const targetX =
    worldW <= viewW
      ? -(viewW - worldW) / 2
      : Math.max(0, Math.min(worldW - viewW, playerX * tileSize - viewW / 2));
  const targetY =
    worldH <= viewH
      ? -(viewH - worldH) / 2
      : Math.max(0, Math.min(worldH - viewH, playerY * tileSize - viewH / 2));

  if (!smoothCam.initialized || focusMode !== 'scene') {
    smoothCam.x = targetX;
    smoothCam.y = targetY;
    smoothCam.initialized = true;
  } else {
    smoothCam.x += (targetX - smoothCam.x) * 0.18;
    smoothCam.y += (targetY - smoothCam.y) * 0.18;
  }

  return {
    camScale,
    camX: smoothCam.x,
    camY: smoothCam.y,
  };
}
