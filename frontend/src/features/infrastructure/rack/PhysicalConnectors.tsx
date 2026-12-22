import React from 'react';
import './PhysicalConnectors.css';

interface Rj45JackProps {
  size?: 'sm' | 'md';
  connected?: boolean;
  linkUp?: boolean;
  warn?: boolean;
  selected?: boolean;
  isConsole?: boolean;
  showLed?: boolean;
  cableColor?: string;
  label?: string;
  sublabel?: string;
  tag?: string;
  labelColor?: string;
  title?: string;
  buttonRef?: React.Ref<HTMLButtonElement>;
  onClick?: () => void;
}

/**
 * Standardized RJ45 Keystone Jack (Option 3) with 8 gold pins, translucent plug,
 * optional link LED, and optional blue Console variant.
 */
export const Rj45Jack: React.FC<Rj45JackProps> = ({
  size = 'md',
  connected = false,
  linkUp = false,
  warn = false,
  selected = false,
  isConsole = false,
  showLed = true,
  cableColor = '#3a82e0',
  label,
  sublabel,
  tag,
  labelColor,
  title,
  buttonRef,
  onClick,
}) => {
  const ledClass = linkUp ? 'ok' : warn && connected ? 'warn' : '';

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`pcn-rj-btn mm-mono${selected ? ' selected' : ''}${connected ? ' on' : ''}`}
      style={labelColor ? { color: labelColor } : undefined}
      onClick={onClick}
      title={title}
    >
      {showLed && !isConsole && <span className={`pcn-rj-led ${ledClass}`} />}

      <span className={`pcn-rj-jack ${size}${isConsole ? ' console' : ''}`}>
        <span className="pcn-rj-hole" />
        <span className="pcn-rj-pins">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <i key={i} />
          ))}
        </span>
        <span className="pcn-rj-plug" />
        <span className="pcn-rj-cable" style={{ background: cableColor }} />
      </span>

      {isConsole ? (
        <span className="pcn-rj-console-tag">CONSOLE</span>
      ) : (
        <>
          {label && <span className="pcn-rj-label">{label}</span>}
          {sublabel && <span className="pcn-rj-sub">{sublabel}</span>}
          {tag && <span className="pcn-rj-flag">{tag}</span>}
        </>
      )}
    </button>
  );
};

interface IecC14InletProps {
  connected: boolean;
  selected?: boolean;
  label?: string;
  sublabel?: string;
  textColor?: string;
  title?: string;
  onClick?: () => void;
}

/**
 * Standardized IEC C14 AC Power Inlet (Option 3 SVG from PcTowerPane).
 */
export const IecC14Inlet: React.FC<IecC14InletProps> = ({
  connected,
  selected = false,
  label,
  sublabel,
  textColor = '#111',
  title,
  onClick,
}) => {
  return (
    <button
      type="button"
      className="pcn-svg-btn mm-mono"
      onClick={onClick}
      title={title}
      style={{
        color: textColor,
        outline: selected ? '2px solid #38bdf8' : undefined,
        borderRadius: 6,
      }}
    >
      <svg width="68" height="46" viewBox="146 420 54 54">
        <rect
          x="150"
          y="424"
          width="46"
          height="28"
          rx="4"
          fill="#070a0f"
          stroke={selected ? '#38bdf8' : connected ? '#22d37f' : '#f85149'}
          strokeWidth={selected ? '2.2' : '1.6'}
        />
        <rect x="160" y="432" width="3" height="10" fill="#cbd5e1" />
        <rect x="171.5" y="429" width="3" height="10" fill="#cbd5e1" />
        <rect x="183" y="432" width="3" height="10" fill="#cbd5e1" />
        {connected && (
          <>
            <rect
              x="153"
              y="427"
              width="40"
              height="22"
              rx="3"
              fill="#1e242c"
              stroke="#475569"
              strokeWidth="1.2"
            />
            <path d="M173 449 L173 472" stroke="#1e293b" strokeWidth="6" strokeLinecap="round" />
          </>
        )}
      </svg>
      {label && <span style={{ fontSize: '10.5px', fontWeight: 700 }}>{label}</span>}
      {sublabel && <span style={{ fontSize: '9.5px', opacity: 0.85 }}>{sublabel}</span>}
    </button>
  );
};

interface DevicePowerInletsProps {
  deviceId: string;
  psuCount: 1 | 2;
  psuAPlugged: boolean;
  psuBPlugged?: boolean;
  psuASourceText?: string;
  psuBSourceText?: string;
  selectedPowerDeviceId?: string | null;
  onSelectSlot: (isPlugged: boolean, psuIndex?: number) => void;
}

/**
 * Unified Layer-1 IEC C14 inlet group: Case A (1 inlet) or Case B (2 redundant inlets PSU-A / PSU-B).
 */
