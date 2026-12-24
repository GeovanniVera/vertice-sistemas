import { StoreOrder } from '../../../types/simulation';
import {
  COLS,
  FLOOR_CAD_LAYERS,
  FLOOR_GRIDS,
  FLOORS,
  FloorId,
  getFloorRows,
  TILE_SIZE,
  WAREHOUSE_SHELVES,
  WORKBENCH_NODE,
  WorldInteractionState,
} from '../interactions';
import type { DeliveryTruckAnim, WorldAssets } from '../renderer';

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
  assets: WorldAssets,
  storeOrders?: StoreOrder[],
  truckAnim?: DeliveryTruckAnim | null,
  state?: WorldInteractionState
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
      } else if (c0 === 'U') {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = '#4ade80';
        ctx.font = '700 14px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('→', x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 5);
      } else if (c0 === 'V') {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        ctx.fillStyle = '#f87171';
        ctx.font = '700 14px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('←', x + TILE_SIZE / 2, y + TILE_SIZE / 2 + 5);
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
        // Wall-mounted 1-tile ISP Demarcation / ONT Box (matching BreakerBox style)
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x + 7, y + 5, TILE_SIZE - 14, TILE_SIZE - 12);
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 7, y + 5, TILE_SIZE - 14, TILE_SIZE - 12);

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(x + 11, y + 10, TILE_SIZE - 22, TILE_SIZE - 24);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(x + TILE_SIZE - 14, y + 8, 4, 4);
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('🌐', x + TILE_SIZE / 2, y + 23);

        ctx.font = '700 7px monospace';
        ctx.fillStyle = 'rgba(9,13,22,0.9)';
        ctx.fillRect(x + 2, y + TILE_SIZE - 11, TILE_SIZE - 4, 9);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('ISP WAN', x + TILE_SIZE / 2, y + TILE_SIZE - 4);
      } else if (c3 === 'S') {
        ctx.fillStyle = 'rgba(20, 184, 166, 0.16)';
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else if (c3 === 'T') {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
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

    ctx.fillStyle = '#0f766e';
    ctx.font = '700 9px monospace';
    ctx.fillText('ANDÉN DE DESCARGA (PEDIDOS)', 31 * TILE_SIZE, 22.8 * TILE_SIZE);

    // Draw parked corporate cars vertically in T stalls (facing each other across the exit lane r=29..30)
    const carImg = assets.wallImgs.CAR_CORP;
    const drawParkedCar = (col: number, row: number, facingDown: boolean) => {
      const cx = col * TILE_SIZE + TILE_SIZE / 2;
      const cy = row * TILE_SIZE + TILE_SIZE;
      const cw = TILE_SIZE * 1.75;
      const ch = TILE_SIZE * 0.92;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(facingDown ? Math.PI / 2 : -Math.PI / 2);
      if (carImg && carImg.complete && carImg.naturalWidth > 0) {
        ctx.drawImage(carImg, -cw / 2, -ch / 2, cw, ch);
      } else {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      }
      ctx.restore();
    };
    for (const c of [4, 7, 10, 14, 24, 28]) {
      drawParkedCar(c, 27, true);
    }
    for (const c of [5, 9, 13, 25, 29, 33]) {
      drawParkedCar(c, 31, false);
    }

    // Draw Guards ('W'): (16, 23) animated clipboard guard, (22, 23) animated watch guard (512x96 = 8x 64x96; walks using guardia-sheet.png)
    const guard1Anim = assets.wallImgs.GUARDIA_1_ANIM;
    const guard2Anim = assets.wallImgs.GUARDIA_2_ANIM;
    const guard1Seq = [0, 0, 0, 1, 2, 3, 3, 4, 2, 1];
    const guard2Seq = [0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 0];
    const guard1Frame = guard1Seq[Math.floor(performance.now() / 450) % guard1Seq.length];
    const guard2Frame = guard2Seq[Math.floor(performance.now() / 320) % guard2Seq.length];

    const dockCols = [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37];
    const animElapsed = truckAnim ? performance.now() - truckAnim.startTime : 0;
    const animP = truckAnim ? Math.min(1, Math.max(0, animElapsed / truckAnim.durationMs)) : -1;
    const guard2Delivering = truckAnim && animP >= 0.50 && animP < 0.78;

    const npcH = Math.round(TILE_SIZE * 1.25); // 60px, matching player height
    const npcW = Math.round(npcH * (64 / 96)); // 40px

    // Render Guard 1 (16,23) and Guard 2 (22,23 when idle; walks to slot during delivery)
    if (guard1Anim && guard1Anim.complete && guard1Anim.naturalWidth > 0) {
      const px = 16 * TILE_SIZE + TILE_SIZE / 2;
      const py = 23 * TILE_SIZE + TILE_SIZE / 2;
      ctx.drawImage(guard1Anim, guard1Frame * 64, 0, 64, 96, px - npcW / 2, py - npcH + 16, npcW, npcH);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(px - 22, py + 15, 44, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('GUARDIA', px, py + 22);
    }

    if (!guard2Delivering) {
      const px = 22 * TILE_SIZE + TILE_SIZE / 2;
      const py = 23 * TILE_SIZE + TILE_SIZE / 2;
      if (guard2Anim && guard2Anim.complete && guard2Anim.naturalWidth > 0) {
        ctx.drawImage(guard2Anim, guard2Frame * 64, 0, 64, 96, px - npcW / 2, py - npcH + 16, npcW, npcH);
      } else {
        const g2Img = assets.wallImgs.GUARDIA_2 || assets.wallImgs.GUARDIA_SHEET;
        if (g2Img && g2Img.complete && g2Img.naturalWidth > 0) {
          if (g2Img === assets.wallImgs.GUARDIA_2) {
            ctx.drawImage(g2Img, px - npcW / 2, py - npcH + 16, npcW, npcH);
          } else {
            ctx.drawImage(g2Img, 0, 0, 64, 96, px - npcW / 2, py - npcH + 16, npcW, npcH);
          }
        }
      }
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(px - 22, py + 15, 44, 10);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('RECEPCIÓN', px, py + 22);
    }

    // Draw 14 numbered Loading Dock slots in S (y=23, x=24..37); y=24 is the guard's walkway
    const dockOrders = (storeOrders || []).filter((o) => o.status === 'ENTREGADO_ANDEN');
    const animHidingBox = truckAnim && animP < 0.66;
    dockCols.forEach((col, slotIdx) => {
      const sx = col * TILE_SIZE;
      const sy = 23 * TILE_SIZE;
      const orderInSlot = dockOrders.find((o) => (o.dockSlot ?? 13) === slotIdx);
      const showBox = orderInSlot && !(animHidingBox && truckAnim?.orderId === orderInSlot.orderId);
      ctx.strokeStyle = showBox ? '#f59e0b' : 'rgba(20, 184, 166, 0.55)';
      ctx.lineWidth = showBox ? 2 : 1.25;
      ctx.strokeRect(sx + 4, sy + 6, TILE_SIZE - 8, TILE_SIZE - 10);

      // Slot number badge (1..14)
      ctx.fillStyle = showBox ? '#f59e0b' : '#0f766e';
      ctx.fillRect(sx + 4, sy - 4, 16, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(slotIdx + 1), sx + 12, sy + 4);

      if (showBox && orderInSlot) {
        const cajaImg = assets.wallImgs.CAJA_ARRIBA;
        if (cajaImg && cajaImg.complete && cajaImg.naturalWidth > 0) {
          ctx.drawImage(cajaImg, sx + 8, sy + 10, TILE_SIZE - 16, TILE_SIZE - 16);
        } else {
          ctx.fillStyle = '#b45309';
          ctx.fillRect(sx + 8, sy + 10, TILE_SIZE - 16, TILE_SIZE - 18);
          ctx.strokeStyle = '#fcd34d';
          ctx.strokeRect(sx + 8, sy + 10, TILE_SIZE - 16, TILE_SIZE - 18);
        }
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(sx + 4, sy + TILE_SIZE - 11, TILE_SIZE - 8, 9);
        ctx.fillStyle = '#fef3c7';
        ctx.font = '700 6px monospace';
        ctx.fillText(orderInSlot.orderId, sx + TILE_SIZE / 2, sy + TILE_SIZE - 4);
      }
    });

    // Draw animated delivery truck (U r25 -> dock -> turn -> V r29) + L-shaped Delivery NPC -> Reception Guard -> Slot handoff
    if (truckAnim) {
      const p = animP;
      const slotCol = dockCols[truckAnim.dockSlot] ?? 25;
      const truckCol = Math.min(34, slotCol);
      const truckImg = assets.wallImgs.TRUCK_DELIVERY;
      const deliveryImg = assets.wallImgs.REPARTIDOR_SHEET;
      const deliveryCajaImg = assets.wallImgs.REPARTIDOR_CAJA;
      const guardCajaImg = assets.wallImgs.GUARDIA_2_CAJA;
      const guardWalkImg = assets.wallImgs.GUARDIA_2_SHEET;

      let truckX = truckCol;
      let truckY = 25;
      let facingRight = true;
      if (p < 0.22) {
        // Phase 1: enter front-first from U (-2, 25) -> truckCol
        const t = p / 0.22;
        truckX = -2 + (truckCol + 2) * t;
        truckY = 25;
        facingRight = true;
      } else if (p < 0.78) {
        // Phase 2 & 3: truck parked while Delivery NPC walks in L to Reception Guard, who places crate in slot
        truckX = truckCol;
        truckY = 25;
        facingRight = true;
        const walkFrame = Math.floor(performance.now() / 190) % 4;

        if (p < 0.70) {
          let npcX = (truckCol + 0.5) * TILE_SIZE;
          let npcY = 25.0 * TILE_SIZE;
          if (p < 0.36) {
            // Leg 1: walk LEFT horizontally along r=25 to x=22.5 carrying crate (row 0)
            const t = (p - 0.22) / 0.14;
            npcX = (truckCol + 0.5 + (22.5 - (truckCol + 0.5)) * t) * TILE_SIZE;
            npcY = 25.0 * TILE_SIZE;
            if (deliveryCajaImg && deliveryCajaImg.complete && deliveryCajaImg.naturalWidth > 0) {
              ctx.drawImage(deliveryCajaImg, walkFrame * 64, 0, 64, 96, npcX - npcW / 2, npcY - npcH + 16, npcW, npcH);
            }
          } else if (p < 0.50) {
            // Leg 2: walk UP vertically along x=22.5 to y=24.0 right in front of Guard (row 2)
            const t = Math.min(1, (p - 0.36) / 0.10);
            npcX = 22.5 * TILE_SIZE;
            npcY = (25.0 + (24.0 - 25.0) * t) * TILE_SIZE;
            if (deliveryCajaImg && deliveryCajaImg.complete && deliveryCajaImg.naturalWidth > 0) {
              const f = p < 0.46 ? walkFrame : 0;
              ctx.drawImage(deliveryCajaImg, f * 64, 2 * 96, 64, 96, npcX - npcW / 2, npcY - npcH + 16, npcW, npcH);
            }
          } else if (p < 0.58) {
            // Return Leg 1: step DOWN empty-handed along x=22.5 to r=25 (repartidor_sheet row 1 facing right)
            const t = (p - 0.50) / 0.08;
            npcX = 22.5 * TILE_SIZE;
            npcY = (24.0 + (25.0 - 24.0) * t) * TILE_SIZE;
            if (deliveryImg && deliveryImg.complete && deliveryImg.naturalWidth > 0) {
              ctx.drawImage(deliveryImg, walkFrame * 64, 1 * 96, 64, 96, npcX - npcW / 2, npcY - npcH + 16, npcW, npcH);
            }
          } else {
            // Return Leg 2: walk RIGHT empty-handed along r=25 back to truck (repartidor_sheet row 1)
            const t = (p - 0.58) / 0.12;
            npcX = (22.5 + (truckCol + 0.5 - 22.5) * t) * TILE_SIZE;
            npcY = 25.0 * TILE_SIZE;
            if (deliveryImg && deliveryImg.complete && deliveryImg.naturalWidth > 0) {
              ctx.drawImage(deliveryImg, walkFrame * 64, 1 * 96, 64, 96, npcX - npcW / 2, npcY - npcH + 16, npcW, npcH);
            }
          }
        }

        if (guard2Delivering) {
          // Reception Guard walks along row 24 (second row walkway) to slotCol, faces UP to place crate on row 23, returns along row 24
          const targetX = slotCol + 0.5;
          if (p < 0.62) {
            const t = (p - 0.50) / 0.12;
            const gx = (22.5 + (targetX - 22.5) * t) * TILE_SIZE;
            const gy = 24.15 * TILE_SIZE;
            if (guardCajaImg && guardCajaImg.complete && guardCajaImg.naturalWidth > 0) {
              ctx.drawImage(guardCajaImg, walkFrame * 64, 1 * 96, 64, 96, gx - npcW / 2, gy - npcH + 16, npcW, npcH);
            }
          } else if (p < 0.66) {
            // Face UP (row 2) at slotCol to place crate into row 23
            const gx = targetX * TILE_SIZE;
            const gy = 24.0 * TILE_SIZE;
            if (guardCajaImg && guardCajaImg.complete && guardCajaImg.naturalWidth > 0) {
              ctx.drawImage(guardCajaImg, 0, 2 * 96, 64, 96, gx - npcW / 2, gy - npcH + 16, npcW, npcH);
            }
          } else {
            const t = (p - 0.66) / 0.12;
            const gx = (targetX + (22.5 - targetX) * t) * TILE_SIZE;
            const gy = (t < 0.88 ? 24.15 : 24.15 - (24.15 - 23.5) * ((t - 0.88) / 0.12)) * TILE_SIZE;
            if (guardWalkImg && guardWalkImg.complete && guardWalkImg.naturalWidth > 0) {
              ctx.drawImage(guardWalkImg, walkFrame * 64, t < 0.88 ? 0 : 2 * 96, 64, 96, gx - npcW / 2, gy - npcH + 16, npcW, npcH);
            }
          }
        }
      } else if (p < 0.86) {
        // Phase 4a: advance to right turn & drop to exit lane r=29
        const t = (p - 0.78) / 0.08;
        truckX = truckCol + (35 - truckCol) * t;
        truckY = 25 + 4 * t;
        facingRight = t < 0.5;
      } else {
        // Phase 4b: drive left out through V (35 -> -2, r=29)
        const t = (p - 0.86) / 0.14;
        truckX = 35 - 37 * t;
        truckY = 29;
        facingRight = false;
      }

      const kx = truckX * TILE_SIZE;
      const ky = truckY * TILE_SIZE + 4;
      const kw = TILE_SIZE * 2;
      const kh = TILE_SIZE * 1.45;
      ctx.save();
      ctx.translate(kx + kw / 2, ky + kh / 2);
      if (!facingRight) ctx.scale(-1, 1);
      if (truckImg && truckImg.complete && truckImg.naturalWidth > 0) {
        ctx.drawImage(truckImg, -kw / 2, -kh / 2, kw, kh);
      } else {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-kw / 2, -kh / 2, kw, kh - 8);
      }
      ctx.restore();
    }

    // Render 30 Metal Warehouse Gabetas (A1_G1..A1_G15, A2_G1..A2_G15)
    const tracesList = Object.values(state?.assetTraces || {});
    const shelfImg = assets.wallImgs.WAREHOUSE_IMG;
    for (const shelf of WAREHOUSE_SHELVES) {
      const nx = shelf.tx * TILE_SIZE;
      const ny = shelf.ty * TILE_SIZE;
      const count = tracesList.filter((a) => a.status === 'EN_ALMACEN' && a.shelfCode === shelf.code).length;
      if (shelfImg && shelfImg.complete && shelfImg.naturalWidth > 0) {
        ctx.drawImage(shelfImg, nx + 2, ny + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(nx + 4, ny + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      }
      ctx.font = '700 6px monospace';
      ctx.fillStyle = 'rgba(9,13,22,0.92)';
      ctx.fillRect(nx + 2, ny + TILE_SIZE - 11, TILE_SIZE - 4, 9);
      ctx.fillStyle = count > 0 ? '#4ade80' : '#38bdf8';
      ctx.textAlign = 'center';
      ctx.fillText(`${shelf.code} ${count}/12`, nx + TILE_SIZE / 2, ny + TILE_SIZE - 4);
    }

    // Render Almacenista #1 NPC (40x60) outside with the guards (18.0, 23.5)
    const worker = state?.warehouseWorker;
    const almIdleImg = assets.wallImgs.ALMACENISTA_SHEET;
    const almCajaImg = assets.wallImgs.ALMACENISTA_CAJA;
    if (almIdleImg && almIdleImg.complete && almIdleImg.naturalWidth > 0) {
      let wx = 18.0;
      let wy = 23.5;
      let row = 0; // 0=down, 1=left, 2=right, 3=up
      let walking = false;
      let carrying = false;

      if (worker && worker.status === 'GOING_TO_DOCK') {
        walking = true;
        const t = Math.min(1, Math.max(0, worker.phaseProgress / 100));
        const targetCol = dockCols[worker.targetDockSlot] ?? 37;
        const tx = targetCol + 0.5;
        if (t < 0.20) {
          const k = t / 0.20;
          wx = 18.0;
          wy = 23.5 + 0.65 * k;
          row = 0;
        } else if (t < 0.90) {
          const k = (t - 0.20) / 0.70;
          wx = 18.0 + (tx - 18.0) * k;
          wy = 24.15;
          row = 2;
        } else {
          wx = tx;
          wy = 24.0;
          row = 3;
        }
      } else if (worker && worker.status === 'RETURNING_TO_SHELF') {
        walking = true;
        carrying = true;
        const t = Math.min(1, Math.max(0, worker.phaseProgress / 100));
        const targetCol = dockCols[worker.targetDockSlot] ?? 37;
        const fx = targetCol + 0.5;
        const shelfNode = WAREHOUSE_SHELVES.find((s) => s.code === worker.targetShelfCode) || WAREHOUSE_SHELVES[0];
        const sx = shelfNode.tx + 0.5;
        const sy = shelfNode.ty + 0.95;
        if (t < 0.36) {
          const k = t / 0.36;
          wx = fx + (20.5 - fx) * k;
          wy = 24.15;
          row = 1;
        } else if (t < 0.72) {
          const k = (t - 0.36) / 0.36;
          wx = 20.5;
          wy = 24.15 - 6.15 * k;
          row = 3;
        } else if (t < 0.90) {
          const k = (t - 0.72) / 0.18;
          wx = 20.5 + (sx - 20.5) * k;
          wy = 18.0;
          row = 2;
        } else {
          const k = (t - 0.90) / 0.10;
          wx = sx;
          wy = 18.0 + (sy - 18.0) * k;
          row = 3;
        }
      } else if (worker && worker.status === 'WALKING_HOME') {
        walking = true;
        carrying = false;
        const t = Math.min(1, Math.max(0, worker.phaseProgress / 100));
        const shelfNode = WAREHOUSE_SHELVES.find((s) => s.code === worker.targetShelfCode) || WAREHOUSE_SHELVES[0];
        const sx = shelfNode.tx + 0.5;
        const sy = shelfNode.ty + 0.95;
        if (t < 0.25) {
          const k = t / 0.25;
          wx = sx + (20.5 - sx) * k;
          wy = sy + (18.0 - sy) * k;
          row = 1;
        } else if (t < 0.75) {
          const k = (t - 0.25) / 0.50;
          wx = 20.5;
          wy = 18.0 + (23.5 - 18.0) * k;
          row = 0;
        } else {
          const k = (t - 0.75) / 0.25;
          wx = 20.5 + (18.0 - 20.5) * k;
          wy = 23.5;
          row = 1;
        }
      }

      const px = wx * TILE_SIZE;
      const py = wy * TILE_SIZE;
      const wf = walking ? Math.floor(performance.now() / 190) % 4 : 0;
      const sheet = carrying && almCajaImg && almCajaImg.complete && almCajaImg.naturalWidth > 0 ? almCajaImg : almIdleImg;
      ctx.drawImage(sheet, wf * 64, row * 96, 64, 96, px - npcW / 2, py - npcH + 16, npcW, npcH);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(px - 28, py + 15, 56, 10);
      ctx.fillStyle = carrying ? '#4ade80' : '#facc15';
      ctx.font = '700 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(carrying ? `→ ${worker?.targetShelfCode || 'A2_G1'}` : 'ALMACENISTA', px, py + 22);
    }

    // Render 2x2 E-Waste Recycling Bin in bottom-right corner of B1 parking lot (tx=36..37, ty=27..28)
    const eBin = state?.ewasteBin;
    const binTx = eBin?.tx ?? 36;
    const binTy = eBin?.ty ?? 27;
    const binCount = eBin?.serials?.length ?? 0;
    const binCap = eBin?.capacity ?? 12;
    const binX = binTx * TILE_SIZE;
    const binY = binTy * TILE_SIZE;
    const binW = 2 * TILE_SIZE;
    const binH = 2 * TILE_SIZE;
    ctx.save();
    ctx.fillStyle = '#14532d';
    ctx.fillRect(binX + 4, binY + 4, binW - 8, binH - 8);
    ctx.strokeStyle = binCount >= (eBin?.triggerThreshold ?? 6) ? '#facc15' : '#4ade80';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(binX + 4, binY + 4, binW - 8, binH - 8);
    ctx.fillStyle = '#052e16';
    ctx.fillRect(binX + 10, binY + 12, binW - 20, binH - 34);
    if (binCount > 0) {
      const fillRatio = Math.min(1, binCount / Math.max(1, binCap));
      ctx.fillStyle = binCount >= (eBin?.triggerThreshold ?? 6) ? '#facc15' : '#22c55e';
      const fh = Math.round((binH - 38) * fillRatio);
      ctx.fillRect(binX + 12, binY + 12 + (binH - 36 - fh), binW - 24, fh);
    }
    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fillRect(binX + 6, binY + binH - 18, binW - 12, 13);
    ctx.fillStyle = '#86efac';
    ctx.font = '700 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`E-WASTE ${binCount}/${binCap}`, binX + binW / 2, binY + binH - 9);
    ctx.restore();

    // Render Almacenista #2 (E-Waste Worker) outside with the guards (19.2, 23.5)
    const ew = state?.ewasteWorker;
    if (almIdleImg && almIdleImg.complete && almIdleImg.naturalWidth > 0) {
      let ex = 19.2;
      let ey = 23.5;
      let erow = 0;
      let eWalking = false;
      let eCarrying = false;
      const shelfNode = WAREHOUSE_SHELVES.find((s) => s.code === ew?.targetShelfCode) || WAREHOUSE_SHELVES[0];
      const sx = shelfNode.tx + 0.5;
      const sy = shelfNode.ty + 0.95;

      if (ew && ew.status === 'GOING_TO_SHELF') {
        eWalking = true;
        const t = Math.min(1, Math.max(0, ew.phaseProgress / 100));
        if (t < 0.20) {
          const k = t / 0.20;
          ex = 19.2 + (20.5 - 19.2) * k;
          ey = 23.5;
          erow = 2;
        } else if (t < 0.60) {
          const k = (t - 0.20) / 0.40;
          ex = 20.5;
          ey = 23.5 - (23.5 - 18.0) * k;
          erow = 3;
        } else {
          const k = (t - 0.60) / 0.40;
          ex = 20.5 + (sx - 20.5) * k;
          ey = 18.0 + (sy - 18.0) * k;
          erow = sx >= 20.5 ? 2 : 1;
        }
      } else if (ew && ew.status === 'CARRYING_TO_BIN') {
        eWalking = true;
        eCarrying = true;
        const t = Math.min(1, Math.max(0, ew.phaseProgress / 100));
        if (t < 0.25) {
          const k = t / 0.25;
          ex = sx + (20.5 - sx) * k;
          ey = 18.0;
          erow = 1;
        } else if (t < 0.55) {
          const k = (t - 0.25) / 0.30;
          ex = 20.5;
          ey = 18.0 + (24.15 - 18.0) * k;
          erow = 0;
        } else {
          const k = (t - 0.55) / 0.45;
          ex = 20.5 + (binTx - 0.3 - 20.5) * k;
          ey = 24.15 + (binTy + 0.5 - 24.15) * k;
          erow = 2;
        }
      } else if (ew && ew.status === 'RETURNING_HOME') {
        eWalking = true;
        const t = Math.min(1, Math.max(0, ew.phaseProgress / 100));
        if (t < 0.70) {
          const k = t / 0.70;
          ex = binTx - 0.3 + (19.2 - (binTx - 0.3)) * k;
          ey = binTy + 0.5 + (24.15 - (binTy + 0.5)) * k;
          erow = 1;
        } else {
          const k = (t - 0.70) / 0.30;
          ex = 19.2;
          ey = 24.15 + (23.5 - 24.15) * k;
          erow = 3;
        }
      }

      const epx = ex * TILE_SIZE;
      const epy = ey * TILE_SIZE;
      const ewf = eWalking ? Math.floor(performance.now() / 190) % 4 : 0;
      const esheet = eCarrying && almCajaImg && almCajaImg.complete && almCajaImg.naturalWidth > 0 ? almCajaImg : almIdleImg;
      ctx.drawImage(esheet, ewf * 64, erow * 96, 64, 96, epx - npcW / 2, epy - npcH + 16, npcW, npcH);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(epx - 30, epy + 15, 60, 10);
      ctx.fillStyle = eCarrying ? '#86efac' : '#38bdf8';
      ctx.font = '700 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(eCarrying ? '→ E-WASTE' : 'RECICLAJE', epx, epy + 22);
    }

    // Render E-Waste Collector Truck (green-tinted TRUCK_DELIVERY) + Green Collector NPC
    const eCol = state?.ewasteCollector;
    const collectorTruckImg = assets.wallImgs.TRUCK_DELIVERY;
    const collectorNpcImg = assets.wallImgs.REPARTIDOR_SHEET;
    const collectorCajaImg = assets.wallImgs.REPARTIDOR_CAJA;
    if (eCol && eCol.status !== 'IDLE' && collectorTruckImg && collectorTruckImg.complete && collectorTruckImg.naturalWidth > 0) {
      let p = Math.min(1, Math.max(0, eCol.phaseProgress / 100));
      if (eCol.status === 'ARRIVING') p = p * 0.25;
      else if (eCol.status === 'LOADING') p = 0.25 + p * 0.47;
      else if (eCol.status === 'LEAVING') p = 0.72 + p * 0.28;

      let truckX = 33.5;
      let truckY = 26.5;
      let facingRight = true;

      if (p < 0.20) {
        // Drive in from left along incoming road lane r=25
        const t = p / 0.20;
        truckX = -2 + (33.5 - -2) * t;
        truckY = 25;
        facingRight = true;
      } else if (p < 0.25) {
        // Pull down slightly to park beside E-Waste bin (33.5, 26.5)
        const t = (p - 0.20) / 0.05;
        truckX = 33.5;
        truckY = 25 + 1.5 * t;
        facingRight = true;
      } else if (p < 0.72) {
        // Parked at (33.5, 26.5) while green collector NPC walks to E-Waste bin and back with box
        truckX = 33.5;
        truckY = 26.5;
        facingRight = true;

        const walkFrame = Math.floor(performance.now() / 190) % 4;
        const binEdgeX = binTx - 0.35;
        const binMidY = binTy + 0.75;

        if (p < 0.45) {
          // Walk from truck (33.5, 26.5) to E-Waste bin empty-handed
          const t = (p - 0.25) / 0.20;
          const nx = (33.5 + (binEdgeX - 33.5) * t) * TILE_SIZE;
          const ny = (26.5 + (binMidY - 26.5) * t) * TILE_SIZE;
          if (collectorNpcImg && collectorNpcImg.complete && collectorNpcImg.naturalWidth > 0) {
            ctx.drawImage(collectorNpcImg, walkFrame * 64, 1 * 96, 64, 96, nx - npcW / 2, ny - npcH + 16, npcW, npcH);
            ctx.fillStyle = 'rgba(20, 83, 45, 0.9)';
            ctx.fillRect(nx - 26, ny + 15, 52, 10);
            ctx.fillStyle = '#86efac';
            ctx.font = '700 7px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('RECOLECTOR', nx, ny + 22);
          }
        } else if (p < 0.52) {
          // Pick up box at bin (facing right)
          const nx = binEdgeX * TILE_SIZE;
          const ny = binMidY * TILE_SIZE;
          if (collectorCajaImg && collectorCajaImg.complete && collectorCajaImg.naturalWidth > 0) {
            ctx.drawImage(collectorCajaImg, 0, 1 * 96, 64, 96, nx - npcW / 2, ny - npcH + 16, npcW, npcH);
          }
        } else {
          // Walk back to truck carrying box (facing left, row 0)
          const t = (p - 0.52) / 0.20;
          const nx = (binEdgeX + (33.5 - binEdgeX) * t) * TILE_SIZE;
          const ny = (binMidY + (26.5 - binMidY) * t) * TILE_SIZE;
          if (collectorCajaImg && collectorCajaImg.complete && collectorCajaImg.naturalWidth > 0) {
            ctx.drawImage(collectorCajaImg, walkFrame * 64, 0, 64, 96, nx - npcW / 2, ny - npcH + 16, npcW, npcH);
            ctx.fillStyle = 'rgba(20, 83, 45, 0.9)';
            ctx.fillRect(nx - 26, ny + 15, 52, 10);
            ctx.fillStyle = '#86efac';
            ctx.font = '700 7px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('E-WASTE', nx, ny + 22);
          }
        }
      } else if (p < 0.80) {
        // Drop down to exit lane r=29
        const t = (p - 0.72) / 0.08;
        truckX = 33.5;
        truckY = 26.5 + 2.5 * t;
        facingRight = t < 0.5;
      } else {
        // Drive left out through exit lane r=29 (33.5 -> -2)
        const t = (p - 0.80) / 0.20;
        truckX = 33.5 + (-2 - 33.5) * t;
        truckY = 29;
        facingRight = false;
      }

      const tw = TILE_SIZE * 2.8;
      const th = TILE_SIZE * 1.9;
      const tpx = truckX * TILE_SIZE;
      const tpy = truckY * TILE_SIZE;
      ctx.save();
      ctx.translate(tpx, tpy);
      if (!facingRight) ctx.scale(-1, 1);
      ctx.filter = 'hue-rotate(105deg) saturate(1.25)';
      ctx.drawImage(collectorTruckImg, -tw / 2, -th / 2, tw, th);
      ctx.restore();
    }

    const benches = Object.values(state?.workbenches || {}).filter((b) => b.floor === 'B1');
    const benchNodes = benches.length > 0
      ? benches.map((b) => ({ tx: b.tx, ty: b.ty, label: 'TALLER' }))
      : [WORKBENCH_NODE];
    for (const bNode of benchNodes.map((b) => ({ ...b, img: assets.wallImgs.WORKBENCH_IMG, color: '#facc15' }))) {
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

  // Zona de Descarga de Diablitos (pegada a la pared derecha arriba en todos los pisos: col 37 rows 1..4, dejando col 36 libre)
  const dropZone = { x: 37 * TILE_SIZE, y: 1 * TILE_SIZE, w: TILE_SIZE, h: 4 * TILE_SIZE };
  ctx.save();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.fillRect(dropZone.x + 2, dropZone.y + 2, dropZone.w - 4, dropZone.h - 4);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(dropZone.x + 2, dropZone.y + 2, dropZone.w - 4, dropZone.h - 4);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
  ctx.font = '700 7px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ZONA DESCARGA', dropZone.x + dropZone.w / 2, dropZone.y + 10);
  ctx.restore();

  // Parked CartUnits (Diablitos sueltos)
  const diablitoImg = assets.wallImgs.DIABLITO_IMG;
  const cajaArribaImg = assets.wallImgs.CAJA_ARRIBA;
  for (const cart of Object.values(state?.carts || {})) {
    if (cart.floor !== curFloor || cart.pushedByPlayerId) continue;
    const cx = cart.tx * TILE_SIZE;
    const cy = cart.ty * TILE_SIZE;
    ctx.save();
    if (diablitoImg && diablitoImg.complete && diablitoImg.naturalWidth > 0) {
      ctx.drawImage(diablitoImg, cx + 4, cy + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    } else {
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx + 8, cy + 8, TILE_SIZE - 16, TILE_SIZE - 16);
    }
    const itemCount = (cart.serials?.length || 0) + (cart.deviceIds?.length || 0);
    if (itemCount > 0 && cajaArribaImg && cajaArribaImg.complete && cajaArribaImg.naturalWidth > 0) {
      ctx.drawImage(cajaArribaImg, cx + 15, cy + 16, 20, 20);
    }
    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fillRect(cx + 4, cy + TILE_SIZE - 12, TILE_SIZE - 8, 11);
    ctx.strokeStyle = cart.color || '#38bdf8';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 4, cy + TILE_SIZE - 12, TILE_SIZE - 8, 11);
    ctx.fillStyle = cart.color || '#38bdf8';
    ctx.font = '700 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(itemCount > 0 ? `${cart.label}·${itemCount}` : cart.label, cx + TILE_SIZE / 2, cy + TILE_SIZE - 4);
    ctx.restore();
  }

  drawAnimatedElevator(ctx, curFloor, elevatorDoorState);
}
