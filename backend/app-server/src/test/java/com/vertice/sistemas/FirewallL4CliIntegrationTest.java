package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.DhcpPool;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class FirewallL4CliIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private OsEngine osEngine;

    @Test
    void fw01CliSupportsL4CommandsAndRejectsLinuxCommands() {
        GameRoom room = roomRegistry.createRoom("L4-01", "edificio-operando", 701L);
        WorldState state = room.getWorldState();
        DeviceState fw = state.devices.get("FW-01");
        assertNotNull(fw);

        OsEngine.TerminalResult help = osEngine.executeCommand(state, "FW-01", "help");
        assertTrue(help.output().contains("Comandos CLI de Firewall (FW-01)"));
        assertFalse(help.output().contains("Dispositivo de red administrado"));

        OsEngine.TerminalResult ifaces = osEngine.executeCommand(state, "FW-01", "show interfaces");
        assertTrue(ifaces.output().contains("wan0") && ifaces.output().contains("203.0.113.2"));
        assertTrue(ifaces.output().contains("lan0") && ifaces.output().contains("172.16.0.2"));
        assertTrue(ifaces.output().contains("opt1"));
        assertTrue(ifaces.output().contains("opt2"));

        OsEngine.TerminalResult denySsh = osEngine.executeCommand(
                state, "FW-01", "firewall deny 10.0.10.0/27 to ANY proto tcp port 22 zone LAN");
        assertTrue(denySsh.stateChanged());
        OsEngine.TerminalResult allowHttps = osEngine.executeCommand(
                state, "FW-01", "firewall allow 10.0.10.0/27 to 203.0.113.0/24 proto tcp port 443 zone WAN");
        assertTrue(allowHttps.stateChanged());

        OsEngine.TerminalResult rules = osEngine.executeCommand(state, "FW-01", "show firewall rules");
        assertTrue(rules.output().contains("FW-1") && rules.output().contains("DENY") && rules.output().contains("22"));
        assertTrue(rules.output().contains("FW-2") && rules.output().contains("ALLOW") && rules.output().contains("443"));

        OsEngine.TerminalResult delRule = osEngine.executeCommand(state, "FW-01", "firewall del FW-1");
        assertTrue(delRule.stateChanged());
        assertFalse(osEngine.executeCommand(state, "FW-01", "show firewall rules").output().contains("FW-1"));

        OsEngine.TerminalResult natAdd = osEngine.executeCommand(
                state, "FW-01", "nat add masquerade 10.0.10.0/27 out wan0");
        assertTrue(natAdd.stateChanged());
        OsEngine.TerminalResult natSnat = osEngine.executeCommand(
                state, "FW-01", "nat add snat 10.0.20.0/27 out wan0 to 203.0.113.2");
        assertTrue(natSnat.stateChanged());

        OsEngine.TerminalResult natShow = osEngine.executeCommand(state, "FW-01", "show nat");
        assertTrue(natShow.output().contains("NAT-1") && natShow.output().contains("MASQUERADE"));
        assertTrue(natShow.output().contains("NAT-2") && natShow.output().contains("SNAT"));

        OsEngine.TerminalResult natDel = osEngine.executeCommand(state, "FW-01", "nat del NAT-1");
        assertTrue(natDel.stateChanged());
        assertFalse(osEngine.executeCommand(state, "FW-01", "show nat").output().contains("NAT-1"));

        DhcpPool pool = new DhcpPool("POOL-VENTAS", 10, "10.0.10.0/27", "10.0.10.10", "10.0.10.30", "10.0.10.1", "10.0.100.10");
        pool.leases.put("aa:bb:cc:dd:ee:01", "10.0.10.10");
        fw.dhcpPools.add(pool);

        OsEngine.TerminalResult dhcp = osEngine.executeCommand(state, "FW-01", "show dhcp leases");
        assertTrue(dhcp.output().contains("POOL-VENTAS"));
        assertTrue(dhcp.output().contains("aa:bb:cc:dd:ee:01 -> 10.0.10.10"));

        OsEngine.TerminalResult linuxBlocked = osEngine.executeCommand(state, "FW-01", "systemctl");
        assertTrue(linuxBlocked.output().contains("Comando no disponible en consola de firewall"));
        OsEngine.TerminalResult lsBlocked = osEngine.executeCommand(state, "FW-01", "ls");
        assertTrue(lsBlocked.output().contains("Comando no disponible en consola de firewall"));
    }
}
