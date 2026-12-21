import { Faceplate } from '../../../types/simulation';
import {
  FloorId,
  IDF_RACK_NODE,
  IDF_RACKS,
  InteractTarget,
  RACK_NODE,
  TILE_SIZE,
  WorldInteractionState,
} from '../interactions';
import type { PcGridNode } from '../renderer';

/**
 * Draws electrical conduits (when Electrician Kit is active) under PCs, racks, and player.
 */
export function renderElectricalConduits(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  dynamicPcs: PcGridNode[],
  currentTarget: InteractTarget | null,
  state: WorldInteractionState
): void {
  if (!state.electricianMode) return;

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
      const tag =
        circuitOn && pcPowered
          ? `${box.label}:${(slot?.slotId || 'b1').toUpperCase()} ON`
          : `${box.label}: SIN LUZ`;
      ctx.fillText(tag, px, rowCorridorY + 10);
    }
  }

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
      ? acOn
        ? '#eab308'
        : '#ef4444'
      : acOn
        ? 'rgba(217, 119, 6, 0.42)'
        : 'rgba(239, 68, 68, 0.38)';
    ctx.lineWidth = isFocused ? 3 : 2;
    ctx.setLineDash(acOn ? [] : [5, 4]);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(wallPipeX, by);
    ctx.lineTo(wallPipeX, uy);
    ctx.lineTo(ux, uy);
    ctx.stroke();

    ctx.strokeStyle = isFocused
      ? upsFeeding
        ? '#22c55e'
        : '#ef4444'
      : upsFeeding
        ? 'rgba(34, 197, 94, 0.45)'
        : 'rgba(239, 68, 68, 0.38)';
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
  ctx.restore();
}

/**
 * Draws overhead network conduits and patch cables when X-ray glasses mode is active.
 */
export function renderXrayNetworkLayer(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  faceplatesList: Faceplate[],
  dynamicPcs: PcGridNode[],
  currentTarget: InteractTarget | null,
  state: WorldInteractionState
): void {
  if (!state.showConduitLayer) return;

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
      const rackTarget = curFloor === 'B1' ? RACK_NODE : IDF_RACK_NODE;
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
      if (outFp && (!outFp.floor || outFp.floor === curFloor)) {
        const ox = outFp.tx * TILE_SIZE + TILE_SIZE / 2;
        const oy = outFp.ty * TILE_SIZE + TILE_SIZE / 2;
        const isTrunkFocused = focusedFpId === fp.faceplateId || focusedFpId === outFp.faceplateId;
        const anyPortLinkUp = ports.some(
          (pt) => pt.deviceId && Boolean(state.devices[pt.deviceId]?.interfaces?.eth0?.linkUp)
        );
        ctx.save();
        ctx.strokeStyle = anyPortLinkUp
          ? isTrunkFocused
            ? '#22c55e'
            : 'rgba(34, 197, 94, 0.4)'
          : isTrunkFocused
            ? '#94a3b8'
            : 'rgba(148, 163, 184, 0.38)';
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
      if (
        (state.pendingCable?.fromKind === 'faceplate_port' &&
          state.pendingCable.faceplateId === fp.faceplateId &&
          state.pendingCable.portId === pt.portId) ||
        (state.pendingCable?.fromKind === 'pc' && state.pendingCable.deviceId === pt.deviceId)
      ) {
        continue;
      }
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
        ? pt.cableHealth <= 0
          ? '#ef4444'
          : linkUp
            ? '#38bdf8'
            : '#f59e0b'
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
