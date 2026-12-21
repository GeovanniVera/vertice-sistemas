import React from 'react';
import { FileText, Folder } from 'lucide-react';
import { DeviceState } from '../../../types/simulation';

/**
 * Displays a read-only file listing for /home/sysadmin on the workstation.
 */
export const FilesApp: React.FC<{ device: DeviceState }> = ({ device }) => (
  <div className="mm-mono" style={{ padding: 12, fontSize: '0.74rem', display: 'flex', flexDirection: 'column', gap: 5 }}>
    <div style={{ color: '#c084fc', fontWeight: 700 }}>/home/sysadmin</div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <FileText size={13} color="var(--h-muted)" /> /etc/hostname ({device.hostname})
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <FileText size={13} color="var(--h-muted)" /> notas_red.txt
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <Folder size={13} color="#c084fc" /> respaldos/
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <Folder size={13} color="#c084fc" /> scripts/
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <FileText size={13} color="var(--h-muted)" /> inventario_ventas.csv
    </div>
  </div>
);
