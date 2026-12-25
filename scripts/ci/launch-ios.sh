#!/usr/bin/env bash
# Instala o app no simulador e confere que ele continua aberto.
set -euo pipefail

package="$(node scripts/mobile-config.mjs package)"
app="$(find src-tauri/gen/apple/build -name '*.app' -type d -print -quit)"
device="$(xcrun simctl list devices available --json | jq -r '[.devices[][] | select(.name | startswith("iPhone"))][0].udid')"
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device"
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" "$package"
sleep 15
if ! xcrun simctl spawn "$device" launchctl list | grep -F "$package"; then
  xcrun simctl spawn "$device" log show --last 1m --predicate 'eventMessage CONTAINS "crash" OR messageType == fault' | tail -60
  exit 1
fi
