package com.vertice.sistemas;

import com.vertice.sistemas.core.GameRoom;
import com.vertice.sistemas.core.RoomRegistry;
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.os.OsEngine;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class RouterL3CliIntegrationTest {

    @Autowired
    private RoomRegistry roomRegistry;

    @Autowired
    private OsEngine osEngine;

    @Autowired
    private L2L3Engine l2l3Engine;

    @Test
    void router06CliSupportsL3CommandsAndRejectsLinuxCommands() {
        GameRoom room = roomRegistry.createRoom("L3-01", "edificio-operando", 601L);
        WorldState state = room.getWorldState();

        OsEngine.TerminalResult help = osEngine.executeCommand(state, "ROUTER-06", "help");
        assertTrue(help.output().contains("Comandos CLI de Router (ROUTER-06)"));
        assertFalse(help.output().contains("Dispositivo de red administrado"));

        OsEngine.TerminalResult brief = osEngine.executeCommand(state, "ROUTER-06", "show ip interface brief");
        assertTrue(brief.output().contains("eth0") && brief.output().contains("10.0.100.1"));
        assertTrue(brief.output().contains("vlan10") && brief.output().contains("10.0.10.1"));

        OsEngine.TerminalResult routeAdd = osEngine.executeCommand(state, "ROUTER-06", "ip route add 10.0.99.0/27 via 10.0.100.254 dev eth0");
        assertTrue(routeAdd.stateChanged());
        OsEngine.TerminalResult routeShow = osEngine.executeCommand(state, "ROUTER-06", "show ip route");
        assertTrue(routeShow.output().contains("C    10.0.100.0/24"));
        assertTrue(routeShow.output().contains("S    10.0.99.0/27 [1/0] via 10.0.100.254, eth0"));

        OsEngine.TerminalResult routeDel = osEngine.executeCommand(state, "ROUTER-06", "ip route del 10.0.99.0/27");
        assertTrue(routeDel.stateChanged());
        assertFalse(osEngine.executeCommand(state, "ROUTER-06", "show ip route").output().contains("10.0.99.0/27"));

        OsEngine.TerminalResult subIf = osEngine.executeCommand(state, "ROUTER-06", "interface vlan20 ip 10.0.10.33/27");
        assertFalse(subIf.stateChanged(), "Must reject overlapping subnet while vlan10 is 10.0.10.1/24");
        assertTrue(subIf.output().contains("se traslapa con vlan10"));

        // Narrow vlan10 to /27 -> now vlan20 in 10.0.10.33/27 succeeds
        OsEngine.TerminalResult shrinkVlan10 = osEngine.executeCommand(state, "ROUTER-06", "interface vlan10 ip 10.0.10.1/27");
        assertTrue(shrinkVlan10.stateChanged());
        OsEngine.TerminalResult subIfOk = osEngine.executeCommand(state, "ROUTER-06", "interface vlan20 ip 10.0.10.33/27");
        assertTrue(subIfOk.stateChanged());
        assertEquals(20, state.devices.get("ROUTER-06").interfaces.get("vlan20").vlanId);
        assertEquals("255.255.255.224", state.devices.get("ROUTER-06").interfaces.get("vlan20").subnetMask);

        OsEngine.TerminalResult linuxBlocked = osEngine.executeCommand(state, "ROUTER-06", "systemctl");
        assertTrue(linuxBlocked.output().contains("Comando no disponible en consola de router"));
    }

    @Test
    void hostArpAndRouterShowArpReflectDynamicTraffic() {
        GameRoom room = roomRegistry.createRoom("L3-02", "edificio-operando", 602L);
        WorldState state = room.getWorldState();

        assertTrue(l2l3Engine.tracePacket(state, "PC-VENTAS-01", "ventas.vertice.local", 80).success());

        OsEngine.TerminalResult pcArp = osEngine.executeCommand(state, "PC-VENTAS-01", "arp -a");
        assertTrue(pcArp.output().contains("10.0.10.1"));

        OsEngine.TerminalResult rtrArp = osEngine.executeCommand(state, "ROUTER-06", "show arp");
        assertTrue(rtrArp.output().contains("10.0.10.11"));
        assertTrue(rtrArp.output().contains("10.0.100.10"));

        OsEngine.TerminalResult clearArp = osEngine.executeCommand(state, "ROUTER-06", "clear arp-cache");
        assertTrue(clearArp.stateChanged());
        assertTrue(state.devices.get("ROUTER-06").arpTable.isEmpty());
    }
}
