package com.vertice.sistemas.engine.os;

import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Simulates Linux OS state (services, ufw firewall rules, virtual filesystem, logs)
 * and provides a closed-list command interpreter for xterm.js.
 */
@Component
public class OsEngine {

    private final NetworkEngine networkEngine;
    private final L2L3Engine l2l3Engine;
    private final Map<String, String> activeSessionUsers = new ConcurrentHashMap<>();

    public OsEngine(NetworkEngine networkEngine, L2L3Engine l2l3Engine) {
        this.networkEngine = networkEngine;
        this.l2l3Engine = l2l3Engine;
    }

    public record TerminalResult(String output, boolean stateChanged, String newTargetDeviceId) {}

    public void tick(WorldState state) {
        for (DeviceState dev : state.devices.values()) {
            if (!dev.powered || !dev.bios.osRunning) {
                dev.cpuLoadPct = 0;
                dev.ramUsedMb = 0;
                continue;
            }
            int baseRam = "desktop".equals(dev.osMode) ? 1024 : ("server".equals(dev.osMode) ? 256 : 64);
            int svcRam = dev.services.values().stream()
                    .filter(s -> s.active)
                    .mapToInt(s -> s.ramMb)
                    .sum();
            dev.ramUsedMb = Math.min(dev.ramTotalMb, baseRam + svcRam);
            long activeSvcCount = dev.services.values().stream().filter(s -> s.active).count();
            dev.cpuLoadPct = (int) Math.min(100, 6 + activeSvcCount * 4);
        }
    }

    public TerminalResult executeCommand(WorldState state, String deviceId, String rawCommand) {
        DeviceState dev = state.devices.get(deviceId);
        if (dev == null) {
            return new TerminalResult("Error: dispositivo no encontrado (" + deviceId + ")", false, null);
        }
        if (!dev.powered) {
            return new TerminalResult("Error: " + deviceId + " está apagado.", false, null);
        }
        if ("switch".equalsIgnoreCase(dev.type)) {
            return executeSwitchCommand(state, dev, rawCommand);
        }
        if ("router".equalsIgnoreCase(dev.type)) {
            return executeRouterCommand(state, dev, rawCommand);
        }
        if ("firewall".equalsIgnoreCase(dev.type)) {
            return executeFirewallCommand(state, dev, rawCommand);
        }
        if ("firmware".equals(dev.osMode)) {
            return new TerminalResult("Dispositivo de red administrado (" + dev.deviceId + "). Usa un equipo Linux (PC-TI-01 o SRV-04) para terminal.", false, null);
        }
        if (!dev.bios.osRunning) {
            return new TerminalResult("BIOS/POST detenido en " + dev.deviceId + " [" + dev.bios.postStatus + "]. Abre el inspector de Hardware/BIOS.", false, null);
        }

        String trimmed = rawCommand == null ? "" : rawCommand.trim();
        if (trimmed.isEmpty()) {
            return new TerminalResult("", false, null);
        }

        String[] parts = trimmed.split("\\s+");
        String cmd = parts[0].toLowerCase(Locale.ROOT);
        String defaultUser = (dev.users != null && !dev.users.isEmpty())
                ? dev.users.stream().filter(u -> !"root".equals(u.username)).map(u -> u.username).findFirst().orElse(dev.users.get(0).username)
                : "sysadmin";
        String currentUser = activeSessionUsers.getOrDefault(dev.deviceId, defaultUser);

        return switch (cmd) {
            case "help" -> new TerminalResult(
                    "Comandos disponibles (lista cerrada):\n" +
                    "  ls [ruta]                 - Listar archivos en VFS\n" +
                    "  cat <archivo>             - Ver archivo, log o /etc/resolv.conf\n" +
                    "  tail [archivo]            - Ver últimas líneas de un log\n" +
                    "  ip a | ip route | ip neigh - Interfaces, rutas y tabla ARP\n" +
                    "  arp -a                    - Ver tabla ARP local\n" +
                    "  ip set <ip[/cidr]> <gw> [dns] - Configurar IP/máscara/gateway/DNS\n" +
                    "  ethtool [iface]           - Estado físico y enlace de NIC\n" +
                    "  ping <host|ip>            - Probar conectividad ICMP L1-L3\n" +
                    "  traceroute <host|ip>      - Trazar ruta salto a salto L1-L3\n" +
                    "  nslookup | dig <dominio>  - Consultar DNS configurado en tu NIC\n" +
                    "  curl <url|host>           - Probar servicio HTTP (puerto 80)\n" +
                    "  ss -tulnp | netstat -tulnp - Ver puertos y servicios en escucha\n" +
                    "  ps [aux]                  - Procesos y servicios activos\n" +
                    "  systemctl list-units      - Listar todos los servicios del equipo\n" +
                    "  systemctl status|start|stop <svc> - Gestionar un servicio\n" +
                    "  ufw status|allow|deny ... - Gestionar firewall local\n" +
                    "  dns list|add|del ...      - Gestionar zona DNS (solo servidor/router)\n" +
                    "  show mac address-table    - Tabla CAM de direcciones MAC (switch)\n" +
                    "  show interfaces status    - Estado L1/VLAN/STP de puertos (switch)\n" +
                    "  show spanning-tree        - Estado STP de puertos (switch)\n" +
                    "  clear mac address-table   - Limpiar tabla CAM (switch)\n" +
                    "  switchport mode|access vlan|trunk allowed vlan - Configurar L2 (switch)\n" +
                    "  ssh <usuario>@<host|ip>   - Conectar a consola remota\n" +
                    "  exit / logout             - Cerrar sesión SSH actual\n" +
                    "  man <comando>             - Ver manual de uso y ejemplos\n" +
                    "  crontab -l / date / shutdown / hostname / whoami",
                    false, null);
            case "man" -> handleMan(parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "whoami" -> new TerminalResult(currentUser, false, null);
            case "exit", "logout" -> {
                activeSessionUsers.remove(dev.deviceId);
                yield new TerminalResult("logout\nSesión finalizada en " + dev.deviceId + ".", false, null);
            }
            case "ls" -> handleLs(dev, parts);
            case "cat" -> handleCat(dev, parts);
            case "tail" -> handleTail(dev, parts);
            case "ip" -> handleIp(state, dev, parts);
            case "arp" -> handleArp(dev);
            case "route" -> handleIpRoute(dev);
            case "ethtool" -> handleEthtool(dev, parts);
            case "ping" -> handlePing(state, dev, parts);
            case "traceroute" -> handleTraceroute(state, dev, parts);
            case "nslookup", "dig" -> handleDnsLookup(state, dev, cmd, parts);
            case "curl" -> handleCurl(state, dev, parts);
            case "ss", "netstat" -> handleSs(dev);
            case "ps" -> handlePs(dev, currentUser);
            case "ssh" -> handleSsh(state, dev, parts);
            case "systemctl" -> handleSystemctl(state, dev, parts);
            case "ufw" -> handleUfw(state, dev, parts);
            case "dns" -> handleDns(state, dev, parts);
            case "show" -> handleShow(state, dev, parts);
            case "clear" -> handleClear(dev, parts);
            case "switchport" -> handleSwitchport(state, dev, parts);
            case "crontab" -> new TerminalResult(
                    dev.cronJobs.isEmpty() ? "no crontab for " + currentUser : String.join("\n", dev.cronJobs),
                    false, null);
            case "date" -> new TerminalResult(dev.bios.systemDate, false, null);
            case "shutdown" -> {
                activeSessionUsers.remove(dev.deviceId);
                NetworkEngine.appendLog(dev, "syslog",
                        String.format("[%s] systemd[1]: Clean shutdown initiated by %s.", dev.bios.systemDate, currentUser));
                dev.powerSwitch = false;
                dev.powered = false;
                dev.bios.osRunning = false;
                networkEngine.tick(state);
                yield new TerminalResult("Apagado limpio completado en " + dev.deviceId + ".", true, null);
            }
            default -> new TerminalResult("bash: " + cmd + ": comando no permitido o no encontrado (escribe 'help')", false, null);
        };
    }

    private TerminalResult handleLs(DeviceState dev, String[] parts) {
        String dir = parts.length > 1 ? parts[1] : "/";
        if (dir.equals("/var/log") || dir.equals("/var/log/")) {
            return new TerminalResult(String.join("  ", dev.logs.keySet()), false, null);
        }
        Set<String> items = new TreeSet<>();
        for (String path : dev.vfsFiles.keySet()) {
            items.add(path);
        }
        items.add("/etc/resolv.conf");
        for (String log : dev.logs.keySet()) {
            items.add("/var/log/" + log);
        }
        return new TerminalResult(String.join("\n", items), false, null);
    }

    private TerminalResult handleCat(DeviceState dev, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: cat <archivo>", false, null);
        }
        String path = parts[1];
        if ("/etc/resolv.conf".equals(path)) {
            NetInterface primary = primaryIpInterface(dev);
            String dns = primary != null && primary.dnsServer != null ? primary.dnsServer.trim() : "";
            StringBuilder sb = new StringBuilder("# Generated dynamically from NIC configuration\n");
            if (dns.isEmpty()) {
                sb.append("# (sin servidor DNS configurado en eth0)");
            } else {
                sb.append("nameserver ").append(dns);
            }
            return new TerminalResult(sb.toString(), false, null);
        }
        if (dev.vfsFiles.containsKey(path)) {
            return new TerminalResult(dev.vfsFiles.get(path), false, null);
        }
        String logKey = path.startsWith("/var/log/") ? path.substring("/var/log/".length()) : path;
        if (dev.logs.containsKey(logKey)) {
            List<String> lines = dev.logs.get(logKey);
            return new TerminalResult(lines.isEmpty() ? "(vacío)" : String.join("\n", lines), false, null);
        }
        return new TerminalResult("cat: " + path + ": No existe el archivo o directorio", false, null);
    }

