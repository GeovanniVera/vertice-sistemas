import React from 'react';
import { Unplug } from 'lucide-react';
import './RackChassisFrame.css';

export interface RackChassisFrameProps {
  uHeight: 1 | 2;
  side: 'front' | 'rear';
  label: string;
  uLabel?: string;
  specs?: string;
  statusBadge?: React.ReactNode;
  onUnmount?: () => void;
  unmountTitle?: string;
  variant?: 'default' | 'pcb-green';
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const RackFrameEar: React.FC<{
  side: 'left' | 'right';
  uHeight: 1 | 2;
  uLabel?: string;
}> = ({ side, uHeight, uLabel }) => {
  const showLabel = side === 'left' && Boolean(uLabel);

  return (
    <div className={`rcf-ear rcf-ear--${side}`} aria-hidden="true">
      <i className="rcf-screw" />
      {uHeight === 2 && <i className="rcf-screw" />}
      {showLabel && <span className="rcf-u-tag mm-mono">{uLabel}</span>}
      {uHeight === 2 && <i className="rcf-screw" />}
      <i className="rcf-screw" />
    </div>
  );
};

export const RackChassisFrame: React.FC<RackChassisFrameProps> = ({
  uHeight,
  side,
  label,
  uLabel,
  specs,
  statusBadge,
  onUnmount,
  unmountTitle,
  variant = 'default',
  className,
  style,
  children,
}) => {
  const classes = [
    'rcf-chassis',
    uHeight === 2 ? 'rcf-chassis--2u' : 'rcf-chassis--1u',
    side === 'rear' ? 'rcf-chassis--rear' : 'rcf-chassis--front',
    side === 'rear' && variant === 'pcb-green' ? 'rcf-chassis--pcb-green' : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} style={style}>
      <RackFrameEar side="left" uHeight={uHeight} uLabel={uLabel} />
      <div className="rcf-body">
        <div className="rcf-head mm-mono">
          <div className="rcf-head-left">
            <span className="rcf-label">{label}</span>
          </div>
          <div className="rcf-head-right">
            {specs && <span className="rcf-specs">{specs}</span>}
            {statusBadge}
            {onUnmount && (
              <button
                type="button"
                className="btn-warn mm-mono"
                style={{ padding: '2px 6px', fontSize: '9px', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                onClick={onUnmount}
                title={unmountTitle || 'Desmontar del Rack'}
              >
                <Unplug size={10} />
              </button>
            )}
          </div>
        </div>
        <div className="rcf-content">{children}</div>
      </div>
      <RackFrameEar side="right" uHeight={uHeight} />
    </div>
  );
};

export default RackChassisFrame;
