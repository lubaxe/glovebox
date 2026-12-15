<p align="center">
  <img src="docs/logo.svg" width="84" alt="">
</p>

<h1 align="center">Glovebox</h1>

<p align="center">
  <b>Automatic TeslaCam &amp; Sentry Mode backups to your own NAS — from a tiny board in your glovebox.</b><br>
  No cloud required. No subscription. Your footage stays on your home network unless you choose a cloud drive.
</p>

<p align="center">
  <a href="https://getglovebox.dev/">Website</a> ·
  <a href="https://getglovebox.dev/guides/quick-start/">Setup guide</a> ·
  <a href="https://getglovebox.dev/guides/compatibility/">Compatibility</a> ·
  <a href="https://getglovebox.dev/kit/">Ready-made kit</a>
</p>

<p align="center">
  <a href="https://github.com/lubaxe/glovebox/actions/workflows/go.yml"><img src="https://github.com/lubaxe/glovebox/actions/workflows/go.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="GPL-3.0 license"></a>
  <img src="https://img.shields.io/badge/Raspberry%20Pi-Zero%202%20W-c51a4a" alt="Raspberry Pi Zero 2 W">
  <img src="https://img.shields.io/badge/Radxa-Cubie%20A7Z-00b894" alt="Radxa Cubie A7Z">
  <img src="https://img.shields.io/badge/Go-1.27-00add8" alt="Go 1.27">
  <a href="https://buymeacoffee.com/lubaxe"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-ffdd00?logo=buymeacoffee&logoColor=000" alt="Buy me a coffee"></a>
</p>

<p align="center">
  <img src="docs/screenshots/overview.png" alt="Glovebox overview: car connected, backed up to NAS, keep-awake paired, and latest Sentry and saved events">
</p>

Glovebox replaces the USB stick in your Tesla's glovebox. Your car records to it as usual — and when you pull into your garage, Sentry Mode events, saved clips, and (optionally) all of your driving footage copy themselves over Wi-Fi to your NAS (Unraid, Synology, TrueNAS, or any SMB/NFS/rsync server) or cloud storage via rclone. Watch all six cameras in sync with recorded telemetry from any browser on your network, and optionally encrypt the card with a key only you hold.

<sub>Glovebox is free and open source. If it's useful to you, you can <a href="https://buymeacoffee.com/lubaxe">buy me a coffee</a> ☕</sub>