    private TerminalResult handleTail(DeviceState dev, String[] parts) {
        String path = parts.length > 1 ? parts[1] : "/var/log/syslog";
        String logKey = path.startsWith("/var/log/") ? path.substring("/var/log/".length()) : path;
        List<String> lines = dev.logs.get(logKey);
        if (lines == null) {
            return new TerminalResult("tail: no se puede abrir '" + path + "': No existe el archivo", false, null);
        }
        if (lines.isEmpty()) {
            return new TerminalResult("(sin entradas recientes)", false, null);
        }
        int start = Math.max(0, lines.size() - 10);
        return new TerminalResult(String.join("\n", lines.subList(start, lines.size())), false, null);
    }

    private TerminalResult handleIp(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length >= 2 && ("neigh".equalsIgnoreCase(parts[1]) || "n".equalsIgnoreCase(parts[1]))) {
            return handleArp(dev);
        }
        if (parts.length >= 2 && ("route".equalsIgnoreCase(parts[1]) || "r".equalsIgnoreCase(parts[1]))) {
            return handleIpRoute(dev);
        }
        if (parts.length >= 4 && "set".equalsIgnoreCase(parts[1])) {
            int argIdx = 2;
            String ifaceName = "eth0";
            if (parts.length >= 5 && dev.interfaces.containsKey(parts[2])) {
                ifaceName = parts[2];
                argIdx = 3;
            }
            NetInterface eth0 = dev.interfaces.get(ifaceName);
            if (eth0 == null && !dev.interfaces.isEmpty()) {
                Map.Entry<String, NetInterface> first = dev.interfaces.entrySet().iterator().next();
                ifaceName = first.getKey();
                eth0 = first.getValue();
            }
            if (eth0 == null) {
                return new TerminalResult("Error: no existe interfaz " + ifaceName + ".", false, null);
            }
            String[] ipSplit = parts[argIdx].split("/", 2);
            String newIp = ipSplit[0];
            if (!isValidIpv4(newIp)) {
                return new TerminalResult("Error: IPv4 inválida '" + parts[argIdx] + "'. Ejemplo: 10.0.10.25/24", false, null);
            }
            String newMask = eth0.subnetMask != null && isValidIpv4(eth0.subnetMask) ? eth0.subnetMask : "255.255.255.0";
            if (ipSplit.length == 2) {
                try {
                    int cidr = Integer.parseInt(ipSplit[1]);
                    if (cidr < 1 || cidr > 30) {
                        return new TerminalResult("Error: prefijo CIDR fuera de rango (usa /1 a /30).", false, null);
                    }
                    newMask = cidrToMask(cidr);
                } catch (NumberFormatException e) {
                    return new TerminalResult("Error: prefijo CIDR inválido '" + ipSplit[1] + "'.", false, null);
                }
            }
            String newGw = parts[argIdx + 1];
            if (!isValidIpv4(newGw)) {
                return new TerminalResult("Error: gateway IPv4 inválido '" + newGw + "'.", false, null);
            }
            String newDns = parts.length >= argIdx + 3 ? parts[argIdx + 2] : newGw;
            if (!isValidIpv4(newDns)) {
                return new TerminalResult("Error: DNS IPv4 inválido '" + newDns + "'.", false, null);
            }

            eth0.ip = newIp;
            eth0.subnetMask = newMask;
            eth0.gateway = newGw;
            eth0.dnsServer = newDns;
            networkEngine.tick(state);
            return new TerminalResult(String.format("%s configurado: ip=%s/%d (%s) gw=%s dns=%s",
                    ifaceName, eth0.ip, maskToCidr(eth0.subnetMask), eth0.subnetMask, eth0.gateway, eth0.dnsServer), true, null);
        }
        StringBuilder sb = new StringBuilder();
        int idx = 1;
        for (NetInterface iface : dev.interfaces.values()) {
            sb.append(String.format("%d: %s: <%s> state %s\n",
                    idx++, iface.portId,
                    iface.linkUp ? "UP,LOWER_UP" : "NO-CARRIER,DOWN",
                    iface.linkUp ? "UP" : "DOWN"));
            sb.append(String.format("    link/ether %s\n", iface.mac));
            if (iface.ip != null) {
                int cidr = maskToCidr(iface.subnetMask);
                sb.append(String.format("    inet %s/%d gw %s dns %s\n",
                        iface.ip, cidr,
                        iface.gateway != null ? iface.gateway : "-",
                        iface.dnsServer != null ? iface.dnsServer : "-"));
            }
        }
        return new TerminalResult(sb.toString().trim(), false, null);
    }

    private TerminalResult handleIpRoute(DeviceState dev) {
        StringBuilder sb = new StringBuilder();
        for (NetInterface iface : dev.interfaces.values()) {
            if (iface.ip == null || iface.ip.isBlank()) continue;
            int cidr = maskToCidr(iface.subnetMask);
            String netAddr = networkAddress(iface.ip, iface.subnetMask);
            if (iface.gateway != null && !iface.gateway.isBlank()) {
                sb.append(String.format("default via %s dev %s\n", iface.gateway, iface.portId));
            }
            sb.append(String.format("%s/%d dev %s proto kernel scope link src %s\n",
                    netAddr, cidr, iface.portId, iface.ip));
        }
        return new TerminalResult(sb.length() == 0 ? "(sin rutas IP configuradas)" : sb.toString().trim(), false, null);
    }

    private TerminalResult handleEthtool(DeviceState dev, String[] parts) {
        String ifaceName = parts.length >= 2 ? parts[1] : "eth0";
        NetInterface iface = dev.interfaces.get(ifaceName);
        if (iface == null) {
            return new TerminalResult("Cannot get device settings: No such device (" + ifaceName + ")", false, null);
        }
        String peer = iface.connectedDeviceId != null
                ? iface.connectedDeviceId + (iface.connectedPortId != null ? ":" + iface.connectedPortId : "")
                : "ninguno";
        return new TerminalResult(String.format(
                "Settings for %s:\n" +
                "  Speed: %s\n" +
                "  Duplex: %s\n" +
                "  MAC Address: %s\n" +
                "  Connected peer: %s\n" +
                "  Link detected: %s",
                iface.portId,
                iface.linkUp ? "1000Mb/s" : "Unknown!",
                iface.linkUp ? "Full" : "Unknown!",
                iface.mac != null ? iface.mac : "-",
                peer,
                iface.linkUp ? "yes" : "no"), false, null);
    }

    private TerminalResult handlePing(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: ping <host|ip>", false, null);
        }
        String target = parts[1];
        TraceResult res = l2l3Engine.tracePacket(state, dev.deviceId, target, 0);
        if (!res.success()) {
            return new TerminalResult(String.format("PING %s: ERROR [%s] %s", target, res.statusCode(), res.message()), false, null);
        }
        return new TerminalResult(String.format(
                "PING %s (%s) 56(84) bytes of data.\n" +
                "64 bytes from %s: icmp_seq=1 ttl=64 time=%d ms\n" +
                "64 bytes from %s: icmp_seq=2 ttl=64 time=%d ms\n" +
                "--- %s ping statistics ---\n" +
                "2 packets transmitted, 2 received, 0%% packet loss",
                target, res.resolvedIp(), res.resolvedIp(), res.latencyMs(),
                res.resolvedIp(), res.latencyMs(), target),
                false, null);
    }

    private TerminalResult handleTraceroute(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: traceroute <host|ip>", false, null);
        }
        String target = parts[1];
        TraceResult res = l2l3Engine.tracePacket(state, dev.deviceId, target, 0);
        if (!res.success()) {
            return new TerminalResult(String.format("traceroute to %s: ERROR [%s] %s", target, res.statusCode(), res.message()), false, null);
        }
        StringBuilder sb = new StringBuilder(String.format("traceroute to %s (%s), 30 hops max\n", target, res.resolvedIp()));
        List<String> hops = res.hops();
        for (int i = 0; i < hops.size(); i++) {
            sb.append(String.format(" %2d  %-22s  %d ms\n", i + 1, hops.get(i), (i + 1) * 2));
        }
        return new TerminalResult(sb.toString().trim(), false, null);
    }

    private TerminalResult handleDnsLookup(WorldState state, DeviceState dev, String cmd, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: " + cmd + " <dominio>", false, null);
        }
        String domain = parts[1];
        NetInterface primary = primaryIpInterface(dev);
        if (primary == null || !primary.linkUp) {
            return new TerminalResult(";; connection timed out; no link on primary interface", false, null);
        }
        if (primary.dnsServer == null || primary.dnsServer.isBlank()) {
            return new TerminalResult(";; connection timed out; no DNS server configured in " + primary.portId, false, null);
        }
        TraceResult dnsReach = l2l3Engine.tracePacket(state, dev.deviceId, primary.dnsServer, 0);
        if (!dnsReach.success()) {
            return new TerminalResult(String.format(
                    ";; connection timed out; no servers could be reached (%s: [%s] %s)",
                    primary.dnsServer, dnsReach.statusCode(), dnsReach.message()), false, null);
        }
        DeviceState dnsDev = findDeviceByIp(state, primary.dnsServer);
        if (dnsDev != null && !isDnsServiceAvailable(dnsDev)) {
            return new TerminalResult(String.format(
                    ";; connection timed out; DNS service (53/udp) stopped on %s (%s)",
                    dnsDev.deviceId, primary.dnsServer), false, null);
        }

        List<DnsRecord> chain = resolveDnsChain(state, domain);
        DnsRecord last = chain.isEmpty() ? null : chain.get(chain.size() - 1);
        String resolved = (last != null && !"CNAME".equalsIgnoreCase(last.type)) ? last.ip : null;

        if ("dig".equals(cmd)) {
            if (resolved == null) {
                return new TerminalResult(String.format(
                        "; <<>> DiG <<>> %s\n;; SERVER: %s#53(%s)\n;; status: NXDOMAIN, id: 1024",
                        domain, primary.dnsServer, primary.dnsServer), false, null);
            }
            StringBuilder ans = new StringBuilder();
            for (DnsRecord rec : chain) {
                if ("CNAME".equalsIgnoreCase(rec.type)) {
                    ans.append(String.format("%s.   %d   IN   CNAME   %s.%n", rec.domain, rec.ttl, rec.target));
                } else {
                    ans.append(String.format("%s.   %d   IN   A   %s%n", rec.domain, rec.ttl, rec.ip));
                }
            }
            return new TerminalResult(String.format(
                    "; <<>> DiG <<>> %s\n;; SERVER: %s#53(%s)\n;; status: NOERROR\n\n;; ANSWER SECTION:\n%s",
                    domain, primary.dnsServer, primary.dnsServer, ans.toString().trim()), false, null);
        }

        if (resolved == null) {
            return new TerminalResult(String.format(
                    "Server:   %s\nAddress:  %s#53\n\n** server can't find %s: NXDOMAIN",
                    primary.dnsServer, primary.dnsServer, domain), false, null);
        }
        StringBuilder out = new StringBuilder(String.format(
                "Server:   %s\nAddress:  %s#53\n\nName:     %s\nAddress:  %s",
                primary.dnsServer, primary.dnsServer, last.domain, resolved));
        if (chain.size() > 1) {
            List<String> aliases = chain.subList(0, chain.size() - 1).stream().map(r -> r.domain).toList();
            out.append("\nAliases:  ").append(String.join(" -> ", aliases));
        }
        return new TerminalResult(out.toString(), false, null);
    }

    private TerminalResult handleCurl(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: curl <http://|https://><host|ip>[:puerto]", false, null);
        }
        String rawArg = parts[1].trim();
        boolean isHttps = rawArg.toLowerCase(Locale.ROOT).startsWith("https://");
        String hostPort = rawArg.replaceFirst("^(?i)https?://", "").split("/")[0];
        String target = hostPort;
        int port = isHttps ? 443 : 80;
        int colonIdx = hostPort.lastIndexOf(':');
        if (colonIdx > 0 && colonIdx < hostPort.length() - 1) {
            try {
                port = Integer.parseInt(hostPort.substring(colonIdx + 1));
                target = hostPort.substring(0, colonIdx);
            } catch (NumberFormatException ignored) {
            }
        }
        TraceResult res = l2l3Engine.tracePacket(state, dev.deviceId, target, port);
        if (!res.success()) {
            return new TerminalResult(String.format("curl: (7) Failed to connect to %s port %d: [%s] %s",
                    target, port, res.statusCode(), res.message()), false, null);
        }
        if (isHttps || port == 443) {
            DeviceState dstDev = res.resolvedIp() != null ? findDeviceByIp(state, res.resolvedIp()) : null;
            ServiceState tlsSvc = dstDev != null ? dstDev.services.values().stream()
                    .filter(s -> s.active && s.port == 443).findFirst().orElse(null) : null;
            String subject = tlsSvc != null && tlsSvc.certSubject != null ? tlsSvc.certSubject : target;
            String certStatus = (tlsSvc == null || tlsSvc.certValid) ? "VALID" : "INVALID";
            return new TerminalResult(
                    String.format("* TLSv1.3 handshake OK (Subject=%s, Cert=%s)\nHTTP/1.1 200 OK\nServer: nginx/vertice\nContent-Type: text/html\n\n<h1>Vértice Sistemas - Portal Operativo OK</h1>",
                            subject, certStatus),
                    false, null);
        }
        return new TerminalResult("HTTP/1.1 200 OK\nServer: nginx/vertice\nContent-Type: text/html\n\n<h1>Vértice Sistemas - Portal Operativo OK</h1>", false, null);
    }

    private TerminalResult handleSs(DeviceState dev) {
        StringBuilder sb = new StringBuilder("Proto  State        Local Address:Port   Peer Address:Port    Process/Tick\n");
        int pid = 200;
        boolean any = false;
        for (ServiceState svc : dev.services.values()) {
            if (!svc.active || svc.port <= 0) continue;
            any = true;
            String proto = svc.protocol != null ? svc.protocol : "tcp";
            sb.append(String.format("%-6s LISTEN       0.0.0.0:%-12d 0.0.0.0:*            users:((\"%s\",pid=%d,fd=3))\n",
                    proto, svc.port, svc.name, pid++));
        }
        if (dev.activeSessions != null) {
            for (SessionEntry ses : dev.activeSessions) {
                any = true;
                sb.append(String.format("%-6s %-12s %-20s %-20s tick=%d\n",
                        ses.protocol, ses.state,
                        ses.dstIp + ":" + ses.dstPort,
                        ses.srcIp + ":" + ses.srcPort,
                        ses.startedTick));
            }
        }
        if (!any) {
            sb.append("(sin puertos en escucha ni sesiones activas)");
        }
        return new TerminalResult(sb.toString().trim(), false, null);
    }

    private TerminalResult handlePs(DeviceState dev, String currentUser) {
        StringBuilder sb = new StringBuilder("USER       PID %CPU  RAM_MB STAT COMMAND\n");
        sb.append(String.format("%-10s %3d  0.1      12 Ss   /sbin/init\n", "root", 1));
        sb.append(String.format("%-10s %3d  0.2      18 Ss   -bash\n", currentUser, 110));
        int pid = 200;
        for (ServiceState svc : dev.services.values()) {
            if (!svc.active) continue;
            sb.append(String.format("%-10s %3d  0.8 %7d Ss   /usr/sbin/%s%s\n",
                    "root", pid++, svc.ramMb, svc.name, svc.port > 0 ? " --port=" + svc.port : ""));
        }
        return new TerminalResult(sb.toString().trim(), false, null);
    }

    private TerminalResult handleSsh(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: ssh <usuario>@<host|ip>", false, null);
        }
        String sshUser = parts[1].contains("@") ? parts[1].split("@", 2)[0] : "sysadmin";
        String targetArg = parts[1].contains("@") ? parts[1].split("@", 2)[1] : parts[1];
        TraceResult res = l2l3Engine.tracePacket(state, dev.deviceId, targetArg, 22);
        if (!res.success()) {
            return new TerminalResult(String.format("ssh: connect to host %s port 22: [%s] %s",
                    targetArg, res.statusCode(), res.message()), false, null);
        }
        DeviceState targetDev = state.devices.values().stream()
                .filter(d -> d.interfaces.values().stream().anyMatch(i -> res.resolvedIp().equals(i.ip)))
                .findFirst().orElse(null);
        if (targetDev == null) {
            return new TerminalResult("ssh: no se encontró el equipo destino.", false, null);
        }
        boolean userExists = targetDev.users != null && targetDev.users.stream().anyMatch(u -> sshUser.equals(u.username));
        if (!userExists) {
            NetworkEngine.appendLog(targetDev, "auth.log",
                    String.format("[tick=%d] Failed publickey for invalid user %s from %s port 22 ssh2",
                            state.tickCount, sshUser, dev.deviceId));
            return new TerminalResult("Permission denied (publickey): el usuario '" + sshUser + "' no existe en " + targetDev.deviceId + ".", false, null);
        }
        activeSessionUsers.put(targetDev.deviceId, sshUser);
        NetworkEngine.appendLog(targetDev, "auth.log",
                String.format("[tick=%d] Accepted publickey for %s from %s port 22 ssh2",
                        state.tickCount, sshUser, dev.deviceId));
        return new TerminalResult("Conectado por SSH como " + sshUser + " a " + targetDev.deviceId + " (" + res.resolvedIp() + ").\nCambió la sesión de terminal a " + targetDev.deviceId + ".", true, targetDev.deviceId);
    }

    private TerminalResult handleSystemctl(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length >= 2 && ("list-units".equalsIgnoreCase(parts[1]) || ("status".equalsIgnoreCase(parts[1]) && parts.length == 2))) {
            if (dev.services.isEmpty()) {
                return new TerminalResult("0 loaded units listed.", false, null);
            }
            StringBuilder sb = new StringBuilder("UNIT                      LOAD   ACTIVE   SUB      PORT\n");
            dev.services.values().stream()
                    .sorted(Comparator.comparing(s -> s.name))
                    .forEach(svc -> sb.append(String.format("%-25s loaded %-8s %-8s %s\n",
                            svc.name + ".service",
                            svc.active ? "active" : "inactive",
                            svc.active ? "running" : "dead",
                            svc.port > 0 ? svc.port + "/" + svc.protocol : "-")));
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length < 3) {
            return new TerminalResult("Uso: systemctl list-units | systemctl <status|start|stop|restart> <servicio>", false, null);
        }
        String action = parts[1].toLowerCase(Locale.ROOT);
        String svcName = parts[2].replaceAll("\\.service$", "");
        ServiceState svc = dev.services.get(svcName);
        if (svc == null) {
            return new TerminalResult("Unit " + svcName + ".service could not be found.", false, null);
        }
        return switch (action) {
            case "status" -> new TerminalResult(
                    String.format("● %s.service\n   Active: %s (port %d/%s)",
                            svc.name, svc.active ? "active (running)" : "inactive (dead)", svc.port, svc.protocol),
                    false, null);
            case "start", "restart" -> {
                svc.active = true;
                NetworkEngine.appendLog(dev, "syslog",
                        String.format("[tick=%d] systemd[1]: Started %s.service.", state.tickCount, svc.name));
                yield new TerminalResult("Servicio " + svc.name + " iniciado.", true, null);
            }
            case "stop" -> {
                svc.active = false;
                NetworkEngine.appendLog(dev, "syslog",
                        String.format("[tick=%d] systemd[1]: Stopped %s.service.", state.tickCount, svc.name));
                yield new TerminalResult("Servicio " + svc.name + " detenido.", true, null);
            }
            default -> new TerminalResult("Acción inválida: " + action, false, null);
        };
    }

    private TerminalResult handleUfw(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult("Uso: ufw <status|allow <puerto>/tcp|deny <puerto>/tcp|delete <id>>", false, null);
        }
        String sub = parts[1].toLowerCase(Locale.ROOT);
        if ("status".equals(sub)) {
            ServiceState ufw = dev.services.get("ufw");
            if (ufw == null || !ufw.active) {
                return new TerminalResult("Status: inactive", false, null);
            }
            StringBuilder sb = new StringBuilder("Status: active\n\nID      To           Action      From\n--      --           ------      ----\n");
            for (FirewallRule r : dev.firewallRules) {
                sb.append(String.format("%-7s %-12s %-11s %s\n",
                        r.id, r.port == 0 ? "ANY" : r.port + "/" + r.protocol, r.action, r.sourceCidr));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (("allow".equals(sub) || "deny".equals(sub)) && parts.length >= 3) {
            String action = "allow".equals(sub) ? "ALLOW" : "DENY";
            String sourceCidr = "ANY";
            int port;

            // Support: ufw allow 80/tcp  OR  ufw allow from 10.0.10.0/24 to any port 80
            if (parts.length >= 8 && "from".equalsIgnoreCase(parts[2]) && "port".equalsIgnoreCase(parts[6])) {
                sourceCidr = "any".equalsIgnoreCase(parts[3]) ? "ANY" : parts[3];
                port = parsePort(parts[7]);
            } else {
                port = parsePort(parts[2]);
            }

            if (port <= 0) {
                return new TerminalResult("Puerto inválido. Usa: ufw " + sub + " 80/tcp o ufw " + sub + " from 10.0.10.0/24 to any port 80", false, null);
            }
            final int targetPort = port;
            final String targetCidr = sourceCidr;
            dev.firewallRules.removeIf(r -> r.port == targetPort && targetCidr.equalsIgnoreCase(r.sourceCidr) && !action.equals(r.action));
            dev.firewallRules.add(0, new FirewallRule("R-" + (dev.firewallRules.size() + 1), action, targetCidr, targetPort, "tcp"));
            NetworkEngine.appendLog(dev, "firewall.log",
                    String.format("[%s] [UFW] Regla actualizada: %s %d/tcp from %s",
                            dev.bios.systemDate, action, targetPort, targetCidr));
            return new TerminalResult("Regla agregada: " + action + " " + targetPort + "/tcp from " + targetCidr, true, null);
        }
        if ("delete".equals(sub) && parts.length >= 3) {
            String ruleId = parts[2];
            boolean removed = dev.firewallRules.removeIf(r -> r.id.equalsIgnoreCase(ruleId));
            return new TerminalResult(removed ? "Regla " + ruleId + " eliminada." : "No se encontró la regla " + ruleId, removed, null);
        }
        return new TerminalResult("Comando ufw no reconocido. Usa: ufw status | ufw allow 80/tcp | ufw deny 80/tcp | ufw delete <ID>", false, null);
    }

    private TerminalResult executeRouterCommand(WorldState state, DeviceState dev, String rawCommand) {
        String trimmed = rawCommand == null ? "" : rawCommand.trim();
        if (trimmed.isEmpty()) {
            return new TerminalResult("", false, null);
        }
        String[] parts = trimmed.split("\\s+");
        String cmd = parts[0].toLowerCase(Locale.ROOT);
        return switch (cmd) {
            case "help" -> new TerminalResult(
                    "Comandos CLI de Router (" + dev.deviceId + "):\n" +
                    "  show ip interface brief                    - Interfaces físicas y subinterfaces VLAN\n" +
                    "  show ip route                              - Rutas conectadas (C) y estáticas (S)\n" +
                    "  show arp                                   - Tabla ARP dinámica\n" +
                    "  clear arp-cache                            - Limpiar tabla ARP\n" +
                    "  ip route add <cidr> via <nextHop> [dev <if>] - Agregar ruta estática\n" +
                    "  ip route del <cidr>                        - Eliminar ruta estática\n" +
                    "  interface <vlanIf> ip <ip/cidr>            - Crear/actualizar subinterfaz VLAN\n" +
                    "  hostname / exit",
                    false, null);
            case "show" -> handleRouterShow(dev, parts);
            case "clear" -> {
                if (parts.length >= 2 && "arp-cache".equalsIgnoreCase(parts[1])) {
                    if (dev.arpTable != null) dev.arpTable.clear();
                    yield new TerminalResult("Caché ARP de " + dev.deviceId + " limpiada.", true, null);
                }
                yield new TerminalResult("Uso: clear arp-cache", false, null);
            }
            case "ip" -> handleRouterIpRoute(dev, parts);
            case "interface" -> handleRouterInterface(state, dev, parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "exit", "logout" -> new TerminalResult("Sesión de consola cerrada.", false, null);
            default -> new TerminalResult("Comando no disponible en consola de router. Usa 'help'.", false, null);
        };
    }

    private TerminalResult executeFirewallCommand(WorldState state, DeviceState dev, String rawCommand) {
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
            case "show" -> handleFirewallShow(dev, parts);
            case "firewall" -> handleFirewallRuleCmd(state, dev, parts);
            case "nat" -> handleFirewallNatCmd(dev, parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "exit", "logout" -> new TerminalResult("Sesión de consola cerrada.", false, null);
            default -> new TerminalResult("Comando no disponible en consola de firewall. Usa 'help'.", false, null);
        };
    }

    private TerminalResult handleFirewallShow(DeviceState dev, String[] parts) {
        if (parts.length >= 2 && "interfaces".equalsIgnoreCase(parts[1])) {
            StringBuilder sb = new StringBuilder("Interface  IP-Address       Mask/CIDR          Status   Link\n---------  ---------------  -----------------  -------  ----\n");
            for (NetInterface ni : dev.interfaces.values()) {
                String ip = ni.ip != null && !ni.ip.isBlank() ? ni.ip : "unassigned";
                String mask = ni.ip != null && !ni.ip.isBlank()
                        ? (ni.subnetMask + "/" + maskToCidr(ni.subnetMask))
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

    private TerminalResult handleFirewallRuleCmd(WorldState state, DeviceState dev, String[] parts) {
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

    private TerminalResult handleFirewallNatCmd(DeviceState dev, String[] parts) {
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
            if (!isValidIpv4(translatedIp)) {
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
            if (target.length != 2 || !isValidIpv4(target[0])) {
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
        if (isValidIpv4(raw)) return raw;
        String[] parts = raw.split("/", 2);
        if (parts.length != 2 || !isValidIpv4(parts[0])) return null;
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

    private TerminalResult handleRouterShow(DeviceState dev, String[] parts) {
        if (parts.length >= 4 && "ip".equalsIgnoreCase(parts[1]) && "interface".equalsIgnoreCase(parts[2]) && parts[3].toLowerCase(Locale.ROOT).startsWith("brief")) {
            StringBuilder sb = new StringBuilder("Interface   IP-Address       Mask/CIDR          VLAN   Status   Protocol\n----------  ---------------  -----------------  -----  -------  --------\n");
            for (NetInterface ni : dev.interfaces.values()) {
                String ip = ni.ip != null && !ni.ip.isBlank() ? ni.ip : "unassigned";
                String mask = ni.ip != null && !ni.ip.isBlank()
                        ? (ni.subnetMask + "/" + maskToCidr(ni.subnetMask))
                        : "-";
                int vlan = ni.vlanId > 0 ? ni.vlanId : parseVlanSuffix(ni.portId);
                String vlanStr = vlan > 0 ? String.valueOf(vlan) : "-";
                String status = ni.adminUp ? "up" : "admin-down";
                String proto = ni.linkUp && ni.adminUp ? "up" : "down";
                sb.append(String.format("%-11s %-15s  %-17s  %-5s  %-7s  %s%n", ni.portId, ip, mask, vlanStr, status, proto));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 3 && "ip".equalsIgnoreCase(parts[1]) && "route".equalsIgnoreCase(parts[2])) {
            StringBuilder sb = new StringBuilder("Codes: C - connected, S - static\n\n");
            boolean any = false;
            for (NetInterface ni : dev.interfaces.values()) {
                if (ni.ip == null || ni.ip.isBlank() || !ni.linkUp || !ni.adminUp) continue;
                int cidr = maskToCidr(ni.subnetMask);
                String net = networkAddress(ni.ip, ni.subnetMask);
                sb.append(String.format("C    %s/%d is directly connected, %s%n", net, cidr, ni.portId));
                any = true;
            }
            if (dev.routingTable != null) {
                for (RouteEntry route : dev.routingTable) {
                    String devPart = route.outIface != null && !route.outIface.isBlank() ? ", " + route.outIface : "";
                    sb.append(String.format("S    %s [1/0] via %s%s%n", route.networkCidr, route.nextHop, devPart));
                    any = true;
                }
            }
            if (!any) sb.append("(sin rutas activas)");
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 2 && "arp".equalsIgnoreCase(parts[1])) {
            return handleArp(dev);
        }
        return new TerminalResult("Uso: show ip interface brief | show ip route | show arp", false, null);
    }

    private TerminalResult handleRouterIpRoute(DeviceState dev, String[] parts) {
        if (parts.length >= 6 && "route".equalsIgnoreCase(parts[1]) && "add".equalsIgnoreCase(parts[2]) && "via".equalsIgnoreCase(parts[4])) {
            String cidr = parts[3];
            String nextHop = parts[5];
            String outIface = (parts.length >= 8 && "dev".equalsIgnoreCase(parts[6])) ? parts[7] : "";
            String[] cidrParts = cidr.split("/", 2);
            if (cidrParts.length != 2 || !isValidIpv4(cidrParts[0])) {
                return new TerminalResult("Error: CIDR inválido '" + cidr + "'. Ejemplo: 10.0.20.0/27", false, null);
            }
            try {
                int prefix = Integer.parseInt(cidrParts[1]);
                if (prefix < 1 || prefix > 30) {
                    return new TerminalResult("Error: prefijo CIDR fuera de rango (1..30).", false, null);
                }
            } catch (NumberFormatException e) {
                return new TerminalResult("Error: prefijo CIDR inválido '" + cidrParts[1] + "'.", false, null);
            }
            if (!isValidIpv4(nextHop)) {
                return new TerminalResult("Error: next-hop IPv4 inválido '" + nextHop + "'.", false, null);
            }
            if (dev.routingTable == null) dev.routingTable = new ArrayList<>();
            dev.routingTable.removeIf(r -> cidr.equals(r.networkCidr));
            dev.routingTable.add(new RouteEntry(cidr, nextHop, outIface, "STATIC"));
            return new TerminalResult("Ruta estática agregada: " + cidr + " via " + nextHop + (outIface.isBlank() ? "" : " dev " + outIface), true, null);
        }
        if (parts.length >= 4 && "route".equalsIgnoreCase(parts[1]) && "del".equalsIgnoreCase(parts[2])) {
            String cidr = parts[3];
            boolean removed = dev.routingTable != null && dev.routingTable.removeIf(r -> cidr.equals(r.networkCidr));
            return new TerminalResult(removed ? "Ruta estática eliminada: " + cidr : "No existe ruta estática para: " + cidr, removed, null);
        }
        return new TerminalResult("Uso: ip route add <cidr> via <nextHop> [dev <iface>] | ip route del <cidr>", false, null);
    }

    private TerminalResult handleRouterInterface(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length < 4 || !"ip".equalsIgnoreCase(parts[2])) {
            return new TerminalResult("Uso: interface <vlanIface> ip <ip/cidr> (ej. interface vlan10 ip 10.0.10.1/27)", false, null);
        }
        String ifName = parts[1];
        String[] ipParts = parts[3].split("/", 2);
        if (ipParts.length != 2 || !isValidIpv4(ipParts[0])) {
            return new TerminalResult("Error: IP/CIDR inválido '" + parts[3] + "'. Ejemplo: 10.0.10.1/27", false, null);
        }
        int prefix;
        try {
            prefix = Integer.parseInt(ipParts[1]);
            if (prefix < 1 || prefix > 30) {
                return new TerminalResult("Error: prefijo CIDR fuera de rango (1..30).", false, null);
            }
        } catch (NumberFormatException e) {
            return new TerminalResult("Error: prefijo CIDR inválido '" + ipParts[1] + "'.", false, null);
        }
        String mask = cidrToMask(prefix);
        for (NetInterface other : dev.interfaces.values()) {
            if (other.portId.equalsIgnoreCase(ifName)) continue;
            if (other.ip == null || other.ip.isBlank()) continue;
            String otherMask = isValidIpv4(other.subnetMask) ? other.subnetMask : "255.255.255.0";
            if (subnetsOverlap(ipParts[0], mask, other.ip, otherMask)) {
                int otherCidr = maskToCidr(otherMask);
                return new TerminalResult(String.format(
                        "Error: la subred %s/%d se traslapa con %s (%s/%d).",
                        networkAddress(ipParts[0], mask), prefix, other.portId,
                        networkAddress(other.ip, otherMask), otherCidr), false, null);
            }
        }
        NetInterface iface = dev.interfaces.get(ifName);
        int parsedVlan = parseVlanSuffix(ifName);
        if (iface == null) {
            String mac = String.format("02:00:00:00:06:%02x", Math.max(1, parsedVlan) & 0xFF);
            iface = new NetInterface(ifName, "FRONT", "LOGICAL_VLAN", false, mac, ipParts[0], null, null);
            NetInterface trunk = dev.interfaces.get("eth0");
            iface.linkUp = trunk != null ? trunk.linkUp : dev.powered;
            dev.interfaces.put(ifName, iface);
        }
        iface.ip = ipParts[0];
        iface.subnetMask = mask;
        if (parsedVlan > 0) {
            iface.vlanId = parsedVlan;
        }
        iface.adminUp = true;
        networkEngine.tick(state);
        return new TerminalResult(String.format("Subinterfaz %s configurada: %s/%d (%s) vlan=%d",
                ifName, iface.ip, prefix, iface.subnetMask, iface.vlanId), true, null);
    }

    private static int parseVlanSuffix(String portId) {
        if (portId == null) return 0;
        String lower = portId.toLowerCase(Locale.ROOT);
        if (lower.startsWith("vlan") || lower.contains(".")) {
            String digits = lower.replaceFirst("^.*?(\\d+)$", "$1");
            if (!digits.equals(lower)) {
                try {
                    return Integer.parseInt(digits);
                } catch (NumberFormatException ignored) {
                    return 0;
                }
            }
        }
        return 0;
    }

    private boolean subnetsOverlap(String ipA, String maskA, String ipB, String maskB) {
        long a = ipv4ToLong(ipA);
        long ma = ipv4ToLong(maskA);
        long b = ipv4ToLong(ipB);
        long mb = ipv4ToLong(maskB);
        long shorterMask = Long.bitCount(ma) <= Long.bitCount(mb) ? ma : mb;
        return (a & shorterMask) == (b & shorterMask);
    }

    private TerminalResult handleArp(DeviceState dev) {
        if (dev.arpTable == null || dev.arpTable.isEmpty()) {
            return new TerminalResult("IP              MAC                Interface   Age/Tick\n--------------  -----------------  ----------  --------\n(tabla ARP vacía)", false, null);
        }
        StringBuilder sb = new StringBuilder("IP              MAC                Interface   Age/Tick\n--------------  -----------------  ----------  --------\n");
        for (ArpEntry entry : dev.arpTable.values()) {
            sb.append(String.format("%-15s %-17s  %-10s  tick %d%n", entry.ip, entry.mac, entry.iface, entry.lastSeenTick));
        }
        return new TerminalResult(sb.toString().trim(), false, null);
    }

    private TerminalResult executeSwitchCommand(WorldState state, DeviceState dev, String rawCommand) {
        String trimmed = rawCommand == null ? "" : rawCommand.trim();
        if (trimmed.isEmpty()) {
            return new TerminalResult("", false, null);
        }
        String[] parts = trimmed.split("\\s+");
        String cmd = parts[0].toLowerCase(Locale.ROOT);
        return switch (cmd) {
            case "help" -> new TerminalResult(
                    "Comandos CLI de Switch (" + dev.deviceId + "):\n" +
                    "  show mac address-table             - Tabla CAM de direcciones MAC\n" +
                    "  show interfaces status             - Estado L1/VLAN/STP de puertos\n" +
                    "  show spanning-tree                 - Estado STP de puertos\n" +
                    "  clear mac address-table            - Limpiar tabla CAM\n" +
                    "  switchport mode <puerto> <access|trunk>\n" +
                    "  switchport access vlan <puerto> <vlanId>\n" +
                    "  switchport trunk allowed vlan <puerto> <lista>\n" +
                    "  hostname / exit",
                    false, null);
            case "show" -> handleShow(state, dev, parts);
            case "clear" -> handleClear(dev, parts);
            case "switchport" -> handleSwitchport(state, dev, parts);
            case "hostname" -> new TerminalResult(dev.hostname != null ? dev.hostname : dev.deviceId, false, null);
            case "exit", "logout" -> new TerminalResult("Sesión de consola cerrada.", false, null);
            default -> new TerminalResult("Comando no disponible en consola de switch. Usa 'help'.", false, null);
        };
    }

    private TerminalResult handleShow(WorldState state, DeviceState dev, String[] parts) {
        if (parts.length >= 3 && "mac".equalsIgnoreCase(parts[1]) && parts[2].toLowerCase().startsWith("address")) {
            l2l3Engine.recomputeStp(state);
            if (dev.macTable == null || dev.macTable.isEmpty()) {
                return new TerminalResult("Vlan    Mac Address       Type        Ports\n----    -----------       ----        -----\n(tabla MAC vacía)", false, null);
            }
            StringBuilder sb = new StringBuilder("Vlan    Mac Address       Type        Ports\n----    -----------       ----        -----\n");
            for (MacEntry entry : dev.macTable.values()) {
                sb.append(String.format("%-7d %-17s DYNAMIC     %s (tick %d)%n", entry.vlanId, entry.mac, entry.portId, entry.lastSeenTick));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 3 && "interfaces".equalsIgnoreCase(parts[1]) && "status".equalsIgnoreCase(parts[2])) {
            l2l3Engine.recomputeStp(state);
            StringBuilder sb = new StringBuilder("Port      Status       Mode     Vlan/Allowed      STP\n--------  -----------  -------  ----------------  ----------\n");
            for (NetInterface ni : dev.interfaces.values()) {
                if ("LOGICAL_VLAN".equals(ni.media)) continue;
                String status = ni.linkUp ? ("BLOCKING".equals(ni.stpState) ? "blocking" : "connected") : (ni.connectedDeviceId != null ? "notconnect" : "down");
                String mode = ni.switchportMode != null ? ni.switchportMode : "ACCESS";
                String vlanInfo = "TRUNK".equalsIgnoreCase(mode) ? (ni.allowedVlans != null ? ni.allowedVlans : "1") : String.valueOf(ni.accessVlan);
                String stp = ni.stpState != null ? ni.stpState : "FORWARDING";
                sb.append(String.format("%-9s %-12s %-8s %-17s %s%n", ni.portId, status, mode, vlanInfo, stp));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        if (parts.length >= 2 && "spanning-tree".equalsIgnoreCase(parts[1])) {
            l2l3Engine.recomputeStp(state);
            StringBuilder sb = new StringBuilder("Spanning Tree (" + dev.deviceId + ")\nInterface   Role/Mode   State        Link\n---------   ---------   ----------   ----\n");
            for (NetInterface ni : dev.interfaces.values()) {
                if ("LOGICAL_VLAN".equals(ni.media)) continue;
                String mode = ni.switchportMode != null ? ni.switchportMode : "ACCESS";
                String stp = ni.stpState != null ? ni.stpState : "FORWARDING";
                sb.append(String.format("%-11s %-11s %-12s %s%n", ni.portId, mode, stp, ni.linkUp ? "UP" : "DOWN"));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        return new TerminalResult("Uso: show mac address-table | show interfaces status | show spanning-tree", false, null);
    }

    private TerminalResult handleClear(DeviceState dev, String[] parts) {
        if (parts.length >= 3 && "mac".equalsIgnoreCase(parts[1]) && parts[2].toLowerCase().startsWith("address")) {
            if (dev.macTable != null) {
                dev.macTable.clear();
            }
            return new TerminalResult("Tabla MAC de " + dev.deviceId + " limpiada.", true, null);
        }
        return new TerminalResult("Uso: clear mac address-table", false, null);
    }

    private TerminalResult handleSwitchport(WorldState state, DeviceState dev, String[] parts) {
        if (!"switch".equalsIgnoreCase(dev.type)) {
            return new TerminalResult("Error: switchport solo aplica en switches administrados.", false, null);
        }
        if (parts.length >= 4 && "mode".equalsIgnoreCase(parts[1])) {
            NetInterface ni = dev.interfaces.get(parts[2]);
            if (ni == null) return new TerminalResult("Error: puerto no encontrado: " + parts[2], false, null);
            String mode = parts[3].toUpperCase(Locale.ROOT);
            if (!"ACCESS".equals(mode) && !"TRUNK".equals(mode)) {
                return new TerminalResult("Uso: switchport mode <puerto> <access|trunk>", false, null);
            }
            ni.switchportMode = mode;
            l2l3Engine.recomputeStp(state);
            return new TerminalResult("Puerto " + ni.portId + " configurado en modo " + mode + ".", true, null);
        }
        if (parts.length >= 5 && "access".equalsIgnoreCase(parts[1]) && "vlan".equalsIgnoreCase(parts[2])) {
            NetInterface ni = dev.interfaces.get(parts[3]);
            if (ni == null) return new TerminalResult("Error: puerto no encontrado: " + parts[3], false, null);
            try {
                int vlanId = Integer.parseInt(parts[4]);
                if (vlanId < 1 || vlanId > 4094) {
                    return new TerminalResult("Error: VLAN debe estar entre 1 y 4094.", false, null);
                }
                ni.switchportMode = "ACCESS";
                ni.accessVlan = vlanId;
                l2l3Engine.recomputeStp(state);
                return new TerminalResult("Puerto " + ni.portId + " asignado a VLAN " + vlanId + " (ACCESS).", true, null);
            } catch (NumberFormatException e) {
                return new TerminalResult("Error: VLAN inválida: " + parts[4], false, null);
            }
        }
        if (parts.length >= 6 && "trunk".equalsIgnoreCase(parts[1]) && "allowed".equalsIgnoreCase(parts[2]) && "vlan".equalsIgnoreCase(parts[3])) {
            NetInterface ni = dev.interfaces.get(parts[4]);
            if (ni == null) return new TerminalResult("Error: puerto no encontrado: " + parts[4], false, null);
            ni.switchportMode = "TRUNK";
            ni.allowedVlans = parts[5];
            l2l3Engine.recomputeStp(state);
            return new TerminalResult("Puerto " + ni.portId + " (TRUNK) allowedVlans=" + ni.allowedVlans + ".", true, null);
        }
        return new TerminalResult("Uso: switchport mode <puerto> <access|trunk> | switchport access vlan <puerto> <vlanId> | switchport trunk allowed vlan <puerto> <lista>", false, null);
    }

    private TerminalResult handleDns(WorldState state, DeviceState dev, String[] parts) {
        boolean isDnsAuthority = "ROUTER-06".equals(dev.deviceId) || "server".equals(dev.osMode) || "router".equals(dev.type);
        if (parts.length < 2 || "list".equalsIgnoreCase(parts[1])) {
            if (!isDnsAuthority) {
                return new TerminalResult("Permiso denegado: solo ROUTER-06 o un servidor DNS autorizado pueden listar la zona DNS global. Usa 'nslookup <dominio>' o 'dig <dominio>'.", false, null);
            }
            StringBuilder sb = new StringBuilder("Registros DNS activos:\n");
            for (DnsRecord r : state.dnsRecords) {
                String recType = r.type != null ? r.type : "A";
                String val = "CNAME".equalsIgnoreCase(recType) ? r.target : r.ip;
                sb.append(String.format("  %-28s %-6s -> %s\n", r.domain, recType, val));
            }
            return new TerminalResult(sb.toString().trim(), false, null);
        }
        String sub = parts[1].toLowerCase(Locale.ROOT);
        if ("add".equals(sub) && parts.length >= 4) {
            if (!isDnsAuthority) {
                return new TerminalResult("Permiso denegado: solo ROUTER-06 o un servidor DNS autorizado pueden modificar registros DNS.", false, null);
            }
            String domain = parts[2];
            if (parts.length >= 5 && ("A".equalsIgnoreCase(parts[3]) || "CNAME".equalsIgnoreCase(parts[3]))) {
                String recType = parts[3].toUpperCase(Locale.ROOT);
                String value = parts[4];
                if ("A".equals(recType)) {
                    if (!isValidIpv4(value)) {
                        return new TerminalResult("Error: IPv4 inválida '" + value + "'.", false, null);
                    }
                    state.dnsRecords.removeIf(r -> r.domain.equalsIgnoreCase(domain));
                    state.dnsRecords.add(new DnsRecord(domain, value));
                    return new TerminalResult("DNS agregado (A): " + domain + " -> " + value, true, null);
                }
                state.dnsRecords.removeIf(r -> r.domain.equalsIgnoreCase(domain));
                DnsRecord cname = new DnsRecord(domain, null);
                cname.type = "CNAME";
                cname.target = value;
                state.dnsRecords.add(cname);
                return new TerminalResult("DNS agregado (CNAME): " + domain + " -> " + value, true, null);
            }
            String ip = parts[3];
            if (!isValidIpv4(ip)) {
                return new TerminalResult("Error: IPv4 inválida '" + ip + "'.", false, null);
            }
            state.dnsRecords.removeIf(r -> r.domain.equalsIgnoreCase(domain));
            state.dnsRecords.add(new DnsRecord(domain, ip));
            return new TerminalResult("DNS agregado: " + domain + " -> " + ip, true, null);
        }
        if ("del".equals(sub) && parts.length >= 3) {
            if (!isDnsAuthority) {
                return new TerminalResult("Permiso denegado: solo ROUTER-06 o un servidor DNS autorizado pueden modificar registros DNS.", false, null);
            }
            String domain = parts[2];
            boolean removed = state.dnsRecords.removeIf(r -> r.domain.equalsIgnoreCase(domain));
            return new TerminalResult(removed ? "DNS eliminado: " + domain : "No encontrado: " + domain, removed, null);
        }
        return new TerminalResult("Uso: dns list | dns add <dominio> [A|CNAME] <valor> | dns del <dominio>", false, null);
    }

    private List<DnsRecord> resolveDnsChain(WorldState state, String domain) {
        List<DnsRecord> chain = new ArrayList<>();
        Set<String> visited = new HashSet<>();
        String current = domain;
        for (int i = 0; i < 5 && current != null; i++) {
            final String lookup = current;
            if (!visited.add(lookup.toLowerCase(Locale.ROOT))) {
                return List.of();
            }
            DnsRecord match = state.dnsRecords.stream()
                    .filter(r -> r.domain != null && r.domain.equalsIgnoreCase(lookup))
                    .findFirst()
                    .orElse(null);
            if (match == null) return List.of();
            chain.add(match);
            if ("CNAME".equalsIgnoreCase(match.type) && match.target != null && !match.target.isBlank()) {
                current = match.target.trim();
                continue;
            }
            return chain;
        }
        return List.of();
    }

    private DeviceState findDeviceByIp(WorldState state, String ip) {
        for (DeviceState dev : state.devices.values()) {
            for (NetInterface ni : dev.interfaces.values()) {
                if (ip.equals(ni.ip)) return dev;
            }
        }
        return null;
    }

    private boolean isDnsServiceAvailable(DeviceState dnsDev) {
        if (dnsDev.services == null || dnsDev.services.isEmpty()) return true;
        List<ServiceState> dnsServices = dnsDev.services.values().stream()
                .filter(s -> s.port == 53
                        || "dns".equalsIgnoreCase(s.name)
                        || "named".equalsIgnoreCase(s.name)
                        || "dnsmasq".equalsIgnoreCase(s.name)
                        || "unbound".equalsIgnoreCase(s.name))
                .toList();
        return dnsServices.isEmpty() || dnsServices.stream().anyMatch(s -> s.active);
    }

    private NetInterface primaryIpInterface(DeviceState dev) {
        return dev.interfaces.values().stream()
                .filter(i -> i.ip != null && !i.ip.isBlank())
                .findFirst()
                .orElse(null);
    }

    private boolean isValidIpv4(String ip) {
        if (ip == null || !ip.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) return false;
        for (String octet : ip.split("\\.")) {
            int val = Integer.parseInt(octet);
            if (val < 0 || val > 255) return false;
        }
        return true;
    }

    private int maskToCidr(String mask) {
        if (!isValidIpv4(mask)) return 24;
        long m = ipv4ToLong(mask);
        return Long.bitCount(m);
    }

    private String cidrToMask(int cidr) {
        long m = cidr == 0 ? 0L : (0xFFFFFFFFL << (32 - cidr)) & 0xFFFFFFFFL;
        return String.format("%d.%d.%d.%d", (m >> 24) & 0xFF, (m >> 16) & 0xFF, (m >> 8) & 0xFF, m & 0xFF);
    }

    private long ipv4ToLong(String ip) {
        String[] p = ip.split("\\.");
        return ((Long.parseLong(p[0]) & 0xFFL) << 24)
                | ((Long.parseLong(p[1]) & 0xFFL) << 16)
                | ((Long.parseLong(p[2]) & 0xFFL) << 8)
                | (Long.parseLong(p[3]) & 0xFFL);
    }

    private String networkAddress(String ip, String mask) {
        if (!isValidIpv4(ip)) return "0.0.0.0";
        long m = isValidIpv4(mask) ? ipv4ToLong(mask) : ipv4ToLong("255.255.255.0");
        long net = ipv4ToLong(ip) & m;
        return String.format("%d.%d.%d.%d", (net >> 24) & 0xFF, (net >> 16) & 0xFF, (net >> 8) & 0xFF, net & 0xFF);
    }

    private static final Map<String, String> MAN_PAGES = Map.ofEntries(
            Map.entry("ip", "NOMBRE\n  ip - Muestra y configura interfaces de red y rutas\n\nSINOPSIS\n  ip a | ip addr\n  ip route | route -n\n  ip set <ip[/cidr]> <gateway> [dns]\n\nDESCRIPCIÓN\n  Permite inspeccionar MAC, IP, máscara CIDR, gateway, DNS y tabla de rutas.\n\nEJEMPLOS\n  ip a\n  ip route\n  ip set 10.0.10.15/24 10.0.10.1 10.0.100.1"),
            Map.entry("ethtool", "NOMBRE\n  ethtool - Consulta el estado físico de la tarjeta de red (NIC)\n\nSINOPSIS\n  ethtool [interfaz]\n\nDESCRIPCIÓN\n  Muestra velocidad, dúplex, MAC, equipo conectado y si hay enlace físico (Link detected).\n\nEJEMPLO\n  ethtool eth0"),
            Map.entry("ss", "NOMBRE\n  ss / netstat - Lista sockets y puertos en escucha\n\nSINOPSIS\n  ss [-tulnp]\n  netstat [-tulnp]\n\nDESCRIPCIÓN\n  Muestra todos los servicios activos que tienen un puerto TCP/UDP abierto.\n\nEJEMPLO\n  ss -tulnp"),
            Map.entry("systemctl", "NOMBRE\n  systemctl - Controla servicios del sistema (systemd)\n\nSINOPSIS\n  systemctl list-units\n  systemctl status [servicio]\n  systemctl start|stop|restart <servicio>\n\nEJEMPLOS\n  systemctl list-units\n  systemctl status nginx\n  systemctl restart openssh-server"),
            Map.entry("ps", "NOMBRE\n  ps - Muestra procesos y servicios en ejecución\n\nSINOPSIS\n  ps [aux]\n\nDESCRIPCIÓN\n  Lista PID, usuario, consumo de RAM en MB y comando de los servicios activos."),
            Map.entry("nslookup", "NOMBRE\n  nslookup / dig - Consulta resolución de nombres DNS real\n\nSINOPSIS\n  nslookup <dominio>\n  dig <dominio>\n\nDESCRIPCIÓN\n  Envía una consulta real al servidor DNS configurado en tu NIC (ver cat /etc/resolv.conf).\n  Si el DNS está apagado o sin ruta física, la consulta falla.\n\nEJEMPLOS\n  nslookup ventas.vertice.local\n  dig compras.vertice.com"),
            Map.entry("dns", "NOMBRE\n  dns - Administra la zona DNS corporativa (solo ROUTER-06 / servidores)\n\nSINOPSIS\n  dns list\n  dns add <dominio> <ip>\n  dns del <dominio>\n\nEJEMPLOS\n  dns list\n  dns add intranet.vertice.local 10.0.100.10"),
            Map.entry("ping", "NOMBRE\n  ping - Envía paquetes ICMP Echo Request para probar conectividad L1-L3\n\nSINOPSIS\n  ping <host|ip>\n\nEJEMPLO\n  ping 10.0.100.10"),
            Map.entry("traceroute", "NOMBRE\n  traceroute - Traza la ruta salto a salto (L1/L2/L3) hasta el destino\n\nSINOPSIS\n  traceroute <host|ip>\n\nDESCRIPCIÓN\n  Muestra cada dispositivo intermedio (faceplate, patch panel, switch, router) en la ruta.\n\nEJEMPLO\n  traceroute ventas.vertice.local"),
            Map.entry("curl", "NOMBRE\n  curl - Realiza una petición HTTP al puerto 80\n\nSINOPSIS\n  curl <url|host|ip>\n\nEJEMPLO\n  curl http://ventas.vertice.local"),
            Map.entry("ufw", "NOMBRE\n  ufw - Uncomplicated Firewall (reglas de filtrado TCP/UDP)\n\nSINOPSIS\n  ufw status\n  ufw allow|deny <puerto>/tcp\n  ufw allow|deny from <cidr> to any port <puerto>\n  ufw delete <id>\n\nEJEMPLOS\n  ufw status\n  ufw allow 80/tcp\n  ufw deny from 10.0.10.0/24 to any port 80"),
            Map.entry("ssh", "NOMBRE\n  ssh - Inicia sesión remota cifrada en el puerto 22\n\nSINOPSIS\n  ssh <usuario>@<host|ip>\n  exit | logout\n\nEJEMPLOS\n  ssh sysadmin@10.0.100.10\n  exit"),
            Map.entry("cat", "NOMBRE\n  cat / tail / ls - Inspección de archivos y logs del sistema\n\nSINOPSIS\n  ls [ruta]\n  cat <archivo>\n  tail [archivo]\n\nEJEMPLOS\n  cat /etc/resolv.conf\n  ls /var/log\n  tail /var/log/auth.log")
    );

    private TerminalResult handleMan(String[] parts) {
        if (parts.length < 2) {
            return new TerminalResult(
                    "Uso: man <comando>\nComandos documentados: ip, ethtool, ss, systemctl, ps, nslookup, dns, ping, traceroute, curl, ufw, ssh, cat",
                    false, null);
        }
        String raw = parts[1].toLowerCase(Locale.ROOT);
        String topic = switch (raw) {
            case "netstat" -> "ss";
            case "dig" -> "nslookup";
            case "route" -> "ip";
            case "logout", "exit", "whoami" -> "ssh";
            case "ls", "tail" -> "cat";
            default -> raw;
        };
        String page = MAN_PAGES.get(topic);
        if (page == null) {
            return new TerminalResult("No manual entry for " + raw, false, null);
        }
        return new TerminalResult(page, false, null);
    }

    private int parsePort(String token) {
        try {
            String num = token.split("/")[0];
            return Integer.parseInt(num);
        } catch (NumberFormatException e) {
            return -1;
        }
    }
}
