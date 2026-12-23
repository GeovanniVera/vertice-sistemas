import {
  COLS,
  FLOOR_CAD_LAYERS,
  FLOOR_GRIDS,
  FLOORS,
  FloorId,
  getFloorRows,
  TILE_SIZE,
  WAREHOUSE_NODE,
  WORKBENCH_NODE,
} from '../interactions';
import type { WorldAssets } from '../renderer';

function drawCleanTile(
  ctx: CanvasRenderingContext2D,
  type: number,
  c: number,
  r: number,
  s: number
): void {
  const x = c * s;
  const y = r * s;

  if (type === 1) {
    ctx.fillStyle = '#d8d2c4';
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#ede8da';
    ctx.fillRect(x + 2, y + 2, s - 4, 4);
    ctx.fillStyle = '#bdb5a4';
    ctx.fillRect(x + 2, y + s - 5, s - 4, 3);
    ctx.strokeStyle = '#1b1f24';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
    return;
  }

  if (type === 2) {
    ctx.fillStyle = '#192c36';
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    return;
  }

  if (type === 4) {
    ctx.fillStyle = '#121519';
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = '#232931';
    const step = s / 4;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const px = x + gx * step + step * 0.5;
        const py = y + gy * step + step * 0.5;
        if ((gx + gy) % 2 === 0) {
          ctx.fillRect(px - 2, py - 1, 4, 2);
        } else {
          ctx.fillRect(px - 1, py - 2, 2, 4);
        }
      }
    }
    ctx.strokeStyle = '#1e242b';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    return;
  }

  const isEven = (c + r) % 2 === 0;
  ctx.fillStyle = isEven ? '#eef2f6' : '#e4eaf0';
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.fillRect(x + 1, y + 1, s - 2, 2);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
}

let lastDoorState: 'closed' | 'opening' | 'open' = 'closed';
let doorRatio = 0;
let lastAnimTs = 0;

function drawAnimatedElevator(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  elevatorDoorState: 'closed' | 'opening' | 'open'
): void {
  const now = performance.now();
  const dt = lastAnimTs ? Math.min(0.05, (now - lastAnimTs) / 1000) : 0.016;
  lastAnimTs = now;
  if (elevatorDoorState !== lastDoorState) {
    lastDoorState = elevatorDoorState;
  }
  const targetRatio = elevatorDoorState === 'closed' ? 0 : 0.88;
  const speed = 4.2;
  if (doorRatio < targetRatio) doorRatio = Math.min(targetRatio, doorRatio + speed * dt);
  else if (doorRatio > targetRatio) doorRatio = Math.max(targetRatio, doorRatio - speed * dt);

  const elevTopRow = 9;
  const ex = 2;
  const ey = elevTopRow * TILE_SIZE + 2;
  const ew = TILE_SIZE - 4;
  const eh = TILE_SIZE * 2 - 4;

  // Outer brushed frame
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(ex, ey, ew, eh);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ex, ey, ew, eh);

  // Top LED floor display header
  const headerH = 15;
  ctx.fillStyle = '#070a0f';
  ctx.fillRect(ex + 3, ey + 3, ew - 6, headerH);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.strokeRect(ex + 3, ey + 3, ew - 6, headerH);

  ctx.fillStyle = '#4ade80';
  ctx.font = '700 9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(curFloor, ex + ew / 2, ey + 13);

  // Door bay
  const bayX = ex + 4;
  const bayY = ey + headerH + 5;
  const bayW = ew - 8;
  const bayH = eh - headerH - 9;

  // Cabin interior (visible when doors slide open)
  ctx.fillStyle = '#0c131d';
  ctx.fillRect(bayX, bayY, bayW, bayH);
  if (doorRatio > 0.05) {
    ctx.fillStyle = `rgba(56, 189, 248, ${0.18 * doorRatio})`;
    ctx.fillRect(bayX + 2, bayY + 2, bayW - 4, bayH - 4);
    ctx.fillStyle = `rgba(226, 232, 240, ${0.35 * doorRatio})`;
    ctx.fillRect(bayX + 5, bayY + 4, bayW - 10, 3);
  }

  // Sliding metal doors (left + right panels)
  const halfW = bayW / 2;
  const panelW = Math.max(2, halfW * (1 - doorRatio));

  ctx.fillStyle = '#475569';
  ctx.fillRect(bayX, bayY, panelW, bayH);
  ctx.fillRect(bayX + bayW - panelW, bayY, panelW, bayH);

  ctx.fillStyle = '#64748b';
  ctx.fillRect(bayX + 1, bayY + 1, Math.max(0, panelW - 2), 2);
  ctx.fillRect(bayX + bayW - panelW + 1, bayY + 1, Math.max(0, panelW - 2), 2);

  // Center seam
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.strokeRect(bayX, bayY, panelW, bayH);
  ctx.strokeRect(bayX + bayW - panelW, bayY, panelW, bayH);
}

