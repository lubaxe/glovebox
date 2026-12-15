# Running Glovebox on the Radxa Cubie A7Z (1 GB)

The **Radxa Cubie A7Z** (Allwinner A733, 8 cores, 1 GB RAM, Wi-Fi 6, Bluetooth 5.4, ARMv8.2 hardware AES/SHA) is a drop-in Pi Zero form-factor upgrade over the Pi Zero 2 W with 2–3× faster 5 GHz Wi-Fi 6 backups (~4–8 MB/s in a garage) and hardware-accelerated LUKS2 / SMB 3.x encryption.

## Hardware checklist

- **Radxa Cubie A7Z (1 GB RAM)**
- **Bundled dual-band FPC antenna** attached to the onboard u.FL connector (critical for 5 GHz Wi-Fi in a garage)
- **Passive stick-on heatsink + vented/open enclosure** on the A733 SoC (avoid sealed solid plastic cases, which heat-soak the SoC and Wi-Fi chip during long uploads)
- **High-endurance microSD card** (128 GB or 256 GB, e.g. SanDisk Max Endurance or Samsung PRO Endurance)
- **Data-capable USB-C cable** plugged into the Cubie A7Z's **USB 2.0 Type-C OTG** port (not the USB 3.1 host port)

## 1. Flash an image

**Option A — Pre-built Glovebox Cubie A7Z image (recommended):**

Download the latest `glovebox-cubie-a7z-*.img.xz` from [GitHub Releases](https://github.com/lubaxe/glovebox/releases) (built by `.github/workflows/build-cubie-a7z-image.yml` from Radxa's official `radxa-a733` Debian 13 CLI release). It ships with:
- Glovebox (`GOARM64=v8.2`) and `tesla-control` (patched for AIC8800D80 BLE scanning)
- Compiled ARMv8.2 hardware AES kernel modules (`aes-ce-blk`, `xts-aes-ce`) for near-zero-CPU LUKS2 encryption
- `bluetoothd` disabled (prevents Linux 6.6.98 HCI deadlock with `tesla-control`)
- Hardware watchdog armed (`RuntimeWatchdogSec=30s`), volatile `journald`, zram swap, Wi-Fi powersave off, and an unexpanded rootfs so Glovebox creates a dedicated XFS `/backingfiles` partition on first boot

Flash it with Raspberry Pi Imager (Use custom) or balenaEtcher, then skip straight to step 2.

**Option B — Manual install on Radxa Debian 13 (Trixie) CLI:**

1. Flash **Radxa Debian 13 (Trixie) CLI** (`radxa-a733_trixie_cli_*.output_512.img.xz` from `radxa-build/radxa-a733`) onto the microSD card with Raspberry Pi Imager or balenaEtcher.
2. Connect the board to your Wi-Fi / network and SSH in (`radxa@<ip>`).
3. Copy your Windows SSH public key (`~/.ssh/id_ed25519.pub`) into `~/.ssh/authorized_keys` on the Cubie A7Z so `scripts/deploy.ps1` works passwordlessly:
   ```sh
   mkdir -p ~/.ssh && chmod 700 ~/.ssh
   echo "<contents of ~/.ssh/id_ed25519.pub>" >> ~/.ssh/authorized_keys
   chmod 600 ~/.ssh/authorized_keys
   ```

## 2. Enable USB-C OTG peripheral mode

Verify that a USB device controller is exposed:

```sh
ls /sys/class/udc/
```

If that directory is empty, enable the USB OTG / peripheral device-tree overlay using `rsetup` (Radxa Debian) or `/boot/armbianEnv.txt` (Armbian), then reboot and re-check `ls /sys/class/udc/`.

## 3. Install Glovebox

First check board compatibility without changing anything:

```sh
curl -fsSL https://github.com/lubaxe/glovebox/releases/latest/download/install.sh | sudo GLOVEBOX_CHECK_ONLY=1 bash
```

Once every check passes, run the installer:

```sh
curl -fsSL https://github.com/lubaxe/glovebox/releases/latest/download/install.sh | sudo bash
```

The installer installs required packages (`xfsprogs`, `cryptsetup-bin`, `exfatprogs`, `rsync`, `rclone`, `nfs-common`, etc.), disables NetworkManager Wi-Fi power saving, moves `journald` logs to RAM to reduce SD wear, creates `/backingfiles` (XFS with reflinks), and enables `glovebox.service`.

## 4. Push your local optimized build over SSH

From this repository on Windows (passing `-Arm64 v8.2` to enable ARMv8.1/8.2 LSE atomics for the A733):

```powershell
.\scripts\deploy.ps1 -Target radxa@<cubie-ip> -Arm64 v8.2
```

Glovebox automatically detects the Cubie A7Z's 1 GB RAM (setting Go's soft memory limit to `256 MiB`), 8 CPU cores (4 concurrent telemetry workers), ARMv8.2 hardware AES (using `aes-xts-plain64` for new LUKS2 volumes and preferring `aes128-gcm` for rsync/SSH), multi-zone CPU thermal sensor, and Wi-Fi interface.

