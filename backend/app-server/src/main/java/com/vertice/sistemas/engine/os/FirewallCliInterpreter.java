package com.vertice.sistemas.engine.os;

import com.vertice.sistemas.engine.network.IpCidrUtils;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.engine.os.OsEngine.TerminalResult;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DhcpPool;
import com.vertice.sistemas.model.DeviceModel.FirewallRule;
import com.vertice.sistemas.model.DeviceModel.NatRule;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.SessionEntry;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * CLI interpreter for perimeter firewall (FW-01) supporting ACLs, NAT, DHCP leases, and L5 sessions.
 */
final class FirewallCliInterpreter {

    FirewallCliInterpreter() {}

    TerminalResult execute(WorldState state, DeviceState dev, String rawCommand) {
        String trimmed = rawCommand == null ? "" : rawCommand.trim();
        if (trimmed.isEmpty()) {
            return new TerminalResult("", false, null);
        }
        String[] parts = trimmed.split("\\s+");
        String cmd = parts[0].toLowerCase(Locale.ROOT);
        return switch (cmd) {
            case "help" -> new TerminalResult(
                    "Comandos CLI de Firewall (" + dev.deviceId + "):\n" +
                    "  show interfaces                                          - Interfaces (wan0, lan0, opt1, opt2)\n" +
                    "  show firewall rules                                      - Listar reglas ACL activas\n" +
                    "  firewall allow|deny <src> to <dst> [proto tcp|udp|ANY] [port <n>] [zone LAN|WAN|DMZ|ANY]\n" +
                    "  firewall del <id>                                        - Eliminar regla ACL\n" +
                    "  show nat                                                 - Listar reglas NAT\n" +
                    "  nat add masquerade <srcCidr> out <iface>                 - Agregar regla MASQUERADE\n" +
                    "  nat add snat <srcCidr> out <iface> to <ip>               - Agregar regla SNAT\n" +
                    "  nat add dnat <srcCidr> port <orig> to <ip>:<trans>       - Agregar regla DNAT\n" +
                    "  nat del <id>                                             - Eliminar regla NAT\n" +
                    "  show dhcp leases                                         - Listar pools DHCP y leases\n" +
                    "  show sessions                                            - Listar sesiones activas (conntrack)\n" +
                    "  hostname / exit",
                    false, null);
            case "show" -> handleShow(dev, parts);
            case "firewall" -> handleRuleCmd(state, dev, parts);
            case "nat" -> handleNatCmd(dev, parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "exit", "logout" -> new TerminalResult("Sesión de consola cerrada.", false, null);
            default -> new TerminalResult("Comando no disponible en consola de firewall. Usa 'help'.", false, null);
        };
    }

    private TerminalResult handleShow(DeviceState dev, String[] parts) {
        if (parts.length >= 2 && "interfaces".equalsIgnoreCase(parts[1])) {
            StringBuilder sb = new StringBuilder("Interface  IP-Address       Mask/CIDR          Status   Link\n---------  ---------------  -----------------  -------  ----\n");
            for (NetInterface ni : dev.interfaces.values()) {
                String ip = ni.ip != null && !ni.ip.isBlank() ? ni.ip : "unassigned";
                String mask = ni.ip != null && !ni.ip.isBlank()
                        ? (ni.subnetMask + "/" + IpCidrUtils.maskToCidr(ni.subnetMask))
                        : "-";
                String status = ni.adminUp ? "up" : "admin-down";
                String link = ni.linkUp && ni.adminUp ? "up" : "down";
                sb.append(String.format("%-9s  %-15s  %-17s  %-7s  %s%n", ni.portId, ip, mask, status, link));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 3 && "firewall".equalsIgnoreCase(parts[1]) && "rules".equalsIgnoreCase(parts[2])) {
            if (dev.firewallRules == null || dev.firewallRules.isEmpty()) {
                return new TerminalResult("(sin reglas de firewall)", false, null);
            }
            StringBuilder sb = new StringBuilder("ID      Action  Src               Dst               Proto  Port   Dir      Zone\n------  ------  ----------------  ----------------  -----  -----  -------  ----\n");
            for (FirewallRule r : dev.firewallRules) {
                String dst = r.dstCidr != null && !r.dstCidr.isBlank() ? r.dstCidr : "ANY";
                String proto = r.protocol != null ? r.protocol : "ANY";
                String port = r.port > 0 ? String.valueOf(r.port) : "ANY";
                String dir = r.direction != null ? r.direction : "IN";
                String zone = r.zone != null ? r.zone : "ANY";
                sb.append(String.format("%-6s  %-6s  %-16s  %-16s  %-5s  %-5s  %-7s  %s%n",
                        r.id, r.action, r.sourceCidr, dst, proto, port, dir, zone));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 2 && "nat".equalsIgnoreCase(parts[1])) {
            if (dev.natRules == null || dev.natRules.isEmpty()) {
                return new TerminalResult("(sin reglas NAT)", false, null);
            }
            StringBuilder sb = new StringBuilder("ID      Type        Src               OutIface  TranslatedIP     OrigPort  TransPort\n------  ----------  ----------------  --------  ---------------  --------  ---------\n");
            for (NatRule n : dev.natRules) {
                String tip = n.translatedIp != null && !n.translatedIp.isBlank() ? n.translatedIp : "-";
                String outIf = n.outIface != null && !n.outIface.isBlank() ? n.outIface : "-";
                String oPort = n.originalPort > 0 ? String.valueOf(n.originalPort) : "-";
                String tPort = n.translatedPort > 0 ? String.valueOf(n.translatedPort) : "-";
                sb.append(String.format("%-6s  %-10s  %-16s  %-8s  %-15s  %-8s  %s%n",
                        n.id, n.type, n.srcCidr, outIf, tip, oPort, tPort));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 3 && "dhcp".equalsIgnoreCase(parts[1]) && "leases".equalsIgnoreCase(parts[2])) {
            if (dev.dhcpPools == null || dev.dhcpPools.isEmpty()) {
                return new TerminalResult("(sin pools DHCP configurados)", false, null);
            }
            StringBuilder sb = new StringBuilder();
            for (DhcpPool pool : dev.dhcpPools) {
                sb.append(String.format("Pool %s (VLAN %d, %s, rango %s-%s, gw %s)%n",
                        pool.poolId, pool.vlanId, pool.networkCidr, pool.rangeStart, pool.rangeEnd, pool.gateway));
                if (pool.leases == null || pool.leases.isEmpty()) {
                    sb.append("  (sin leases activos)\n");
                } else {
                    for (Map.Entry<String, String> entry : pool.leases.entrySet()) {
                        sb.append(String.format("  %s -> %s%n", entry.getKey(), entry.getValue()));
                    }
                }
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 2 && "sessions".equalsIgnoreCase(parts[1])) {
            if (dev.activeSessions == null || dev.activeSessions.isEmpty()) {
                return new TerminalResult("(sin sesiones activas en conntrack)", false, null);
            }
            StringBuilder sb = new StringBuilder("ID      Proto  Src                    Dst                    State        Tick\n------  -----  ---------------------  ---------------------  -----------  ----\n");
            for (SessionEntry s : dev.activeSessions) {
                sb.append(String.format("%-6s  %-5s  %-21s  %-21s  %-11s  %d%n",
                        s.sessionId, s.protocol, s.srcIp + ":" + s.srcPort, s.dstIp + ":" + s.dstPort, s.state, s.startedTick));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        return new TerminalResult("Uso: show interfaces | show firewall rules | show nat | show dhcp leases | show sessions", false, null);
    }

    private TerminalResult handleRuleCmd(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length >= 3 && "del".equalsIgnoreCase(parts[1])) {
            String ruleId = parts[2];
            boolean removed = dev.firewallRules != null && dev.firewallRules.removeIf(r -> r.id.equalsIgnoreCase(ruleId));
            return new TerminalResult(removed ? "Regla " + ruleId + " eliminada." : "No se encontró la regla " + ruleId + ".", removed, null);
        }
        if (parts.length >= 5 && ("allow".equalsIgnoreCase(parts[1]) || "deny".equalsIgnoreCase(parts[1])) && "to".equalsIgnoreCase(parts[3])) {
            String action = "allow".equalsIgnoreCase(parts[1]) ? "ALLOW" : "DENY";
            String srcCidr = normalizeCidrOrAny(parts[2]);
            String dstCidr = normalizeCidrOrAny(parts[4]);
            if (srcCidr == null) {
                return new TerminalResult("Error: CIDR origen inválido '" + parts[2] + "'. Usa ANY o x.x.x.x/nn.", false, null);
            }
            if (dstCidr == null) {
                return new TerminalResult("Error: CIDR destino inválido '" + parts[4] + "'. Usa ANY o x.x.x.x/nn.", false, null);
            }
            String proto = "ANY";
            int port = 0;
            String zone = "ANY";
            for (int i = 5; i < parts.length; i++) {
                String kw = parts[i].toLowerCase(Locale.ROOT);
                if ("proto".equals(kw) && i + 1 < parts.length) {
                    String p = parts[++i].toLowerCase(Locale.ROOT);
                    if (!"tcp".equals(p) && !"udp".equals(p) && !"any".equals(p)) {
                        return new TerminalResult("Error: protocolo inválido '" + p + "'. Usa tcp, udp o ANY.", false, null);
                    }
                    proto = "any".equals(p) ? "ANY" : p;
                } else if ("port".equals(kw) && i + 1 < parts.length) {
                    try {
                        port = Integer.parseInt(parts[++i]);
                        if (port < 0 || port > 65535) {
                            return new TerminalResult("Error: puerto fuera de rango (0..65535).", false, null);
                        }
                    } catch (NumberFormatException e) {
                        return new TerminalResult("Error: puerto inválido '" + parts[i] + "'.", false, null);
                    }
                } else if ("zone".equals(kw) && i + 1 < parts.length) {
                    String z = parts[++i].toUpperCase(Locale.ROOT);
                    if (!"LAN".equals(z) && !"WAN".equals(z) && !"DMZ".equals(z) && !"ANY".equals(z)) {
                        return new TerminalResult("Error: zona inválida '" + z + "'. Usa LAN, WAN, DMZ o ANY.", false, null);
                    }
                    zone = z;
                } else {
                    return new TerminalResult("Error: argumento no reconocido '" + parts[i] + "'.", false, null);
                }
            }
            if (dev.firewallRules == null) dev.firewallRules = new ArrayList<>();
            String id = nextRuleId(dev.firewallRules.stream().map(r -> r.id).toList(), "FW-");
            FirewallRule rule = new FirewallRule(id, action, srcCidr, port, proto);
            rule.dstCidr = dstCidr;
            rule.direction = "FORWARD";
            rule.zone = zone;
            dev.firewallRules.add(rule);
            NetworkEngine.appendLog(dev, "firewall.log",
                    String.format("[tick=%d] [FW] Regla %s agregada: %s %s -> %s proto=%s port=%s zone=%s",
                            state.tickCount, id, action, srcCidr, dstCidr, proto, port == 0 ? "ANY" : port, zone));
            return new TerminalResult(
                    String.format("Regla %s agregada: %s %s -> %s proto=%s port=%s zone=%s",
                            id, action, srcCidr, dstCidr, proto, port == 0 ? "ANY" : port, zone),
                    true, null);
        }
        return new TerminalResult("Uso: firewall allow|deny <src> to <dst> [proto tcp|udp|ANY] [port <n>] [zone LAN|WAN|DMZ|ANY] | firewall del <id>", false, null);
    }

    private TerminalResult handleNatCmd(DeviceState dev, String[] parts) {
        if (parts.length >= 3 && "del".equalsIgnoreCase(parts[1])) {
            String natId = parts[2];
            boolean removed = dev.natRules != null && dev.natRules.removeIf(n -> n.id.equalsIgnoreCase(natId));
            return new TerminalResult(removed ? "Regla NAT " + natId + " eliminada." : "No se encontró la regla NAT " + natId + ".", removed, null);
        }
        if (parts.length >= 6 && "add".equalsIgnoreCase(parts[1]) && "masquerade".equalsIgnoreCase(parts[2]) && "out".equalsIgnoreCase(parts[4])) {
            String srcCidr = normalizeCidrOrAny(parts[3]);
            String outIf = parts[5];
            if (srcCidr == null) {
                return new TerminalResult("Error: CIDR origen inválido '" + parts[3] + "'.", false, null);
            }
            if (dev.natRules == null) dev.natRules = new ArrayList<>();
            String id = nextRuleId(dev.natRules.stream().map(n -> n.id).toList(), "NAT-");
            dev.natRules.add(new NatRule(id, "MASQUERADE", srcCidr, outIf, "", 0, 0));
            return new TerminalResult("Regla NAT " + id + " agregada: MASQUERADE " + srcCidr + " out " + outIf, true, null);
        }
        if (parts.length >= 8 && "add".equalsIgnoreCase(parts[1]) && "snat".equalsIgnoreCase(parts[2])
                && "out".equalsIgnoreCase(parts[4]) && "to".equalsIgnoreCase(parts[6])) {
            String srcCidr = normalizeCidrOrAny(parts[3]);
            String outIf = parts[5];
            String translatedIp = parts[7];
            if (srcCidr == null) {
                return new TerminalResult("Error: CIDR origen inválido '" + parts[3] + "'.", false, null);
            }
            if (!IpCidrUtils.isValidIpv4(translatedIp)) {
                return new TerminalResult("Error: IP traducida inválida '" + translatedIp + "'.", false, null);
            }
            if (dev.natRules == null) dev.natRules = new ArrayList<>();
            String id = nextRuleId(dev.natRules.stream().map(n -> n.id).toList(), "NAT-");
            dev.natRules.add(new NatRule(id, "SNAT", srcCidr, outIf, translatedIp, 0, 0));
            return new TerminalResult("Regla NAT " + id + " agregada: SNAT " + srcCidr + " out " + outIf + " to " + translatedIp, true, null);
        }
        if (parts.length >= 8 && "add".equalsIgnoreCase(parts[1]) && "dnat".equalsIgnoreCase(parts[2])
                && "port".equalsIgnoreCase(parts[4]) && "to".equalsIgnoreCase(parts[6])) {
            String srcCidr = normalizeCidrOrAny(parts[3]);
            if (srcCidr == null) {
                return new TerminalResult("Error: CIDR origen inválido '" + parts[3] + "'.", false, null);
            }
            int origPort;
            try {
                origPort = Integer.parseInt(parts[5]);
            } catch (NumberFormatException e) {
                return new TerminalResult("Error: puerto original inválido '" + parts[5] + "'.", false, null);
            }
            String[] target = parts[7].split(":", 2);
            if (target.length != 2 || !IpCidrUtils.isValidIpv4(target[0])) {
                return new TerminalResult("Error: destino DNAT inválido '" + parts[7] + "'. Usa <ip>:<puerto>.", false, null);
            }
            int transPort;
            try {
                transPort = Integer.parseInt(target[1]);
            } catch (NumberFormatException e) {
                return new TerminalResult("Error: puerto destino inválido '" + target[1] + "'.", false, null);
            }
            if (dev.natRules == null) dev.natRules = new ArrayList<>();
            String id = nextRuleId(dev.natRules.stream().map(n -> n.id).toList(), "NAT-");
            dev.natRules.add(new NatRule(id, "DNAT", srcCidr, "wan0", target[0], origPort, transPort));
            return new TerminalResult("Regla NAT " + id + " agregada: DNAT " + srcCidr + " :" + origPort + " -> " + target[0] + ":" + transPort, true, null);
        }
        return new TerminalResult("Uso: nat add masquerade <src> out <if> | nat add snat <src> out <if> to <ip> | nat add dnat <src> port <p> to <ip>:<p> | nat del <id>", false, null);
    }

    private String normalizeCidrOrAny(String raw) {
        if (raw == null || raw.isBlank()) return null;
        if ("any".equalsIgnoreCase(raw)) return "ANY";
        if ("0.0.0.0/0".equals(raw)) return "0.0.0.0/0";
        if (IpCidrUtils.isValidIpv4(raw)) return raw;
        String[] parts = raw.split("/", 2);
        if (parts.length != 2 || !IpCidrUtils.isValidIpv4(parts[0])) return null;
        try {
            int prefix = Integer.parseInt(parts[1]);
            return (prefix >= 0 && prefix <= 32) ? parts[0] + "/" + prefix : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String nextRuleId(List<String> existingIds, String prefix) {
        int max = 0;
        for (String id : existingIds) {
            if (id != null && id.toUpperCase(Locale.ROOT).startsWith(prefix)) {
                try {
                    max = Math.max(max, Integer.parseInt(id.substring(prefix.length())));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return prefix + (max + 1);
    }
}