/**
 * Draws the floor grid tiles, room labels, B1 landmarks (GEN/ISP/Warehouse/Workbench), and elevator.
 */
export function renderTilesAndRooms(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  elevatorDoorState: 'closed' | 'opening' | 'open',
  assets: WorldAssets
): void {
  const curRows = getFloorRows(curFloor);
  const curGrid = FLOOR_GRIDS[curFloor];

  const layer0 = FLOOR_CAD_LAYERS[curFloor]['0'];
  const layer3 = FLOOR_CAD_LAYERS[curFloor]['3'];
  for (let r = 0; r < curRows; r++) {
    for (let c = 0; c < COLS; c++) {
      drawCleanTile(ctx, curGrid[r][c], c, r, TILE_SIZE);
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      const c0 = layer0[r]?.[c] || '';
      const c3 = layer3[r]?.[c] || '';
      if (c0 === 'E') {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else if (c0 === 'N') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      }
      if (c3 === 'H') {
        ctx.fillStyle = 'rgba(120, 53, 15, 0.45)';
        ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
        ctx.strokeStyle = '#d97706';
        ctx.strokeRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
      } else if (c3 === 'L') {
        ctx.fillStyle = 'rgba(124, 45, 18, 0.45)';
        ctx.fillRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
        ctx.strokeStyle = '#ea580c';
        ctx.strokeRect(x + 5, y + 5, TILE_SIZE - 10, TILE_SIZE - 10);
      } else if (c3 === 'I') {
        ctx.fillStyle = 'rgba(3, 105, 161, 0.45)';
        ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.strokeStyle = '#38bdf8';
        ctx.strokeRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      } else if (c3 === 'S') {
        ctx.fillStyle = 'rgba(20, 184, 166, 0.22)';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else if (c3 === 'R') {
        ctx.fillStyle = 'rgba(20, 184, 166, 0.42)';
        ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      }
    }
  }

  const floorMeta = FLOORS.find((f) => f.id === curFloor) || FLOORS[2];
  ctx.font = '700 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';

  if (curFloor === 'B1') {
    ctx.fillText('MDF / SALA DE SERVIDORES (B1)', 18 * TILE_SIZE, 1.3 * TILE_SIZE);
    ctx.fillText(floorMeta.leftRoom, 11.5 * TILE_SIZE, 12.6 * TILE_SIZE);
    ctx.fillText(floorMeta.rightRoom, 28 * TILE_SIZE, 12.6 * TILE_SIZE);

    ctx.fillStyle = '#0369a1';
    ctx.font = '700 9px monospace';
    ctx.fillText('ISP / ONT', 4.5 * TILE_SIZE, 24.5 * TILE_SIZE);
    ctx.fillStyle = '#0f766e';
    ctx.fillText('ZONA DE DESCARGA', 29.5 * TILE_SIZE, 24.5 * TILE_SIZE);
    ctx.fillText('VEHÍCULO ENTREGA', 28.5 * TILE_SIZE, 29.2 * TILE_SIZE);

    for (const bNode of [
      { ...WAREHOUSE_NODE, img: assets.wallImgs.WAREHOUSE_IMG, color: '#38bdf8' },
      { ...WORKBENCH_NODE, img: assets.wallImgs.WORKBENCH_IMG, color: '#facc15' },
    ]) {
      const nx = bNode.tx * TILE_SIZE;
      const ny = bNode.ty * TILE_SIZE;
      if (bNode.img && bNode.img.complete && bNode.img.naturalWidth > 0) {
        ctx.drawImage(bNode.img, nx + 2, ny + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(nx + 4, ny + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      }
      ctx.font = '700 7px monospace';
      ctx.fillStyle = 'rgba(9,13,22,0.9)';
      ctx.fillRect(nx + 3, ny + TILE_SIZE - 11, TILE_SIZE - 6, 9);
      ctx.fillStyle = bNode.color;
      ctx.textAlign = 'center';
      ctx.fillText(bNode.label, nx + TILE_SIZE / 2, ny + TILE_SIZE - 4);
    }
  } else {
    ctx.fillText(`SALA IDF — PISO ${curFloor}`, 18 * TILE_SIZE, 1.3 * TILE_SIZE);
    ctx.fillText(floorMeta.leftRoom, 11.5 * TILE_SIZE, 12.6 * TILE_SIZE);
    ctx.fillText(floorMeta.rightRoom, 27.5 * TILE_SIZE, 12.6 * TILE_SIZE);
  }

  drawAnimatedElevator(ctx, curFloor, elevatorDoorState);
}
