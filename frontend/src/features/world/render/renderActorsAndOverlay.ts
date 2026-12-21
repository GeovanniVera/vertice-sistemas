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
  assets: WorldAssets
): void {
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

  if (state.pendingCable) {
    let anchorX: number | null = null;
    let anchorY: number | null = null;
    if (state.pendingCable.fromKind === 'faceplate_port' && state.pendingCable.faceplateId) {
      const fp = state.faceplates?.[state.pendingCable.faceplateId];
      if (fp && (!fp.floor || fp.floor === curFloor)) {
        anchorX = (fp.tx + 0.5) * TILE_SIZE;
        anchorY = (fp.ty + 0.5) * TILE_SIZE;
      }
    } else if (state.pendingCable.fromKind === 'pc' && state.pendingCable.deviceId) {
      const pcNode = dynamicPcs.find((p) => p.deviceId === state.pendingCable?.deviceId);
      if (pcNode) {
        anchorX = (pcNode.tx + 0.5) * TILE_SIZE;
        anchorY = (pcNode.ty + 0.5) * TILE_SIZE;
      }
    }
    if (anchorX !== null && anchorY !== null) {
      const px = player.x * TILE_SIZE;
      const py = player.y * TILE_SIZE;
      const midX = (anchorX + px) / 2;
      const midY = Math.max(anchorY, py) + 18;
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(250, 204, 21, 0.65)';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.quadraticCurveTo(midX, midY, px, py);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(anchorX, anchorY, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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
