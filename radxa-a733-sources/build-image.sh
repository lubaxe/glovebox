#!/bin/bash -eu
#
# Build a flashable Glovebox image for the Radxa Cubie A7Z (Allwinner A733)
# from this checkout. Starts from Radxa's official Debian Trixie CLI image
# (radxa-build/radxa-a733), upgrades all packages from Debian + Radxa APT
# repos inside an arm64 chroot, bakes in Glovebox (built with GOARM64=v8.2)
# and tesla-control, applies Cubie A7Z tuning, and leaves the rest of the SD
# card unallocated so Glovebox creates a dedicated XFS /backingfiles partition
# on first boot.
#
# Runs on a Debian/Ubuntu host with Go, qemu-user-static, parted, gdisk,
# e2fsprogs, xz-utils and curl/gh installed.
#
# Environment:
#   WORKDIR           working directory (default ~/glovebox-cubie-build)
#   RADXA_RELEASE     radxa-build/radxa-a733 release tag, or "latest" (default)
#   GLOVEBOX_VERSION  version reported by glovebox (default: git describe)
#   VEHICLE_COMMAND   teslamotors/vehicle-command commit for tesla-control

SRC=$(dirname "$(readlink -f "$0")")
REPO_ROOT=$(readlink -f "$SRC/..")
WORKDIR=${WORKDIR:-$HOME/glovebox-cubie-build}
RADXA_RELEASE=${RADXA_RELEASE:-latest}
VEHICLE_COMMAND=${VEHICLE_COMMAND:-a4b43c1eff0e}
VERSION=${GLOVEBOX_VERSION:-$(git -C "$REPO_ROOT" -c safe.directory='*' describe --always --dirty 2> /dev/null || echo dev)}

