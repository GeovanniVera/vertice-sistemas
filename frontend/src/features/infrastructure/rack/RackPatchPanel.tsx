import React, { useMemo, useState } from 'react';
import { DeviceState, Faceplate, NetInterface, PendingCable } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { RearPatchInfo, SelectedRackPort } from './rackHelpers';
import { Rj45Jack } from './PhysicalConnectors';
import './RackPatchPanel.css';

const WIRE_NAMES = [
  'Blanco-naranja',
  'Naranja',
  'Blanco-verde',
  'Azul',
  'Blanco-azul',
  'Verde',
  'Blanco-café',
  'Café',
];
const stripe = (c: string) => `repeating-linear-gradient(45deg,#fff 0 5px,${c} 5px 10px)`;
const WIRE_CSS = [
  stripe('#f28c28'),
  '#f28c28',
  stripe('#2e9e5b'),
  '#2f6fd1',
  stripe('#2f6fd1'),
  '#2e9e5b',
  stripe('#7a4a2a'),
  '#7a4a2a',
];
const WIRE_EDGE = ['#ffd2a6', '#f28c28', '#bfe8cc', '#2f6fd1', '#c3d8fa', '#2e9e5b', '#dcc7b8', '#7a4a2a'];
const CORD_COLORS = ['#2f7de1', '#e0a100', '#8b5cf6', '#c8453c'];

