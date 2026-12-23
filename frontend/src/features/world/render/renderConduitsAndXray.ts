import { Faceplate } from '../../../types/simulation';
import {
  FLOOR_CAD_LAYERS,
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
 * Finds the shortest orthogonal path between two tiles walking only through CAD conduit cells (e.g. 'Q' or 'J').
 */
function findGridConduitPath(
  layerGrid: string[][],
  conduitCode: string,
  sx: number,
  sy: number,
  tx: number,
  ty: number
): Array<{ x: number; y: number }> | null {
  const rows = layerGrid.length;
  const cols = layerGrid[0]?.length || 0;
  const key = (x: number, y: number) => `${x},${y}`;
  const q: Array<Array<{ x: number; y: number }>> = [[{ x: sx, y: sy }]];
  const visited = new Set<string>([key(sx, sy)]);
  const dirs = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];
  while (q.length > 0) {
    const path = q.shift()!;
    const cur = path[path.length - 1];
    if (cur.x === tx && cur.y === ty) return path;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const k = key(nx, ny);
      if (visited.has(k)) continue;
      const isTarget = nx === tx && ny === ty;
      if (!isTarget && layerGrid[ny]?.[nx] !== conduitCode) continue;
      visited.add(k);
      q.push([...path, { x: nx, y: ny }]);
    }
  }
  return null;
}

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

  // Use CAD layer 1 ('J') internally for routing electrical lines without drawing raw guide squares
  const layer1 = FLOOR_CAD_LAYERS[curFloor]?.['1'] || [];
  const boxesOnFloor = Object.values(state.breakerBoxes || {}).filter((b) => b.floor === curFloor);
  const focusedPcId = currentTarget?.kind === 'pc' ? currentTarget.deviceId : null;
  const focusedBoxId = currentTarget?.kind === 'breaker' ? currentTarget.boxId : null;

  // Draw main/riser feeder lines: from BOX-MAIN on B1, or decorative corridor riser box on P1-P3
  const mainBox = state.breakerBoxes?.['BOX-MAIN'];
  const floorFeederId = `b-${curFloor}`;
  const feederSlot = mainBox?.breakers?.[floorFeederId];
  const floorFeederOn = !mainBox || (mainBox.mainSwitchOn && (!feederSlot || feederSlot.status === 'ON'));

  let riserX = 0;
  let riserY = 0;
  if (curFloor === 'B1' && mainBox) {
    riserX = mainBox.tx * TILE_SIZE + TILE_SIZE / 2;
    riserY = mainBox.ty * TILE_SIZE + TILE_SIZE / 2;
  } else {
    // Decorative non-functional corridor riser box on P1/P2/P3 at (2, 9)
    const rx = 2 * TILE_SIZE;
    const ry = 9 * TILE_SIZE;
    riserX = rx + TILE_SIZE / 2;
    riserY = ry + TILE_SIZE / 2;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(rx + 9, ry + 7, TILE_SIZE - 18, TILE_SIZE - 14);
    ctx.strokeStyle = floorFeederOn ? '#eab308' : '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rx + 9, ry + 7, TILE_SIZE - 18, TILE_SIZE - 14);
    ctx.fillStyle = floorFeederOn ? '#facc15' : '#ef4444';
    ctx.font = '700 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AC-' + curFloor, riserX, ry + TILE_SIZE - 9);
  }

  ctx.strokeStyle = floorFeederOn ? 'rgba(234, 179, 8, 0.5)' : 'rgba(239, 68, 68, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash(floorFeederOn ? [] : [6, 4]);
  for (const box of boxesOnFloor) {
    if (box.boxId === 'BOX-MAIN') continue;
    const bx = box.tx * TILE_SIZE + TILE_SIZE / 2;
    const by = box.ty * TILE_SIZE + TILE_SIZE / 2;
    ctx.beginPath();
    ctx.moveTo(riserX, riserY);
    ctx.lineTo(riserX, by);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Highlight all potential PC ('F') slots (gray square when empty) and draw their pre-wired J conduit lines
  const layer3 = FLOOR_CAD_LAYERS[curFloor]?.['3'] || [];
  const activePcSet = new Set(dynamicPcs.map((p) => `${p.tx},${p.ty}`));
  for (let r = 0; r < layer3.length; r++) {
    for (let c = 0; c < (layer3[r]?.length || 0); c++) {
      if (layer3[r][c] !== 'F') continue;
      if (activePcSet.has(`${c},${r}`)) continue;
      const box = boxesOnFloor.find((b) => {
        if (b.room.startsWith('IDF') || b.boxId === 'BOX-MAIN') return false;
        const sameSide = (c >= 19) === (b.tx >= 20);
        const sameHalf = curFloor !== 'B1' || (r >= 20) === (b.ty >= 20);
        return sameSide && sameHalf;
      });
      if (box) {
        const jPath = findGridConduitPath(layer1, 'J', box.tx, box.ty, c, r);
        if (jPath && jPath.length >= 2) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1.25;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(jPath[0].x * TILE_SIZE + TILE_SIZE / 2, jPath[0].y * TILE_SIZE + TILE_SIZE / 2);
          for (let k = 1; k < jPath.length; k++) {
            ctx.lineTo(jPath[k].x * TILE_SIZE + TILE_SIZE / 2, jPath[k].y * TILE_SIZE + TILE_SIZE / 2);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(c * TILE_SIZE + 8, r * TILE_SIZE + 8, TILE_SIZE - 16, TILE_SIZE - 16);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(c * TILE_SIZE + 8, r * TILE_SIZE + 8, TILE_SIZE - 16, TILE_SIZE - 16);
    }
  }

  for (const pc of dynamicPcs) {
    const dev = state.devices[pc.deviceId];
    if (dev && dev.pduConnected === false) continue;
    const box = boxesOnFloor.find((b) => {
      if (b.room.startsWith('IDF') || b.boxId === 'BOX-MAIN') return false;
      const sameSide = (pc.tx >= 19) === (b.tx >= 20);
      const sameHalf = curFloor !== 'B1' || (pc.ty >= 20) === (b.ty >= 20);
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
    const jPath = findGridConduitPath(layer1, 'J', box.tx, box.ty, pc.tx, pc.ty);
    ctx.beginPath();
    if (jPath && jPath.length >= 2) {
      ctx.moveTo(jPath[0].x * TILE_SIZE + TILE_SIZE / 2, jPath[0].y * TILE_SIZE + TILE_SIZE / 2);
      for (let k = 1; k < jPath.length; k++) {
        ctx.lineTo(jPath[k].x * TILE_SIZE + TILE_SIZE / 2, jPath[k].y * TILE_SIZE + TILE_SIZE / 2);
      }
    } else {
      ctx.moveTo(px, py);
      ctx.lineTo(bx, by);
    }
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
  if (targetBox) {
    const slot = targetBox.breakers?.['b1'];
    const acOn = floorFeederOn && targetBox.mainSwitchOn && (!slot || slot.status === 'ON');
    const isFocused = focusedBoxId === targetBox.boxId || currentTarget?.kind === 'rack';
    const bx = targetBox.tx * TILE_SIZE + TILE_SIZE / 2;
    const by = targetBox.ty * TILE_SIZE + TILE_SIZE / 2;
    const spineX = 34 * TILE_SIZE + TILE_SIZE / 2;

    // Draw pre-wired potential lines to all 3 rack rows (y = 2, 4, 6) in the exact same style as PC potential lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(spineX, by);
    ctx.lineTo(spineX, 6 * TILE_SIZE + TILE_SIZE / 2);
    for (const rackRow of [2, 4, 6]) {
      const ry = rackRow * TILE_SIZE + TILE_SIZE / 2;
      ctx.moveTo(spineX, ry);
      ctx.lineTo(3 * TILE_SIZE + TILE_SIZE / 2, ry);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw live energized orthogonal line to active rack(s) along spineX (c=34) -> rack row
    ctx.strokeStyle = isFocused
      ? acOn
        ? '#eab308'
        : '#ef4444'
      : acOn
        ? 'rgba(217, 119, 6, 0.55)'
        : 'rgba(239, 68, 68, 0.45)';
    ctx.lineWidth = isFocused ? 3 : 2;
    ctx.setLineDash(acOn ? [] : [5, 4]);
    for (const rackTarget of rackTargets) {
      const rx = rackTarget.tx * TILE_SIZE + TILE_SIZE / 2;
      const ry = rackTarget.ty * TILE_SIZE + TILE_SIZE / 2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(spineX, by);
      ctx.lineTo(spineX, ry);
      ctx.lineTo(rx, ry);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Mark potential empty rack slots ('O') in gray
    const activeRackSet = new Set(rackTargets.map((rk) => `${rk.tx},${rk.ty}`));
    for (const rackRow of [2, 4, 6]) {
      for (let c = 3; c <= 33; c++) {
        if (layer3[rackRow]?.[c] !== 'O' || activeRackSet.has(`${c},${rackRow}`)) continue;
        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.fillRect(c * TILE_SIZE + 8, rackRow * TILE_SIZE + 8, TILE_SIZE - 16, TILE_SIZE - 16);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(c * TILE_SIZE + 8, rackRow * TILE_SIZE + 8, TILE_SIZE - 16, TILE_SIZE - 16);
      }
    }

    if (ups && ups.tx >= 0 && ups.ty >= 0) {
      const upsFeeding = ups.status !== 'OFF' && ups.status !== 'FAULT';
      const ux = ups.tx * TILE_SIZE + TILE_SIZE / 2;
      const uy = (ups.ty + 1) * TILE_SIZE - 4;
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
  if (!state.showConduitLayer && !state.placementMode) return;

  // Use CAD layer 2 ('Q') internally for routing cables without drawing raw guide squares
  const layer2 = FLOOR_CAD_LAYERS[curFloor]?.['2'] || [];

  ctx.save();
  const focusedPcId = currentTarget?.kind === 'pc' ? currentTarget.deviceId : null;
  const focusedFpId = currentTarget?.kind === 'faceplate' ? currentTarget.faceplateId : null;

  // B1 ISP WAN Fiber Uplink: wall box (14,22) -> corridor -> riser shaft -> RACK-B1 (ROUTER-06)
  if (curFloor === 'B1' && state.showConduitLayer) {
    const ispX = 14.5 * TILE_SIZE;
    const ispY = 22.5 * TILE_SIZE;
    const rx = (RACK_NODE.tx + 0.5) * TILE_SIZE;
    const ry = (RACK_NODE.ty + 0.5) * TILE_SIZE;
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 3]);
    ctx.beginPath();
    ctx.moveTo(ispX, ispY);
    ctx.lineTo(ispX, 20.5 * TILE_SIZE);
    ctx.lineTo(1.5 * TILE_SIZE, 20.5 * TILE_SIZE);
    ctx.lineTo(1.5 * TILE_SIZE, ry);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#22d3ee';
    ctx.font = '700 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FIBRA WAN → ROUTER-06', ispX, 21.8 * TILE_SIZE);
  }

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
            : 'rgba(34, 197, 94, 0.65)'
          : isTrunkFocused
            ? '#4ade80'
            : 'rgba(34, 197, 94, 0.45)';
        ctx.lineWidth = isTrunkFocused ? 3 : 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(ox, oy);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (!state.showConduitLayer) continue;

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

      ctx.strokeStyle = isFocused
        ? pt.cableHealth <= 0
          ? '#ef4444'
          : linkUp
            ? '#38bdf8'
            : '#f59e0b'
        : 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = isFocused ? 3 : 1.5;
      const qPath = findGridConduitPath(layer2, 'Q', fp.tx, fp.ty, pcNode.tx, pcNode.ty);
      ctx.beginPath();
      if (qPath && qPath.length >= 2) {
        ctx.moveTo(qPath[0].x * TILE_SIZE + TILE_SIZE / 2, qPath[0].y * TILE_SIZE + TILE_SIZE / 2);
        for (let k = 1; k < qPath.length; k++) {
          ctx.lineTo(qPath[k].x * TILE_SIZE + TILE_SIZE / 2, qPath[k].y * TILE_SIZE + TILE_SIZE / 2);
        }
      } else {
        ctx.moveTo(px, py);
        ctx.lineTo(fx, fy);
      }
      ctx.stroke();

      if (isFocused) {
        const rowCorridorY = (pcNode.ty - 1) * TILE_SIZE + TILE_SIZE / 2;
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