case "$(readlink -f "$WORKDIR")" in
  /mnt/*)
    echo "WORKDIR ($WORKDIR) must be on a Linux filesystem, not a Windows drive" >&2
    exit 1
    ;;
esac

mkdir -p "$WORKDIR/deploy"

# ---- 1. Cross-compile glovebox & tesla-control for ARMv8.2 ------------------

echo "Building glovebox $VERSION for linux/arm64 (GOARM64=v8.2)"
(
  cd "$REPO_ROOT"
  GOOS=linux GOARCH=arm64 GOARM64=v8.2 CGO_ENABLED=0 \
    go build -trimpath -ldflags "-s -w -X main.version=$VERSION" \
    -o "$WORKDIR/glovebox" ./cmd/glovebox
)

echo "Building tesla-control at $VEHICLE_COMMAND for linux/arm64 (GOARM64=v8.2)"
if [ ! -d "$WORKDIR/vehicle-command" ]; then
  git clone -q https://github.com/teslamotors/vehicle-command.git "$WORKDIR/vehicle-command"
fi
git -C "$WORKDIR/vehicle-command" fetch -q origin
git -C "$WORKDIR/vehicle-command" checkout -q "$VEHICLE_COMMAND"
# AIC8800D80's legacy LE Set Scan Parameters rejects ScanningFilterPolicy=2
# (0x12 Invalid HCI Command Parameters), leaving the radio in passive scan mode
# where it never requests the Tesla's SCAN_RSP beacon name. Use 0 (accept all).
sed -i -E 's/ScanningFilterPolicy:[[:space:]]*2,/ScanningFilterPolicy: 0,/' \
  "$WORKDIR/vehicle-command/pkg/connector/ble/device_linux.go"
(
  cd "$WORKDIR/vehicle-command"
  GOOS=linux GOARCH=arm64 GOARM64=v8.2 CGO_ENABLED=0 \
    go build -trimpath -ldflags "-s -w" \
    -o "$WORKDIR/tesla-control" ./cmd/tesla-control
)

# ---- 2. Download Radxa's official radxa-a733 Debian Trixie CLI image --------

if [ "$RADXA_RELEASE" = "latest" ]; then
  api_url="https://api.github.com/repos/radxa-build/radxa-a733/releases/latest"
else
  api_url="https://api.github.com/repos/radxa-build/radxa-a733/releases/tags/$RADXA_RELEASE"
fi

echo "Resolving Radxa A733 release ($RADXA_RELEASE)"
curl_args=(-fsSL -H "Accept: application/vnd.github+json")
if [ -n "${GH_TOKEN:-}" ]; then
  curl_args+=(-H "Authorization: Bearer $GH_TOKEN")
fi
release_json=$(curl "${curl_args[@]}" "$api_url")
img_url=$(printf '%s' "$release_json" | jq -r '.assets[] | select(.name | test("^radxa-a733_trixie_cli_.*\\.output_512\\.img\\.xz$")) | .browser_download_url' | head -n 1)
img_name=$(printf '%s' "$release_json" | jq -r '.assets[] | select(.name | test("^radxa-a733_trixie_cli_.*\\.output_512\\.img\\.xz$")) | .name' | head -n 1)
radxa_tag=$(printf '%s' "$release_json" | jq -r '.tag_name')

if [ -z "$img_url" ] || [ "$img_url" = "null" ]; then
  echo "Could not find radxa-a733_trixie_cli_*.output_512.img.xz in release $RADXA_RELEASE" >&2
  exit 1
fi
echo "Base image: $img_name ($radxa_tag)"
printf '%s\n' "$radxa_tag" > "$WORKDIR/radxa-release.txt"
printf '%s\n' "$img_name" > "$WORKDIR/radxa-image.txt"

if [ ! -f "$WORKDIR/$img_name" ]; then
  curl -fL --retry 3 -o "$WORKDIR/$img_name.part" "$img_url"
  mv "$WORKDIR/$img_name.part" "$WORKDIR/$img_name"
fi

work_img="$WORKDIR/glovebox-cubie-a7z.img"
rm -f "$work_img"
echo "Decompressing base image"
xz -dc "$WORKDIR/$img_name" > "$work_img"

# ---- 3. Expand root partition (p3) so apt upgrade & packages fit cleanly ----
# Keep the final rootfs compact (~4-5 GiB) so the rest of the SD card stays
# unallocated for Glovebox's dedicated XFS /backingfiles partition on first boot.

echo "Expanding image by +2 GiB for chroot package installation"
truncate -s +2G "$work_img"
sgdisk -e "$work_img" > /dev/null
parted -s "$work_img" resizepart 3 100%

loopdev=""
mnt="$WORKDIR/mnt"
cleanup() {
  set +e
  if [ -d "$mnt" ]; then
    for sub in dev/pts dev proc sys run boot/efi config; do
      mountpoint -q "$mnt/$sub" && sudo umount -lf "$mnt/$sub"
    done
    mountpoint -q "$mnt" && sudo umount -lf "$mnt"
  fi
  if [ -n "$loopdev" ]; then
    sudo losetup -d "$loopdev"
  fi
}
trap cleanup EXIT

loopdev=$(sudo losetup --find --show --partscan "$work_img")
sudo udevadm settle 2> /dev/null || sleep 2

sudo e2fsck -fy "${loopdev}p3" || true
sudo resize2fs "${loopdev}p3"

mkdir -p "$mnt"
sudo mount "${loopdev}p3" "$mnt"
sudo mkdir -p "$mnt/boot/efi" "$mnt/config"
sudo mount "${loopdev}p2" "$mnt/boot/efi"
sudo mount "${loopdev}p1" "$mnt/config"

for sub in dev dev/pts proc sys run; do
  sudo mkdir -p "$mnt/$sub"
  sudo mount --bind "/$sub" "$mnt/$sub"
done

# Provide DNS resolution inside the chroot and restore afterwards.
resolv_backup=""
if [ -L "$mnt/etc/resolv.conf" ] || [ -f "$mnt/etc/resolv.conf" ]; then
  resolv_backup=$(mktemp)
  sudo cp -a "$mnt/etc/resolv.conf" "$resolv_backup"
fi
sudo rm -f "$mnt/etc/resolv.conf"
sudo cp /etc/resolv.conf "$mnt/etc/resolv.conf"

# ---- 4. Install Glovebox files & system tuning ------------------------------

echo "Installing Glovebox binaries and configuration"
sudo install -m 755 "$WORKDIR/glovebox" "$mnt/usr/local/bin/glovebox"
sudo install -m 755 "$WORKDIR/tesla-control" "$mnt/usr/local/bin/tesla-control"
sudo install -d "$mnt/usr/local/sbin"
sudo install -m 755 "$REPO_ROOT/internal/bootfs/assets/glovebox-boot-maintenance" "$mnt/usr/local/sbin/glovebox-boot-maintenance"
sudo install -d "$mnt/usr/share/doc/glovebox"
sudo install -m 644 "$REPO_ROOT/LICENSE" "$REPO_ROOT/THIRD-PARTY-NOTICES.md" "$mnt/usr/share/doc/glovebox/"
sudo install -m 644 "$REPO_ROOT/deploy/glovebox.service" "$mnt/etc/systemd/system/glovebox.service"
sudo install -d -m 700 "$mnt/etc/glovebox"
sudo install -m 600 "$SRC/files/glovebox.toml" "$mnt/etc/glovebox/glovebox.toml"

# Set the default hostname to "glovebox" so the device shows up as glovebox on
# the router (DHCP), mDNS (glovebox.local), and in the web UI. Using a non-generic
# hostname also prevents Radxa's first-boot update_generic_hostname from renaming it.
printf 'glovebox\n' | sudo tee "$mnt/etc/hostname" > /dev/null
if [ -f "$mnt/etc/hosts" ]; then
  if grep -q '^127\.0\.1\.1' "$mnt/etc/hosts"; then
    sudo sed -i -E 's/^127\.0\.1\.1[[:space:]].*/127.0.1.1\tglovebox/' "$mnt/etc/hosts"
  else
    printf '127.0.1.1\tglovebox\n' | sudo tee -a "$mnt/etc/hosts" > /dev/null
  fi
