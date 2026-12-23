import React, { useEffect, useState } from 'react';
import { Cable, CheckCircle2, Hammer, Plug, X } from 'lucide-react';
import { DeviceState, Faceplate, FaceplatePort, PendingCable } from '../../types/simulation';
import { OutletAnimType } from '../world/GameWorldCanvas';
import { useEscapeToClose } from '../../hooks/useGameHotkeys';
import './FaceplateModal.css';

interface FaceplateModalProps {
  faceplate: Faceplate;
  faceplates: Record<string, Faceplate>;
  devices: Record<string, DeviceState>;
  pendingCable: PendingCable | null;
  sparePatchCables?: number;
  onStartCable: (cable: PendingCable) => void;
  onClearCable: () => void;
  onPlayStepAnim: (faceplateId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onClose: () => void;
}

const T568B_PINS = [
  { pin: 1, name: 'Blanco / Naranja', color: '#fed7aa', stripe: '#f97316' },
  { pin: 2, name: 'Naranja', color: '#f97316', stripe: '#f97316' },
  { pin: 3, name: 'Blanco / Verde', color: '#bbf7d0', stripe: '#22c55e' },
  { pin: 4, name: 'Azul', color: '#3b82f6', stripe: '#3b82f6' },
  { pin: 5, name: 'Blanco / Azul', color: '#bfdbfe', stripe: '#3b82f6' },
  { pin: 6, name: 'Verde', color: '#22c55e', stripe: '#22c55e' },
  { pin: 7, name: 'Blanco / Marrón', color: '#e7d3c4', stripe: '#92400e' },
  { pin: 8, name: 'Marrón', color: '#92400e', stripe: '#92400e' },
];

const STATUS_LABELS: Record<Faceplate['status'], string> = {
  EMPTY_WALL: 'Pared Lisa (Sin Faceplate)',
  CUT_OPEN: 'Hueco abierto / Chalupa colocada',
  CABLE_PULLED: 'Mazo de cable UTP jalado',
  PUNCH_DOWN: 'Ponchado T568B pendiente',
  INSTALLED: 'Faceplate 6 Puertos Instalado',
};

export const FaceplateModal: React.FC<FaceplateModalProps> = ({
  faceplate,
  faceplates,
  devices,
  pendingCable,
  sparePatchCables = 0,
  onStartCable,
  onClearCable,
  onPlayStepAnim,
  onAction,
  onClose,
}) => {
  const [punchedPins, setPunchedPins] = useState<number[]>([]);
  useEscapeToClose(onClose);

  const floorRackFps = Object.values(faceplates || {}).filter(
    (f) => f.role === 'rack' && f.status === 'INSTALLED' && (!faceplate.floor || f.floor === faceplate.floor)
  );
  const allRackFps = floorRackFps.length > 0
    ? floorRackFps
    : Object.values(faceplates || {}).filter((f) => f.role === 'rack' && f.status === 'INSTALLED');
  const defaultTargetRackFp =
    allRackFps.find((f) => Math.abs(f.tx - faceplate.tx) <= 1) || allRackFps[0];
  const targetRackFpId = defaultTargetRackFp?.faceplateId || 'FP-RACK-01';

  const usedRackTrunkKeys = new Set<string>();
  for (const fp of Object.values(faceplates || {})) {
    if (fp.role !== 'department') continue;
    for (const pt of Object.values(fp.ports || {})) {
      if (pt.trunkPortId) {
        usedRackTrunkKeys.add(`${pt.trunkFaceplateId || 'FP-RACK-01'}:${pt.trunkPortId}`);
      }
    }
  }
  const freeRackTrunkPorts = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].filter(
    (pid) => !usedRackTrunkKeys.has(`${targetRackFpId}:${pid}`)
  );
  const [step2RackPort, setStep2RackPort] = useState<string>(freeRackTrunkPorts[0] || '');

