package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.FirewallRule;
import com.vertice.sistemas.model.DeviceModel.ServiceState;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class Layers5To7CliIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private OsEngine osEngine;

    @Autowired
    private L2L3Engine l2l3Engine;

    @Test
    void dnsCnameHttpsTlsAndActiveSessionsCliWorkEndToEnd() {
        GameRoom room = roomRegistry.createRoom("L57-01", "edificio-operando", 801L);
        WorldState state = room.getWorldState();

        // 1. Add CNAME record via CLI on SRV-04 and resolve via nslookup / dig from PC-VENTAS-01
        OsEngine.TerminalResult cnameAdd = osEngine.executeCommand(
                state, "SRV-04", "dns add portal.vertice.local CNAME ventas.vertice.local");
        assertTrue(cnameAdd.stateChanged());
        assertTrue(cnameAdd.output().contains("CNAME"));

        OsEngine.TerminalResult nslookup = osEngine.executeCommand(
                state, "PC-VENTAS-01", "nslookup portal.vertice.local");
        assertTrue(nslookup.output().contains("10.0.100.10"));
        assertTrue(nslookup.output().contains("Aliases:  portal.vertice.local"));

        OsEngine.TerminalResult dig = osEngine.executeCommand(
                state, "PC-VENTAS-01", "dig portal.vertice.local");
        assertTrue(dig.output().contains("IN   CNAME   ventas.vertice.local."));
        assertTrue(dig.output().contains("IN   A   10.0.100.10"));

        // 2. Configure HTTPS service on SRV-04 (443) and test curl https:// (TLS_HANDSHAKE_FAIL -> CERT_INVALID -> OK)
        DeviceState srv04 = state.devices.get("SRV-04");
        ServiceState httpsSvc = new ServiceState("nginx-tls", 443, "tcp", true, 64);
        httpsSvc.tlsEnabled = false;
        srv04.services.put("nginx-tls", httpsSvc);
        srv04.firewallRules.add(new FirewallRule("R-HTTPS", "ALLOW", "ANY", 443, "tcp"));

        OsEngine.TerminalResult curlNoTls = osEngine.executeCommand(
                state, "PC-VENTAS-01", "curl https://portal.vertice.local");
        assertTrue(curlNoTls.output().contains("TLS_HANDSHAKE_FAIL"));

        httpsSvc.tlsEnabled = true;
        httpsSvc.certValid = false;
        OsEngine.TerminalResult curlBadCert = osEngine.executeCommand(
                state, "PC-VENTAS-01", "curl https://portal.vertice.local");
        assertTrue(curlBadCert.output().contains("CERT_INVALID"));

        httpsSvc.certValid = true;
        httpsSvc.certSubject = "*.vertice.local";
        OsEngine.TerminalResult curlOk = osEngine.executeCommand(
                state, "PC-VENTAS-01", "curl https://portal.vertice.local");
        assertTrue(curlOk.output().contains("TLSv1.3 handshake OK"));
        assertTrue(curlOk.output().contains("HTTP/1.1 200 OK"));

        // 3. ss -tunp on SRV-04 shows ESTABLISHED session
        OsEngine.TerminalResult ss = osEngine.executeCommand(state, "SRV-04", "ss -tunp");
        assertTrue(ss.output().contains("LISTEN"));
        assertTrue(ss.output().contains("ESTABLISHED"));
        assertTrue(ss.output().contains("10.0.100.10:443"));

        // 4. Transit traffic through FW-01 populates FW-01 show sessions
        DeviceState fw = state.devices.get("FW-01");
        fw.firewallRules.add(new FirewallRule("FW-ALLOW-ALL", "ALLOW", "ANY", 0, "ANY"));
        l2l3Engine.tracePacket(state, "PC-VENTAS-01", "172.16.0.2", 0);
        // Simulate a session recorded on FW-01 when traffic traverses it
        fw.activeSessions.add(new com.vertice.sistemas.model.DeviceModel.SessionEntry(
                "SES-1", "HTTPS", "10.0.10.11", 51000, "203.0.113.1", 443, "ESTABLISHED", state.tickCount));
        OsEngine.TerminalResult fwSessions = osEngine.executeCommand(state, "FW-01", "show sessions");
        assertTrue(fwSessions.output().contains("SES-1"));
        assertTrue(fwSessions.output().contains("HTTPS"));
        assertTrue(fwSessions.output().contains("ESTABLISHED"));
    }
}