fi

# Disable Wi-Fi power saving for steady Wi-Fi 6 backup throughput.
sudo install -d "$mnt/etc/NetworkManager/conf.d"
printf '[connection]\nwifi.powersave = 2\n' | sudo tee "$mnt/etc/NetworkManager/conf.d/50-glovebox-wifi-powersave.conf" > /dev/null

# Disable AIC8800D80 driver-level power saving (nearly doubles sustained
# upload throughput on Cubie A7Z while keeping Wi-Fi 6 HE for weak-signal range).
sudo install -d "$mnt/etc/modprobe.d"
printf 'options aic8800_fdrv_usb ps_on=0 dpsm=0 uapsd_timeout=0\noptions aic8800_fdrv ps_on=0 dpsm=0 uapsd_timeout=0\n' | sudo tee "$mnt/etc/modprobe.d/99-glovebox-aic8800.conf" > /dev/null

# Prevent systemd-udevd from renaming Glovebox's virtual ap0 interface to wlx<mac>.
sudo install -d "$mnt/etc/systemd/network"
printf '[Match]\nOriginalName=ap0\n\n[Link]\nName=ap0\n' | sudo tee "$mnt/etc/systemd/network/10-glovebox-ap0.link" > /dev/null

# Keep journald logs in RAM to reduce SD wear and survive sudden power cuts.
sudo install -d "$mnt/etc/systemd/journald.conf.d"
printf '[Journal]\nStorage=volatile\nRuntimeMaxUse=20M\n' | sudo tee "$mnt/etc/systemd/journald.conf.d/50-glovebox.conf" > /dev/null

# Arm the A733 hardware watchdog so a wedged driver or hung shutdown resets cleanly.
sudo install -d "$mnt/etc/systemd/system.conf.d"
printf '[Manager]\nRuntimeWatchdogSec=30s\nRebootWatchdogSec=30s\n' | sudo tee "$mnt/etc/systemd/system.conf.d/50-glovebox-watchdog.conf" > /dev/null