export const DevicePowerInlets: React.FC<DevicePowerInletsProps> = ({
  deviceId,
  psuCount,
  psuAPlugged,
  psuBPlugged = false,
  psuASourceText = 'Desconectado',
  psuBSourceText = 'Desconectado',
  selectedPowerDeviceId = null,
  onSelectSlot,
}) => {
  if (psuCount === 1) {
    const isSel = selectedPowerDeviceId === deviceId;
    return (
      <IecC14Inlet
        connected={psuAPlugged}
        selected={isSel && !psuAPlugged}
        label={psuAPlugged ? 'C13 AC' : 'IEC C14'}
        sublabel={psuAPlugged ? psuASourceText : isSel ? 'Toca PDU o UPS' : 'Desconectado'}
        onClick={() => onSelectSlot(psuAPlugged)}
        title="Entrada IEC C14"
      />
    );
  }

  return (
    <div style={{ display: 'flex', gap: 10 }}>
      {[0, 1].map((idx) => {
        const active = idx === 0 ? psuAPlugged : psuBPlugged;
        const slotRef = `${deviceId}:${idx === 0 ? 'psuA' : 'psuB'}`;
        const isSel = selectedPowerDeviceId === slotRef;
        const srcTxt = idx === 0 ? psuASourceText : psuBSourceText;
        return (
          <IecC14Inlet
            key={idx}
            connected={active}
            selected={isSel && !active}
            label={`PSU-${idx === 0 ? 'A' : 'B'}`}
            sublabel={active ? srcTxt : isSel ? 'Toca PDU o UPS' : 'Desconectada'}
            onClick={() => onSelectSlot(active, idx)}
            title={`PSU-${idx === 0 ? 'A' : 'B'} IEC C14`}
          />
        );
      })}
    </div>
  );
};

interface RockerPowerSwitchProps {
  on: boolean;
  label?: string;
  textColor?: string;
  title?: string;
  onClick?: () => void;
}

/**
 * Standardized PSU I/O Rocker Switch (Option 2 SVG from PcTowerPane).
 */
export const RockerPowerSwitch: React.FC<RockerPowerSwitchProps> = ({
  on,
  label,
  textColor = '#111',
  title,
  onClick,
}) => {
  return (
    <button
      type="button"
      className="pcn-svg-btn mm-mono"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      style={{ color: textColor }}
    >
      <svg width="58" height="38" viewBox="210 420 52 36">
        <rect
          x="214"
          y="424"
          width="44"
          height="28"
          rx="4"
          fill="#070a0f"
          stroke={on ? '#22d37f' : '#475569'}
          strokeWidth="1.5"
        />
        <rect x="218" y="428" width="36" height="20" rx="2.5" fill={on ? '#dc2626' : '#272e3a'} />
        <text
          x="236"
          y="441.5"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="8.5"
          fontFamily="monospace"
          fontWeight="700"
        >
          {on ? 'I / O' : 'O'}
        </text>
      </svg>
      {label && <span style={{ fontSize: '10.5px', fontWeight: 700 }}>{label}</span>}
    </button>
  );
};

/**
 * Standardized VGA DB15 Port SVG (Option 2 from PcTowerPane).
 */
export const VgaDb15Port: React.FC<{
  connected?: boolean;
  textColor?: string;
  onClick?: () => void;
}> = ({ connected = false, textColor = '#111', onClick }) => (
  <button
    type="button"
    className="pcn-svg-btn mm-mono"
    onClick={onClick}
    style={{ color: textColor }}
    title="Puerto VGA (DB15)"
  >
    <svg width="46" height="28" viewBox="54 242 40 24">
      <rect
        x="58"
        y="245"
        width="32"
        height="18"
        rx="3"
        fill="#1d4ed8"
        stroke={connected ? '#38bdf8' : '#94a3b8'}
        strokeWidth="1.5"
      />
      {connected && (
        <rect x="61" y="246" width="26" height="16" rx="2.5" fill="#1e3a8a" stroke="#60a5fa" />
      )}
    </svg>
    <span style={{ fontSize: '9.5px', fontWeight: 700 }}>VGA {connected ? 'OK' : 'LIBRE'}</span>
  </button>
);

/**
 * Standardized USB 3.0 Slot SVG (Option 2 from PcTowerPane).
 */
export const UsbPortIcon: React.FC<{
  label?: string;
  textColor?: string;
  connected?: boolean;
  ready?: boolean;
  title?: string;
  onClick?: () => void;
}> = ({ label = 'USB', textColor = '#94a3b8', connected = false, ready = false, title, onClick }) => {
  const stroke = connected ? '#22d37f' : ready ? '#38bdf8' : '#4b5563';
  const svg = (
    <svg width="26" height="12" viewBox="46 46 28 14">
      <rect
        x="48"
        y="48"
        width="24"
        height="10"
        rx="2"
        fill={connected ? '#0f2922' : '#070a0f'}
        stroke={stroke}
        strokeWidth="1.4"
      />
      <rect x="52" y="51.5" width="16" height="3" rx="1" fill={connected ? '#38bdf8' : '#1e293b'} />
    </svg>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className="pcn-svg-btn mm-mono"
        onClick={onClick}
        title={title || label}
        style={{
          color: connected ? '#38bdf8' : ready ? '#7dd3fc' : textColor,
          display: 'inline-flex',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          fontSize: '9.5px',
          fontWeight: connected || ready ? 700 : 500,
        }}
      >
        {svg}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span
      className="mm-mono"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '9.5px', color: textColor }}
    >
      {svg}
      <span>{label}</span>
    </span>
  );
};
