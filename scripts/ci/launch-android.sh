#!/usr/bin/env bash
# Instala o APK de teste e confere que o app continua aberto.
set -euo pipefail

package="$(node scripts/mobile-config.mjs package)"
apk="$(find src-tauri/gen/android/app/build/outputs/apk -name '*debug*.apk' -print -quit)"
adb install -r "$apk"
adb logcat -c
adb shell am start -W -n "$package/.MainActivity"
sleep 20
if ! adb shell pidof "$package"; then
  adb logcat -d -t 300
  exit 1
fi