# Larger TCP socket buffers and steady pacing for Wi-Fi 6 garage backups.
# (Radxa's 6.6 aw2511 kernel ships reno/cubic without tcp_bbr.)
sudo install -d "$mnt/etc/sysctl.d"
cat << 'EOF' | sudo tee "$mnt/etc/sysctl.d/99-glovebox.conf" > /dev/null
net.core.default_qdisc = fq_codel
net.core.rmem_max = 8388608
net.core.wmem_max = 8388608
net.ipv4.tcp_rmem = 4096 131072 8388608
net.ipv4.tcp_wmem = 4096 131072 8388608
net.ipv4.tcp_slow_start_after_idle = 0
net.ipv4.tcp_mtu_probing = 1
EOF

# Keep rootfs at its built size so Glovebox creates /backingfiles in the
# remaining unallocated space on first boot.
sudo touch "$mnt/etc/growroot-disabled"

# Mount / with noatime to reduce SD writes.
if [ -f "$mnt/etc/fstab" ]; then
  sudo sed -i -E 's|^([^#][^[:space:]]+[[:space:]]+/[[:space:]]+ext4[[:space:]]+)defaults([[:space:]])|\1defaults,noatime\2|' "$mnt/etc/fstab"
fi

# ---- 5. Upgrade Radxa/Debian packages & install Glovebox dependencies -------

echo "Updating packages and configuring services inside arm64 chroot"
sudo chroot "$mnt" /bin/bash -eu << 'CHROOT_EOF'
export DEBIAN_FRONTEND=noninteractive
export SYSTEMD_RELAX_ESP_CHECKS=1
export NEEDRESTART_SUSPEND=1

apt-get update -q
apt-get full-upgrade -y -q -o Dpkg::Options::="--force-confold"
apt-get install -y -q --no-install-recommends \
  xfsprogs cryptsetup-bin exfatprogs dosfstools fdisk \
  curl ca-certificates rsync rclone nfs-common openssh-client \
  dnsmasq-base avahi-daemon iw zram-tools

# Prevent rootfs auto-expansion so Glovebox can create the XFS /backingfiles partition.
apt-get purge -y -q cloud-initramfs-growroot || true
update-initramfs -u -k all || true

# Build ARMv8.2 hardware AES + xts + dm-crypt kernel modules if Radxa's kernel
# lacks CONFIG_DM_CRYPT / CONFIG_CRYPTO_AES_ARM64_CE_BLK so LUKS2 drive
# encryption works at full hardware speed out of the box on Cubie A7Z.
kver=$(ls /lib/modules | sort -V | tail -n 1)
if [ -n "$kver" ] && [ -d "/lib/modules/$kver/build" ] && ! find "/lib/modules/$kver" -name 'dm-crypt.ko*' | grep -q .; then
  kbase="${kver%%-*}"
  echo "Building ARM64 CE AES + xts + dm-crypt modules for kernel $kver (upstream v$kbase)"
  mkdir -p /tmp/dmcrypt_build
  base_url="https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/plain"
  curl -fsSL "$base_url/drivers/md/dm-crypt.c?h=v$kbase" -o /tmp/dmcrypt_build/dm-crypt.c
  curl -fsSL "$base_url/drivers/md/dm-audit.h?h=v$kbase" -o /tmp/dmcrypt_build/dm-audit.h
  for f in xts.c cryptd.c simd.c; do
    curl -fsSL "$base_url/crypto/$f?h=v$kbase" -o "/tmp/dmcrypt_build/$f"
  done
  for f in aes-ce-core.S aes-ce-glue.c aes-ce-setkey.h aes-glue-ce.c aes-glue.c aes-ce.S aes-modes.S; do
    curl -fsSL "$base_url/arch/arm64/crypto/$f?h=v$kbase" -o "/tmp/dmcrypt_build/$f"
  done
  cat > /tmp/dmcrypt_build/Makefile << 'MKEOF'
