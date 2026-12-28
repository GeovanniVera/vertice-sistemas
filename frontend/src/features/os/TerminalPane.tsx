import React, { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

interface TerminalPaneProps {
  targetDeviceId: string;
  deviceType?: string;
  localDeviceId?: string;
  onExitSsh?: () => void;
  onExecuteCommand: (deviceId: string, command: string) => void;
  lastOutput: { deviceId: string; output: string; seq: number } | null;
}

type TerminalRole = 'switch' | 'router' | 'firewall' | 'linux';

function resolveDeviceRole(devId: string, explicitType?: string): TerminalRole {
  const normType = explicitType?.toLowerCase();
  if (normType === 'switch' || normType === 'router' || normType === 'firewall') {
    return normType;
  }
  if (normType === 'server' || normType === 'pc' || normType === 'workstation') {
    return 'linux';
  }
  const upper = devId.toUpperCase();
  if (upper.startsWith('SW-') || upper.startsWith('IDF-')) return 'switch';
  if (upper.startsWith('ROUTER-') || upper.startsWith('RTR-')) return 'router';
  if (upper.startsWith('FW-')) return 'firewall';
  return 'linux';
}

const KNOWN_COMMANDS = [
  'help',
  'ls',
  'cat',
  'tail',
  'ip',
  'route',
  'ethtool',
  'ping',
  'traceroute',
  'nslookup',
  'dig',
  'curl',
  'ss',
  'netstat',
  'ps',
  'systemctl',
  'ufw',
  'dns',
  'ssh',
  'exit',
  'logout',
  'crontab',
  'date',
  'shutdown',
  'hostname',
  'whoami',
  'man',
  'clear',
  'show',
  'switchport',
  'interface',
  'arp',
];

function longestCommonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let prefix = items[0];
  for (let i = 1; i < items.length; i++) {
    while (!items[i].startsWith(prefix) && prefix.length > 0) {
      prefix = prefix.slice(0, -1);
    }
  }
  return prefix;
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({
  targetDeviceId,
  deviceType,
  localDeviceId,
  onExitSsh,
  onExecuteCommand,
  lastOutput,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const lineBufferRef = useRef<string>('');
  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const targetRef = useRef<string>(targetDeviceId);
  const deviceTypeRef = useRef<string | undefined>(deviceType);
  const localRef = useRef<string | undefined>(localDeviceId);
  const onExitSshRef = useRef<(() => void) | undefined>(onExitSsh);
  const execRef = useRef(onExecuteCommand);

  targetRef.current = targetDeviceId;
  deviceTypeRef.current = deviceType;
  localRef.current = localDeviceId;
  onExitSshRef.current = onExitSsh;
  execRef.current = onExecuteCommand;

  const formatPrompt = (devId: string) => {
    const role = resolveDeviceRole(devId, deviceTypeRef.current);
    if (role !== 'linux') {
      return `\x1b[36m${devId.toUpperCase()}#\x1b[0m `;
    }
    return `\x1b[32msysadmin@${devId.toLowerCase()}\x1b[0m:\x1b[34m~\x1b[0m$ `;
  };

  const writePrompt = (term: Terminal, devId: string) => {
    term.write(`\r\n${formatPrompt(devId)}`);
  };

  const replaceCurrentLine = (term: Terminal, devId: string, nextText: string) => {
    term.write(`\r\x1b[K${formatPrompt(devId)}${nextText}`);
    lineBufferRef.current = nextText;
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: 'JetBrains Mono, Fira Code, monospace',
      theme: {
        background: '#0b101b',
        foreground: '#e2e8f0',
        cursor: '#38bdf8',
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    const upperTarget = targetRef.current.toUpperCase();
    const role = resolveDeviceRole(targetRef.current, deviceTypeRef.current);
    if (role === 'switch') {
      term.writeln(`\x1b[36mConsola CLI de Switch — ${upperTarget}\x1b[0m`);
      term.writeln("Escribe 'help' para ver comandos L2: show mac address-table, show interfaces status, show spanning-tree, switchport");
    } else if (role === 'router') {
      term.writeln(`\x1b[36mConsola CLI de Router — ${upperTarget}\x1b[0m`);
      term.writeln("Escribe 'help' para ver comandos L3: show ip interface brief, show ip route, show arp, ip route, interface");
    } else if (role === 'firewall') {
      term.writeln(`\x1b[36mConsola CLI de Firewall — ${upperTarget}\x1b[0m`);
      term.writeln("Escribe 'help' para ver comandos L4: show interfaces, show firewall rules, firewall allow|deny, show nat, nat add|del, show dhcp leases");
    } else {
      term.writeln('\x1b[36mVértice Sistemas — Consola SysAdmin OS (lista cerrada)\x1b[0m');
      term.writeln("Escribe 'help' o usa Tab para autocompletar: ip, ss, systemctl, nslookup, traceroute, ssh");
    }
    writePrompt(term, targetRef.current);

    term.onData((data) => {
      const code = data.charCodeAt(0);
      if (data === '\r') {
        const cmd = lineBufferRef.current.trim();
        lineBufferRef.current = '';
        historyIdxRef.current = -1;
        term.write('\r\n');
        if (cmd === 'clear') {
          term.clear();
          writePrompt(term, targetRef.current);
          return;
        }
        if (cmd.length > 0) {
          historyRef.current.unshift(cmd);
          execRef.current(targetRef.current, cmd);
          if (
            (cmd === 'exit' || cmd === 'logout') &&
            localRef.current &&
            targetRef.current !== localRef.current
          ) {
            onExitSshRef.current?.();
          }
        } else {
          writePrompt(term, targetRef.current);
        }
      } else if (data === '\x03') {
        // Ctrl+C
        lineBufferRef.current = '';
        historyIdxRef.current = -1;
        term.write('^C');
        writePrompt(term, targetRef.current);
      } else if (data === '\x0c') {
        // Ctrl+L
        term.clear();
        replaceCurrentLine(term, targetRef.current, lineBufferRef.current);
      } else if (data === '\t') {
        // Basic Tab autocomplete for command name
        const current = lineBufferRef.current;
        if (!current.includes(' ')) {
          const matches = KNOWN_COMMANDS.filter((c) => c.startsWith(current.toLowerCase()));
          if (matches.length === 1) {
            replaceCurrentLine(term, targetRef.current, `${matches[0]} `);
          } else if (matches.length > 1) {
            const common = longestCommonPrefix(matches);
            if (common.length > current.length) {
              replaceCurrentLine(term, targetRef.current, common);
            } else {
              term.write(`\r\n${matches.join('  ')}`);
              writePrompt(term, targetRef.current);
              term.write(current);
            }
          }
        }
      } else if (code === 127) {
        if (lineBufferRef.current.length > 0) {
          lineBufferRef.current = lineBufferRef.current.slice(0, -1);
          term.write('\b \b');
        }
      } else if (data === '\x1b[A') {
        // Up arrow
        const hist = historyRef.current;
        if (hist.length > 0 && historyIdxRef.current + 1 < hist.length) {
          historyIdxRef.current++;
          replaceCurrentLine(term, targetRef.current, hist[historyIdxRef.current]);
        }
      } else if (data === '\x1b[B') {
        // Down arrow
        const hist = historyRef.current;
        if (historyIdxRef.current > 0) {
          historyIdxRef.current--;
          replaceCurrentLine(term, targetRef.current, hist[historyIdxRef.current]);
        } else if (historyIdxRef.current === 0) {
          historyIdxRef.current = -1;
          replaceCurrentLine(term, targetRef.current, '');
        }
      } else if (code >= 32) {
        lineBufferRef.current += data;
        term.write(data);
      }
    });

    const handleResize = () => fitAddon.fit();
    window.addEventListener('resize', handleResize);
    termRef.current = term;

    return () => {
      window.removeEventListener('resize', handleResize);
      term.dispose();
    };
  }, []);

  useEffect(() => {
    if (!lastOutput || !termRef.current || lastOutput.deviceId !== targetDeviceId) return;
    const term = termRef.current;
    if (lastOutput.output) {
      const normalized = lastOutput.output.replace(/\r?\n/g, '\r\n');
      term.writeln(normalized);
    }
    writePrompt(term, targetDeviceId);
  }, [lastOutput, targetDeviceId]);

  return (
    <div className="panel terminal-panel">
      <div className="panel-header">
        <span>Terminal — {targetDeviceId}{localDeviceId && targetDeviceId !== localDeviceId ? ` (vía SSH desde ${localDeviceId})` : ''}</span>
        {localDeviceId && targetDeviceId !== localDeviceId && onExitSsh && (
          <button className="btn-small" onClick={onExitSsh}>
            Desconectar SSH
          </button>
        )}
      </div>
      <div ref={containerRef} className="xterm-container" />
    </div>
  );
};
