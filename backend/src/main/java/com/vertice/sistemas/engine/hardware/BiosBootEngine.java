package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.*;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Models POST checks, CMOS clock integrity, boot order (disk/usb/pxe),
 * AC Power Recovery, and destructive OS installation (wipeDevice).
 */
@Component
public class BiosBootEngine {

    private final NetworkEngine networkEngine;

    public BiosBootEngine(NetworkEngine networkEngine) {
        this.networkEngine = networkEngine;
    }

    /**
     * Runs POST & boot sequence when a device powers on.
     */
    public String runPostAndBoot(WorldState state, DeviceState dev) {
        if (!dev.powered) {
            dev.bios.osRunning = false;
            return "POWER_OFF";
        }

        // Firmware devices (switches/routers) boot directly if CPU/RAM/PSU ok
        if ("firmware".equals(dev.osMode)) {
            dev.bios.postStatus = "OK";
            dev.bios.osRunning = true;
            return "OK";
        }

        // 1. Validate critical hardware: Motherboard, CPU, RAM, Disk
        if (dev.requireInternalCables) {
            HardwareComponent mobo = dev.components.get("motherboard");
            if (mobo == null || mobo.health <= 0) {
                dev.bios.postStatus = "NO_MOTHERBOARD";
                dev.bios.osRunning = false;
                return "NO_MOTHERBOARD";
            }
            if (dev.internalCables == null || !dev.internalCables.contains("atx24")) {
                dev.bios.postStatus = "POWER_OFF";
                dev.bios.osRunning = false;
                return "POWER_OFF";
            }
        }
        HardwareComponent cpu = dev.components.get("cpu");
        if (cpu == null || cpu.health <= 0) {
            dev.bios.postStatus = "NO_CPU";
            dev.bios.osRunning = false;
            return "NO_CPU";
        }
        boolean hasHealthyRam = dev.components.values().stream()
                .anyMatch(c -> c != null && c.slot != null && c.slot.startsWith("ram") && c.health > 0);
        if (!hasHealthyRam) {
            dev.bios.postStatus = "NO_RAM";
            dev.bios.osRunning = false;
            return "NO_RAM";
        }
        if (!hasUsableBootDisk(dev)) {
            dev.bios.postStatus = "NO_DISK";
            dev.bios.osRunning = false;
            return "NO_DISK";
        }

        // 2. Check CMOS battery
        HardwareComponent cmos = dev.components.get("cmosBattery");
        if (cmos != null && cmos.health <= 0) {
            dev.bios.cmosBatteryOk = false;
            dev.bios.systemDate = "1998-01-01 00:00:00";
            dev.bios.postStatus = "CMOS_ERROR";
            // Allows booting with warning unless no boot device
        } else {
            dev.bios.cmosBatteryOk = true;
            if (dev.bios.systemDate.startsWith("1998-")) {
                dev.bios.systemDate = "2026-12-18 15:00:00";
            }
        }

        // 3. Evaluate bootOrder
        for (String target : dev.bios.bootOrder) {
            if ("usb".equals(target) && dev.bios.usbInserted != null && !dev.bios.usbInserted.isBlank()) {
                dev.bios.postStatus = "INSTALLER_READY";
                dev.bios.osRunning = false;
                return "INSTALLER_READY";
            }
            if ("disk".equals(target) && dev.bios.osInstalled) {
                if (!"CMOS_ERROR".equals(dev.bios.postStatus)) {
                    dev.bios.postStatus = "OK";
                }
                dev.bios.osRunning = true;
                NetworkEngine.appendLog(dev, "syslog",
                        String.format("[%s] systemd[1]: Linux booted in %s mode (POST=%s).",
                                dev.bios.systemDate, dev.osMode, dev.bios.postStatus));
                return dev.bios.postStatus;
            }
        }

        dev.bios.postStatus = "NO_BOOT_DEVICE";
        dev.bios.osRunning = false;
        return "NO_BOOT_DEVICE";
    }

