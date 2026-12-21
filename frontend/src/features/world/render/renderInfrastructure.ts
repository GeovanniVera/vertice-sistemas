import { Faceplate } from '../../../types/simulation';
import {
  COLS,
  Direction,
  FloorId,
  getAimedTile,
  getFloorRows,
  IDF_RACKS,
  isGridStationSlot,
  RACK_NODE,
  TILE_SIZE,
  WorldInteractionState,
} from '../interactions';
import type { IncompleteDeskNode, PcGridNode, WorldAssets } from '../renderer';

/**
 * Draws wall faceplates, placement grid losetas, desks, PC workstations, racks, breaker boxes, and UPS units.
 */
export function renderFaceplates(
  ctx: CanvasRenderingContext2D,
  faceplatesList: Faceplate[],
  player: { x: number; y: number },
  state: WorldInteractionState,
  assets: WorldAssets
): void {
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

    const isPendingFpTarget =
      state.pendingCable?.fromKind === 'faceplate_port' &&
      state.pendingCable.faceplateId === fp.faceplateId;
    const isFreeFpForConnecting =
      state.pendingCable?.mode === 'connecting' &&
      state.pendingCable.fromKind === 'pc' &&
      fp.role === 'department' &&
      fp.status === 'INSTALLED' &&
      occupied < 6;

    if (isPendingFpTarget) {
      const dist = Math.hypot(player.x - (fp.tx + 0.5), player.y - (fp.ty + 0.5));
      const isNear = dist <= 4.0;
      ctx.save();
      ctx.fillStyle = isNear ? 'rgba(250, 204, 21, 0.34)' : 'rgba(250, 204, 21, 0.16)';
      ctx.fillRect(fx + 1, fy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = isNear ? 3 : 2;
      if (!isNear) ctx.setLineDash([4, 3]);
      ctx.strokeRect(fx + 2, fy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.restore();
    } else if (isFreeFpForConnecting) {
      ctx.save();
      ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.fillRect(fx + 2, fy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(fx + 2, fy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.restore();
    }

    const badge = fp.status === 'INSTALLED' ? `${fp.label} ${occupied}/6` : fp.label;
    ctx.font = '700 8px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.88)';
    ctx.fillRect(fx + 2, fy + TILE_SIZE - 12, TILE_SIZE - 4, 10);
    ctx.fillStyle = isPendingFpTarget
      ? '#facc15'
      : fp.status !== 'INSTALLED'
        ? '#facc15'
        : occupied >= 6
          ? '#f87171'
          : occupied > 0
            ? '#4ade80'
            : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(badge, fx + TILE_SIZE / 2, fy + TILE_SIZE - 4);
  }
}

export function renderPlacementAndWorkstations(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  player: { x: number; y: number; dir: Direction },
  dynamicPcs: PcGridNode[],
  incompleteDesks: IncompleteDeskNode[],
  state: WorldInteractionState,
  assets: WorldAssets
): void {
  const curRows = getFloorRows(curFloor);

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

    const tag =
      !dk.deviceId && !dk.hasMonitor && !dk.hasPeripherals
        ? 'MESA'
        : `${dk.deviceId ? 'PC' : '-'}/${dk.hasMonitor ? 'MON' : '-'}/${dk.hasPeripherals ? 'PER' : '-'}`;
    ctx.font = '700 7px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.9)';
    ctx.fillRect(ox + 5, oy + TILE_SIZE - 11, TILE_SIZE - 10, 9);
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.fillText(tag, ox + TILE_SIZE / 2, oy + TILE_SIZE - 4);
  }

  const pcImg = assets.pcSprite;
  for (const pc of dynamicPcs) {
    const ox = pc.tx * TILE_SIZE;
    const oy = pc.ty * TILE_SIZE;
    const dev = state.devices[pc.deviceId];
    const hasPower = dev ? (dev.hasPower ?? true) : true;
    const isPowered = dev ? hasPower && dev.powered : true;

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(ox + TILE_SIZE / 2, oy + TILE_SIZE - 4, TILE_SIZE * 0.4, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (pcImg && pcImg.complete && pcImg.naturalWidth > 0) {
      if (!hasPower) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(pcImg, ox + 2, oy + 1, TILE_SIZE - 4, TILE_SIZE - 5);
        ctx.restore();
      } else {
        ctx.drawImage(pcImg, ox + 2, oy + 1, TILE_SIZE - 4, TILE_SIZE - 5);
      }
    } else {
      ctx.fillStyle = !hasPower ? '#090b0d' : isPowered ? '#13312a' : '#1b1f23';
      ctx.fillRect(ox + 6, oy + 6, TILE_SIZE - 12, TILE_SIZE - 12);
    }

    if (!hasPower) {
      ctx.fillStyle = '#050608';
      ctx.fillRect(ox + 12, oy + 9, TILE_SIZE - 24, 12);
    } else if (!isPowered) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fillRect(ox + 12, oy + 9, TILE_SIZE - 24, 12);
    }

    ctx.fillStyle = !hasPower ? '#1e293b' : isPowered ? '#4ade80' : '#f59e0b';
    ctx.fillRect(ox + TILE_SIZE - 10, oy + 5, 4, 4);

    const isPendingPcTarget =
      state.pendingCable?.fromKind === 'pc' && state.pendingCable.deviceId === pc.deviceId;
    const isPcFreeForConnecting =
      state.pendingCable?.mode === 'connecting' &&
      state.pendingCable.fromKind === 'faceplate_port' &&
      !dev?.interfaces?.eth0?.cableAttached &&
      !Object.values(state.faceplates || {}).some(
        (f) => f.role === 'department' && Object.values(f.ports || {}).some((pt) => pt.deviceId === pc.deviceId)
      );

    if (isPendingPcTarget) {
      const dist = Math.hypot(player.x - (pc.tx + 0.5), player.y - (pc.ty + 0.5));
      const isNear = dist <= 4.0;
      ctx.save();
      ctx.fillStyle = isNear ? 'rgba(250, 204, 21, 0.30)' : 'rgba(250, 204, 21, 0.14)';
      ctx.fillRect(ox + 1, oy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = isNear ? 3 : 2;
      if (!isNear) ctx.setLineDash([4, 3]);
      ctx.strokeRect(ox + 2, oy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.restore();
    } else if (isPcFreeForConnecting) {
      ctx.save();
      ctx.fillStyle = 'rgba(74, 222, 128, 0.12)';
      ctx.fillRect(ox + 2, oy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(ox + 2, oy + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.restore();
    }

    ctx.font = '700 8px monospace';
    ctx.fillStyle = 'rgba(9,13,22,0.88)';
    ctx.fillRect(ox + 4, oy + TILE_SIZE - 12, TILE_SIZE - 8, 10);
    ctx.fillStyle = isPendingPcTarget ? '#facc15' : !hasPower ? '#64748b' : isPowered ? '#4ade80' : '#fbbf24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pc.shortLabel, ox + TILE_SIZE / 2, oy + TILE_SIZE - 7);
    ctx.textBaseline = 'alphabetic';
  }
}

export function renderRacksAndPowerUnits(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  state: WorldInteractionState,
  assets: WorldAssets
): void {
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
}
