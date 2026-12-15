# Glovebox architecture

Glovebox is a single Go service (`glovebox`) on a minimal 64-bit Debian 13 (Trixie) image. Everything it does, from presenting the car's drive to the setup wizard, runs in that one process.

## Target hardware

- **Raspberry Pi Zero 2 W:** 4× Cortex-A53, 512 MB RAM (~415 MB usable), 2.4 GHz Wi-Fi, one USB OTG port — minimal image built by `pi-gen-sources`
- **Radxa Cubie A7Z (1 GB):** 8× Allwinner A733 (ARMv8.2 hardware AES/SHA), 1 GB RAM, dual-band Wi-Fi 6, Bluetooth 5.4, USB 2.0 Type-C OTG — image built by `radxa-a733-sources`
- A high-endurance microSD card holds the OS, the backing files, snapshots, and the clip store

Budget: the service stays under ~50 MB RSS in normal operation (soft memory limit scales with board RAM).

## How footage gets from the car to the NAS

```
car ──USB──▶ gadget (configfs mass storage)
                 │ exposes
                 ▼
     /backingfiles/cam_disk.bin   (exFAT image, the car's "USB stick", lives on XFS)
                 │ cp --reflink (instant copy-on-write)
                 ▼
     /backingfiles/snapshots/snap-NNNNNN/snap.bin
                 │ loop device, fsck -p on the COPY, mount read-only
                 ▼
     clip index (SavedClips / SentryClips / RecentClips / TrackMode)
                 │ when the target is reachable (car is home)
                 ▼
     NAS or cloud (SMB / NFS / rsync / rclone)
```

Rules that make this safe:

1. **The Pi never mounts or writes `cam_disk.bin` while the car is connected.** The car caches the filesystem and assumes it owns the disk; a second writer corrupts it.
2. **All reading happens on snapshots.** A snapshot is crash-consistent (like pulling the power at that instant), so it gets `fsck -p` before mounting. The live image is never repaired while attached.
3. **Clips being written at snapshot time may be truncated** in that snapshot; the next snapshot has them complete. Archiving records sizes and uploads a file again once it has grown.
4. **The clip store is the history.** The car keeps one hour of RecentClips. After each snapshot every new minute of driving is cloned out of the snapshot image on its own (a reflink of its byte range: the car writes each clip contiguously) into `/backingfiles/clips/`, minutes recorded parked are left out, and all but the newest snapshot are released. Free space is managed by deleting kept clips, archived ones first, never by touching the live image.
5. **Archiving is idempotent and resumable.** Each archived file is recorded (path and size, per target) so a power cut mid-upload just continues next time.
6. **Extra drives (music, light show, Boombox) are only changed in a copy.** A sync updates a reflink clone of the image and swaps it in, ejecting just that drive, only when something changed.

## Packages

```
cmd/glovebox/        main: config, logging, starts the modules, HTTP server, shutdown
internal/config/     TOML config (/etc/glovebox/glovebox.toml), validation, defaults
internal/provision/  first boot: the backingfiles partition, the boot partition's glovebox.toml
internal/crypt/      the encrypted backingfiles volume (LUKS2): unlock after the car check, recovery key, encrypting
internal/wifi/       Wi-Fi through NetworkManager: join, scan, the setup network (ap0)
internal/setup/      the setup page and wizard: read and save settings, connection test, SSH key, rclone.conf
internal/sysinfo/    uptime, memory, disk, temperature, Wi-Fi (from /proc and /sys)
internal/storage/    disk images (create, fsck, trim), reflink clones, free space
internal/loopdev/    loop devices for disk images
internal/gadget/     USB mass storage gadget via configfs: drives, eject and load
internal/drive/      the car's drives: cam disk, extra drives and their sync, snapshot schedule, cleanup
internal/snapshot/   reflink snapshots, mount/unmount, retention
internal/clips/      index of clips and events across snapshots
internal/store/      the clip store: drives cloned out of snapshots, kept until archived
internal/exfat/      where files lie in an exFAT image, read without mounting it
internal/archive/    reachability, upload queue and state, targets (SMB/NFS/rsync/rclone), mirroring folders
internal/keepawake/  keep the car awake over Bluetooth while archiving (tesla-control)
internal/mp4fix/     serve Tesla's MP4s so Chromium can play them (reusable Layout LRU + keyframes)
internal/telemetry/  Tesla H.264 SEI recorded vehicle telemetry extraction
internal/update/     self-updater: GitHub release check, SHA256 verification, -prepare-update
internal/logfile/    a log on backingfiles that survives power cuts
internal/system/     running commands and background processes, with fakes for tests
internal/bootfs/     serialized writable scopes for the normally read-only boot mount
internal/packages/   the Debian packages Glovebox needs, installed when an update or a start finds them missing
internal/web/        JSON API + embedded web UI (setup.js holds the setup page and wizard)
```