  const portsList: FaceplatePort[] = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(
    (pid) =>
      faceplate.ports?.[pid] || {
        portId: pid,
        deviceId: null,
        connectedTo: null,
        cableHealth: 100,
        trunkFaceplateId: null,
        trunkPortId: null,
      }
  );
  const occupiedCount = portsList.filter((p) => Boolean(p.deviceId)).length;
  const allPunched = punchedPins.length === 8;

  const initialPortIdx = (() => {
    if (
      (pendingCable?.fromKind === 'faceplate_port' || pendingCable?.fromKind === 'rack_faceplate_port') &&
      pendingCable.faceplateId === faceplate.faceplateId &&
      pendingCable.portId
    ) {
      const idx = portsList.findIndex((p) => p.portId === pendingCable.portId);
      if (idx >= 0) return idx;
    }
    return 0;
  })();
  const [selectedPortIdx, setSelectedPortIdx] = useState<number>(initialPortIdx);

  const triggerPortPrimaryAction = (port: FaceplatePort) => {
    const isDamaged = port.cableHealth <= 0;
    const isConnected = Boolean(port.deviceId);
    const hasDanglingCable = faceplate.role !== 'rack' && !isConnected && Boolean(port.cableAttached);
    const isHighlighted =
      (pendingCable?.fromKind === 'faceplate_port' || pendingCable?.fromKind === 'rack_faceplate_port') &&
      pendingCable.faceplateId === faceplate.faceplateId &&
      pendingCable.portId === port.portId;

    if (isDamaged) {
      onAction('TOGGLE_FACEPLATE_CABLE_DAMAGE', {
        faceplateId: faceplate.faceplateId,
        portId: port.portId,
        cableHealth: 100,
      });
      return;
    }
    if (isHighlighted && faceplate.role === 'rack') {
      onClearCable();
      return;
    }
    if (isConnected) {
      if (faceplate.role === 'rack') {
        onAction('DISCONNECT_RACK_FACEPLATE_PATCH', {
          rackFaceplateId: faceplate.faceplateId,
          rackPortId: port.portId,
        });
        if (isHighlighted) onClearCable();
      } else {
        onAction('UNPLUG_FACEPLATE_CABLE', {
          faceplateId: faceplate.faceplateId,
          portId: port.portId,
        });
        onStartCable({
          fromKind: 'pc',
          deviceId: port.deviceId!,
          label: `${port.deviceId}:eth0`,
          mode: 'disconnecting',
        });
      }
      return;
    }
    if (hasDanglingCable) {
      onAction('UNPLUG_FACEPLATE_CABLE', {
        faceplateId: faceplate.faceplateId,
        portId: port.portId,
      });
      if (isHighlighted) onClearCable();
      return;
    }
    if (faceplate.role === 'rack') {
      if (pendingCable?.fromKind === 'patch_panel' && pendingCable.portId) {
        onAction('CONNECT_RACK_FACEPLATE_PATCH', {
          rackFaceplateId: faceplate.faceplateId,
          rackPortId: port.portId,
          targetDeviceId: pendingCable.deviceId || '',
          patchPortId: pendingCable.portId,
        });
        onClearCable();
      } else if (!pendingCable) {
        onStartCable({
          fromKind: 'rack_faceplate_port',
          faceplateId: faceplate.faceplateId,
          portId: port.portId,
          label: `${faceplate.label}:${port.portId}`,
        });
      }
      return;
    }
    if (pendingCable?.fromKind === 'pc' && pendingCable.deviceId) {
      if (occupiedCount >= 6) return;
      onAction('CONNECT_DEVICE_FACEPLATE', {
        faceplateId: faceplate.faceplateId,
        portId: port.portId,
        deviceId: pendingCable.deviceId,
      });
      onClearCable();
    } else if (!pendingCable && occupiedCount < 6 && sparePatchCables > 0) {
      onAction('PLUG_FACEPLATE_CABLE_FROM_BAG', {
        faceplateId: faceplate.faceplateId,
        portId: port.portId,
      });
      onStartCable({
        fromKind: 'faceplate_port',
        faceplateId: faceplate.faceplateId,
        portId: port.portId,
        label: `${faceplate.label}:${port.portId}`,
        mode: 'connecting',
      });
    }
  };

