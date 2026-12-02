#!/bin/bash
# Construit l'image ISO de Rikudows OS.
# À lancer en root sur Debian 13, ou via Docker (voir README) :
#   docker run --rm --privileged -v "$PWD:/w" -w /w debian:trixie bash os/build.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y --no-install-recommends live-build debootstrap squashfs-tools xorriso \
  grub-pc-bin grub-efi-amd64-bin grub-efi-amd64-signed shim-signed mtools dosfstools \
  syslinux syslinux-common isolinux nodejs npm ca-certificates

echo "== 1/2 Application Rikudows (Linux x64)"
npm ci --no-audit --no-fund
npx electron-packager . rikudows --platform=linux --arch=x64 --out=/tmp/pkg --overwrite \
  --ignore='^/(dist|os|\.github)'
rm -rf os/config/includes.chroot/opt/rikudows
mkdir -p os/config/includes.chroot/opt
cp -a /tmp/pkg/rikudows-linux-x64 os/config/includes.chroot/opt/rikudows
chmod +x os/config/hooks/normal/*.hook.chroot os/config/includes.chroot/usr/local/bin/*

echo "== 2/2 Image ISO"
cd os
lb clean --purge || true
lb config \
  --distribution trixie \
  --archive-areas "main contrib non-free non-free-firmware" \
  --architectures amd64 \
  --binary-images iso-hybrid \
  --bootloaders "syslinux,grub-efi" \
  --debian-installer none \
  --firmware-binary false --firmware-chroot false \
  --chroot-squashfs-compression-type xz \
  --iso-application "Rikudows" --iso-volume "RIKUDOWS" --iso-publisher "Riku" \
  --bootappend-live "boot=live components quiet splash hostname=rikudows username=user locales=fr_FR.UTF-8 keyboard-layouts=fr timezone=Europe/Paris"
lb build
mkdir -p out
mv -f live-image-amd64.hybrid.iso out/rikudows-1.0-amd64.iso
ls -lh out/
