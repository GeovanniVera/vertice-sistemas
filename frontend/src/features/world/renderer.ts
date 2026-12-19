import { CameraTransform } from './camera';
import {
  COLS,
  Direction,
  FLOOR_GRIDS,
  FLOORS,
  FloorId,
  getAimedTile,
  getFloorRows,
  getIncompleteDesksForFloor,
  getPcNodesForFloor,
  IDF_RACKS,
  InteractTarget,
  isGridStationSlot,
  RACK_NODE,
  ROWS,
  SPRITE_H,
  SPRITE_W,
  TILE_SIZE,
  WAREHOUSE_NODE,
  WORKBENCH_NODE,
  WorldInteractionState,
} from './interactions';

export type OutletAnimType = 'cortar' | 'jalar' | 'instalar';

export interface ActiveOutletAnim {
  type: OutletAnimType;
  slotId: string;
  startTime: number;
  durationMs: number;
  extraPayload?: Record<string, unknown>;
}

export interface WorldAssets {
  playerSheet: HTMLImageElement | null;
  pcSprite: HTMLImageElement | null;
  rackSprite: HTMLImageElement | null;
  wallImgs: Record<string, HTMLImageElement>;
  animImgs: Record<OutletAnimType, HTMLImageElement> | null;
}

export interface RenderWorldParams {
  ctx: CanvasRenderingContext2D;
  canvasWidth: number;
  canvasHeight: number;
  camera: CameraTransform;
  player: { x: number; y: number; dir: Direction; walkPhase: number };
  currentTarget: InteractTarget | null;
  elevatorDoorState: 'closed' | 'opening' | 'open';
  activeAnim: ActiveOutletAnim | null;
  state: WorldInteractionState;
  assets: WorldAssets;
}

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

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: Direction,
  walkPhase: number,
  label: string,
  color: string,
  carrying: string | null,
  gearMode: 'none' | 'xray' | 'builder' | 'electrician',
  activeAnim: ActiveOutletAnim | null,
  assets: WorldAssets
): void {
  const rowByDir: Record<Direction, number> = { down: 0, left: 1, right: 2, up: 3 };
  const row = rowByDir[dir];
  const col = Math.floor(walkPhase) % 4;

  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 14, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawH = Math.round(TILE_SIZE * 1.25);
  const drawW = Math.round(drawH * (SPRITE_W / SPRITE_H));
  const dx = Math.round(cx - drawW / 2);
  const dy = Math.round(cy - drawH + 16);

  const animImg = activeAnim && assets.animImgs ? assets.animImgs[activeAnim.type] : null;
  const cascoImg = assets.wallImgs.INGE_CASCO;
  const buildImg = assets.wallImgs.INGE_CONSTRUCCION;
  const kitCascoImg = assets.wallImgs.INGE_KIT_CASCO;

  if (!carrying && activeAnim && animImg && animImg.complete && animImg.naturalWidth > 0) {
    const frameCount = activeAnim.type === 'jalar' ? 8 : 6;
    const progress = Math.min(0.999, (performance.now() - activeAnim.startTime) / activeAnim.durationMs);
    const animCol = Math.floor(progress * frameCount);
    ctx.drawImage(animImg, animCol * SPRITE_W, 0, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else if (gearMode === 'electrician' && kitCascoImg && kitCascoImg.complete && kitCascoImg.naturalWidth > 0) {
    ctx.drawImage(kitCascoImg, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else if (gearMode === 'builder' && buildImg && buildImg.complete && buildImg.naturalWidth > 0) {
    ctx.drawImage(buildImg, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else if (gearMode === 'xray' && cascoImg && cascoImg.complete && cascoImg.naturalWidth > 0) {
    ctx.drawImage(cascoImg, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else {
    const img = assets.playerSheet;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(cx - 10, cy - 16, 20, 28);
    }
  }

  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(9,13,22,0.85)';
  ctx.fillRect(cx - tw / 2 - 4, dy - 13, tw + 8, 12);
  ctx.fillStyle = color;
  ctx.fillText(label, cx, dy - 3);

  if (carrying) {
    ctx.fillStyle = '#b45309';
    ctx.fillRect(cx - 16, dy - 26, 32, 11);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 8px monospace';
    ctx.fillText(carrying, cx, dy - 18);
  }
}

export function renderWorldCanvas({
  ctx,
  canvasWidth,
  canvasHeight,
  camera,
  player,
  currentTarget,
  elevatorDoorState,
  activeAnim,
  state,
  assets,
}: RenderWorldParams): void {
  const curFloor: FloorId = state.activeFloor;
  const curRows = getFloorRows(curFloor);
  const curGrid = FLOOR_GRIDS[curFloor];

  ctx.fillStyle = '#0d100f';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.scale(camera.camScale, camera.camScale);
  ctx.translate(-camera.camX, -camera.camY);

  // 1. Tiles
  for (let r = 0; r < curRows; r++) {
    for (let c = 0; c < COLS; c++) {
      drawCleanTile(ctx, curGrid[r][c], c, r, TILE_SIZE);
    }
  }

  // Room labels & B1 landmarks
  const floorMeta = FLOORS.find((f) => f.id === curFloor) || FLOORS[2];
  ctx.font = '700 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  if (curFloor === 'B1') {
    ctx.fillText(floorMeta.leftRoom, 8.5 * TILE_SIZE, 1.4 * TILE_SIZE);
    ctx.fillText(floorMeta.rightRoom, 24.5 * TILE_SIZE, 1.4 * TILE_SIZE);
    ctx.fillText('MDF / SALA DE RACKS', 24.5 * TILE_SIZE, 17.4 * TILE_SIZE);

    ctx.fillStyle = 'rgba(234, 179, 8, 0.2)';
    ctx.fillRect(21 * TILE_SIZE + 4, 2 * TILE_SIZE + 4, TILE_SIZE * 2 - 8, TILE_SIZE - 8);
    ctx.strokeStyle = '#eab308';
    ctx.strokeRect(21 * TILE_SIZE + 4, 2 * TILE_SIZE + 4, TILE_SIZE * 2 - 8, TILE_SIZE - 8);
    ctx.fillStyle = '#854d0e';
    ctx.font = '700 9px monospace';
    ctx.fillText('GEN-01 / UPS', 22 * TILE_SIZE, 2.55 * TILE_SIZE);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fillRect(27 * TILE_SIZE + 4, 2 * TILE_SIZE + 4, TILE_SIZE * 2 - 8, TILE_SIZE - 8);
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(27 * TILE_SIZE + 4, 2 * TILE_SIZE + 4, TILE_SIZE * 2 - 8, TILE_SIZE - 8);
    ctx.fillStyle = '#0369a1';
    ctx.fillText('ISP / ONT', 28 * TILE_SIZE, 2.55 * TILE_SIZE);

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
    ctx.fillText(`SALA IDF — PISO ${curFloor} (33×9)`, 16.5 * TILE_SIZE, 1.35 * TILE_SIZE);
    ctx.fillText(floorMeta.leftRoom, 8.5 * TILE_SIZE, 9.4 * TILE_SIZE);
    ctx.fillText(floorMeta.rightRoom, 24.5 * TILE_SIZE, 9.4 * TILE_SIZE);
  }

  // Left-wall Elevator
  {
    const elevTopRow = curFloor === 'B1' ? 7 : 15;
    const elevKey =
      elevatorDoorState === 'open'
        ? 'ELEV_OPEN'
        : elevatorDoorState === 'opening'
          ? 'ELEV_OPENING'
          : 'ELEV_CLOSED';
    const elevImg = assets.wallImgs[elevKey];
    if (elevImg && elevImg.complete && elevImg.naturalWidth > 0) {
      ctx.drawImage(elevImg, 0, elevTopRow * TILE_SIZE, TILE_SIZE, TILE_SIZE * 2);
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, elevTopRow * TILE_SIZE, TILE_SIZE, TILE_SIZE * 2);
    }
    ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
    ctx.fillRect(4, (elevTopRow + 2) * TILE_SIZE - 12, TILE_SIZE - 8, 10);
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 8px monospace';
    ctx.fillText('ELEV', TILE_SIZE / 2, (elevTopRow + 2) * TILE_SIZE - 4);
  }

  // 1b. Fixed Wall Faceplate Slots
  const faceplatesList = Object.values(state.faceplates || {}).filter(
    (fp) => !fp.floor || fp.floor === curFloor
  );
  for (const fp of faceplatesList) {
    const fx = fp.tx * TILE_SIZE;
    const fy = fp.ty * TILE_SIZE;
    const ports = Object.values(fp.ports || {});
    const occupied = ports.filter((pt) => Boolean(pt.deviceId)).length;

    if (fp.status === 'INSTALLED') {
      const fpImg = occupied > 0 ? assets.wallImgs.FP_PARCIAL : assets.wallImgs.FP_VACIO;
      if (fpImg && fpImg.complete && fpImg.naturalWidth > 0) {
        ctx.drawImage(fpImg, fx + 3, fy + 5, TILE_SIZE - 6, Math.round((TILE_SIZE - 6) * (40 / 48)));
      }
    } else {
      const stImg = assets.wallImgs[fp.status];
      if (stImg && stImg.complete && stImg.naturalWidth > 0) {
        ctx.drawImage(stImg, fx, fy, TILE_SIZE, TILE_SIZE);
      }
      if (fp.status === 'EMPTY_WALL') {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(fx + 6, fy + 6, TILE_SIZE - 12, TILE_SIZE - 12);
        ctx.restore();
      }
    }

    if (state.placementMode && fp.status !== 'INSTALLED') {
      ctx.save();
      ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
      ctx.fillRect(fx + 2, fy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(fx + 3, fy + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.restore();
    }

    const badge = fp.status === 'INSTALLED' ? `${fp.label} ${occupied}/6` : fp.label;
    ctx.font = '700 8px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.88)';
    ctx.fillRect(fx + 2, fy + TILE_SIZE - 12, TILE_SIZE - 4, 10);
    ctx.fillStyle =
      fp.status !== 'INSTALLED'
        ? '#facc15'
        : occupied >= 6
          ? '#f87171'
          : occupied > 0
            ? '#4ade80'
            : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(badge, fx + TILE_SIZE / 2, fy + TILE_SIZE - 4);
  }

  // 1.8 Electrical Conduit Layer (under PCs/Rack/Player when Electrician Kit [V] is active)
  const dynamicPcs = getPcNodesForFloor(state.devices, state.desks, curFloor);
  const incompleteDesks = getIncompleteDesksForFloor(state.desks, curFloor);

  if (state.electricianMode) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const boxesOnFloor = Object.values(state.breakerBoxes || {}).filter((b) => b.floor === curFloor);
    const focusedPcId = currentTarget?.kind === 'pc' ? currentTarget.deviceId : null;
    const focusedBoxId = currentTarget?.kind === 'breaker' ? currentTarget.boxId : null;

    ctx.strokeStyle = 'rgba(217, 119, 6, 0.35)';
    ctx.lineWidth = 3;
    for (const box of boxesOnFloor) {
      const bx = box.tx * TILE_SIZE + TILE_SIZE / 2;
      const by = box.ty * TILE_SIZE + TILE_SIZE / 2;
      const wallPipeX = (box.tx - 0.5) * TILE_SIZE;
      const maxRowY = Math.max(box.ty, ...Object.values(box.breakers || {}).map((s) => s.rowY));
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(wallPipeX, by);
      ctx.lineTo(wallPipeX, (maxRowY + 1) * TILE_SIZE - 8);
      ctx.stroke();
    }

    for (const pc of dynamicPcs) {
      const dev = state.devices[pc.deviceId];
      if (dev && dev.pduConnected === false) continue;
      const box = boxesOnFloor.find((b) => {
        if (b.room.startsWith('IDF')) return false;
        const sameSide = (pc.tx >= 16) === (b.tx >= 20);
        const sameHalf = curFloor !== 'B1' || (pc.ty >= 16) === (b.ty >= 16);
        return sameSide && sameHalf;
      });
      if (!box) continue;

      const slots = Object.values(box.breakers || {});
      const slot = slots.find((s) => s.rowY === pc.ty) || slots[0];
      const circuitOn = box.mainSwitchOn && (!slot || slot.status === 'ON');
      const pcPowered = dev ? dev.powered : circuitOn;
      const isFocused = focusedPcId === pc.deviceId || focusedBoxId === box.boxId;

      const bx = box.tx * TILE_SIZE + TILE_SIZE / 2;
      const by = box.ty * TILE_SIZE + TILE_SIZE / 2;
      const wallPipeX = (box.tx - 0.5) * TILE_SIZE;
      const px = pc.tx * TILE_SIZE + TILE_SIZE / 2;
      const py = (pc.ty + 1) * TILE_SIZE - 6;
      const rowCorridorY = (pc.ty + 1) * TILE_SIZE - 2;

      const strokeColor = isFocused
        ? slot?.status === 'BURNED' || !box.mainSwitchOn
          ? '#ef4444'
          : circuitOn && pcPowered
            ? '#eab308'
            : '#f97316'
        : slot?.status === 'BURNED' || !box.mainSwitchOn
          ? 'rgba(239, 68, 68, 0.35)'
          : circuitOn && pcPowered
            ? 'rgba(217, 119, 6, 0.38)'
            : 'rgba(249, 115, 22, 0.35)';

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isFocused ? 3 : 1.5;
      ctx.setLineDash(circuitOn && pcPowered ? [] : [5, 4]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, rowCorridorY);
      ctx.lineTo(wallPipeX, rowCorridorY);
      ctx.lineTo(wallPipeX, by);
      ctx.lineTo(bx, by);
      ctx.stroke();

      if (isFocused) {
        ctx.setLineDash([]);
        ctx.fillStyle = strokeColor;
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '700 8px monospace';
        ctx.fillStyle = 'rgba(9, 13, 22, 0.9)';
        ctx.fillRect(px - 32, rowCorridorY + 2, 64, 11);
        ctx.fillStyle = circuitOn && pcPowered ? '#fef08a' : '#fca5a5';
        ctx.textAlign = 'center';
        const tag = circuitOn && pcPowered
          ? `${box.label}:${(slot?.slotId || 'b1').toUpperCase()} ON`
          : `${box.label}: SIN LUZ`;
        ctx.fillText(tag, px, rowCorridorY + 10);
      }
    }

    {
      const isB1 = curFloor === 'B1';
      const targetBox = boxesOnFloor.find((b) => b.boxId === (isB1 ? 'BOX-B1-SRV' : `BOX-${curFloor}-IDF`));
      const ups = state.upsUnits?.[isB1 ? 'UPS-MDF-01' : `UPS-${curFloor}-IDF`];
      const rackTargets = isB1 ? [RACK_NODE] : IDF_RACKS;
      if (targetBox && ups) {
        const slot = targetBox.breakers?.['b1'];
        const acOn = targetBox.mainSwitchOn && (!slot || slot.status === 'ON');
        const upsFeeding = ups.status !== 'OFF' && ups.status !== 'FAULT';
        const isFocused = focusedBoxId === targetBox.boxId || currentTarget?.kind === 'rack';

        const bx = targetBox.tx * TILE_SIZE + TILE_SIZE / 2;
        const by = targetBox.ty * TILE_SIZE + TILE_SIZE / 2;
        const wallPipeX = (targetBox.tx - 0.5) * TILE_SIZE;
        const ux = ups.tx * TILE_SIZE + TILE_SIZE / 2;
        const uy = (ups.ty + 1) * TILE_SIZE - 4;

        ctx.strokeStyle = isFocused
          ? acOn ? '#eab308' : '#ef4444'
          : acOn ? 'rgba(217, 119, 6, 0.42)' : 'rgba(239, 68, 68, 0.38)';
        ctx.lineWidth = isFocused ? 3 : 2;
        ctx.setLineDash(acOn ? [] : [5, 4]);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(wallPipeX, by);
        ctx.lineTo(wallPipeX, uy);
        ctx.lineTo(ux, uy);
        ctx.stroke();

        ctx.strokeStyle = isFocused
          ? upsFeeding ? '#22c55e' : '#ef4444'
          : upsFeeding ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.38)';
        ctx.setLineDash(upsFeeding ? [] : [5, 4]);
        for (const rackTarget of rackTargets) {
          const rx = rackTarget.tx * TILE_SIZE + TILE_SIZE / 2;
          const ry = (rackTarget.ty + 1) * TILE_SIZE - 4;
          ctx.beginPath();
          ctx.moveTo(ux, uy);
          ctx.lineTo(rx, ry);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // 2. Placement Losetas (builder-kit)
  if (state.placementMode) {
    const aimed = getAimedTile(player.x, player.y, player.dir);
    const libreImg = assets.wallImgs.LOSETA_LIBRE;
    const ocupadaImg = assets.wallImgs.LOSETA_OCUPADA;
    const selImg = assets.wallImgs.LOSETA_SELECCION;
    for (let r = 1; r < curRows - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (!isGridStationSlot(curFloor, c, r)) continue;
        const isOccupied =
          dynamicPcs.some((pc) => pc.tx === c && pc.ty === r) ||
          incompleteDesks.some((dk) => dk.tx === c && dk.ty === r);
        const isAimed = c === aimed.tx && r === aimed.ty;
        if (isOccupied) {
          if (ocupadaImg && ocupadaImg.complete && ocupadaImg.naturalWidth > 0) {
            ctx.drawImage(ocupadaImg, c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
          }
        } else {
          const img = isAimed ? selImg : libreImg;
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE);
          }
        }
      }
    }
  }

  // 2a. Composable Workstation Desks (pixel-art layers)
  for (const dk of incompleteDesks) {
    const ox = dk.tx * TILE_SIZE;
    const oy = dk.ty * TILE_SIZE;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(ox + TILE_SIZE / 2, oy + TILE_SIZE - 4, TILE_SIZE * 0.4, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    const baseImg = assets.wallImgs.DESK_BASE;
    const towerImg = assets.wallImgs.DESK_TOWER;
    const monImg = assets.wallImgs.DESK_MONITOR;
    const perImg = assets.wallImgs.DESK_PERIPHERALS;

    if (baseImg && baseImg.complete && baseImg.naturalWidth > 0) {
      ctx.drawImage(baseImg, ox, oy, TILE_SIZE, TILE_SIZE);
      if (dk.deviceId && towerImg?.complete && towerImg.naturalWidth > 0) {
        ctx.drawImage(towerImg, ox, oy, TILE_SIZE, TILE_SIZE);
      }
      if (dk.hasMonitor && monImg?.complete && monImg.naturalWidth > 0) {
        ctx.drawImage(monImg, ox, oy, TILE_SIZE, TILE_SIZE);
      }
      if (dk.hasPeripherals && perImg?.complete && perImg.naturalWidth > 0) {
        ctx.drawImage(perImg, ox, oy, TILE_SIZE, TILE_SIZE);
      }
    } else {
      ctx.fillStyle = '#d8d2c4';
      ctx.fillRect(ox + 6, oy + 12, TILE_SIZE - 12, TILE_SIZE - 20);
    }

    const tag = !dk.deviceId && !dk.hasMonitor && !dk.hasPeripherals
      ? 'MESA'
      : `${dk.deviceId ? 'PC' : '-'}/${dk.hasMonitor ? 'MON' : '-'}/${dk.hasPeripherals ? 'PER' : '-'}`;
    ctx.font = '700 7px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.9)';
    ctx.fillRect(ox + 5, oy + TILE_SIZE - 11, TILE_SIZE - 10, 9);
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.fillText(tag, ox + TILE_SIZE / 2, oy + TILE_SIZE - 4);
  }

  // 2b. Complete 1x1 PC Nodes
  const pcImg = assets.pcSprite;
  for (const pc of dynamicPcs) {
    const ox = pc.tx * TILE_SIZE;
    const oy = pc.ty * TILE_SIZE;
    const dev = state.devices[pc.deviceId];
    const isPowered = dev ? dev.powered : true;

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(ox + TILE_SIZE / 2, oy + TILE_SIZE - 4, TILE_SIZE * 0.4, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (pcImg && pcImg.complete && pcImg.naturalWidth > 0) {
      ctx.drawImage(pcImg, ox + 2, oy + 1, TILE_SIZE - 4, TILE_SIZE - 5);
    } else {
      ctx.fillStyle = isPowered ? '#13312a' : '#1b1f23';
      ctx.fillRect(ox + 6, oy + 6, TILE_SIZE - 12, TILE_SIZE - 12);
    }

    ctx.fillStyle = isPowered ? '#4ade80' : '#ef4444';
    ctx.fillRect(ox + TILE_SIZE - 10, oy + 5, 4, 4);

    ctx.font = '700 8px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.88)';
    ctx.fillRect(ox + 4, oy + TILE_SIZE - 12, TILE_SIZE - 8, 10);
    ctx.fillStyle = isPowered ? '#4ade80' : '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pc.shortLabel, ox + TILE_SIZE / 2, oy + TILE_SIZE - 7);
    ctx.textBaseline = 'alphabetic';
  }

  // 2c. Server / IDF Rack Nodes
  {
    const rackList = curFloor === 'B1' ? [RACK_NODE] : IDF_RACKS;
    const rackImg = assets.rackSprite;
    const servers = Object.values(state.devices).filter((d) =>
      curFloor === 'B1'
        ? d.osMode === 'server' || d.type === 'server'
        : d.floor === curFloor && (d.type === 'switch' || d.type === 'router')
    );
    const anyServerUp = servers.some((d) => d.powered);

    for (const rackDrawNode of rackList) {
      const rx = rackDrawNode.tx * TILE_SIZE;
      const ry = rackDrawNode.ty * TILE_SIZE;

      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(rx + TILE_SIZE / 2, ry + TILE_SIZE - 3, TILE_SIZE * 0.38, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawH = Math.round(TILE_SIZE * 1.25);
      const drawW = Math.round(drawH * (128 / 192));
      const dx = Math.round(rx + (TILE_SIZE - drawW) / 2);
      const dy = Math.round(ry + TILE_SIZE - drawH - 2);

      if (rackImg && rackImg.complete && rackImg.naturalWidth > 0) {
        ctx.drawImage(rackImg, dx, dy, drawW, drawH);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(dx, dy, drawW, drawH);
      }

      ctx.fillStyle = anyServerUp ? '#4ade80' : '#ef4444';
      ctx.fillRect(rx + TILE_SIZE - 10, ry + 4, 4, 4);

      ctx.font = '700 8px monospace';
      ctx.fillStyle = 'rgba(9,13,22,0.88)';
      ctx.fillRect(rx + 4, ry + TILE_SIZE - 12, TILE_SIZE - 8, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rackDrawNode.shortLabel, rx + TILE_SIZE / 2, ry + TILE_SIZE - 7);
      ctx.textBaseline = 'alphabetic';
    }
  }

  // 2.6 Electrical Breaker Boxes & UPS Units
  for (const box of Object.values(state.breakerBoxes || {})) {
    if (box.floor !== curFloor) continue;
    const bx = box.tx * TILE_SIZE;
    const by = box.ty * TILE_SIZE;
    const slots = Object.values(box.breakers || {});
    const hasBurned = !box.mainSwitchOn || slots.some((s) => s.status === 'BURNED');
    const hasTripped = slots.some((s) => s.status === 'TRIPPED' || s.status === 'OFF');
    const ledColor = hasBurned ? '#ef4444' : hasTripped ? '#fbbf24' : '#4ade80';

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx + 7, by + 5, TILE_SIZE - 14, TILE_SIZE - 12);
    ctx.strokeStyle = state.electricianMode ? '#facc15' : '#475569';
    ctx.lineWidth = state.electricianMode ? 2 : 1;
    ctx.strokeRect(bx + 7, by + 5, TILE_SIZE - 14, TILE_SIZE - 12);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bx + 11, by + 10, TILE_SIZE - 22, TILE_SIZE - 24);
    ctx.fillStyle = ledColor;
    ctx.fillRect(bx + TILE_SIZE - 14, by + 8, 4, 4);
    ctx.fillStyle = '#facc15';
    ctx.font = '700 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚡', bx + TILE_SIZE / 2, by + 23);

    ctx.font = '700 7px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.9)';
    ctx.fillRect(bx + 2, by + TILE_SIZE - 11, TILE_SIZE - 4, 9);
    ctx.fillStyle = ledColor;
    ctx.fillText(box.label.replace('CC-', ''), bx + TILE_SIZE / 2, by + TILE_SIZE - 4);
  }

  const upsSheet = assets.wallImgs.UPS_SHEET;
  for (const ups of Object.values(state.upsUnits || {})) {
    if (ups.floor !== curFloor) continue;
    const ux = ups.tx * TILE_SIZE;
    const uy = ups.ty * TILE_SIZE;
    let frame = 6;
    if (ups.status === 'ONLINE') frame = Math.floor(performance.now() / 700) % 2;
    else if (ups.status === 'ON_BATTERY') frame = 2 + (Math.floor(performance.now() / 500) % 2);
    else if (ups.status === 'CRITICAL') frame = 4;
    else if (ups.status === 'FAULT') frame = 5;

    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(ux + TILE_SIZE / 2, uy + TILE_SIZE - 4, TILE_SIZE * 0.36, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (upsSheet && upsSheet.complete && upsSheet.naturalWidth > 0) {
      ctx.drawImage(upsSheet, frame * 128, 0, 128, 128, ux + 2, uy + 2, TILE_SIZE - 4, TILE_SIZE - 6);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(ux + 6, uy + 8, TILE_SIZE - 12, TILE_SIZE - 14);
    }

    const pct = Math.round(ups.batteryPct ?? 100);
    const upsColor = ups.status === 'ONLINE' ? '#4ade80' : ups.status === 'ON_BATTERY' ? '#fbbf24' : '#f87171';
    ctx.font = '700 8px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.9)';
    ctx.fillRect(ux + 4, uy + TILE_SIZE - 11, TILE_SIZE - 8, 10);
    ctx.fillStyle = upsColor;
    ctx.textAlign = 'center';
    ctx.fillText(`UPS ${pct}%`, ux + TILE_SIZE / 2, uy + TILE_SIZE - 3);
  }

  // 3. Remote teammates
  for (const inv of Object.values(state.playerInventories)) {
    if (inv.playerId === state.currentPlayerId) continue;
    const rx = (inv.x / 100) * COLS * TILE_SIZE;
    const ry = (inv.y / 100) * ROWS * TILE_SIZE;
    const acc = inv.equippedAccessory;
    const spriteMode =
      acc === 'electrician-kit'
        ? 'electrician'
        : acc === 'builder-kit'
          ? 'builder'
          : acc === 'casco-rayos-x' || acc === 'xray-glasses'
            ? 'xray'
            : 'none';
    drawPlayer(ctx, rx, ry, 'down', 0, inv.playerName, '#34d399', inv.handsDeviceId, spriteMode, activeAnim, assets);
  }

  // 4. Local Player
  const myCarry = state.playerInventories[state.currentPlayerId]?.handsDeviceId || null;
  const mySpriteMode = state.electricianMode
    ? 'electrician'
    : state.placementMode
      ? 'builder'
      : state.showConduitLayer
        ? 'xray'
        : 'none';
  drawPlayer(
    ctx,
    player.x * TILE_SIZE,
    player.y * TILE_SIZE,
    player.dir,
    player.walkPhase,
    'Tú',
    '#38bdf8',
    myCarry,
    mySpriteMode,
    activeAnim,
    assets
  );

  // 4b. Highlight currently targeted node
  if (currentTarget) {
    let hx = -1;
    let hy = -1;
    if (currentTarget.kind === 'pc') {
      const n = dynamicPcs.find((pc) => pc.deviceId === currentTarget.deviceId);
      if (n) { hx = n.tx; hy = n.ty; }
    } else if (currentTarget.kind === 'desk') {
      const dk = incompleteDesks.find((d) => d.deskId === currentTarget.deskId);
      if (dk) { hx = dk.tx; hy = dk.ty; }
    } else if (currentTarget.kind === 'rack') {
      const rTarget = curFloor === 'B1' ? RACK_NODE : IDF_RACKS[0];
      hx = rTarget.tx; hy = rTarget.ty;
    } else if (currentTarget.kind === 'warehouse') {
      hx = WAREHOUSE_NODE.tx; hy = WAREHOUSE_NODE.ty;
    } else if (currentTarget.kind === 'workbench') {
      hx = WORKBENCH_NODE.tx; hy = WORKBENCH_NODE.ty;
    } else if (currentTarget.kind === 'faceplate') {
      const fp = state.faceplates?.[currentTarget.faceplateId];
      if (fp) { hx = fp.tx; hy = fp.ty; }
    } else if (currentTarget.kind === 'breaker') {
      const bx = state.breakerBoxes?.[currentTarget.boxId];
      if (bx) { hx = bx.tx; hy = bx.ty; }
    } else if (currentTarget.kind === 'elevator') {
      hx = 0; hy = curFloor === 'B1' ? 8 : 16;
    }
    if (hx >= 0 && hy >= 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(hx * TILE_SIZE + 1, hy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.restore();
    }
  }

  // 5. Overhead Conduit / Network Cable Layer (xray-glasses [1]+[V])
  if (state.showConduitLayer) {
    ctx.save();
    if (curFloor !== 'B1') {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
      ctx.lineWidth = 4;
      for (const railCol of [1, 17]) {
        const rx = railCol * TILE_SIZE + TILE_SIZE / 2;
        const endX = (railCol === 1 ? 14 : 30) * TILE_SIZE + TILE_SIZE / 2;
        ctx.beginPath();
        ctx.moveTo(rx, 9.5 * TILE_SIZE);
        ctx.lineTo(endX, 9.5 * TILE_SIZE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx, 9.5 * TILE_SIZE);
        ctx.lineTo(rx, 21.5 * TILE_SIZE);
        ctx.stroke();
        for (const rowY of [11.5, 13.5, 19.5, 21.5]) {
          ctx.beginPath();
          ctx.moveTo(rx, rowY * TILE_SIZE);
          ctx.lineTo(endX, rowY * TILE_SIZE);
          ctx.stroke();
        }
      }
    }

    const focusedPcId = currentTarget?.kind === 'pc' ? currentTarget.deviceId : null;
    const focusedFpId = currentTarget?.kind === 'faceplate' ? currentTarget.faceplateId : null;

    for (const fp of faceplatesList) {
      const fx = fp.tx * TILE_SIZE + TILE_SIZE / 2;
      const fy = fp.ty * TILE_SIZE + TILE_SIZE / 2;
      const ports = Object.values(fp.ports || {});
      const occupied = ports.filter((pt) => Boolean(pt.deviceId)).length;

      if (fp.role === 'rack' && occupied > 0) {
        const rackTarget = curFloor === 'B1' ? RACK_NODE : fp.tx < 16 ? IDF_RACKS[0] : IDF_RACKS[1];
        const rx = rackTarget.tx * TILE_SIZE + TILE_SIZE / 2;
        const ry = rackTarget.ty * TILE_SIZE + TILE_SIZE / 2;
        const isFocused = currentTarget?.kind === 'rack' || focusedFpId === fp.faceplateId;
        ctx.strokeStyle = isFocused ? '#38bdf8' : 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = isFocused ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(fx, ry);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        continue;
      }

      if (fp.role === 'department') {
        const trunkFp = ports.find((pt) => pt.trunkFaceplateId)?.trunkFaceplateId;
        const outFp = trunkFp ? state.faceplates?.[trunkFp] : null;
        if (outFp && (!outFp.floor || outFp.floor === curFloor) && occupied > 0) {
          const ox = outFp.tx * TILE_SIZE + TILE_SIZE / 2;
          const oy = outFp.ty * TILE_SIZE + TILE_SIZE / 2;
          const isTrunkFocused = focusedFpId === fp.faceplateId || focusedFpId === outFp.faceplateId;
          ctx.save();
          ctx.strokeStyle = isTrunkFocused ? '#22c55e' : 'rgba(34, 197, 94, 0.35)';
          ctx.lineWidth = isTrunkFocused ? 3 : 1.75;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(ox, oy);
          ctx.stroke();
          ctx.restore();
        }
      }

      for (const pt of ports) {
        if (!pt.deviceId) continue;
        const pcNode = dynamicPcs.find((pc) => pc.deviceId === pt.deviceId);
        if (!pcNode) continue;
        const px = pcNode.tx * TILE_SIZE + TILE_SIZE / 2;
        const py = pcNode.ty * TILE_SIZE + TILE_SIZE / 2;
        const dev = state.devices[pcNode.deviceId];
        const linkUp = dev?.interfaces?.eth0?.linkUp;
        const isFocused = focusedPcId === pcNode.deviceId || focusedFpId === fp.faceplateId;

        const rowCorridorY = (pcNode.ty - 1) * TILE_SIZE + TILE_SIZE / 2;
        const wallRailX = (pcNode.tx >= 16 ? 17 : 1) * TILE_SIZE + TILE_SIZE / 2;
        const wallRailY = (fp.ty + 1) * TILE_SIZE + TILE_SIZE / 2;

        ctx.strokeStyle = isFocused
          ? pt.cableHealth <= 0 ? '#ef4444' : linkUp ? '#38bdf8' : '#f59e0b'
          : 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = isFocused ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, rowCorridorY);
        if (Math.abs(pcNode.ty - fp.ty) <= 2) {
          ctx.lineTo(fx, rowCorridorY);
          ctx.lineTo(fx, fy);
        } else {
          ctx.lineTo(wallRailX, rowCorridorY);
          ctx.lineTo(wallRailX, wallRailY);
          ctx.lineTo(fx, wallRailY);
          ctx.lineTo(fx, fy);
        }
        ctx.stroke();

        if (isFocused) {
          ctx.fillStyle = pt.cableHealth <= 0 ? '#ef4444' : linkUp ? '#38bdf8' : '#f59e0b';
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = '700 9px monospace';
          ctx.fillStyle = 'rgba(9, 13, 22, 0.9)';
          ctx.fillRect(px - 28, rowCorridorY - 14, 56, 12);
          ctx.fillStyle = '#e0f2fe';
          ctx.textAlign = 'center';
          ctx.fillText(`${fp.label}:${pt.portId}`, px, rowCorridorY - 5);
        }
      }
    }
    ctx.restore();
  }

  ctx.restore();
}
