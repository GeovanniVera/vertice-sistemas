import React, { useMemo, useState } from 'react';
import { DeviceState, NetInterface } from '../../../types/simulation';
import { RackChassisFrame } from '../../../components/hardware/RackChassisFrame';
import { SelectedRackPort } from './rackHelpers';
import './RackOdfUnit.css';

const SPLICE_TOOLS = ['Pelar', 'Limpiar', 'Cortar (cleaver)', 'Poner manga'] as const;

function getPortIndex(portId: string): number {
  const n = Number.parseInt(portId.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

interface RackOdfFrontProps {
  dev: DeviceState;
  unitLabel: string;
  portCount?: number;
  selectedPort: SelectedRackPort | null;
  allDevices?: DeviceState[];
  registerPortRef: (deviceId: string, portId: string) => (el: HTMLButtonElement | null) => void;
  onSelectPort: (port: SelectedRackPort) => void;
  onUnmount?: () => void;
}

export const RackOdfFront: React.FC<RackOdfFrontProps> = ({
  dev,
  unitLabel,
  portCount,
  selectedPort,
  allDevices = [],
  registerPortRef,
  onSelectPort,
  onUnmount,
}) => {
  const lcPorts = useMemo(() => {
    const list = Object.values(dev.interfaces || {})
      .filter((i) => i.side !== 'REAR' && i.portId.startsWith('lc'))
      .sort((a, b) => getPortIndex(a.portId) - getPortIndex(b.portId));
    return portCount ? list.slice(0, portCount) : list;
  }, [dev.interfaces, portCount]);

  return (
    <RackChassisFrame
      uHeight={1}
      side="front"
      label={`${dev.deviceId} · Bandeja de Fibra Óptica (${lcPorts.length} LC)`}
      uLabel={unitLabel}
      specs="OM3 Multimodo · Pasivo 0 W"
      onUnmount={onUnmount}
    >
      <div className="odf-front-wrap">
        <div className="odf-front-body">
          {lcPorts.map((iface) => {
            const idx = getPortIndex(iface.portId);
            const riserIface = dev.interfaces?.[`riser${idx}`];
            const isSelected =
              selectedPort?.deviceId === dev.deviceId && selectedPort?.portId === iface.portId;
            const hasJumper = Boolean(iface.connectedDeviceId);

            // Read remote SFP module state from the Switch (U3), never stored on ODF
            const remoteDev = iface.connectedDeviceId
              ? allDevices.find((d) => d.deviceId === iface.connectedDeviceId)
              : null;
            const remotePort =
              remoteDev && iface.connectedPortId ? remoteDev.interfaces?.[iface.connectedPortId] : null;
            const sfpLabel = remotePort?.hasSfpModule ? 'SFP SX' : 'sin SFP';
            const destLabel = riserIface?.connectedDeviceId || '---';

            return (
              <button
                key={iface.portId}
                ref={registerPortRef(dev.deviceId, iface.portId)}
                type="button"
                className={`odf-lc-btn${isSelected ? ' selected' : ''}`}
                onClick={() => onSelectPort({ deviceId: dev.deviceId, portId: iface.portId })}
                title={`${iface.portId}${hasJumper ? ` → ${iface.connectedDeviceId}:${iface.connectedPortId}` : ' (Libre)'}`}
              >
                <div className="odf-lc-num mm-mono">LC-{String(idx).padStart(2, '0')}</div>
                <span className="odf-lc-coupler">
                  <i className="odf-lc-hole" />
                  <i className="odf-lc-hole" />
                </span>
                <div className="odf-lc-dest mm-mono">{destLabel}</div>
                {hasJumper && (
                  <>
                    <span className="odf-lc-strand-l" />
                    <span className="odf-lc-strand-r" />
                    <span className="odf-lc-flag mm-mono">{sfpLabel}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </RackChassisFrame>
  );
};

interface RackOdfRearProps {
  odf: DeviceState;
  uLabel?: string;
  portCount?: number;
  allDevices?: DeviceState[];
  onSelectPort: (port: SelectedRackPort) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

export const RackOdfRear: React.FC<RackOdfRearProps> = ({
  odf,
  uLabel,
  portCount,
  allDevices = [],
  onSelectPort,
  onAction,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(1);
  const [trayOpen, setTrayOpen] = useState<boolean>(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [spliceQualityByPort, setSpliceQualityByPort] = useState<Record<string, boolean>>({});
  const [lossReadPort, setLossReadPort] = useState<string | null>(null);
  const [polarityCrossedByPort, setPolarityCrossedByPort] = useState<Record<string, boolean>>({});

  const riserPorts: NetInterface[] = useMemo(() => {
    const list = Object.values(odf.interfaces || {})
      .filter((i) => i.side === 'REAR' || i.portId.startsWith('riser'))
      .sort((a, b) => getPortIndex(a.portId) - getPortIndex(b.portId));
    return portCount ? list.slice(0, portCount) : list;
  }, [odf.interfaces, portCount]);

  const selRiserId = `riser${selectedIdx}`;
  const selLcId = `lc${selectedIdx}`;
  const selRiser = odf.interfaces?.[selRiserId];
  const selLc = odf.interfaces?.[selLcId];

  const hasRiser = Boolean(selRiser?.connectedDeviceId);
  const spliceOk = spliceQualityByPort[selRiserId] ?? hasRiser;
  const hasJumper = Boolean(selLc?.connectedDeviceId);
  const isCrossed = polarityCrossedByPort[selLcId] ?? true;

  // Read remote SFP module strictly from the Switch (U3)
  const remoteDev = selLc?.connectedDeviceId
    ? allDevices.find((d) => d.deviceId === selLc.connectedDeviceId)
    : null;
  const remotePort =
    remoteDev && selLc?.connectedPortId ? remoteDev.interfaces?.[selLc.connectedPortId] : null;
  const remoteHasSfp = Boolean(remotePort?.hasSfpModule);
  const swLabel = remoteDev?.deviceId || (riserPorts.length >= 12 ? 'SW-CORE' : `IDF-${odf.floor}`);
  const linkOk = Boolean(hasRiser && spliceOk && hasJumper && isCrossed && remoteHasSfp);

  const whyDown = !hasRiser || !spliceOk
    ? 'el empalme no está bien preparado.'
    : !remoteHasSfp
      ? `falta el módulo SFP SX (OM3) en ${swLabel} (U3).`
      : 'TX llega a TX — invierte las puntas del conector LC.';

  const handleFuse = () => {
    const good =
      steps.length === 4 &&
      ((steps[0] === 'Poner manga' && steps.slice(1).join() === SPLICE_TOOLS.slice(0, 3).join()) ||
        steps.join() === SPLICE_TOOLS.join());
    setSpliceQualityByPort((prev) => ({ ...prev, [selRiserId]: good }));
    setSteps([]);
    setLossReadPort(null);
    onSelectPort({ deviceId: odf.deviceId, portId: selRiserId });
  };

  return (
    <div className="odf-rear-wrap">
      <RackChassisFrame
        uHeight={1}
        side="rear"
        label={`${odf.deviceId} · Charola de Empalmes (${riserPorts.length} LC)`}
        uLabel={uLabel}
        specs="OM3 Multimodo · Pasivo 0 W"
        statusBadge={
          <button type="button" className="odf-btn mm-mono" onClick={() => setTrayOpen((o) => !o)}>
            {trayOpen ? 'Cerrar bandeja' : 'Deslizar bandeja'}
          </button>
        }
      >
        <div className="odf-chassis-rear" style={{ background: 'transparent', border: 0, padding: '4px 0', minHeight: 54 }}>
          <div className="odf-riser-pill mm-mono">Riser OM3</div>
          {!trayOpen ? (
            <div className="mm-mono" style={{ flex: 1, textAlign: 'center', fontWeight: 700, fontSize: '0.78rem' }}>
              Bandeja cerrada
            </div>
          ) : (
            <div className="odf-tray-grid">
              {riserPorts.map((rIface) => {
                const idx = getPortIndex(rIface.portId);
                const isSel = selectedIdx === idx;
                return (
                  <button
                    key={rIface.portId}
                    type="button"
                    className={`odf-splice-btn mm-mono${isSel ? ' selected' : ''}`}
                    style={{ background: rIface.connectedDeviceId ? '#e9e6dc' : '#8d949b' }}
                    onClick={() => {
                      setSelectedIdx(idx);
                      setSteps([]);
                      setLossReadPort(null);
                    }}
                  >
                    {String(idx).padStart(2, '0')}: {rIface.connectedDeviceId || 'libre'}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </RackChassisFrame>

      <div className="odf-bottom-grid">
        <div className="odf-card mm-mono">
          <h4>Hilo {String(selectedIdx).padStart(2, '0')}: empalme</h4>
          {!trayOpen ? (
            <p style={{ margin: 0, fontSize: '0.74rem', color: '#9ba3ab' }}>
              Desliza la bandeja trasera para preparar o medir este hilo.
            </p>
          ) : !hasRiser ? (
            <>
              <p style={{ margin: 0, fontSize: '0.72rem', color: '#cfd5db' }}>
                Prepara la fibra en orden y fusiona (también se permite poner la manga primero).
              </p>
              <div className="odf-btn-row">
                {SPLICE_TOOLS.filter((t) => !steps.includes(t)).map((tool) => (
                  <button
                    key={tool}
                    type="button"
                    className="odf-btn"
                    onClick={() => setSteps((prev) => [...prev, tool])}
                  >
                    {tool}
                  </button>
                ))}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: '0.71rem', color: '#cfd5db' }}>
                Hecho: <strong>{steps.length > 0 ? steps.join(' → ') : 'nada todavía'}</strong>
              </p>
              <div className="odf-btn-row">
                <button type="button" className="odf-btn odf-btn-accent" onClick={handleFuse}>
                  Fusionar y seleccionar
                </button>
                <button type="button" className="odf-btn" onClick={() => setSteps([])}>
                  Empezar de nuevo
                </button>
              </div>
            </>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: '0.73rem', color: '#cfd5db' }}>
                Riser hacia <strong>{selRiser?.connectedDeviceId}:{selRiser?.connectedPortId}</strong>, fibra OM3 multimodo.
              </p>
              <div className="odf-btn-row">
                <button
                  type="button"
                  className="odf-btn"
                  onClick={() => setLossReadPort(selRiserId)}
                >
                  Medir pérdida
                </button>
                <button
                  type="button"
                  className="odf-btn"
                  onClick={() => {
                    onAction('DISCONNECT_CABLE', { deviceId: odf.deviceId, portId: selRiserId });
                    setLossReadPort(null);
                  }}
                >
                  Cortar empalme
                </button>
              </div>
              {lossReadPort === selRiserId && (
                <p
                  style={{
                    margin: '8px 0 0',
                    color: spliceOk ? '#7ee2a0' : '#ff8a80',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                  }}
                >
                  {spliceOk
                    ? '0.05 dB: empalme correcto.'
                    : 'Sin señal útil: empalme mal preparado. Córtalo y repite.'}
                </p>
              )}
            </>
          )}
        </div>

        <div className="odf-card mm-mono">
          <h4>LC-{String(selectedIdx).padStart(2, '0')}: jumper y polaridad TX/RX</h4>
          <p style={{ margin: 0, fontSize: '0.73rem', color: '#cfd5db', lineHeight: 1.45 }}>
            {!hasJumper ? (
              'Sin jumper conectado.'
            ) : linkOk ? (
              <>
                Jumper a {selLc?.connectedDeviceId}:{selLc?.connectedPortId}.{' '}
                <strong style={{ color: '#7ee2a0' }}>Enlace arriba (SFP SX OK).</strong>
              </>
            ) : (
              <>
                Jumper a {selLc?.connectedDeviceId}:{selLc?.connectedPortId}.{' '}
                <strong style={{ color: '#ff8a80' }}>Enlace abajo:</strong> {whyDown}
              </>
            )}
          </p>

          <div className="odf-btn-row">
            {!hasJumper ? (
              <button
                type="button"
                className="odf-btn"
                onClick={() => onSelectPort({ deviceId: odf.deviceId, portId: selLcId })}
              >
                Conectar jumper LC-LC
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="odf-btn"
                  onClick={() =>
                    setPolarityCrossedByPort((prev) => ({
                      ...prev,
                      [selLcId]: !(prev[selLcId] ?? true),
                    }))
                  }
                >
                  Invertir TX/RX
                </button>
                <button
                  type="button"
                  className="odf-btn"
                  onClick={() => onAction('DISCONNECT_CABLE', { deviceId: odf.deviceId, portId: selLcId })}
                >
                  Quitar jumper
                </button>
              </>
            )}
          </div>

          {hasJumper && !isCrossed && (
            <div className="odf-note">
              Aviso de polaridad: TX llega a TX. Haz clic en <strong>Invertir TX/RX</strong> para cruzar el conector dúplex LC.
            </div>
          )}

          <div
            style={{
              marginTop: 10,
              borderTop: '1px solid #2b3036',
              paddingTop: 8,
              fontSize: '0.68rem',
              color: '#9ba3ab',
            }}
          >
            SFP en <strong>{swLabel} (U3)</strong> (solo lectura):{' '}
            <strong style={{ color: remoteHasSfp ? '#7ee2a0' : '#ff8a80' }}>
              {remoteHasSfp ? 'SFP SX (OM3) instalado' : 'Sin módulo SFP'}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
};