**Contents:** [Highlights](#highlights) · [Hardware](#hardware) · [Quick start](#quick-start) · [Encryption](#encryption) · [How it works](#how-it-works) · [Safety & FAQ](#safety--faq) · [Docs & Development](#docs--development)

## Highlights

- **Phone setup, zero config files.** Flash the card, plug it in, join `Glovebox-XXXX`, and finish the wizard on your phone.
- **Automatic resumable backups.** Copies Sentry first, then Saved clips, then (optionally) all driving footage over **SMB, NFS, rsync over SSH, or rclone**. Picks up right where it left off if you drive away mid-copy.
- **Bluetooth keep-awake.** Pairs with your car over BLE and holds it awake for up to an hour after you arrive home so backups finish before USB power cuts out. Skips garage-parked footage by default.
- **Hours of drive history.** Tesla only keeps the last 1 hour of driving. Glovebox keeps every moving minute in a dedicated Drive History Buffer (adjustable in **Settings → Storage**) and skips hours of parked Sentry footage.
- **6-camera cinema viewer + telemetry HUD.** Synchronized playback across all six cameras with recorded speed, gear, steering angle, pedals, turn signals, and FSD/Autosteer state. Includes a **Low data** (2 fps keyframe) mode for weak Wi-Fi.
- **Safe by design.** Never writes to the live car drive while attached; reads only from instant copy-on-write XFS snapshots. Cleans up backed-up events at boot only when free space drops below 25% — unbacked-up footage is never deleted.
- **Encryption, your way.** Encrypt the card on-device with LUKS2 + your own `age` recovery key (unlocked only when near your car), or keep Tesla's built-in encryption and download drives for [dashcam.tesla.com](https://dashcam.tesla.com).
- **Extra drives & one-click updates.** Optional **Music**, **LightShow**, and **Boombox** drives synced from your NAS, plus in-app updates under **Settings → Updates** while the car keeps recording.

<details>
<summary><b>More screenshots</b> (player, Sentry, pairing, mobile setup, backups)</summary>
<br>
<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/player.png" alt="Player with recorded speed, gear and FSD overlay"><br><sub><b>Player:</b> six cameras in sync with recorded vehicle telemetry.</sub></td>
    <td width="50%"><img src="docs/screenshots/sentry.png" alt="Sentry events grouped by day"><br><sub><b>Sentry:</b> events with thumbnails, reasons, and locations.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/car.png" alt="Step-by-step Bluetooth pairing"><br><sub><b>Car:</b> pair once with a key card for BLE keep-awake.</sub></td>
    <td><img src="docs/screenshots/encrypted.png" alt="Encrypted drive with one-click download"><br><sub><b>Tesla encryption:</b> download whole drives for dashcam.tesla.com.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/setup.png" alt="Guided setup summaries"><br><sub><b>Guided setup:</b> change just the part you need.</sub></td>
    <td align="center"><img src="docs/screenshots/setup-phone.png" width="260" alt="Setup wizard on a phone"><br><sub><b>First run:</b> set up from your phone, no files to edit.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/backups.png" alt="Backup target configuration and connection test"><br><sub><b>Backups:</b> SMB, NFS, rsync over SSH, or rclone with built-in test.</sub></td>
    <td align="center"><img src="docs/screenshots/mobile.png" width="260" alt="Glovebox on a phone"><br><sub><b>Mobile-friendly</b> web app from the garage.</sub></td>
  </tr>
</table>
<sub>Screenshots show real Model 3 footage; names, addresses, and status are fictional.</sub>
</details>

## Hardware

Two pocket-sized boards are directly supported and run off the car's glovebox USB port:

| | **Raspberry Pi Zero 2 W** | **Radxa Cubie A7Z (1 GB)** |
|---|---|---|
| **Best for** | Lowest cost, simplest setup | Faster 5 GHz Wi-Fi 6 backups & HW4 full-drive archiving |
| **Wi-Fi** | 2.4 GHz Wi-Fi 4 (~2.5–3.5 MB/s) | Dual-band **Wi-Fi 6** (~4–8 MB/s in a garage) |
| **Bluetooth** | Bluetooth 4.2 (keep-awake) | Bluetooth 5.4 (keep-awake) |
| **CPU & RAM** | 4-core Cortex-A53, 512 MB | 8-core Allwinner A733, 1 GB |
| **Encryption** | Software Adiantum (~100+ MB/s) | Hardware **ARMv8.2 AES/SHA** (`xts-aes-ce`) |
| **USB port** | Micro-USB **USB** port (not PWR) | **USB 2.0 Type-C OTG** port (not USB 3.1) |
| **Guide** | [docs/install.md](docs/install.md) | [docs/cubie-a7z.md](docs/cubie-a7z.md) |

**You also need:**
- A **high-endurance microSD card** (64 GB minimum; **128–256 GB** recommended for HW4 at ~15–16 GB/hr of driving — e.g. SanDisk Max Endurance or Samsung PRO Endurance).
- A **data-capable USB cable** (charge-only cables won't work).
- A **NAS / server** on your home network (SMB, NFS, or rsync over SSH) or a cloud drive via **rclone**.
- A **Tesla key card** *(optional)* for one-time Bluetooth keep-awake pairing.
- **Cubie A7Z only:** attach the bundled dual-band FPC antenna and a small stick-on heatsink in a vented/open enclosure.

## Quick start

1. **Flash the card.**
   - **Pi Zero 2 W:** download `glovebox-<version>-image.zip` from [Latest Release](https://github.com/lubaxe/glovebox/releases/latest) and flash with [Raspberry Pi Imager](https://www.raspberrypi.com/software/) (**Use custom**; choose **No** to OS customisation).
   - **Radxa Cubie A7Z:** download `glovebox-cubie-a7z-*.img.xz` from [Releases](https://github.com/lubaxe/glovebox/releases) and flash with Raspberry Pi Imager or balenaEtcher.
   - **Existing Raspberry Pi OS / Debian 13 board:** run:
     ```sh
     curl -fsSL https://github.com/lubaxe/glovebox/releases/latest/download/install.sh | sudo bash
     ```
     *(Use `GLOVEBOX_CHECK_ONLY=1` first to check compatibility without making changes.)*
2. **Plug it in.** Connect the board's OTG/USB data port to your Tesla's glovebox USB port (or a phone charger at your desk for initial setup). The car sees its dashcam drive in ~16–20 seconds.
3. **Join `Glovebox-XXXX`.** After ~2 minutes, join the **Glovebox-XXXX** Wi-Fi network from your phone. The setup wizard opens automatically (or visit `http://192.168.66.1`).
4. **Finish the wizard.** Pick your home Wi-Fi, configure and test your backup target, optionally add extra drives or pair your car over Bluetooth, and tap **Finish**. Glovebox is then at `http://glovebox.local:8080`.

For headless setup via `glovebox.toml`, troubleshooting, or uninstalling, see [docs/install.md](docs/install.md) and [docs/cubie-a7z.md](docs/cubie-a7z.md).

## Encryption

| | Unencrypted | **Glovebox encryption (LUKS2)** | Tesla's encryption |
|---|---|---|---|
| **Turn on** | — | **Settings → Security** in Glovebox | Controls → Safety → Encrypt Dashcam Recordings |
| **Card alone** | Readable | Unreadable | Clips unreadable |
| **Who unlocks** | Anyone | The board near your car, or your `age` recovery key | Your car, or Tesla via your account |
| **Watch in Glovebox / car** | Yes / Yes | Yes / Yes | Download zip for dashcam.tesla.com / Yes |
| **NAS copy** | Plain | Plain | Encrypted by Tesla |

To enable Glovebox encryption: turn off Tesla's encryption in the car, create/download your `age` recovery key in **Settings → Security**, pair your car on the **Car** page, and click **Encrypt the drive** (erases the card, not your NAS). From then on, the board checks for your car over Bluetooth (~2s) before unlocking. See [docs/how-it-works.md](docs/how-it-works.md#encrypted-on-the-pi) for details and threat model.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works-light.svg" alt="Tesla records to Glovebox over USB. Glovebox takes read-only snapshots, backs up new clips over Wi-Fi at home, and serves clips locally." width="1000">
</picture>

1. **Car records over USB** to an exFAT disk image (`/backingfiles/cam_disk.bin`) on an XFS partition.
2. **Instant snapshots & clip store.** Every 15 minutes (and before backups), Glovebox takes a copy-on-write snapshot, runs `fsck` on the *copy*, clones new moving minutes into `/backingfiles/clips/`, and skips parked minutes. The live drive is never mounted while attached to the car.
3. **Home backup.** Once your NAS is reachable, Glovebox uploads new footage (verifying each file via `.partial` + atomic rename) and holds the car awake over BLE for up to 1 hour on the first home run.

## Safety & FAQ

- **Turn on PIN to Drive.** BLE keep-awake requires a Tesla **Driver** key (the only role allowed to close the charge port to reset the sleep timer). Glovebox never unlocks or drives the car, but anyone who steals the board could misuse the key — enable **PIN to Drive** (Controls → Safety) and remove the key in the car if the board is ever lost.
- **No login on the web UI.** Keep Glovebox on a trusted home network. Footage never leaves your LAN unless you configure an rclone cloud remote.
- **How long do clips stay on the device?** There is no time expiry — backed-up clips stay until the card needs space. The Drive History Buffer deletes oldest backed-up minutes first when free space drops below `min_free`; at boot, archived Sentry/Saved events are pruned oldest-first only when the car's USB drive drops below 25% free. Unbacked-up events are never deleted.
- **Will it drain my battery?** Keep-awake runs only for the first backup after arriving home, capped at 1 hour with a 6-hour cooldown.
- **Changed Wi-Fi or moved house?** Drop an empty file named `glovebox-setup` onto the boot partition and reboot to bring back `Glovebox-XXXX`.
- **Lost your `age` recovery key?** While unlocked, generate a new key in **Settings → Security** to re-seal the volume.

## Docs & Development

| Doc | What's in it |
|---|---|
| [docs/install.md](docs/install.md) | Pi Zero 2 W install, headless `glovebox.toml`, updates, troubleshooting |
| [docs/cubie-a7z.md](docs/cubie-a7z.md) | Radxa Cubie A7Z hardware checklist, image, and tuning |
| [docs/viewer.md](docs/viewer.md) | Cinema viewer controls, Low data mode, and Tesla SEI telemetry |
| [docs/how-it-works.md](docs/how-it-works.md) | Snapshots, clip store, archiving, encryption, BLE keep-awake, HTTP API |
| [docs/architecture.md](docs/architecture.md) | Package layout, safety invariants, version-skipping updates |
| [docs/power-loss.md](docs/power-loss.md) | Read-only `/boot/firmware` protection and OS maintenance windows |
| [deploy/glovebox.toml](deploy/glovebox.toml) | Full configuration reference with defaults |

**Quick dev commands:**
- `go test ./...` — full Go unit test suite (hardware adapters sit behind interfaces with fakes).
- `node --test scripts/web-ui.test.mjs scripts/player.test.mjs scripts/boot-maintenance.test.mjs` — web UI, telemetry, and boot-maintenance tests.
- `go run ./tools/uidemo -firstrun -extras` — run the web UI locally on generated footage (requires `ffmpeg`).
- `.\scripts\deploy.ps1 -Target user@host` — cross-compile for `linux/arm64` and deploy over SSH (pass `-Arm64 v8.2` for Cubie A7Z).
- **Images:** [pi-gen-sources/Readme.md](pi-gen-sources/Readme.md) (Pi Zero 2 W) and [radxa-a733-sources/build-image.sh](radxa-a733-sources/build-image.sh) (Cubie A7Z).

## Credits & License

Inspired by [teslausb](https://github.com/marcone/teslausb). BLE keep-awake uses Tesla's [vehicle-command](https://github.com/teslamotors/vehicle-command). Third-party licenses are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Copyright © 2026 lubaxe · Licensed under [GPL-3.0](LICENSE) · Not affiliated with or endorsed by Tesla, Inc.
