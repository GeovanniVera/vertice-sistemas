import React, { useState } from 'react';
import { Cable } from 'lucide-react';
import { DeviceState, PendingCable, PendingUsb, UsbMount } from '../../types/simulation';
import './DesktopTower.css';

export type UsbPortKey = 'front1' | 'front2' | 'rear1' | 'rear2' | 'rear3' | 'rear4';

interface PcTowerPaneProps {
  device: DeviceState;
  towerTab: 'front' | 'rear' | 'both';
  setTowerTab: (tab: 'front' | 'rear' | 'both') => void;
  deskId?: string;
  hasDeskMonitor?: boolean;
  onClose?: () => void;
  hasPower: boolean;
  isPoweredOn: boolean;
  pendingCable?: PendingCable | null;
  pendingUsb?: PendingUsb | null;
  connectedFp: { faceplateId: string; label: string; portId: string } | null;
  getUsbMount: (portKey: UsbPortKey) => UsbMount | null;
  onUsbSlotClick: (portKey: UsbPortKey) => void;
  onPowerButton: () => void;
  onEth0Action: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
}

const FanBlades: React.FC<{ cx: number; cy: number; r: number; spinning: boolean }> = ({
  cx,
  cy,
  r,
  spinning,
}) => (
  <>
    <g className={`opti-fan${spinning ? ' spinning' : ''}`}>
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <path
          key={deg}
          d={`M0 0 Q${r * 0.45} ${-r * 0.42}, ${r * 0.88} ${-r * 0.05} Q${r * 0.48} ${r * 0.14}, 0 0Z`}
          transform={`translate(${cx} ${cy}) rotate(${deg})`}
          fill="#2d3748"
        />
      ))}
    </g>
    <circle cx={cx} cy={cy} r={Math.max(4, r * 0.22)} fill="#475569" />
  </>
);

