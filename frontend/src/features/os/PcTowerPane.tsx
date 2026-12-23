import React, { useState } from 'react';
import { Cable } from 'lucide-react';
import { DeviceState, PendingCable, PendingUsb, UsbMount } from '../../types/simulation';
import './DesktopTower.css';

export type UsbPortKey = 'front1' | 'front2' | 'rear1' | 'rear2' | 'rear3' | 'rear4';

interface PcTowerPaneProps {
  device: DeviceState;
  towerTab: 'front' | 'rear' | 'interior';
  setTowerTab: (tab: 'front' | 'rear' | 'interior') => void;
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
}) => {
  const [selectedSlot, setSelectedSlot] = useState<string>('cpu');

  const psuSwitch = device.psuSwitch ?? true;
  const fanHealth = device.components?.coolingFan?.health ?? 100;
  const fanOn = isPoweredOn && fanHealth > 0;
  const realPower = hasPower && device.pduConnected && psuSwitch && (device.components?.psu?.health ?? 100) > 0;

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

  // Resolve component key (supports both ram and ram1..ram4)
  const resolveCompKey = (slotKey: string) => {
    if (device.components?.[slotKey]) return slotKey;
    if (slotKey.startsWith('ram') && device.components?.ram) return 'ram';
    return slotKey;
  };
  const resolvedSelectedKey = resolveCompKey(selectedSlot);
  const selectedComp = device.components?.[resolvedSelectedKey];

  return (
    <aside className="station-tower-pane">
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
          <button className={`tab-btn ${towerTab === 'interior' ? 'active' : ''}`} onClick={() => setTowerTab('interior')}>
            [3] Interior
          </button>
        </div>
      </div>

      <div className="opti-body">
        {pendingCable && towerTab === 'rear' && (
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

        {/* [1] FRONTAL */}
        <div className={`opti-slot${towerTab === 'front' ? ' active' : ''}`}>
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
        <div className={`opti-slot${towerTab === 'rear' ? ' active' : ''}`}>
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
              PSU 500W · 110V AC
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

        {/* [3] INTERIOR */}
        <div className={`opti-slot${towerTab === 'interior' ? ' active' : ''}`}>
          {device.powered && (
            <div className="wipe-warning mm-mono" style={{ marginBottom: 8, fontSize: '0.7rem' }}>
              Apaga el gabinete desde [1] Frontal para reemplazar piezas.
            </div>
          )}

          {(() => {
            const comps = device.components || {};
            const hasMobo = Boolean(comps.motherboard && comps.motherboard.health > 0);
            const hasCpu = hasMobo && Boolean(comps.cpu && comps.cpu.health > 0);
            const hasFan = hasCpu && Boolean(comps.coolingFan && comps.coolingFan.health > 0);
            const totalWatts =
              15 +
              Object.values(comps).reduce((acc, c) => acc + (c && c.health > 0 ? c.watts || 0 : 0), 0);
            const psuCap = comps.psu?.capacityValue || 0;
            return (
              <div className="mm-mono" style={{ fontSize: '0.68rem', color: '#94a3b8', marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
                <span>Árbol: Chasis → {hasMobo ? 'Mobo' : 'Sin Mobo'} → {hasCpu ? 'CPU' : 'Sin CPU'} → {hasFan ? 'Fan' : 'Sin Fan'}</span>
                <span style={{ color: psuCap > 0 && totalWatts > psuCap ? '#f87171' : '#38bdf8' }}>
                  {totalWatts}W / {psuCap > 0 ? `${psuCap}W` : 'Sin PSU'}
                </span>
              </div>
            );
          })()}

          <svg className="opti-chassis" viewBox="18 4 284 372" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
            <rect x="20" y="6" width="280" height="368" rx="12" fill="#0b0f16" stroke="#334155" strokeWidth="2" />
            <rect
              x="34"
              y="18"
              width="252"
              height="262"
              rx="6"
              fill={device.components?.motherboard ? '#10211d' : '#090d13'}
              stroke={device.components?.motherboard ? '#1e3f35' : '#1e293b'}
              strokeDasharray={device.components?.motherboard ? undefined : '5 4'}
            />

            {/* Motherboard */}
            <g
              className={`opti-comp${resolvedSelectedKey === 'motherboard' ? ' selected' : ''}${
                (device.components?.motherboard?.health ?? 100) <= 0 ? ' dead' : ''
              }`}
              onClick={() => setSelectedSlot('motherboard')}
            >
              <rect className="opti-ring" x="38" y="22" width="244" height="254" rx="5" fill="transparent" stroke="transparent" />
            </g>

            {device.components?.motherboard && (
              <>
                {/* CPU + Cooler (Level 3 + Level 4) */}
                <g
                  className={`opti-comp${resolvedSelectedKey === 'cpu' ? ' selected' : ''}${
                    (device.components?.cpu?.health ?? 100) <= 0 ? ' dead' : ''
                  }`}
                  onClick={() => setSelectedSlot('cpu')}
                >
                  <rect
                    className="opti-ring"
                    x="50"
                    y="36"
                    width="84"
                    height="84"
                    rx="6"
                    fill={device.components?.cpu ? '#1f2937' : '#0b1018'}
                    stroke="#374151"
                    strokeDasharray={device.components?.cpu ? undefined : '4 3'}
                  />
                  {device.components?.cpu && (
                    <>
                      <circle cx="92" cy="78" r="30" fill="#0a0e14" />
                      {device.components?.coolingFan && <FanBlades cx={92} cy={78} r={26} spinning={fanOn} />}
                    </>
                  )}
                  <text x="92" y="114" textAnchor="middle" fontFamily="monospace" fontSize="7.5" fill="#cbd5e1">
                    {device.components?.cpu ? (device.components?.coolingFan ? 'CPU+FAN' : 'CPU') : 'SOCKET CPU'}
                  </text>
                </g>

                {/* 4 DDR4 RAM Slots */}
                {[1, 2, 3, 4].map((n, i) => {
                  const slotKey = device.components?.[`ram${n}`] ? `ram${n}` : n === 1 && device.components?.ram ? 'ram' : `ram${n}`;
                  const comp = device.components?.[slotKey];
                  const isSel = selectedSlot === `ram${n}` || (resolvedSelectedKey === 'ram' && selectedSlot === 'ram');
                  return (
                    <g
                      key={n}
                      className={`opti-comp${isSel ? ' selected' : ''}${comp && comp.health <= 0 ? ' dead' : ''}`}
                      onClick={() => setSelectedSlot(slotKey)}
                    >
                      <rect
                        className="opti-ring"
                        x={156 + i * 24}
                        y="36"
                        width="18"
                        height="84"
                        rx="3"
                        fill={comp ? '#17202e' : '#0b1018'}
                        stroke="#3b4b63"
                        strokeDasharray={comp ? undefined : '3 3'}
                      />
                      {comp && <rect x={159 + i * 24} y="42" width="12" height="10" rx="1" fill="#eab308" />}
                      <text x={165 + i * 24} y="114" textAnchor="middle" fontFamily="monospace" fontSize="6.5" fill="#cbd5e1">
                        R{n}
                      </text>
                    </g>
                  );
                })}

                {/* SSD NVMe M.2 */}
                <g
                  className={`opti-comp${resolvedSelectedKey === 'disk' || resolvedSelectedKey === 'ssd_nvme' ? ' selected' : ''}${
                    ((device.components?.ssd_nvme ?? device.components?.disk)?.health ?? 100) <= 0 ? ' dead' : ''
                  }`}
                  onClick={() => setSelectedSlot(device.components?.ssd_nvme ? 'ssd_nvme' : 'disk')}
                >
                  <rect
                    className="opti-ring"
                    x="50"
                    y="138"
                    width="90"
                    height="24"
                    rx="3"
                    fill={device.components?.ssd_nvme || device.components?.disk ? '#1e293b' : '#0b1018'}
                    stroke="#475569"
                    strokeDasharray={device.components?.ssd_nvme || device.components?.disk ? undefined : '3 3'}
                  />
                  <text x="95" y="153" textAnchor="middle" fontFamily="monospace" fontSize="7.5" fill="#93c5fd">
                    {device.components?.ssd_nvme || device.components?.disk ? 'NVMe M.2' : 'M.2 VACÍO'}
                  </text>
                </g>

                {/* CMOS Battery */}
                <g
                  className={`opti-comp${resolvedSelectedKey === 'cmosBattery' ? ' selected' : ''}${
                    (device.components?.cmosBattery?.health ?? 100) <= 0 ? ' dead' : ''
                  }`}
                  onClick={() => setSelectedSlot('cmosBattery')}
                >
                  <circle
                    className="opti-ring"
                    cx="176"
                    cy="150"
                    r="14"
                    fill={device.components?.cmosBattery ? '#cbd5e1' : '#0b1018'}
                    stroke="#475569"
                    strokeWidth="1.5"
                    strokeDasharray={device.components?.cmosBattery ? undefined : '3 2'}
                  />
                  <text x="176" y="152.5" textAnchor="middle" fontFamily="monospace" fontSize="6" fill={device.components?.cmosBattery ? '#0f172a' : '#64748b'} fontWeight="700">
                    CR2032
                  </text>
                </g>

                {/* GPU PCIe x16 */}
                <g
                  className={`opti-comp${resolvedSelectedKey === 'gpu' ? ' selected' : ''}${gpuDead ? ' dead' : ''}`}
                  onClick={() => setSelectedSlot('gpu')}
                >
                  <rect
                    className="opti-ring"
                    x="50"
                    y="180"
                    width="218"
                    height="44"
                    rx="4"
                    fill={gpuComp ? '#1b222f' : '#0b1018'}
                    stroke="#475569"
                    strokeDasharray={gpuComp ? undefined : '4 3'}
                  />
                  {gpuComp && (
                    <>
                      <FanBlades cx={110} cy={202} r={14} spinning={fanOn && !gpuDead} />
                      <FanBlades cx={208} cy={202} r={14} spinning={fanOn && !gpuDead} />
                    </>
                  )}
                  <text x="159" y="205" textAnchor="middle" fontFamily="monospace" fontSize="8" fill="#cbd5e1">
                    {gpuComp ? 'GPU PCIe' : 'SLOT PCIe x16'}
                  </text>
                </g>

                {/* NIC 1GbE */}
                <g
                  className={`opti-comp${resolvedSelectedKey === 'nic' ? ' selected' : ''}${
                    (device.components?.nic?.health ?? 100) <= 0 ? ' dead' : ''
                  }`}
                  onClick={() => setSelectedSlot('nic')}
                >
                  <rect
                    className="opti-ring"
                    x="50"
                    y="234"
                    width="110"
                    height="28"
                    rx="4"
                    fill={device.components?.nic ? '#172554' : '#0b1018'}
                    stroke="#3b82f6"
                    strokeDasharray={device.components?.nic ? undefined : '3 3'}
                  />
                  <text x="105" y="251" textAnchor="middle" fontFamily="monospace" fontSize="7.5" fill="#bfdbfe">
                    {device.components?.nic ? 'NIC 1GbE' : 'SLOT NIC'}
                  </text>
                </g>
              </>
            )}

            {/* PSU Bay */}
            <g
              className={`opti-comp${resolvedSelectedKey === 'psu' ? ' selected' : ''}${
                (device.components?.psu?.health ?? 100) <= 0 ? ' dead' : ''
              }`}
              onClick={() => setSelectedSlot('psu')}
            >
              <rect
                className="opti-ring"
                x="34"
                y="294"
                width="252"
                height="68"
                rx="6"
                fill={device.components?.psu ? '#141a24' : '#090d13'}
                stroke="#334155"
                strokeDasharray={device.components?.psu ? undefined : '4 3'}
              />
              <text x="160" y="331" textAnchor="middle" fontFamily="monospace" fontSize="9" fill="#94a3b8">
                {device.components?.psu ? `${device.components.psu.modelName} (${device.components.psu.capacityValue || 500}W)` : 'BAHÍA PSU VACÍA'}
              </text>
            </g>
          </svg>

          {selectedComp && (
            <div className="opti-inspector mm-mono">
              <div>
                <div className="opti-insp-title">
                  {selectedComp.slot.toUpperCase()} ·{' '}
                  <span style={{ color: selectedComp.health <= 0 ? '#f85149' : '#22d37f' }}>
                    {selectedComp.health}%
                  </span>
                </div>
                <div className="opti-insp-sub">
                  {selectedComp.modelName} · {selectedComp.serial}
                </div>
              </div>
              <span
                className="mm-mono"
                style={{ fontSize: '0.68rem', color: '#94a3b8', textAlign: 'right' }}
                title="Desmonta el equipo y llévalo a la Mesa de Ensamblaje (P2) con un repuesto del almacén."
              >
                {selectedComp.health < 100 ? 'Llevar a Mesa (P2)' : 'OK'}
              </span>
            </div>
          )}
        </div>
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
        [1-3] Vista · [G] Monitor{towerTab === 'rear' && device.type === 'pc' ? ' · [Enter] Cable' : ''} · [Esc] Volver
      </div>
    </aside>
  );
};