function getPortIndex(portId: string): number {
  const n = Number.parseInt(portId.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

function buildWireStripGradient(wires: (number | null)[]): string {
  const stops = wires.map((c, i) => {
    const color = c === null ? '#555' : WIRE_EDGE[c];
    return `${color} ${i * 5}px ${i * 5 + 4}px, #333 ${i * 5 + 4}px ${i * 5 + 5}px`;
  });
  return `linear-gradient(180deg, ${stops.join(',')})`;
}

interface RackPatchPanelFrontProps {
  dev: DeviceState;
  unitLabel: string;
  selectedPort: SelectedRackPort | null;
  rearPatchMap?: Map<string, RearPatchInfo>;
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onUnmount?: () => void;
}

export const RackPatchPanelFront: React.FC<RackPatchPanelFrontProps> = ({
  dev,
  unitLabel,
  selectedPort,
  rearPatchMap,
  registerPortRef,
  onSelectPort,
  onUnmount,
}) => {
  const frontPorts = useMemo(() => {
    return Object.values(dev.interfaces || {})
      .filter((i) => i.side !== 'REAR' && i.portId.startsWith('pp'))
      .sort((a, b) => getPortIndex(a.portId) - getPortIndex(b.portId));
  }, [dev.interfaces]);

  const rows: NetInterface[][] = [];
  for (let i = 0; i < frontPorts.length; i += 24) {
    rows.push(frontPorts.slice(i, i + 24));
  }

  return (
    <RackChassisFrame
      uHeight={1}
      side="front"
      label={`${dev.deviceId} · Patch Panel Cat6 (${frontPorts.length}P)`}
      uLabel={unitLabel}
      specs="Pasivo · 0 W (Sin LEDs frontales)"
      onUnmount={onUnmount}
    >
      <div className="pp-front-wrap">
        {rows.map((rowPorts, rIdx) => (
          <div key={rIdx} className="pp-ports-row">
            {rowPorts.map((iface, off) => {
              const idx = getPortIndex(iface.portId);
              const idcRef = `${dev.deviceId}:idc${idx}`;
              const directFrontWall = rearPatchMap?.get(`${dev.deviceId}:${iface.portId}`);
              const rearInfo = rearPatchMap?.get(idcRef) || directFrontWall;
              const isSelected =
                selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
              const hasCord = Boolean(iface.connectedDeviceId || directFrontWall);
              const cordColor = directFrontWall ? '#f97316' : CORD_COLORS[(idx - 1) % CORD_COLORS.length];
              const shortLabel = rearInfo?.incomingLabel
                ? rearInfo.incomingLabel.replace('PC-', '').replace(':eth0', '')
                : rearInfo?.rackFp
                  ? `${rearInfo.rackFp.label}:${rearInfo.rackPort.portId}`
                  : '';

              return (
                <div
                  key={iface.portId}
                  className={off === 12 ? 'pp-rj-gap' : undefined}
                  style={off === 12 ? { boxShadow: '-3px 0 0 rgba(255, 255, 255, 0.14)' } : undefined}
                >
                  <Rj45Jack
                    buttonRef={registerPortRef(dev.deviceId, iface.portId)}
                    size="sm"
                    showLed={false}
                    selected={isSelected}
                    connected={hasCord}
                    cableColor={cordColor}
                    label={String(idx).padStart(2, '0')}
                    sublabel={shortLabel || '---'}
                    tag={
                      iface.connectedPortId
                        ? iface.connectedPortId.toUpperCase()
                        : directFrontWall
                          ? 'PARED'
                          : undefined
                    }
                    onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
                    title={`${iface.portId}${
                      iface.connectedDeviceId
                        ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}`
                        : directFrontWall
                          ? ` ← ${directFrontWall.rackFp.label}:${directFrontWall.rackPort.portId} (Sin salida: debe poncharse atrás en IDC)`
                          : ' (Libre)'
                    }`}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </RackChassisFrame>
  );
};

interface RackPatchPanelRearProps {
  patchPanel: DeviceState;
  uLabel?: string;
  rackFaceplates: Faceplate[];
  deptFaceplates: Faceplate[];
  pendingCable?: PendingCable | null;
  onStartCable?: (cable: PendingCable) => void;
  onClearCable?: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackPatchPanelRear: React.FC<RackPatchPanelRearProps> = ({
  patchPanel,
  uLabel,
  rackFaceplates,
  deptFaceplates,
  pendingCable = null,
  onStartCable,
  onClearCable,
  onAction,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(1);

  // Local punch-down modal state
  const [punchModalIdc, setPunchModalIdc] = useState<string | null>(null);
  const [punchSlots, setPunchSlots] = useState<(number | null)[]>(Array(8).fill(null));
  const [activeWire, setActiveWire] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [wireMapByIdc, setWireMapByIdc] = useState<Record<string, (number | null)[]>>({});
  const [optimisticByIdc, setOptimisticByIdc] = useState<
    Record<string, { rackFpId: string; rackFpLabel: string; rackPortId: string; deptLabel: string }>
  >({});

  const idcPorts = useMemo(() => {
    return Object.values(patchPanel.interfaces || {})
      .filter((i) => i.side === 'REAR' || i.portId.startsWith('idc'))
      .sort((a, b) => getPortIndex(a.portId) - getPortIndex(b.portId));
  }, [patchPanel.interfaces]);

  const punchedByIdc = useMemo(() => {
    const map: Record<string, { rackFpId: string; rackFpLabel: string; rackPortId: string; deptLabel: string }> = {};
    for (const rfp of rackFaceplates) {
      for (const rPort of Object.values(rfp.ports || {})) {
        if (!rPort.connectedTo) continue;
        const [devId, portId] = rPort.connectedTo.split(':');
        if (devId !== patchPanel.deviceId) continue;
        const deptMatch = deptFaceplates
          .flatMap((dfp) => Object.values(dfp.ports || {}))
          .find((dp) => dp.trunkFaceplateId === rfp.faceplateId && dp.trunkPortId === rPort.portId);
        const deptLabel = deptMatch?.connectedTo
          ? deptMatch.connectedTo.replace('PC-', '').replace(':eth0', '')
          : `${rfp.label}:${rPort.portId}`;
        map[portId] = {
          rackFpId: rfp.faceplateId,
          rackFpLabel: rfp.label,
          rackPortId: rPort.portId,
          deptLabel,
        };
      }
    }
    return map;
  }, [rackFaceplates, deptFaceplates, patchPanel.deviceId]);

  const effectivePunchedByIdc = useMemo(
    () => ({ ...optimisticByIdc, ...punchedByIdc }),
    [optimisticByIdc, punchedByIdc]
  );

  const idcRows: NetInterface[][] = [];
  for (let i = 0; i < idcPorts.length; i += 24) {
    idcRows.push(idcPorts.slice(i, i + 24));
  }

  const openPunchModal = (idcPortId: string) => {
    setPunchModalIdc(idcPortId);
    setPunchSlots([0, 1, 2, 3, 4, 5, 6, 7]);
    setActiveWire(null);
    setShowGuide(false);
  };

  const effectiveWallCable =
    pendingCable?.fromKind === 'rack_faceplate_port' && pendingCable.faceplateId && pendingCable.portId
      ? {
          rackFpId: pendingCable.faceplateId,
          rackFpLabel: pendingCable.label.split(':')[0] || pendingCable.faceplateId,
          rackPortId: pendingCable.portId,
        }
      : null;

  const confirmPunch = () => {
    if (!punchModalIdc) return;
    setWireMapByIdc((prev) => ({ ...prev, [punchModalIdc]: [...punchSlots] }));
    if (effectiveWallCable) {
      setOptimisticByIdc((prev) => ({
        ...prev,
        [punchModalIdc]: {
          rackFpId: effectiveWallCable.rackFpId,
          rackFpLabel: effectiveWallCable.rackFpLabel,
          rackPortId: effectiveWallCable.rackPortId,
          deptLabel: `${effectiveWallCable.rackFpLabel}:${effectiveWallCable.rackPortId}`,
        },
      }));
      onAction('CONNECT_RACK_FACEPLATE_PATCH', {
        rackFaceplateId: effectiveWallCable.rackFpId,
        rackPortId: effectiveWallCable.rackPortId,
        targetDeviceId: patchPanel.deviceId,
        patchPortId: punchModalIdc,
      });
      onClearCable?.();
    } else {
      onStartCable?.({
        fromKind: 'patch_panel',
        deviceId: patchPanel.deviceId,
        portId: punchModalIdc,
        label: `${patchPanel.deviceId}:${punchModalIdc}`,
        mode: 'connecting',
      });
    }
    setPunchModalIdc(null);
  };

  return (
    <div className="pp-rear-wrap">
      {effectiveWallCable && (
        <div
          className="mm-mono"
          style={{
            marginBottom: 8,
            padding: '8px 12px',
            borderRadius: 6,
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            color: '#7dd3fc',
            fontSize: '0.76rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span>
            Cable de pared en mano: <strong>{effectiveWallCable.rackFpLabel}:{effectiveWallCable.rackPortId}</strong> — haz clic en cualquier bloque IDC libre de <strong>{patchPanel.deviceId}</strong> para poncharlo.
          </span>
          <button
            type="button"
            className="btn-small mm-mono"
            style={{ padding: '2px 8px', width: 'auto' }}
            onClick={() => {
              onClearCable?.();
            }}
          >
            Soltar
          </button>
        </div>
      )}
      <RackChassisFrame
        uHeight={1}
        side="rear"
        variant="pcb-green"
        label={`${patchPanel.deviceId} · PCB Trasera IDC-110 (${idcPorts.length}P)`}
        uLabel={uLabel}
        specs="Pasivo · 0 W · T568B · Libre: ponchar · Ocupado: 2 clics para desconectar"
      >
        <div className="pp-chassis-rear" style={{ background: 'transparent', border: 0, padding: '2px 0' }}>
        {idcRows.map((rowPorts, rIdx) => (
          <div key={rIdx} className="pp-idc-row">
            {rowPorts.map((idc, off) => {
              const idx = getPortIndex(idc.portId);
              const punched = effectivePunchedByIdc[idc.portId];
              const isHandFromHere =
                pendingCable?.fromKind === 'patch_panel' &&
                pendingCable.deviceId === patchPanel.deviceId &&
                pendingCable.portId === idc.portId;
              const wires =
                wireMapByIdc[idc.portId] || (punched || isHandFromHere ? [0, 1, 2, 3, 4, 5, 6, 7] : Array(8).fill(null));
              const std = punched ? 'OK' : isHandFromHere ? 'MANO' : 'libre';
              const isSelected = selectedIdx === idx;
              const isTarget = (!punched && Boolean(effectiveWallCable)) || isHandFromHere;

              return (
                <button
                  key={idc.portId}
                  type="button"
                  className={`pp-idc-btn mm-mono${isSelected ? ' selected' : ''}${isTarget ? ' target' : ''}${off === 12 ? ' gap' : ''}`}
                  onClick={() => {
                    if (isHandFromHere) {
                      onClearCable?.();
                      return;
                    }
                    if (!punched && (effectiveWallCable || !pendingCable)) {
                      setSelectedIdx(idx);
                      openPunchModal(idc.portId);
                      return;
                    }
                    if (punched && !effectiveWallCable && isSelected) {
                      setOptimisticByIdc((prev) => {
                        const next = { ...prev };
                        delete next[idc.portId];
                        return next;
                      });
                      onAction('DISCONNECT_RACK_FACEPLATE_PATCH', {
                        rackFaceplateId: punched.rackFpId,
                        rackPortId: punched.rackPortId,
                      });
                      onStartCable?.({
                        fromKind: 'rack_faceplate_port',
                        faceplateId: punched.rackFpId,
                        portId: punched.rackPortId,
                        label: `${punched.rackFpLabel}:${punched.rackPortId}`,
                      });
                      return;
                    }
                    setSelectedIdx(idx);
                  }}
                  title={
                    isHandFromHere
                      ? `IDC-${String(idx).padStart(2, '0')} en mano — camina a la roseta del rack o clic para soltar`
                      : punched
                        ? isSelected && !effectiveWallCable
                          ? `IDC-${String(idx).padStart(2, '0')}: ${punched.rackFpLabel}:${punched.rackPortId} (${punched.deptLabel}) — Clic de nuevo para desconectar`
                          : `IDC-${String(idx).padStart(2, '0')}: ${punched.rackFpLabel}:${punched.rackPortId} (${punched.deptLabel})`
                        : effectiveWallCable
                          ? `Clic para ponchar ${effectiveWallCable.rackFpLabel}:${effectiveWallCable.rackPortId}`
                          : `IDC-${String(idx).padStart(2, '0')} Libre — Clic para ponchar y llevar punta a roseta`
                  }
                >
                  <span className="pp-idc-wires" style={{ background: buildWireStripGradient(wires) }} />
                  <div className="pp-idc-num">{String(idx).padStart(2, '0')}</div>
                  <div className="pp-idc-std">{std}</div>
                </button>
              );
            })}
          </div>
        ))}
        </div>
      </RackChassisFrame>

      {punchModalIdc && (
        <div className="pp-modal-bg" onClick={() => setPunchModalIdc(null)}>
          <div className="pp-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: '#fff' }}>
              {punchModalIdc.toUpperCase()}:{' '}
              {effectiveWallCable
                ? `ponchar ${effectiveWallCable.rackFpLabel}:${effectiveWallCable.rackPortId}`
                : 'ponchar cable hacia roseta de rack'}
            </h3>
            <p style={{ margin: '0 0 12px', color: '#cfd5db', fontSize: '0.78rem' }}>
              Toca un hilo y luego la ranura. Toca una ranura ocupada para sacar el hilo.
            </p>

            <div className="pp-wire-bar">
              <span className="pp-utp-badge mm-mono">Cable UTP</span>
              {[5, 0, 3, 7, 2, 6, 1, 4]
                .filter((k) => !punchSlots.includes(k))
                .map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`pp-loose-wire${activeWire === k ? ' active' : ''}`}
                    onClick={() => setActiveWire(k)}
                  >
                    <span className="pp-wire-sample" style={{ background: WIRE_CSS[k] }} />
                    {WIRE_NAMES[k]}
                  </button>
                ))}
            </div>

            <div className="pp-slots-box">
              {punchSlots.map((k, i) => (
                <button
                  key={i}
                  type="button"
                  className="pp-slot-btn"
                  onClick={() => {
                    setPunchSlots((prev) => {
                      const next = [...prev];
                      if (next[i] !== null) {
                        next[i] = null;
                      } else if (activeWire !== null) {
                        next[i] = activeWire;
                        setActiveWire(null);
                      }
                      return next;
                    });
                  }}
                >
                  <span className="pp-slot-blade" />
                  <span
                    className="pp-slot-fill"
                    style={{ background: k === null ? '#8a867b' : WIRE_CSS[k] }}
                  />
                  {i + 1}
                </button>
              ))}
            </div>

            {showGuide && (
              <p style={{ margin: '12px 0 0', lineHeight: 1.5, color: '#cfd5db', fontSize: '0.76rem' }}>
                T568B: 1 B-N, 2 N, 3 B-V, 4 A, 5 B-A, 6 V, 7 B-C, 8 C.
              </p>
            )}

            <div className="pp-btn-row" style={{ marginTop: 14 }}>
              <button type="button" className="pp-btn" onClick={() => setShowGuide((g) => !g)}>
                {showGuide ? 'Ocultar guía' : 'Ver guía de colores'}
              </button>
              <button
                type="button"
                className="pp-btn"
                onClick={() => {
                  setPunchSlots([0, 1, 2, 3, 4, 5, 6, 7]);
                  setActiveWire(null);
                }}
              >
                Auto T568B
              </button>
              <span style={{ flex: 1 }} />
              <button type="button" className="pp-btn" onClick={() => setPunchModalIdc(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="pp-btn"
                disabled={punchSlots.some((s) => s === null)}
                style={{
                  background: punchSlots.some((s) => s === null) ? '#475569' : '#ffb347',
                  color: punchSlots.some((s) => s === null) ? '#cbd5e1' : '#111',
                  border: 0,
                  fontWeight: 700,
                }}
                onClick={confirmPunch}
              >
                Ponchar con herramienta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