obj-m += cryptd.o crypto_simd.o aes-ce-cipher.o aes-ce-blk.o xts.o dm-crypt.o
crypto_simd-y := simd.o
aes-ce-cipher-y := aes-ce-core.o aes-ce-glue.o
aes-ce-blk-y := aes-glue-ce.o aes-ce.o
MKEOF
  make -C "/lib/modules/$kver/build" M=/tmp/dmcrypt_build -j"$(nproc)"
  xz --check=crc32 -f \
    /tmp/dmcrypt_build/cryptd.ko \
    /tmp/dmcrypt_build/crypto_simd.ko \
    /tmp/dmcrypt_build/aes-ce-cipher.ko \
    /tmp/dmcrypt_build/aes-ce-blk.ko \
    /tmp/dmcrypt_build/xts.ko \
    /tmp/dmcrypt_build/dm-crypt.ko
  install -d "/lib/modules/$kver/updates/glovebox"
  install -m 0644 \
    /tmp/dmcrypt_build/cryptd.ko.xz \
    /tmp/dmcrypt_build/crypto_simd.ko.xz \
    /tmp/dmcrypt_build/aes-ce-cipher.ko.xz \
    /tmp/dmcrypt_build/aes-ce-blk.ko.xz \
    /tmp/dmcrypt_build/xts.ko.xz \
    /tmp/dmcrypt_build/dm-crypt.ko.xz \
    "/lib/modules/$kver/updates/glovebox/"
  depmod -a "$kver"
  printf 'cryptd\ncrypto_simd\naes-ce-cipher\naes-ce-blk\nxts\ndm-crypt\n' > /etc/modules-load.d/glovebox-crypt.conf
  rm -rf /tmp/dmcrypt_build
fi

# Configure zram (50% of 1 GB RAM with zstd, zero SD swap wear).
if [ -f /etc/default/zramswap ]; then
  sed -i -E 's/^#?ALGO=.*/ALGO=zstd/; s/^#?PERCENT=.*/PERCENT=50/' /etc/default/zramswap
fi

# Enable Glovebox and SSH; disable background SD writers, conflicting USB/SMB daemons,
# and bluetoothd (tesla-control uses raw HCI_CHANNEL_USER; bluetoothd racing HCIDEVDOWN
# at boot triggers a Linux 6.6.98 mgmt_pending_foreach self-deadlock that wedges hci0).
systemctl enable glovebox.service ssh.service || true
systemctl disable apt-daily.timer apt-daily-upgrade.timer 2> /dev/null || true
systemctl disable smbd.service nmbd.service bluetooth.service 2> /dev/null || true
for svc in radxa-adbd.service adbd.service; do
  systemctl disable "$svc" 2> /dev/null || true
done

# Ensure each flashed card generates its own SSH host keys & machine-id on first boot.
rm -f /etc/ssh/ssh_host_*
rm -f /etc/machine-id /var/lib/dbus/machine-id

apt-get autoremove -y -q --purge
apt-get clean
rm -rf /var/lib/apt/lists/* /var/log/journal/*
CHROOT_EOF

# Restore /etc/resolv.conf
sudo rm -f "$mnt/etc/resolv.conf"
if [ -n "$resolv_backup" ]; then
  sudo cp -a "$resolv_backup" "$mnt/etc/resolv.conf"
  rm -f "$resolv_backup"
fi

# ---- 6. Clean unmount, shrink/trim & compress final image -------------------

echo "Unmounting and checking filesystem"
for sub in dev/pts dev proc sys run boot/efi config; do
  mountpoint -q "$mnt/$sub" && sudo umount "$mnt/$sub"
done
mountpoint -q "$mnt" && sudo umount "$mnt"

sudo e2fsck -fy "${loopdev}p3" || true
sudo losetup -d "$loopdev"
loopdev=""

out_img="$WORKDIR/deploy/glovebox-${VERSION}-cubie-a7z.img.xz"
echo "Compressing $out_img"
xz -T0 -6 -c "$work_img" > "$out_img"
rm -f "$work_img"

echo "Built: $out_img ($(du -h "$out_img" | cut -f1))"