    /**
     * Destructive OS installation from USB ISO (wipeDevice).
     * Wipes users, VFS, services, cron, logs, and resets network L3 config while keeping physical cables & hardware intact.
     */
    public String installOsFromUsb(WorldState state, DeviceState dev, String hostname, String username, String password, boolean isSudoer) {
        if (!dev.powered) {
            return "ERROR: El equipo está apagado.";
        }
        if (dev.bios.usbInserted == null || dev.bios.usbInserted.isBlank()) {
            return "ERROR: No hay memoria USB con ISO conectada.";
        }
        if (!hasUsableBootDisk(dev)) {
            return "ERROR: No hay disco saludable y conectado para instalar el sistema operativo (NO_DISK).";
        }

        String newMode = dev.bios.usbInserted.contains("server") ? "server" : "desktop";
        String cleanHost = (hostname != null && !hostname.isBlank()) ? hostname.trim() : dev.deviceId.toLowerCase();
        String cleanUser = (username != null && !username.isBlank()) ? username.trim() : "sysadmin";
        String cleanPass = (password != null && !password.isBlank()) ? password : "vertice123";

        // Wipe OS state
        dev.osMode = newMode;
        dev.hostname = cleanHost;
        dev.users.clear();
        dev.users.add(new OsUser("root", "hash:" + cleanPass, true, true));
        dev.users.add(new OsUser(cleanUser, "hash:" + cleanPass, false, isSudoer));

        dev.vfsFiles.clear();
        dev.vfsFiles.put("/etc/hostname", cleanHost);
        dev.cronJobs.clear();
        dev.logs.clear();
        dev.logs.put("syslog", new ArrayList<>(List.of(
                String.format("[%s] installer: Fresh %s OS installed on %s (user=%s).",
                        dev.bios.systemDate, newMode, cleanHost, cleanUser))));
        dev.logs.put("auth.log", new ArrayList<>());
        dev.logs.put("firewall.log", new ArrayList<>());

        // Reset services to clean defaults
        dev.services.clear();
        dev.services.put("openssh-server", new ServiceState("openssh-server", 22, "tcp", true, 32));
        dev.services.put("ufw", new ServiceState("ufw", 0, "ANY", true, 16));
        dev.services.put("siem-agent", new ServiceState("siem-agent", 0, "ANY", true, 24));
        if ("server".equals(newMode)) {
            dev.services.put("nginx", new ServiceState("nginx", 80, "tcp", true, 128));
        }

        // Reset L3 network configuration (keep physical cable connectedTo!)
        dev.firewallRules.clear();
        dev.firewallRules.add(new FirewallRule("R-1", "ALLOW", "ANY", 22, "tcp"));
        for (NetInterface iface : dev.interfaces.values()) {
            iface.ip = null;
            iface.gateway = null;
            iface.dnsServer = null;
        }

        dev.diskUsedGb = "server".equals(newMode) ? 8 : 14;
        dev.bios.osInstalled = true;
        dev.bios.usbInserted = null;
        dev.bios.bootOrder = new ArrayList<>(List.of("disk", "usb", "pxe"));
        dev.bios.postStatus = "OK";
        dev.bios.osRunning = true;

        networkEngine.tick(state);
        return "OK";
    }

    private boolean hasUsableBootDisk(DeviceState dev) {
        if (dev.components == null) return false;
        HardwareComponent nvme = dev.components.get("ssd_nvme");
        if (nvme != null && nvme.health > 0) return true;
        HardwareComponent disk1 = dev.components.get("disk");
        if (disk1 != null && disk1.health > 0) {
            if (!dev.requireInternalCables
                    || (dev.internalCables != null && dev.internalCables.contains("sata") && dev.internalCables.contains("pwrDisk"))) {
                return true;
            }
        }
        HardwareComponent disk2 = dev.components.get("disk2");
        if (disk2 != null && disk2.health > 0) {
            if (!dev.requireInternalCables
                    || (dev.internalCables != null && dev.internalCables.contains("sata2") && dev.internalCables.contains("pwrDisk2"))) {
                return true;
            }
        }
        return false;
    }
}
