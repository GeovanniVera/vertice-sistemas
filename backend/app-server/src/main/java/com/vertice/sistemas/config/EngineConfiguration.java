package com.vertice.sistemas.config;

import com.vertice.sistemas.engine.economy.EconomyEngine;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.engine.hardware.BiosBootEngine;
import com.vertice.sistemas.engine.hardware.CableInventoryHelper;
import com.vertice.sistemas.engine.hardware.HardwareEngine;
import com.vertice.sistemas.engine.hardware.PhysicalLinkService;
import com.vertice.sistemas.engine.network.L2L3Engine;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.DeviceState;
import com.vertice.sistemas.model.DeviceModel.L1LinkPath;
import com.vertice.sistemas.model.DeviceModel.NetInterface;
import com.vertice.sistemas.model.DeviceModel.PlayerInventory;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import com.vertice.sistemas.model.port.CableInventoryPort;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.L1TopologyQuery;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Registers pure domain engines from external modules as Spring beans,
 * wiring infrastructure/cross-engine ports implemented in app-server.
 */
@Configuration
public class EngineConfiguration {

    @Bean
    public EconomyEngine economyEngine() {
        return new EconomyEngine();
    }

    @Bean
    public NetworkEngine networkEngine(ObjectProvider<HardwareEngine> hardwareEngineProvider) {
        return new NetworkEngine(
                new DevicePowerQuery() {
                    @Override
                    public boolean isDevicePowered(WorldState state, String deviceId) {
                        DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                        return d != null && d.hasPower && d.powerSwitch && d.powered;
                    }

                    @Override
                    public boolean canPowerOn(WorldState state, String deviceId) {
                        DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                        return d != null && hardwareEngineProvider.getObject().isDeviceInputReady(d);
                    }
                },
                MonitoringEngine::appendEvent
        );
    }

    @Bean
    public L2L3Engine l2l3Engine(NetworkEngine networkEngine) {
        L1TopologyQuery l1Query = new L1TopologyQuery() {
            @Override
            public java.util.List<L1LinkPath> getActiveLinks(WorldState state) {
                if (state.l1Dirty || state.l1Links == null || state.l1Links.isEmpty()) {
                    networkEngine.recomputeL1Links(state);
                }
                return state.l1Links;
            }

            @Override
            public boolean isInterfaceLinkUp(WorldState state, String deviceId, String portId) {
                DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                NetInterface p = d != null && d.interfaces != null ? d.interfaces.get(portId) : null;
                return p != null && p.linkUp;
            }
        };
        DevicePowerQuery powerQuery = new DevicePowerQuery() {
            @Override
            public boolean isDevicePowered(WorldState state, String deviceId) {
                DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                return d != null && d.powered;
            }

            @Override
            public boolean canPowerOn(WorldState state, String deviceId) {
                return isDevicePowered(state, deviceId);
            }
        };
        return new L2L3Engine(l1Query, powerQuery, NetworkEngine::appendLog, MonitoringEngine::appendEvent);
    }

    @Bean
    public StoreInventoryEngine storeInventoryEngine(EconomyEngine economyEngine, L2L3Engine l2l3Engine) {
        return new StoreInventoryEngine(
                economyEngine,
                l2l3Engine::tracePacket,
                MonitoringEngine::appendEvent
        );
    }

    @Bean
    public HardwareEngine hardwareEngine(ObjectProvider<BiosBootEngine> biosBootEngineProvider) {
        return new HardwareEngine(
                (state, dev) -> biosBootEngineProvider.getObject().runPostAndBoot(state, dev),
                NetworkEngine::appendLog,
                MonitoringEngine::appendEvent
        );
    }

    @Bean
    public PhysicalLinkService physicalLinkService(NetworkEngine networkEngine,
                                                   ObjectProvider<HardwareEngine> hardwareEngineProvider,
                                                   ObjectProvider<MonitoringEngine> monitoringEngineProvider) {
        CableInventoryPort cablePort = new CableInventoryPort() {
            @Override
            public String resolveKind(String media) {
                return CableInventoryHelper.resolveKind(media).name();
            }

            @Override
            public int available(WorldState state, PlayerInventory inv, String kind) {
                return CableInventoryHelper.available(state, inv, CableInventoryHelper.CableKind.valueOf(kind));
            }

            @Override
            public boolean consumeCable(WorldState state, PlayerInventory inv, String kind, String playerName, String target) {
                return CableInventoryHelper.consume(state, inv, CableInventoryHelper.CableKind.valueOf(kind), playerName, target);
            }

            @Override
            public void refundCable(WorldState state, PlayerInventory inv, String kind, String playerName) {
                CableInventoryHelper.refund(state, inv, CableInventoryHelper.CableKind.valueOf(kind), playerName);
            }

            @Override
            public String missingCableMessage(String kind) {
                return CableInventoryHelper.missingMessage(CableInventoryHelper.CableKind.valueOf(kind));
            }
        };
        DevicePowerQuery powerQuery = new DevicePowerQuery() {
            @Override
            public boolean isDevicePowered(WorldState state, String deviceId) {
                DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                return d != null && d.hasPower && d.powerSwitch && d.powered;
            }

            @Override
            public boolean canPowerOn(WorldState state, String deviceId) {
                DeviceState d = state != null && state.devices != null ? state.devices.get(deviceId) : null;
                return d != null && hardwareEngineProvider.getObject().isDeviceInputReady(d);
            }
        };
        return new PhysicalLinkService(
                networkEngine,
                cablePort,
                MonitoringEngine::appendEvent,
                powerQuery,
                state -> {
                    hardwareEngineProvider.getObject().updatePowerAndUps(state);
                    networkEngine.tick(state);
                    monitoringEngineProvider.getObject().tick(state);
                }
        );
    }
}