  useEffect(() => {
    if (faceplate.status !== 'INSTALLED') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k >= '1' && k <= '6') {
        e.preventDefault();
        setSelectedPortIdx(Number(k) - 1);
      } else if (e.key === 'ArrowRight' || k === 'd') {
        e.preventDefault();
        setSelectedPortIdx((prev) => (prev + 1) % 6);
      } else if (e.key === 'ArrowLeft' || k === 'a') {
        e.preventDefault();
        setSelectedPortIdx((prev) => (prev + 5) % 6);
      } else if (e.key === 'ArrowDown' || k === 's') {
        e.preventDefault();
        setSelectedPortIdx((prev) => (prev + 3) % 6);
      } else if (e.key === 'ArrowUp' || k === 'w') {
        e.preventDefault();
        setSelectedPortIdx((prev) => (prev + 3) % 6);
      } else if (e.key === 'Enter' || k === 'e') {
        e.preventDefault();
        const targetPort = portsList[selectedPortIdx];
        if (targetPort) triggerPortPrimaryAction(targetPort);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const togglePin = (pin: number) => {
    if (!punchedPins.includes(pin)) {
      setPunchedPins((prev) => [...prev, pin]);
    }
  };

  if (faceplate.status === 'INSTALLED') {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="fp-plate" onClick={(e) => e.stopPropagation()}>
          <span className="fp-screw t" />
          <span className="fp-screw b" />
          <div className="fp-tag">
            <b>
              FACEPLATE 6P · {faceplate.label} ({faceplate.faceplateId}) ·{' '}
              <span className="fp-count">{occupiedCount}/6</span>
            </b>
            <small>
              {faceplate.role === 'rack' ? 'Salida de pared hacia Rack' : 'Zona Departamento'} · Faceplate 6 Puertos Instalado
            </small>
          </div>

          <div className="fp-grid">
            {portsList.map((port, idx) => {
              const isSelected = idx === selectedPortIdx;
              const isDamaged = port.cableHealth <= 0;
              const isConnected = Boolean(port.deviceId);
              const hasDanglingCable = !isConnected && Boolean(port.cableAttached);
              const isHighlighted =
                (pendingCable?.fromKind === 'faceplate_port' || pendingCable?.fromKind === 'rack_faceplate_port') &&
                pendingCable.faceplateId === faceplate.faceplateId &&
                pendingCable.portId === port.portId;

              let isLinkUp = false;
              if (isConnected && port.deviceId) {
                const dev = devices[port.deviceId];
                if (faceplate.role === 'rack') {
                  const remotePortId = port.connectedTo?.split(':')[1];
                  isLinkUp = Boolean(remotePortId ? dev?.interfaces?.[remotePortId]?.linkUp : false);
                } else {
                  isLinkUp = Boolean(dev?.interfaces?.eth0?.linkUp);
                }
              }

              const hasPlug = isConnected || hasDanglingCable || isHighlighted;
              const isFault = (isConnected && !isLinkUp) || hasDanglingCable;
              const ledClass = isHighlighted
                ? 'highlight'
                : isDamaged
                  ? 'damaged'
                  : isConnected
                    ? isLinkUp
                      ? 'ok'
                      : 'fault'
                    : hasDanglingCable
                      ? 'fault'
                      : '';

              const portTitle = `${port.portId.toUpperCase()} · ${
                isHighlighted
                  ? 'Cable en mano (clic para desconectar)'
                  : isDamaged
                    ? 'Cable dañado'
                    : isConnected
                      ? `${port.connectedTo || port.deviceId} (${isLinkUp ? 'OK' : 'Sin conexión'})`
                      : hasDanglingCable
                        ? 'Cable conectado (sin conexión)'
                        : 'Libre'
              }${port.trunkPortId ? ` · Trasera: ${port.trunkFaceplateId || targetRackFpId}:${port.trunkPortId}` : ''}`;

              return (
                <button
                  key={port.portId}
                  type="button"
                  title={portTitle}
                  className={`fp-port${hasPlug ? ' on' : ''}${isFault ? ' fault' : ''}${
                    isSelected ? ' sel' : ''
                  }${isHighlighted ? ' highlight' : ''}`}
                  onClick={() => {
                    setSelectedPortIdx(idx);
                    triggerPortPrimaryAction(port);
                  }}
                  onFocus={() => setSelectedPortIdx(idx)}
                >
                  <span className={`fp-led ${ledClass}`} />
                  <span className="fp-jack">
                    <span className="fp-hole" />
                    <span className="fp-pins">
                      <i /><i /><i /><i /><i /><i /><i /><i />
                    </span>
                    <span className="fp-plug" />
                    <span className="fp-cable" />
                  </span>
                  <span className="fp-pn">P{idx + 1}</span>
                </button>
              );
            })}
          </div>
          {pendingCable?.fromKind === 'rack_faceplate_port' &&
            pendingCable.faceplateId === faceplate.faceplateId && (
              <div
                className="mm-mono"
                style={{
                  marginTop: 8,
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: 'rgba(250, 204, 21, 0.14)',
                  border: '1px solid rgba(250, 204, 21, 0.45)',
                  color: '#fde047',
                  fontSize: '0.7rem',
                  textAlign: 'center',
                }}
              >
                Cable en mano ({pendingCable.label}): ve al Rack para poncharlo en el Patch Panel o haz clic en el puerto amarillo para soltarlo.
              </div>
            )}
          {faceplate.role === 'rack' && pendingCable?.fromKind === 'patch_panel' && (
            <div
              className="mm-mono"
              style={{
                marginTop: 8,
                padding: '6px 10px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#7dd3fc',
                fontSize: '0.7rem',
                textAlign: 'center',
              }}
            >
              Cable ponchado en mano ({pendingCable.label}): haz clic en un puerto libre para conectarlo.
            </div>
          )}
          {occupiedCount === 0 && (
            <button
              className="btn-secondary mm-mono"
              style={{ marginTop: 10, width: '100%', fontSize: '0.7rem', padding: '6px 10px', borderColor: '#ef444466', color: '#fca5a5' }}
              onClick={() => {
                onAction('REMOVE_FACEPLATE', { faceplateId: faceplate.faceplateId });
                onClose();
              }}
            >
              Desmontar Faceplate (Vacío)
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: 660, width: '94vw', background: '#0d0f10', border: '1px solid #2a3137' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ borderBottom: '1px solid #20262b' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Plug size={20} color="#f59e0b" />
            <div>
              <h3 className="mm-mono" style={{ margin: 0, fontSize: '0.98rem' }}>
                FACEPLATE 6P · {faceplate.label} ({faceplate.faceplateId})
              </h3>
              <span className="mm-mono" style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                {faceplate.role === 'rack' ? 'Salida de pared hacia Rack · ' : 'Zona Departamento · '}
                {STATUS_LABELS[faceplate.status]}
              </span>
            </div>
          </div>
          <button className="btn-icon" onClick={onClose} title="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '75vh', overflowY: 'auto' }}>
          {faceplate.status === 'EMPTY_WALL' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="mm-mono" style={{ fontSize: '0.82rem', color: '#cbd5e1', margin: 0 }}>
                Tile de pared libre en ({faceplate.tx}, {faceplate.ty}). Paso 1 aislado: cortar el muro para instalar un nuevo Faceplate de 6 puertos.
              </p>
              <button
                className="mm-btn mm-btn-primary mm-mono"
                onClick={() => {
                  onClose();
                  onPlayStepAnim(faceplate.faceplateId, 'cortar', {
                    ...(faceplate.faceplateId.startsWith('EMPTY_WALL_')
                      ? { isNewWall: true, tx: faceplate.tx, ty: faceplate.ty, floor: faceplate.floor }
                      : {}),
                  });
                }}
              >
                <Hammer size={14} /> Paso 1: Abrir pared (Cortar)
              </button>
            </div>
          )}

          {faceplate.status === 'CUT_OPEN' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="mm-mono" style={{ fontSize: '0.82rem', color: '#cbd5e1', margin: 0 }}>
                Hueco abierto. Paso 2 aislado: jalar el cable UTP estructurado y aplicar el par de salida en <strong>{targetRackFpId}</strong>.
              </p>
              {faceplate.role === 'department' && (
                <div className="clean-field">
                  <label className="mm-mono" style={{ fontSize: '0.76rem', color: '#94a3b8' }}>
                    Par de salida hacia pared del Rack/IDF ({targetRackFpId}):
                  </label>
                  <select
                    className="clean-input mm-mono"
                    value={step2RackPort}
                    onChange={(e) => setStep2RackPort(e.target.value)}
                  >
                    {freeRackTrunkPorts.length === 0 ? (
                      <option value="">Sin pares libres en {targetRackFpId}</option>
                    ) : (
                      freeRackTrunkPorts.map((pid) => (
                        <option key={pid} value={pid}>
                          {targetRackFpId}:{pid.toUpperCase()} (Libre)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
              <button
                className="mm-btn mm-btn-primary mm-mono"
                onClick={() => {
                  onClose();
                  onPlayStepAnim(
                    faceplate.faceplateId,
                    'jalar',
                    step2RackPort ? { portId: 'p1', rackFaceplateId: targetRackFpId, rackPortId: step2RackPort } : undefined
                  );
                }}
              >
                <Cable size={14} /> Paso 2: Meter / Jalar cable
              </button>
            </div>
          )}

          {(faceplate.status === 'CABLE_PULLED' || faceplate.status === 'PUNCH_DOWN') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mm-mono" style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                Paso 3 aislado — Conecta los 8 hilos del cable al panel <strong>T568B</strong> ({punchedPins.length}/8):
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                {T568B_PINS.map((p) => {
                  const done = punchedPins.includes(p.pin);
                  if (faceplate.status === 'INSTALLED') {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="fp-plate" onClick={(e) => e.stopPropagation()}>
          <span className="fp-screw t" />
          <span className="fp-screw b" />
          <div className="fp-tag">
            <b>
              FACEPLATE 6P · {faceplate.label} ({faceplate.faceplateId}) ·{' '}
              <span className="fp-count">{occupiedCount}/6</span>
            </b>
            <small>
              {faceplate.role === 'rack' ? 'Salida de pared hacia Rack' : 'Zona Departamento'} · Faceplate 6 Puertos Instalado
            </small>
          </div>

          <div className="fp-grid">
            {portsList.map((port, idx) => {
              const isSelected = idx === selectedPortIdx;
              const isDamaged = port.cableHealth <= 0;
              const isConnected = Boolean(port.deviceId);
              const hasDanglingCable = !isConnected && Boolean(port.cableAttached);
              const isHighlighted =
                (pendingCable?.fromKind === 'faceplate_port' || pendingCable?.fromKind === 'rack_faceplate_port') &&
                pendingCable.faceplateId === faceplate.faceplateId &&
                pendingCable.portId === port.portId;

              let isLinkUp = false;
              if (isConnected && port.deviceId) {
                const dev = devices[port.deviceId];
                if (faceplate.role === 'rack') {
                  const remotePortId = port.connectedTo?.split(':')[1];
                  isLinkUp = Boolean(remotePortId ? dev?.interfaces?.[remotePortId]?.linkUp : false);
                } else {
                  isLinkUp = Boolean(dev?.interfaces?.eth0?.linkUp);
                }
              }

              const hasPlug = isConnected || hasDanglingCable || isHighlighted;
              const isFault = (isConnected && !isLinkUp) || hasDanglingCable;
              const ledClass = isHighlighted
                ? 'highlight'
                : isDamaged
                  ? 'damaged'
                  : isConnected
                    ? isLinkUp
                      ? 'ok'
                      : 'fault'
                    : hasDanglingCable
                      ? 'fault'
                      : '';

              const portTitle = `${port.portId.toUpperCase()} · ${
                isHighlighted
                  ? 'Cable en mano (clic para desconectar)'
                  : isDamaged
                    ? 'Cable dañado'
                    : isConnected
                      ? `${port.connectedTo || port.deviceId} (${isLinkUp ? 'OK' : 'Sin conexión'})`
                      : hasDanglingCable
                        ? 'Cable conectado (sin conexión)'
                        : 'Libre'
              }${port.trunkPortId ? ` · Trasera: ${port.trunkFaceplateId || targetRackFpId}:${port.trunkPortId}` : ''}`;

              return (
                <button
                  key={port.portId}
                  type="button"
                  title={portTitle}
                  className={`fp-port${hasPlug ? ' on' : ''}${isFault ? ' fault' : ''}${
                    isSelected ? ' sel' : ''
                  }${isHighlighted ? ' highlight' : ''}`}
                  onClick={() => {
                    setSelectedPortIdx(idx);
                    triggerPortPrimaryAction(port);
                  }}
                  onFocus={() => setSelectedPortIdx(idx)}
                >
                  <span className={`fp-led ${ledClass}`} />
                  <span className="fp-jack">
                    <span className="fp-hole" />
                    <span className="fp-pins">
                      <i /><i /><i /><i /><i /><i /><i /><i />
                    </span>
                    <span className="fp-plug" />
                    <span className="fp-cable" />
                  </span>
                  <span className="fp-pn">P{idx + 1}</span>
                </button>
              );
            })}
          </div>
          {pendingCable?.fromKind === 'rack_faceplate_port' &&
            pendingCable.faceplateId === faceplate.faceplateId && (
              <div
                className="mm-mono"
                style={{
                  marginTop: 8,
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: 'rgba(250, 204, 21, 0.14)',
                  border: '1px solid rgba(250, 204, 21, 0.45)',
                  color: '#fde047',
                  fontSize: '0.7rem',
                  textAlign: 'center',
                }}
              >
                Cable en mano ({pendingCable.label}): ve al Rack para poncharlo en el Patch Panel o haz clic en el puerto amarillo para soltarlo.
              </div>
            )}
          {faceplate.role === 'rack' && pendingCable?.fromKind === 'patch_panel' && (
            <div
              className="mm-mono"
              style={{
                marginTop: 8,
                padding: '6px 10px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#7dd3fc',
                fontSize: '0.7rem',
                textAlign: 'center',
              }}
            >
              Cable ponchado en mano ({pendingCable.label}): haz clic en un puerto libre para conectarlo.
            </div>
          )}
          {occupiedCount === 0 && (
            <button
              className="btn-secondary mm-mono"
              style={{ marginTop: 10, width: '100%', fontSize: '0.7rem', padding: '6px 10px', borderColor: '#ef444466', color: '#fca5a5' }}
              onClick={() => {
                onAction('REMOVE_FACEPLATE', { faceplateId: faceplate.faceplateId });
                onClose();
              }}
            >
              Desmontar Faceplate (Vacío)
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
                    <button
                      key={p.pin}
                      className="mm-mono"
                      onClick={() => togglePin(p.pin)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: done ? '1px solid #4ade80' : '1px solid #334155',
                        background: done ? 'rgba(34, 197, 94, 0.14)' : '#13171a',
                        color: '#f1f5f9',
                        cursor: 'pointer',
                        fontSize: '0.76rem',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 3,
                            background: `linear-gradient(135deg, ${p.color} 55%, ${p.stripe} 55%)`,
                            border: '1px solid rgba(255,255,255,0.25)',
                          }}
                        />
                        Pin {p.pin}: {p.name}
                      </span>
                      <span>{done ? '✓' : 'Conectar'}</span>
                    </button>
                  );
                })}
              </div>

              <button
                className="mm-btn mm-btn-primary mm-mono"
                disabled={!allPunched}
                onClick={() => {
                  onClose();
                  onPlayStepAnim(faceplate.faceplateId, 'instalar');
                }}
              >
                <CheckCircle2 size={14} /> Paso 3: Instalar Faceplate 6P ({faceplate.label})
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
