import {
  COLS,
  Direction,
  FloorId,
  IDF_RACK_NODE,
  InteractTarget,
  RACK_NODE,
  ROWS,
  SPRITE_H,
  SPRITE_W,
  TILE_SIZE,
  WAREHOUSE_NODE,
  WORKBENCH_NODE,
  WorldInteractionState,
} from '../interactions';
import type { CartUnit } from '../../../types/simulation';
import type { ActiveOutletAnim, IncompleteDeskNode, PcGridNode, WorldAssets } from '../renderer';

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: Direction,
  walkPhase: number,
  label: string,
  color: string,
  carrying: string | null,
  gearMode: 'none' | 'xray' | 'builder' | 'electrician' | 'workshop',
  activeAnim: ActiveOutletAnim | null,
  assets: WorldAssets,
  idleMs = 0,
  pushingCart: CartUnit | null = null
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
  const talleristaImg = assets.wallImgs.INGE_TALLERISTA;
  const dormirImg = assets.wallImgs.INGE_DORMIR;
  const diablitoSheetImg = assets.wallImgs.INGE_DIABLITO;

  if (pushingCart && diablitoSheetImg && diablitoSheetImg.complete && diablitoSheetImg.naturalWidth > 0) {
    ctx.drawImage(diablitoSheetImg, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else if (!carrying && activeAnim && animImg && animImg.complete && animImg.naturalWidth > 0) {
    const frameCount = activeAnim.type === 'jalar' ? 8 : 6;
    const progress = Math.min(0.999, (performance.now() - activeAnim.startTime) / activeAnim.durationMs);
    const animCol = Math.floor(progress * frameCount);
    ctx.drawImage(animImg, animCol * SPRITE_W, 0, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else if (!carrying && idleMs >= 6000 && dormirImg && dormirImg.complete && dormirImg.naturalWidth > 0) {
    // 576x96 (9 frames of 64x96): setup frames 0..5 (~450ms each), then Zzz loop frames 6,7,8,7
    const sleepElapsed = idleMs - 6000;
    const step = Math.floor(sleepElapsed / 450);
    const zzzLoop = [6, 7, 8, 7];
    const sleepFrame = step < 6 ? step : zzzLoop[(step - 6) % zzzLoop.length];
    ctx.drawImage(dormirImg, sleepFrame * SPRITE_W, 0, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
  } else if (gearMode === 'workshop' && talleristaImg && talleristaImg.complete && talleristaImg.naturalWidth > 0) {
    ctx.drawImage(talleristaImg, col * SPRITE_W, row * SPRITE_H, SPRITE_W, SPRITE_H, dx, dy, drawW, drawH);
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

  if (pushingCart) {
    const cartCount = (pushingCart.serials?.length || 0) + (pushingCart.deviceIds?.length || 0);
    const cajaImg = assets.wallImgs.CAJA_ARRIBA;
    if (cartCount > 0 && cajaImg && cajaImg.complete && cajaImg.naturalWidth > 0) {
      const bx = dir === 'left' ? dx + 2 : dir === 'right' ? dx + drawW - 19 : cx - 9;
      const by = dir === 'up' ? cy - 16 : cy - 2;
      ctx.drawImage(cajaImg, bx, by, 17, 17);
    }
    ctx.fillStyle = 'rgba(9,13,22,0.92)';
    ctx.fillRect(cx - 22, dy - 26, 44, 11);
    ctx.strokeStyle = pushingCart.color || '#38bdf8';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 22, dy - 26, 44, 11);
    ctx.fillStyle = pushingCart.color || '#38bdf8';
    ctx.font = 'bold 8px monospace';
    ctx.fillText(cartCount > 0 ? `📦 ${pushingCart.label}·${cartCount}` : `🛒 ${pushingCart.label}`, cx, dy - 18);
  } else if (carrying) {
    ctx.fillStyle = '#b45309';
    ctx.fillRect(cx - 16, dy - 26, 32, 11);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 8px monospace';
    ctx.fillText(carrying, cx, dy - 18);
  }
}

/**
 * Draws remote players, local player, tethered yellow cable in hand, and targeted node highlight.
 */
export function renderActorsAndOverlay(
  ctx: CanvasRenderingContext2D,
  curFloor: FloorId,
  player: { x: number; y: number; dir: Direction; walkPhase: number },
  dynamicPcs: PcGridNode[],
  incompleteDesks: IncompleteDeskNode[],
  currentTarget: InteractTarget | null,
  activeAnim: ActiveOutletAnim | null,
  state: WorldInteractionState,
  assets: WorldAssets,
  idleMs = 0
): void {
  for (const inv of Object.values(state.playerInventories)) {
    if (inv.playerId === state.currentPlayerId) continue;
    const rx = (inv.x / 100) * COLS * TILE_SIZE;
    const ry = (inv.y / 100) * ROWS * TILE_SIZE;
    const acc = inv.equippedAccessory;
    const spriteMode =
      acc === 'workshop-kit'
        ? 'workshop'
        : acc === 'electrician-kit'
          ? 'electrician'
          : acc === 'builder-kit'
            ? 'builder'
            : acc === 'casco-rayos-x' || acc === 'xray-glasses'
              ? 'xray'
              : 'none';
    const pushedCart = inv.pushingCartId && state.carts ? state.carts[inv.pushingCartId] || null : null;
    drawPlayer(ctx, rx, ry, 'down', 0, inv.playerName, '#34d399', inv.handsDeviceId, spriteMode, activeAnim, assets, 0, pushedCart);
  }

  const myInv = state.playerInventories[state.currentPlayerId];
  const myCarry = myInv?.handsDeviceId || null;
  const myPushedCart = myInv?.pushingCartId && state.carts ? state.carts[myInv.pushingCartId] || null : null;
  const mySpriteMode = state.workshopMode
    ? 'workshop'
    : state.electricianMode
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
    assets,
    idleMs,
    myPushedCart
  );

  const drawCableGuideLine = (anchorX: number, anchorY: number, color: string, dashed = false) => {
    const px = player.x * TILE_SIZE;
    const py = player.y * TILE_SIZE;
    const midX = (anchorX + px) / 2;
    const midY = Math.max(anchorY, py) + 18;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.quadraticCurveTo(midX, midY, px, py);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(anchorX, anchorY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  let pendingAnchorKey = '';
  if (state.pendingCable) {
    let anchorX: number | null = null;
    let anchorY: number | null = null;
    if (
      (state.pendingCable.fromKind === 'faceplate_port' ||
        state.pendingCable.fromKind === 'rack_faceplate_port') &&
      state.pendingCable.faceplateId
    ) {
      const fp = state.faceplates?.[state.pendingCable.faceplateId];
      if (fp && (!fp.floor || fp.floor === curFloor)) {
        anchorX = (fp.tx + 0.5) * TILE_SIZE;
        anchorY = (fp.ty + 0.5) * TILE_SIZE;
        pendingAnchorKey = `fp:${fp.faceplateId}`;
      }
    } else if (state.pendingCable.fromKind === 'pc' && state.pendingCable.deviceId) {
      const pcNode = dynamicPcs.find((p) => p.deviceId === state.pendingCable?.deviceId);
      if (pcNode) {
        anchorX = (pcNode.tx + 0.5) * TILE_SIZE;
        anchorY = (pcNode.ty + 0.5) * TILE_SIZE;
        pendingAnchorKey = `pc:${pcNode.deviceId}`;
      }
    } else if (state.pendingCable.fromKind === 'patch_panel') {
      const ppDev = state.pendingCable.deviceId ? state.devices?.[state.pendingCable.deviceId] : null;
      const ppFloor = ppDev?.floor || curFloor;
      if (ppFloor === curFloor) {
        const rackPos = curFloor === 'B1' ? RACK_NODE : IDF_RACK_NODE;
        anchorX = (rackPos.tx + 0.5) * TILE_SIZE;
        anchorY = (rackPos.ty + 0.5) * TILE_SIZE;
        pendingAnchorKey = `pp:${state.pendingCable.deviceId || curFloor}`;
      }
    }
    if (anchorX !== null && anchorY !== null) {
      drawCableGuideLine(anchorX, anchorY, '#facc15', false);
    }
  }

  // Draw guide lines for every dangling cable on this floor (PCs and Faceplates)
  const linkedPcIds = new Set<string>();
  for (const fp of Object.values(state.faceplates || {})) {
    if (fp.role !== 'department') continue;
    for (const pt of Object.values(fp.ports || {})) {
      if (pt.deviceId) linkedPcIds.add(pt.deviceId);
    }
  }

  for (const pcNode of dynamicPcs) {
    if (pendingAnchorKey === `pc:${pcNode.deviceId}`) continue;
    const eth0 = state.devices?.[pcNode.deviceId]?.interfaces?.eth0;
    if (eth0?.cableAttached && !linkedPcIds.has(pcNode.deviceId)) {
      drawCableGuideLine((pcNode.tx + 0.5) * TILE_SIZE, (pcNode.ty + 0.5) * TILE_SIZE, '#fb923c', true);
    }
  }

  for (const fp of Object.values(state.faceplates || {})) {
    if ((fp.floor && fp.floor !== curFloor) || pendingAnchorKey === `fp:${fp.faceplateId}`) continue;
    const hasDangling = Object.values(fp.ports || {}).some((pt) => !pt.deviceId && pt.cableAttached);
    if (hasDangling) {
      drawCableGuideLine((fp.tx + 0.5) * TILE_SIZE, (fp.ty + 0.5) * TILE_SIZE, '#fb923c', true);
    }
  }

  if (currentTarget) {
    let hx = -1;
    let hy = -1;
    if (currentTarget.kind === 'pc') {
      const n = dynamicPcs.find((pc) => pc.deviceId === currentTarget.deviceId);
      if (n) {
        hx = n.tx;
        hy = n.ty;
      }
    } else if (currentTarget.kind === 'desk') {
      const dk = incompleteDesks.find((d) => d.deskId === currentTarget.deskId);
      if (dk) {
        hx = dk.tx;
        hy = dk.ty;
      }
    } else if (currentTarget.kind === 'rack') {
      const rTarget = curFloor === 'B1' ? RACK_NODE : IDF_RACK_NODE;
      hx = rTarget.tx;
      hy = rTarget.ty;
    } else if (currentTarget.kind === 'warehouse') {
      hx = WAREHOUSE_NODE.tx;
      hy = WAREHOUSE_NODE.ty;
    } else if (currentTarget.kind === 'workbench') {
      hx = WORKBENCH_NODE.tx;
      hy = WORKBENCH_NODE.ty;
    } else if (currentTarget.kind === 'faceplate') {
      const fp = state.faceplates?.[currentTarget.faceplateId];
      if (fp) {
        hx = fp.tx;
        hy = fp.ty;
      }
    } else if (currentTarget.kind === 'breaker') {
      const bx = state.breakerBoxes?.[currentTarget.boxId];
      if (bx) {
        hx = bx.tx;
        hy = bx.ty;
      }
    } else if (currentTarget.kind === 'elevator') {
      hx = 0;
      hy = curFloor === 'B1' ? 8 : 16;
    }
    if (hx >= 0 && hy >= 0) {
      const isPendingMatch =
        (currentTarget.kind === 'faceplate' &&
          state.pendingCable?.fromKind === 'faceplate_port' &&
          state.pendingCable.faceplateId === currentTarget.faceplateId) ||
        (currentTarget.kind === 'pc' &&
          state.pendingCable?.fromKind === 'pc' &&
          state.pendingCable.deviceId === currentTarget.deviceId);
      ctx.save();
      ctx.strokeStyle = isPendingMatch ? '#facc15' : '#38bdf8';
      ctx.lineWidth = isPendingMatch ? 2.5 : 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(hx * TILE_SIZE + 1, hy * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.restore();
    }
  }
}