Everything that touches the system (`mount`, `losetup`, configfs, `fsck`, `nmcli`, `rsync`, `rclone`) goes through small interfaces so the logic can be unit-tested on any machine; only the thin adapters need a real Pi.

## Done and next

Done: the drive and snapshots, the clip store and Storage split slider, the 6-camera cinema viewer with SEI telemetry HUD, archiving to SMB/NFS/rsync/rclone, BLE keep-awake (with command settle and retry), minimal Pi Zero 2 W and Radxa Cubie A7Z images, extra drives, the first-run phone wizard, drive encryption (Adiantum on Pi; hardware ARMv8.2 AES on Cubie A7Z), and hardware watchdog support.

Boot protection keeps the standard boot filesystem read-only between checked maintenance scopes. Recovery exports use durable replacement and encryption checks recovery-output access before erasing the old filesystem. These reduce write exposure; they do not establish the cause of the October 2026 corruption incident or guarantee whole-card power-loss safety.

### Updates that skip versions

The web update installs the latest release, whichever version the Pi runs, so a release can't rely on having been preceded by the one before it. Each release therefore describes the whole state it needs and brings the Pi to it, rather than applying the steps since the previous version:

- **System packages:** `packages.Required` is the full list. The updater runs the new binary with `-prepare-update` before replacing anything, and it installs whatever is missing while the old version keeps running; if that fails, nothing changes. Updaters older than 0.9 don't do that, so every start checks again in the background, retries every 15 minutes while it can't (offline, say), warns in the web UI meanwhile, and restarts Glovebox once it has installed something. A start also finishes a `dpkg` run the power cut short. Neither path installs anything that would remove a package or touch the read-only boot partition (kernel, firmware, initramfs): that's an OS update, done by hand.
- **Boot protection:** every start protects the boot mount and checks that the maintenance helper and the fstab entry are in place.

Old updaters only know what they shipped with, so these stay as they are: the release assets `glovebox-linux-<arch>`, `tesla-control-linux-<arch>`, `glovebox.service` and `SHA256SUMS`; `glovebox -version` printing exactly the release tag; the install path `/usr/local/bin/glovebox`; and the new version being started by `systemctl restart glovebox.service`. A new step that needs to run before the switch belongs in `-prepare-update` (and must be safe to repeat at startup); a release with a step that can't be done that way would need a two-step path through an intermediate release.

Next: notifications when a backup finishes, a read-only root filesystem, and qualification under controlled power cuts on disposable storage.

## Development

- Cross-compile on any machine: `GOOS=linux GOARCH=arm64 go build ./cmd/glovebox`
- `scripts/deploy.ps1` builds, copies the binary to a Pi over SSH and restarts the service. It doesn't install packages; a Pi set up from an older image may lack ones newer versions need (see `pi-gen-sources/00-glovebox/00-packages-nr`).
- A PC can stand in for the car: plug the Pi's **USB** port into it and the cam disk shows up as a USB drive labelled `CAM`. With `serial_console = true` the same cable also gives a serial console (a COM port on Windows). The gadget needs the USB controller to itself, so don't load `g_serial` from `cmdline.txt`.
- Restarting the service leaves the drive connected; it only checks the live image with fsck at boot, before the car can see it.
- `go run ./tools/uidemo -firstrun -extras` serves the web UI on sample footage, as a Pi on its setup network with extra drives.