export const PcTowerPane: React.FC<PcTowerPaneProps> = ({
  device,
  towerTab,
  setTowerTab,
  hasPower,
  isPoweredOn,
  pendingCable,
  pendingUsb,
  connectedFp,
  getUsbMount,
  onUsbSlotClick,
  onPowerButton,
  onEth0Action,
  onAction,
  deskId,
  hasDeskMonitor,
}) => {
  const [unmountMenuOpen, setUnmountMenuOpen] = useState(false);

  const psuSwitch = device.psuSwitch ?? true;
  const fanHealth = device.components?.coolingFan?.health ?? 100;
  const fanOn = isPoweredOn && fanHealth > 0;
  const hasAtx24 = !device.requireInternalCables || Boolean(device.internalCables?.includes('atx24'));
  const realPower = hasPower && device.pduConnected && psuSwitch && hasAtx24 && (device.components?.psu?.health ?? 100) > 0;

  const pwrColor = isPoweredOn ? '#22d37f' : realPower ? '#f59e0b' : '#374151';
  const osColor = isPoweredOn && device.bios.osRunning ? '#38bdf8' : '#374151';
  const tempColor = device.throttling ? '#f85149' : isPoweredOn ? '#22d37f' : '#374151';

  const eth = device.interfaces?.eth0;
  const isHiEth =
    (pendingCable?.fromKind === 'pc' && pendingCable.deviceId === device.deviceId) ||
    (!connectedFp && !eth?.cableAttached && pendingCable?.fromKind === 'faceplate_port');
  const isEthConn = Boolean(connectedFp || eth?.connectedDeviceId || eth?.cableAttached);
  const ethLed = isHiEth ? '#facc15' : eth?.linkUp ? '#22d37f' : isEthConn ? '#f59e0b' : '#4b5563';
  const ethCord = isHiEth ? '#facc15' : eth?.linkUp ? '#38bdf8' : '#f59e0b';
  const ethLabel = isHiEth && pendingCable?.fromKind === 'pc'
    ? 'EN MANO'
    : eth?.linkUp
      ? 'LINK UP'
      : isEthConn
        ? 'SIN ENLACE'
        : 'LIBRE';

  const gpuComp = device.components?.gpu;
  const gpuDead = Boolean(gpuComp && gpuComp.health <= 0);
  const anyInterfacePlugged = Object.values(device.interfaces || {}).some(
    (iface) => Boolean(iface?.connectedDeviceId || iface?.cableAttached)
  );
  const canUnmountPc = !device.powered && !device.pduConnected && !device.vgaConnected && !isEthConn && !anyInterfacePlugged;

  const renderUsbSvg = (x: number, y: number, portKey: UsbPortKey, label: string) => {
    const mount = getUsbMount(portKey);
    const ready = !mount && Boolean(pendingUsb);
    const stroke = mount ? '#38bdf8' : ready ? '#facc15' : '#4b5563';
    const title = mount
      ? `${mount.name} (${label}) — clic para desconectar`
      : ready
        ? `Clic para conectar ${pendingUsb!.name} en ${label}`
        : label;
    return (
      <g
        key={portKey}
        className="opti-hit"
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={() => onUsbSlotClick(portKey)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onUsbSlotClick(portKey);
          }
        }}
      >
        <title>{title}</title>
        <rect x={x} y={y} width={24} height={10} rx={2} fill="#070a0f" stroke={stroke} strokeWidth={1.3} />
        <rect x={x + 4} y={y + 3.5} width={16} height={3} rx={1} fill="#1e293b" />
        <g className={`opti-stub ${mount ? 'plugged' : 'unplugged'}`}>
          <rect x={x + 2} y={y - 2} width={20} height={14} rx={3} fill="#1e293b" stroke="#38bdf8" strokeWidth={1.1} />
          <rect x={x + 4} y={y} width={5} height={10} rx={1} fill="#94a3b8" />
          <circle className="opti-led" cx={x + 16} cy={y + 5} r={2.2} fill="#22d37f" />
        </g>
      </g>
    );
  };

  return (
    <aside className={`station-tower-pane${towerTab === 'both' ? ' both' : ''}`}>
      <div className="tower-header mm-mono">
        <span>GABINETE · {device.deviceId}</span>
        <div className="tower-tabs">
          <button className={`tab-btn ${towerTab === 'front' ? 'active' : ''}`} onClick={() => setTowerTab('front')}>
            [1] Frontal
          </button>
          <button
            className={`tab-btn ${towerTab === 'rear' ? 'active' : ''}`}
            style={
              pendingCable &&
              ((pendingCable.fromKind === 'pc' && pendingCable.deviceId === device.deviceId) ||
                pendingCable.fromKind === 'faceplate_port')
                ? { borderColor: '#facc15', color: '#facc15' }
                : undefined
            }
            onClick={() => setTowerTab('rear')}
          >
            [2] Trasera
          </button>
          <button className={`tab-btn ${towerTab === 'both' ? 'active' : ''}`} onClick={() => setTowerTab('both')}>
            [3] Ambos
          </button>
        </div>
      </div>

      <div className="opti-body">
        {pendingCable && (towerTab === 'rear' || towerTab === 'both') && (
          <div
            className="mm-mono"
            style={{
              fontSize: '0.72rem',
              color: '#fef08a',
              background: 'rgba(250, 204, 21, 0.12)',
              border: '1px solid #facc15',
              borderRadius: 6,
              padding: '5px 8px',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Cable size={13} color="#facc15" />
            <span>Cable en mano: <strong>{pendingCable.label}</strong></span>
          </div>
        )}

        <div className="opti-slots-row">
        {/* [1] FRONTAL */}
        <div className={`opti-slot${towerTab === 'front' || towerTab === 'both' ? ' active' : ''}`}>
          <svg className="opti-chassis" viewBox="24 8 272 492" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="optiFrontCase" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#222936" />
                <stop offset="100%" stopColor="#121720" />
              </linearGradient>
            </defs>

            <rect x="26" y="10" width="268" height="488" rx="14" fill="url(#optiFrontCase)" stroke="#334155" strokeWidth="2" />
            <rect x="38" y="22" width="244" height="464" rx="9" fill="#0d1219" stroke="#1e293b" />

            {/* Top Optical / Slim Bay */}
            <rect x="128" y="34" width="142" height="16" rx="3" fill="#090d12" stroke="#1f2937" />
            <line x1="138" y1="42" x2="258" y2="42" stroke="#263142" strokeWidth="1.2" />

            {/* Top-Left Discrete Corporate Power Button */}
            <g
              className="opti-hit"
              role="button"
              tabIndex={0}
              aria-label="Botón de encendido frontal"
              onClick={onPowerButton}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPowerButton();
                }
              }}
            >
              <title>{isPoweredOn ? 'Apagar PC' : !hasPower ? 'Sin energía eléctrica en esta zona' : 'Encender PC'}</title>
              <circle cx="68" cy="42" r="14" fill="#111722" stroke="#263142" strokeWidth="1" />
              <circle cx="68" cy="42" r="10" fill="#090d13" stroke={pwrColor} strokeWidth="2" />
              <path d="M68 36.5 v5 M64.3 38.6 a5 5 0 1 0 7.4 0" fill="none" stroke={pwrColor} strokeWidth="1.6" strokeLinecap="round" />
            </g>

            {/* Left Control Column */}
            <rect x="50" y="64" width="66" height="412" rx="6" fill="#111722" stroke="#263142" />
            <text x="83" y="88" textAnchor="middle" fontFamily="monospace" fontSize="8.5" fill="#64748b" letterSpacing="0.14em">
              VÉRTICE
            </text>

            {/* Status LEDs */}
            <g fontFamily="monospace" fontSize="8.5" fill="#8493a8" textAnchor="middle">
              <circle className="opti-led" cx="68" cy="116" r="3.5" fill={pwrColor} />
              <text x="88" y="119">PWR</text>
              <circle className="opti-led" cx="68" cy="136" r="3.5" fill={osColor} />
              <text x="88" y="139">OS</text>
              <circle className="opti-led" cx="68" cy="156" r="3.5" fill={tempColor} />
              <text x="90" y="159">{isPoweredOn ? `${device.cpuTempC.toFixed(0)}°C` : '--°C'}</text>
            </g>

            {/* Front USB Column (2 ports) */}
            <text x="83" y="196" textAnchor="middle" fontFamily="monospace" fontSize="7.5" fill="#64748b">
              USB 3.0
            </text>
            {renderUsbSvg(71, 206, 'front1', 'USB Frontal 1')}
            {renderUsbSvg(71, 226, 'front2', 'USB Frontal 2')}

            {/* Combo Audio Jack */}
            <text x="83" y="264" textAnchor="middle" fontFamily="monospace" fontSize="7.5" fill="#64748b">
              AUDIO
            </text>
            <circle cx="83" cy="280" r="6" fill="#06080c" stroke="#22d37f" strokeWidth="2" />

            {/* Asymmetric Vertical Ventilation Grille */}
            <rect x="128" y="64" width="142" height="412" rx="6" fill="#090c11" stroke="#1f2937" />
            {Array.from({ length: 20 }, (_, i) => (
              <line
                key={i}
                x1="140"
                y1={82 + i * 19}
                x2="258"
                y2={82 + i * 19}
                stroke="#1a2230"
                strokeWidth="3"
                strokeLinecap="round"
              />
            ))}

            {/* Intake Fan Behind Mesh */}
            <g opacity="0.55">
              <circle cx="199" cy="368" r="42" fill="none" stroke="#1e293b" strokeWidth="1.2" />
              <FanBlades cx={199} cy={368} r={38} spinning={fanOn} />
            </g>
          </svg>
        </div>

        {/* [2] TRASERA */}
        <div className={`opti-slot${towerTab === 'rear' || towerTab === 'both' ? ' active' : ''}`}>
          <svg className="opti-chassis" viewBox="24 8 272 492" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
            <rect x="26" y="10" width="268" height="488" rx="12" fill="#171d27" stroke="#334155" strokeWidth="2" />

            {/* Vertical I/O Shield (Left) */}
            <rect x="38" y="24" width="128" height="176" rx="6" fill="#232b38" stroke="#475569" />
            <text x="48" y="38" fontFamily="monospace" fontSize="7.5" fill="#cbd5e1">
              I/O SHIELD
            </text>

            {/* 4 Rear USB Ports (2x2) */}
            {renderUsbSvg(48, 48, 'rear1', 'USB Trasero 1')}
            {renderUsbSvg(80, 48, 'rear2', 'USB Trasero 2')}
            {renderUsbSvg(48, 68, 'rear3', 'USB Trasero 3')}
            {renderUsbSvg(80, 68, 'rear4', 'USB Trasero 4')}

            {/* RJ45 eth0 Port */}
            <g
              className="opti-hit"
              role="button"
              tabIndex={0}
              aria-label="Puerto Ethernet eth0"
              onClick={onEth0Action}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onEth0Action();
                }
              }}
            >
              <title>
                {connectedFp
                  ? `Desconectar de ${connectedFp.label}:${connectedFp.portId}`
                  : isHiEth && pendingCable?.fromKind === 'faceplate_port'
                    ? `Conectar ${pendingCable.label} → eth0`
                    : 'Conectar / Desconectar cable Ethernet eth0'}
              </title>
              <rect x="48" y="92" width="108" height="58" rx="5" fill="#0c1118" stroke={ethLed} strokeWidth="1.4" />
              <circle className="opti-led" cx="60" cy="106" r="3.5" fill={ethLed} />
              <text x="70" y="109" fontFamily="monospace" fontSize="8.5" fill="#e6edf3" fontWeight="700">
                RJ45 eth0
              </text>
              <text x="58" y="124" fontFamily="monospace" fontSize="7.5" fill={ethLed}>
                {ethLabel}
              </text>
              <text x="58" y="137" fontFamily="monospace" fontSize="7" fill="#8b949e">
                {eth?.ip || 'Sin IP'}
              </text>
              <rect x="114" y="102" width="32" height="28" rx="3" fill="#94a3b8" stroke="#64748b" />
              <rect x="119" y="107" width="22" height="20" rx="2" fill="#070a0f" />
              <g className={`opti-stub ${isEthConn ? 'plugged' : 'unplugged'}`}>
                <rect x="121" y="108" width="18" height="21" rx="2" fill="rgba(224,242,254,0.65)" stroke="#64748b" />
                <path d="M130 129 L130 148" stroke={ethCord} strokeWidth="5" strokeLinecap="round" />
              </g>
            </g>

            {/* Audio Jacks */}
            <circle cx="62" cy="176" r="6" fill="#06080c" stroke="#22d37f" strokeWidth="2" />
            <circle cx="82" cy="176" r="6" fill="#06080c" stroke="#ec4899" strokeWidth="2" />
            <circle cx="102" cy="176" r="6" fill="#06080c" stroke="#38bdf8" strokeWidth="2" />

            {/* Exhaust Fan (Right) */}
            <rect x="176" y="24" width="106" height="176" rx="6" fill="#0f141c" stroke="#263142" />
            <circle cx="229" cy="92" r="36" fill="#070a0f" stroke="#1e293b" />
            <FanBlades cx={229} cy={92} r={32} spinning={fanOn} />
            <text x="229" y="156" textAnchor="middle" fontFamily="monospace" fontSize="7.5" fill="#64748b">
              FAN 92mm
            </text>

            {/* Horizontal PCIe Brackets */}
            <rect x="38" y="212" width="244" height="106" rx="6" fill="#0f141c" stroke="#2d3748" />
            <text x="48" y="226" fontFamily="monospace" fontSize="7.5" fill="#cbd5e1">
              RANURAS PCIe · GPU
            </text>
            <text
              x="270"
              y="226"
              textAnchor="end"
              fontFamily="monospace"
              fontSize="7.5"
              fill={gpuDead ? '#f85149' : '#22d37f'}
            >
              {gpuComp ? `${gpuComp.health}%` : 'Integrada'}
            </text>

            {/* GPU Bracket + VGA Stub */}
            <g
              className="opti-hit"
              role="button"
              tabIndex={0}
              aria-label="Puerto VGA DB15"
              onClick={() => onAction('TOGGLE_VGA', { deviceId: device.deviceId })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onAction('TOGGLE_VGA', { deviceId: device.deviceId });
                }
              }}
            >
              <title>{device.vgaConnected ? 'Desconectar cable VGA' : 'Conectar cable VGA'}</title>
              <rect
                x="48"
                y="236"
                width="224"
                height="36"
                rx="4"
                fill="#18202c"
                stroke={gpuDead ? '#f85149' : device.vgaConnected ? '#38bdf8' : '#334155'}
                strokeWidth="1.3"
              />
              <rect x="58" y="245" width="32" height="18" rx="3" fill="#1d4ed8" stroke="#94a3b8" />
              <text x="102" y="257" fontFamily="monospace" fontSize="8.5" fill="#e6edf3">
                VGA (DB15)
              </text>
              <text
                x="260"
                y="257"
                textAnchor="end"
                fontFamily="monospace"
                fontSize="8"
                fill={device.vgaConnected ? '#38bdf8' : '#64748b'}
              >
                {device.vgaConnected ? 'OK' : 'LIBRE'}
              </text>
              <g className={`opti-stub ${device.vgaConnected ? 'plugged' : 'unplugged'}`}>
                <rect x="61" y="246" width="26" height="16" rx="2.5" fill="#1e3a8a" stroke="#60a5fa" />
                <path d="M74 262 L74 278" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
              </g>
            </g>

            {/* Empty PCIe Slot */}
            <rect x="48" y="280" width="224" height="24" rx="3" fill="#151c27" stroke="#263142" />
            <text x="60" y="295" fontFamily="monospace" fontSize="7.5" fill="#475569">
              SLOT LIBRE
            </text>

            {/* Bottom PSU Bay */}
            <rect x="38" y="388" width="244" height="96" rx="6" fill="#0e131b" stroke="#263142" />
            <text x="48" y="404" fontFamily="monospace" fontSize="7.5" fill="#8493a8">
              PSU {device.components?.psu?.capacityValue || 500}W · 110V AC
            </text>
            <circle className="opti-led" cx="268" cy="401" r="3" fill={realPower ? '#22d37f' : '#374151'} />

            {/* PSU Fan */}
            <circle cx="88" cy="438" r="34" fill="#070a0f" stroke="#1e293b" />
            <FanBlades cx={88} cy={438} r={30} spinning={fanOn} />
            <circle cx="88" cy="438" r="18" fill="none" stroke="#263142" strokeWidth="0.9" opacity="0.7" />
            <circle cx="88" cy="438" r="28" fill="none" stroke="#263142" strokeWidth="0.9" opacity="0.7" />

            {/* IEC C14 Inlet (AC/PDU Cord) */}
            <g
              className="opti-hit"
              role="button"
              tabIndex={0}
              aria-label="Cable de poder AC PDU"
              onClick={() => onAction('TOGGLE_PDU', { deviceId: device.deviceId })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onAction('TOGGLE_PDU', { deviceId: device.deviceId });
                }
              }}
            >
              <title>{device.pduConnected ? 'Desconectar cable AC (PDU)' : 'Conectar cable AC (PDU)'}</title>
              <rect
                x="150"
                y="424"
                width="46"
                height="28"
                rx="4"
                fill="#070a0f"
                stroke={device.pduConnected ? '#22d37f' : '#f85149'}
                strokeWidth="1.3"
              />
              <rect x="160" y="432" width="3" height="10" fill="#cbd5e1" />
              <rect x="171.5" y="429" width="3" height="10" fill="#cbd5e1" />
              <rect x="183" y="432" width="3" height="10" fill="#cbd5e1" />
              <g className={`opti-stub ${device.pduConnected ? 'plugged' : 'unplugged'}`}>
                <rect x="153" y="427" width="40" height="22" rx="3" fill="#1e242c" stroke="#475569" strokeWidth="1" />
                <path d="M173 449 L173 472" stroke="#334155" strokeWidth="6" strokeLinecap="round" />
              </g>
            </g>

            {/* Independent Physical PSU I/O Rocker Switch */}
            <g
              className="opti-hit"
              role="button"
              tabIndex={0}
              aria-label="Interruptor físico de la fuente I/O"
              onClick={() => onAction('TOGGLE_PSU_SWITCH', { deviceId: device.deviceId })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onAction('TOGGLE_PSU_SWITCH', { deviceId: device.deviceId });
                }
              }}
            >
              <title>Interruptor físico de la fuente (I / O)</title>
              <rect
                x="214"
                y="424"
                width="44"
                height="28"
                rx="4"
                fill="#070a0f"
                stroke={psuSwitch ? '#22d37f' : '#475569'}
                strokeWidth="1.3"
              />
              <rect x="218" y="428" width="36" height="20" rx="2.5" fill={psuSwitch ? '#dc2626' : '#272e3a'} />
              <text
                x="236"
                y="441.5"
                textAnchor="middle"
                fontFamily="monospace"
                fontSize="8.5"
                fontWeight="700"
                fill="#fff"
              >
                {psuSwitch ? 'I / O' : 'O'}
              </text>
            </g>
          </svg>
        </div>
        </div>
      </div>

      {/* CTA Desmontar Estación (Gabinete / Monitor) */}
      <div style={{ padding: '8px 10px', borderTop: '1px solid #1e2429', background: '#0b1016' }}>
        {!unmountMenuOpen ? (
          <button
            className="btn-secondary mm-mono"
            style={{ width: '100%', fontSize: '0.72rem', padding: '6px 10px', borderColor: '#f59e0b66', color: '#fbbf24' }}
            onClick={() => setUnmountMenuOpen(true)}
          >
            Desmontar Estación
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="mm-mono" style={{ fontSize: '0.68rem', color: '#fbbf24' }}>
                ¿Qué deseas desmontar?
              </span>
              <button
                className="mm-mono"
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '0.68rem' }}
                onClick={() => setUnmountMenuOpen(false)}
              >
                Cancelar
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn-secondary mm-mono"
                style={{ flex: 1, fontSize: '0.68rem', padding: '5px 8px' }}
                disabled={!canUnmountPc}
                title={canUnmountPc ? 'Desmontar gabinete a Manos' : 'Apaga el PC y desconecta IEC, VGA y RJ45 para desmontar'}
                onClick={() => {
                  onAction('UNMOUNT_DEVICE', { deviceId: device.deviceId, to: 'HANDS' });
                  setUnmountMenuOpen(false);
                }}
              >
                Gabinete (Manos)
              </button>
              <button
                className="btn-secondary mm-mono"
                style={{ flex: 1, fontSize: '0.68rem', padding: '5px 8px', borderColor: '#facc1566', color: '#fde047' }}
                disabled={!canUnmountPc}
                title={canUnmountPc ? 'Desmontar gabinete al Carrito' : 'Apaga el PC y desconecta IEC, VGA y RJ45 para desmontar'}
                onClick={() => {
                  onAction('UNMOUNT_DEVICE', { deviceId: device.deviceId, to: 'CART' });
                  setUnmountMenuOpen(false);
                }}
              >
                Gabinete (Carrito)
              </button>
            </div>
            {deskId && (
              <button
                className="btn-secondary mm-mono"
                style={{ width: '100%', fontSize: '0.68rem', padding: '5px 8px', borderColor: '#38bdf866', color: '#7dd3fc' }}
                disabled={!hasDeskMonitor || device.vgaConnected}
                title={
                  !hasDeskMonitor
                    ? 'No hay monitor montado en esta estación'
                    : device.vgaConnected
                      ? 'Desconecta el cable VGA antes de desmontar el monitor'
                      : 'Desmontar monitor de la estación'
                }
                onClick={() => {
                  onAction('UNMOUNT_DESK_EXTRAS', { deskId, part: 'monitor' });
                  setUnmountMenuOpen(false);
                }}
              >
                Monitor {!hasDeskMonitor ? '(No instalado)' : ''}
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className="mm-mono"
        style={{
          fontSize: '0.68rem',
          color: '#64748b',
          padding: '6px 10px',
          borderTop: '1px solid #1e2429',
          textAlign: 'center',
        }}
      >
        [1] Frontal · [2] Trasera · [3] Ambos · [G] Monitor{(towerTab === 'rear' || towerTab === 'both') && device.type === 'pc' ? ' · [Enter] Cable' : ''} · [Esc] Volver
      </div>
    </aside>
  );
};