## 5. Recommended `/etc/glovebox/glovebox.toml` tuning for Cubie A7Z

After completing the web setup wizard at `http://<cubie-ip>:8080`, you can tune `/etc/glovebox/glovebox.toml` to take full advantage of Wi-Fi 6 and hardware AES/SHA:

```toml
[drive]
# Declare up to 500 mA on the USB 2.0 OTG port (default is 200 mA for Pi Zero).
max_power_ma = 500
# On a 128 GB card, 32G leaves ~81 GiB (~5+ extra hours of HW4 driving) for kept drives.
cam_size = "32G"

[archive.smb]
# Empty negotiates SMB 3.1.1 — fast on Cubie A7Z thanks to hardware AES/SHA.
version = ""
# 2 parallel streams keep throughput high on AIC8800D80 without bufferbloat or excess heat.
parallel = 2
```

Restart the service after editing:

```sh
sudo systemctl restart glovebox
```

## 6. Optional OS-level tuning for the Cubie A7Z

These tweaks improve Wi-Fi 6 throughput, SD card longevity, and power-cut resilience in a glovebox:

1. **Dedicated `/backingfiles` partition (recommended over loop file)**: `install.sh` creates `/var/lib/glovebox/backingfiles.xfs` as a loop file on `/`, which causes double journaling (XFS on ext4) and double page-cache usage in 1 GB RAM. If you partition the SD card manually (e.g. 12 GB `/` + the rest as an XFS partition with `mkfs.xfs -m reflink=1 -L backingfiles` mounted at `/backingfiles` with `noatime,nofail` before running `install.sh`), `install.sh` will use it directly.
2. **Swap via zram & reduce SD writes**: Disable any disk swapfile, use `zram` (256–512 MB `zstd`), mount `/` with `noatime`, and disable background apt timers so Debian doesn't write to the SD card right before the car cuts power:
   ```sh
   sudo systemctl disable --now apt-daily.timer apt-daily-upgrade.timer
   ```
3. **TCP BBR + larger socket buffers for Wi-Fi 6**:
   ```sh
   sudo tee /etc/sysctl.d/99-glovebox.conf <<'EOF'
   net.core.default_qdisc = fq
   net.ipv4.tcp_congestion_control = bbr
   net.core.rmem_max = 8388608
   net.core.wmem_max = 8388608
   EOF
   sudo sysctl --system
   ```
4. **CPU governor & USB 500 mA power budget**: Keep the CPU governor on `schedutil` (not `performance`) so the A733 stays cool and within the car's USB 2.0 500 mA limit. If you ever see brownouts during heavy uploads, slightly capping `scaling_max_freq` on the Cortex-A76 cluster (e.g. 1.4–1.6 GHz) reduces peak current draw with minimal impact on Glovebox.
