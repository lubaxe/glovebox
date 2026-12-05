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
  <a href="https://getglovebox.dev/guides/compatibility/">Compatibility guide</a> ·
  <a href="https://getglovebox.dev/kit/">Want a ready-made kit? Register interest</a>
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
  <img src="docs/screenshots/overview.png" alt="The Glovebox overview page: car connected, backed up to the NAS, keep-awake paired, and the latest Sentry and saved events">
</p>

Glovebox replaces the USB stick in your Tesla's glovebox. Your car records to it just like normal — and the moment you pull into your garage, your Sentry Mode events, saved clips, and (optionally) all of your driving footage copy themselves over Wi-Fi to your home NAS (Unraid, Synology, TrueNAS, or any SMB/NFS/rsync server) or cloud storage via rclone. Watch all six cameras in sync from any phone or browser on your network, and optionally encrypt the card with a key only you hold.

<sub>Glovebox is free and open source. If it's useful to you, you can <a href="https://buymeacoffee.com/lubaxe">buy me a coffee</a> ☕</sub>

**Contents:** [Features](#features) · [Supported hardware](#supported-hardware) · [Getting started](#getting-started) · [Using Glovebox](#using-glovebox) · [Encryption](#encryption) · [How it works](#how-it-works) · [Is it safe?](#is-it-safe) · [FAQ](#faq) · [Development](#development)

## Features

- **Set up from your phone.** Flash the card and plug it in. Glovebox opens its own Wi-Fi network with a setup wizard for your home Wi-Fi, your backups, extra drives and your car. No files to edit.
- **Automatic backup when you get home.** Glovebox notices your NAS, copies what's new (Sentry first, then saved clips, newest first) and picks up where it left off if the car drives away mid-copy. SMB, NFS, rsync over SSH, or any of the 70-odd storage services rclone supports.
- **Keeps the car awake until the backup is done.** A sleeping Tesla cuts USB power. Glovebox pairs with your car over Bluetooth and nudges it to stay awake while it backs up, for at most an hour.
- **Doesn't back up your garage.** Footage the car records while parked at home isn't uploaded, so a long backup doesn't leave more to upload next time. (Parked outside? Turn it on in Settings.)
- **Never gets in the car's way.** Glovebox never touches the car's drive while the car is using it. It reads footage from instant copy-on-write snapshots, and presents the drive to the car about 16 seconds after power-on.
- **Keeps your drives until you get home.** The car keeps only its last hour. Glovebox keeps every minute of driving, however long you're parked on Sentry in between, and leaves out the hours of parking lot. On a 64 GB card that's about a commute day (HW4 records ~16 GB an hour); a bigger card keeps more.
- **Clean web app.** A synchronized six-camera player with the speed, gear, steering and Autopilot state the car recorded, Sentry and saved events with thumbnails and locations, your footage grouped into drives, and live status. Works on your phone.
- **Encrypted on the Pi, with your own key.** The drive only opens once Glovebox has seen your car over Bluetooth, and a recovery key that only you hold opens it anywhere. Unlike the car's own encryption, your clips still play in Glovebox and in the car. See [Encryption](#encryption).
- **Or keep Tesla's encryption.** If your car encrypts its clips, Glovebox backs them up as they are, and downloads a whole drive or event in one go for you to watch on dashcam.tesla.com.
- **Music, light shows and Boombox.** Optional extra drives for the car, filled from folders on your NAS and updated whenever you get home, while the dashcam keeps recording.
- **Looks after the car's drive.** Clears out events that are safely on your NAS so the car never runs out of room to save new ones. Nothing that isn't backed up is ever deleted.
- **Updates itself.** The Settings page says when there's a new release and installs it with one button, while the car keeps recording.

### Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/player.png" alt="The player on a night drive, with the recorded speed, gear and FSD state over the front camera"><br><sub><b>Player:</b> six cameras in sync, with the speed, gear and Autopilot state the car recorded.</sub></td>
    <td width="50%"><img src="docs/screenshots/sentry.png" alt="Sentry events grouped by day"><br><sub><b>Sentry:</b> events with thumbnails, reasons and places. Encrypted ones are marked.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/car.png" alt="Step-by-step Bluetooth pairing"><br><sub><b>Car:</b> pair once with a key card, step by step.</sub></td>
    <td><img src="docs/screenshots/encrypted.png" alt="An encrypted drive with a one-click download"><br><sub><b>Encrypted clips:</b> download a whole drive in one go for dashcam.tesla.com.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/setup.png" alt="Guided setup with Wi-Fi, backups, extra drives and the car folded into summaries"><br><sub><b>Guided setup:</b> change just the part you need; the rest stays folded.</sub></td>
    <td align="center"><img src="docs/screenshots/setup-phone.png" width="260" alt="The setup wizard on a phone, choosing the home Wi-Fi network"><br><sub><b>First run:</b> set up from your phone, no files to edit.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/backups.png" alt="Choosing SMB, NFS, rsync over SSH or rclone, and a connection test that says which step failed"><br><sub><b>Backups:</b> SMB, NFS, rsync over SSH or rclone, with a connection test that says which step failed.</sub></td>
    <td align="center"><img src="docs/screenshots/mobile.png" width="260" alt="Glovebox on a phone"><br><sub><b>On your phone</b>, from the garage.</sub></td>
  </tr>
</table>

<sub>Screenshots show real footage from a Model 3; the names, addresses and status are made up.</sub>

## Supported hardware

Glovebox supports two pocket-sized boards that fit cleanly inside a Tesla glovebox and run directly off the car's USB port:

| | **Raspberry Pi Zero 2 W** | **Radxa Cubie A7Z (1 GB)** |
|---|---|---|
| **Best for** | Lowest cost, simplest plug-and-play setup | Fast 5 GHz Wi-Fi 6 backups & HW4 full-drive archiving |
| **Wi-Fi** | 2.4 GHz Wi-Fi 4 (~2.5–3.5 MB/s backups) | Dual-band **Wi-Fi 6** (5–10× faster backups) |
| **Bluetooth** | Bluetooth 4.2 (keep-awake supported) | Bluetooth 5.4 (keep-awake supported) |
| **CPU & RAM** | 4-core Cortex-A53, 512 MB RAM | 8-core Allwinner A733, 1 GB RAM |
| **Encryption** | Software Adiantum (~100+ MB/s) | Hardware **ARMv8.2 AES/SHA** (fast LUKS2 & SMB 3.1.1) |
| **Cable** | Micro-USB data cable (into **USB** port, not PWR) | USB-C data cable (into **USB 2.0 OTG** port) |
| **Setup guide** | [docs/install.md](docs/install.md) | [docs/cubie-a7z.md](docs/cubie-a7z.md) |

### What else you need

| | |
|---|---|
| **A high-endurance microSD card** | 64 GB minimum; **128–256 GB** recommended for HW4 cars (~16 GB/hour of driving). Examples: SanDisk Max/High Endurance or Samsung PRO Endurance. |
| **A data-capable USB cable** | Must carry data, not just power. One cable powers the board and connects the dashcam drive. |
| **Somewhere to back up to** | A NAS or server reachable from your garage (SMB, NFS, or rsync over SSH), or cloud storage via rclone. |
| **A Tesla** | Tested on a 2026 Model 3 (HW4); works with any Tesla that supports standard TeslaCam USB drives. |
| **A Tesla key card** *(optional)* | Needed once if you want Bluetooth keep-awake while backing up. |
| **Cubie A7Z extras** *(if using Cubie A7Z)* | Attach the bundled dual-band FPC antenna (for 5 GHz garage reception) and a small stick-on passive heatsink on the A733 SoC. |

## Getting started

### Option 1: Raspberry Pi Zero 2 W (flash & go)

1. **Flash the card.** Download `glovebox-<version>-image.zip` from the [latest release](https://github.com/lubaxe/glovebox/releases/latest) and write it with [Raspberry Pi Imager](https://www.raspberrypi.com/software/) (Choose OS → **Use custom**). When Imager offers to customise settings, choose **No**.
2. **Plug it in.** Insert the microSD card and plug the Pi's **USB** port (not **PWR**) into your car's glovebox USB port (or a phone charger at your desk for initial setup). The car sees its dashcam drive within ~20 seconds.
3. **Join `Glovebox-XXXX`.** After a couple of minutes, join the **Glovebox-XXXX** Wi-Fi network from your phone. The setup wizard opens automatically (or visit `http://192.168.66.1`).
4. **Follow the wizard:**
   - **Wi-Fi:** pick your home network (2.4 GHz on Pi Zero 2 W) and enter the password.
   - **Backups:** choose SMB, NFS, rsync over SSH, or rclone and press **Test the connection**.
   - **Extra drives** *(optional)*: add Music, LightShow, or Boombox drives synced from folders on your NAS.
   - **Your car** *(optional)*: enter your VIN, press **Send pairing request** on the **Car** page, tap your key card on the console, and confirm on the car's screen.
   - **Finish.** The setup network turns off and Glovebox is ready at `http://glovebox.local:8080`.

### Option 2: Radxa Cubie A7Z (Wi-Fi 6 upgrade)

1. **Flash the image.** Use a pre-built `glovebox-<version>-cubie-a7z.img.xz` image (from the **Build Cubie A7Z image** GitHub Actions workflow) with Raspberry Pi Imager or balenaEtcher — or flash Radxa's official Debian 13 (Trixie) CLI image and run the one-line installer below.
2. **Plug into the USB 2.0 Type-C OTG port** (not the USB 3.1 host port) with the FPC antenna attached.
3. **Follow the same phone wizard** on **Glovebox-XXXX** (or `http://glovebox.local:8080`). Glovebox automatically tunes itself for the Cubie A7Z's 1 GB RAM, 8 cores, hardware AES, and Wi-Fi 6.

See the full Cubie A7Z checklist and tuning guide in [docs/cubie-a7z.md](docs/cubie-a7z.md), and full Pi instructions/troubleshooting in [docs/install.md](docs/install.md).

### Installing on an existing Debian / Raspberry Pi OS system

Already running Raspberry Pi OS Lite or Debian 13 CLI on a compatible USB-OTG board? Install Glovebox without reflashing:

```sh
curl -fsSL https://github.com/lubaxe/glovebox/releases/latest/download/install.sh | sudo bash
```

Run with `GLOVEBOX_CHECK_ONLY=1` first to verify board compatibility without making any changes. Once installed, open `http://<hostname>.local:8080` to run the setup wizard.

## Using Glovebox

### Backups

When your NAS is reachable, Glovebox copies new clips on its own: Sentry events first, then saved clips, newest first, and all driving footage too if you turned that on in setup. Each file is verified before it's marked done, and if the car drives off mid-copy, it carries on next time.

It can back up to:

- **An SMB share**, with a built-in client (SMB 2.1 by default on Pi Zero 2 W; SMB 3.1.1 with parallel uploads on Cubie A7Z).
- **An NFS export**, mounted only while backing up.
- **A folder on any server with rsync over SSH.** Glovebox makes its own key and shows it in setup (and automatically prefers hardware-accelerated AES-GCM on boards with AES instructions).
- **Any rclone remote:** Google Drive, OneDrive, Dropbox, S3, Backblaze B2, SFTP, WebDAV and more. Set up the remote on a computer with `rclone config` and paste its `rclone.conf` in setup. Since a cloud drive answers from anywhere, rclone also needs a *home check address*, such as your router, that only answers at home.

On a Pi Zero 2 W, backups run at about 2.5–3.5 MB/s over 2.4 GHz Wi-Fi (a minute or two per Sentry/saved event). On a **Radxa Cubie A7Z** over 5 GHz Wi-Fi 6, transfers run 5–10× faster, making full-drive HW4 backups practical in a fraction of the time.

While the first backup after you arrive home runs, Glovebox keeps the car awake over Bluetooth so it doesn't cut the power halfway, for at most an hour.

### Watching your footage

Open `http://glovebox.local:8080` from any browser on your home network, including your phone. Sentry and saved events are listed with thumbnails, reasons and places, and your driving footage is grouped into drives.

The player shows a large selected camera with a strip of the others, or all six in a grid, in sync, with seeking, speed, per-camera downloads and fullscreen, and a **Low data** mode that plays every camera at 2 frames a second for the Pi's Wi-Fi. Compatible recordings also show what the car recorded alongside the video: **speed, gear, steering wheel angle, accelerator and brake, turn signals and FSD / Autosteer / cruise state**, plus GPS, heading and acceleration in the details panel. These are values from the recording, not the car's current state. See [the viewer and telemetry notes](docs/viewer.md).

Clips the car encrypted itself are backed up as they are and shown with a lock. Download a whole drive or event in one go and open it at [dashcam.tesla.com](https://dashcam.tesla.com), signed in to your Tesla account.

### Music, light shows and Boombox

Turn on an extra drive by giving it a size in setup and naming a folder on your NAS to copy it from. Whenever the car gets home, after the backup, Glovebox brings each drive up to date in a copy of it. Only if something changed does it swap the copy in: the car sees that one drive unplugged and plugged back in, and keeps recording to the dashcam drive throughout. Light shows (an `.fseq` and an `.mp3` or `.wav` with the same name) end up in the drive's `LightShow` folder and Boombox sounds in its `Boombox` folder, where the car looks for them.

### Settings and updates

- **Guided setup**, on the **Settings** page, walks through the wizard again. What's set up already is folded into a summary; open just the part you want to change.
- **Settings** is split into **Backups**, **Extra drives**, **Security** and **Updates** tabs. **Save and restart** saves everything at once.
- **Updates:** while the web app is open, Glovebox checks for a new release and shows a notice when there is one. Install it from **Settings → Updates** with one button; the car keeps recording.
- **Moved house or changed your Wi-Fi?** Put an empty file named `glovebox-setup` on the card's boot partition and restart the Pi: the setup network comes back.

For setups without a phone, or to prepare many cards, every setting can also go in `glovebox.toml` on the boot partition before first boot; see [Setting up without the wizard](docs/install.md#setting-up-without-the-wizard). All settings and their defaults are in [deploy/glovebox.toml](deploy/glovebox.toml).

## Encryption

You choose who holds the key to your footage:

| | Nothing encrypted | **Glovebox encryption** | Tesla's encryption |
|---|---|---|---|
| Turn on | — | Settings → **Security** in Glovebox | Controls → Safety → Encrypt Dashcam Recordings in the car |
| Card on its own | Readable by anyone | Unreadable | Clips unreadable |
| Who can open it | Anyone | The Pi once it has seen your car, or your recovery key | Your car, and Tesla through your account |
| Watch in Glovebox | Yes | Yes | No: download for dashcam.tesla.com |
| Watch in the car | Yes | Yes | Yes |
| Copy on your NAS | Plain | Plain | Encrypted by Tesla |

### Turning on Glovebox encryption

1. Turn off **Encrypt Dashcam Recordings** in the car (Controls → Safety), so the car records clips Glovebox can play.
2. In Glovebox, open **Settings → Security** and choose **Create a key**. Your browser makes the key; only its public half goes to the Pi. Download the key file and keep it somewhere safe off the Pi, such as a password manager: it's the only way to open the footage if the Pi dies. Or use a key of your own from `age-keygen`.
3. Pair the car on the **Car** page and let a backup finish.
4. Press **Encrypt the drive** and type ERASE. This **erases the card**: the car's drive, snapshots and history, but not your NAS. Glovebox restarts, and the car gets a fresh, empty drive a minute or two later.

From then on, every time the car wakes Glovebox, it checks for your car over Bluetooth before giving the car its drive. That takes about two seconds. The drive then stays open until the car cuts the power. If the car can't be reached, the web app shows the drive as locked, and **Unlock with your key** opens it. The card also holds a README explaining how to open it on a Linux PC with your key.

### What it protects against

The card on its own can't be read. Someone who takes the whole Pi can't browse the footage without your car nearby. But the Pi Zero 2 W has no secure chip, so its own key is stored on the Pi: someone who takes the Pi and knows what they're doing can still decrypt it. The copy on your NAS isn't encrypted. While the drive is open, anyone on your network can watch it in the web app, as without encryption. Details are in [Encrypted on the Pi](docs/how-it-works.md#encrypted-on-the-pi).

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.svg">
  <img src="docs/images/how-it-works-light.svg" alt="Tesla records to Glovebox over USB. Glovebox takes read-only snapshots, backs up new clips over Wi-Fi at home to your NAS, server or configured cloud, and serves snapshots to your local browser. Optional Bluetooth keep-awake lasts at most one hour for the first home backup." width="1000">
</picture>

1. **The car records** to Glovebox exactly as it would to a USB stick.
2. **Glovebox snapshots the drive** every 15 minutes, before each backup, and whenever space runs low, and keeps each new minute of driving from it. Snapshots and kept clips are instant copy-on-write copies that only use space once the car writes over them. Everything Glovebox reads comes from a snapshot, so it never touches files the car might be writing.
3. **At home, it backs up.** When your NAS is reachable, Glovebox copies new clips over SMB, NFS, rsync or rclone, verifying each file before marking it done. If the car drives off, it carries on next time.
4. **The car stays awake** for that first backup after arriving home, at most an hour, so it doesn't cut the power halfway. After that it's free to sleep.

The details, from partitions to power cuts, are in [docs/how-it-works.md](docs/how-it-works.md).

### Lean by design

The Glovebox image is Raspberry Pi OS cut down to what a dashcam drive needs, so it downloads faster, boots faster and leaves more of the card for footage.

- **Less than half the size** of Raspberry Pi OS Lite, to download and on the card, with less than half the packages.
- **The card split for keeping drives:** on a 64 GB card the car gets a 32 GB dashcam drive, and the rest keeps your drives until they're backed up.
- **The car sees its drive about 16 seconds after power-on**, and the Pi is fully booted soon after.
- **About a third of the Pi Zero 2 W's memory** in use.

How: the image is built from Raspberry Pi's own build system, keeping only its base stages and leaving out the desktop, compilers, kernel headers, the Pi 5 kernel, cloud-init, swap, man pages and translations. Glovebox starts before the network, presents the car's drive within about a second, and only then gets on with snapshots and backups. Logs are kept in memory to save writes to the card, with a small copy on the storage partition that survives power cuts.

## Is it safe?

- **For your car:** keeping the car awake needs a Bluetooth key with Tesla's **Driver** role: the car only lets a Driver key close the charge port, which is what keeps it awake (we tested the more limited roles; they can't). Glovebox only ever sends wake, close-the-charge-port and charging-current commands, and the key doesn't open the doors as you walk up the way a phone does. But someone who took the Pi could use the key to unlock and drive the car, so **turn on PIN to Drive** (Controls → Safety), and remove the key under Controls → Locks → Keys if the Pi is ever lost.
- **If the Pi is stolen:** with [Glovebox encryption](#encryption) on, the card can't be read on its own, and the Pi won't open the footage away from your car. Without it, everything on the card is readable.
- **For your footage:** the car's drive is never written to while the car can see it. Glovebox only ever deletes events from the car's drive once they're on your NAS at full size, and only at startup, before the car is connected.
- **For your privacy:** with a NAS, footage goes from the car to your NAS and never leaves your home network. Only if you pick a cloud drive (through rclone) does it go there, and nowhere else. Glovebox itself never contacts any other server; the Pi only sets its clock from a public time server.
- **The setup network** is open, so anyone nearby could join it while it's on. It's only on until Glovebox is set up, before there's any footage, and turns off for good once you finish the wizard (at most 30 minutes after the Pi first joins your Wi-Fi).
- **On your network:** the web app has no login. Anyone on your home network can view clips and change settings, so keep the Pi on a network you trust.

## FAQ

**I don't see the Glovebox-XXXX network.**
Give the Pi two minutes after plugging it in: it waits that long for a Wi-Fi network it already knows. The network only appears until Glovebox is set up. To bring it back later, put an empty file named `glovebox-setup` on the boot partition and restart the Pi.

**Do I have to edit any files?**
No. Everything is set up in the wizard on your phone. `glovebox.toml` on the boot partition is only there for setting up without a phone; see [Setting up without the wizard](docs/install.md#setting-up-without-the-wizard).

**Will it drain my battery?**
Glovebox keeps the car awake only for the first backup after you arrive home, at most an hour, then lets it sleep for at least six hours. Clips the car records while parked are backed up whenever the car is awake anyway, but never keep it awake.

**What happens when the card fills up?**
The car's drive has a fixed size, and the car manages it like any USB drive. Glovebox clears out backed-up events so the car keeps room for new ones. When the space for kept drives runs low, it deletes backed-up drives first, then the oldest ones, and the home page says so if any weren't backed up yet.

**My car encrypts its recordings. Does Glovebox still work?**
Yes. Glovebox backs them up as they are and shows them with a lock; watch them at [dashcam.tesla.com](https://dashcam.tesla.com). Or turn off the car's encryption and let Glovebox encrypt the card instead, with a key that's yours; see [Encryption](#encryption).

**I lost my key file. What now?**
While the drive is unlocked, make a new key under Settings → Security and replace the old one: Glovebox re-seals the drive to it. If the drive is locked and the car can't be reached, the footage on the card can't be recovered without the key; anything already backed up is still on your NAS.

**Can I turn Glovebox encryption off again?**
Not yet from the web app. Reflashing the card gives a fresh, unencrypted Glovebox; your backups on the NAS aren't affected.

**Can I use a different board besides the Pi Zero 2 W?**
Yes — the **Radxa Cubie A7Z** is directly supported with Wi-Fi 6, Bluetooth 5.4, and hardware AES acceleration (see [docs/cubie-a7z.md](docs/cubie-a7z.md)). Other Debian-based boards with a USB-OTG peripheral port and Wi-Fi can also use the one-line [installer](#installing-on-an-existing-debian--raspberry-pi-os-system). Note that Raspberry Pi 4 and 5 draw more current than many car USB ports provide, and Pi 1/2/3B cannot act as a USB drive.

## Development

Glovebox is a single Go service (`cmd/glovebox`) running on a minimal 64-bit Debian Trixie image. [docs/architecture.md](docs/architecture.md) describes the design, and [docs/how-it-works.md](docs/how-it-works.md) the behaviour and the API.

- `go test ./...` runs anywhere; the hardware parts (loop devices, mounts, the USB gadget, NetworkManager, Bluetooth, cryptsetup) sit behind small interfaces with fakes. `internal/crypt` and `internal/provision` also have integration tests that run on a board as root (`go test -c -tags integration`).
- `node --test scripts/web-ui.test.mjs scripts/player.test.mjs` tests the web app: update notifications, offline recovery, request throttling and recorded telemetry selection.
- `go run ./tools/uidemo` serves the web app with generated sample footage, for working on the UI without hardware (needs ffmpeg). `-firstrun` starts it on its setup network, `-extras` adds extra drives.
- `scripts/deploy.ps1 -Target user@host` cross-compiles for `linux/arm64` and installs the service over SSH (pass `-Arm64 v8.2` for Cubie A7Z).

### Building images

- **Raspberry Pi Zero 2 W:** built from Raspberry Pi OS (Debian 13 "trixie", 64-bit) via `pi-gen`. See [pi-gen-sources/Readme.md](pi-gen-sources/Readme.md). Push to `release` (after bumping `VERSION`) or run **Build image** in GitHub Actions, or run `pi-gen-sources/build-image.sh` locally on Debian/Ubuntu/WSL2.
- **Radxa Cubie A7Z:** built from Radxa's official `radxa-a733` Debian 13 CLI release with `GOARM64=v8.2` binaries and Cubie A7Z tuning. Run **Build Cubie A7Z image** in GitHub Actions, or run [radxa-a733-sources/build-image.sh](radxa-a733-sources/build-image.sh) locally on Debian/Ubuntu/WSL2.

## Feedback

Bug reports and ideas are welcome in [Issues](https://github.com/lubaxe/glovebox/issues).

## Credits

Glovebox was inspired by, and started from, [teslausb](https://github.com/marcone/teslausb). Thanks to its authors and contributors. Keep-awake uses Tesla's open-source [vehicle-command](https://github.com/teslamotors/vehicle-command) tools. Their licenses, and those of the libraries Glovebox is built with, are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

Copyright © 2026 lubaxe.

Glovebox is free software, licensed under the [GNU General Public License v3.0](LICENSE): you can use it, change it and share it, and if you distribute it, changed or not, you must do so under the same license, with its source and this copyright notice. For other licensing, for example to build Glovebox into a commercial product without the GPL's terms, [get in touch](https://github.com/lubaxe/glovebox/issues).

Glovebox is not affiliated with or endorsed by Tesla, Inc. "Tesla" and "TeslaCam" are trademarks of Tesla, Inc., used here only to say what Glovebox works with.
