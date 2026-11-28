#!/usr/bin/env bash
set -euo pipefail

signing=/run/starter-signing
output=/release
tools="$ANDROID_HOME/build-tools/36.0.0"
test -s "$signing/app-release.keystore"
test -s "$signing/store-pass"
test -s "$signing/key-pass"
test -s "$signing/key-alias"

npm run tauri:android:init -- --ci
node scripts/configure-android-project.js
npx --no-install tauri android build --target aarch64 --apk --aab
outputs=src-tauri/gen/android/app/build/outputs
apk="$(find "$outputs/apk" -name '*release*.apk' -type f -print -quit)"
aab="$(find "$outputs/bundle" -name '*.aab' -type f -print -quit)"
test -s "$apk"
test -s "$aab"

alias="$(cat "$signing/key-alias")"
aligned="$(mktemp --suffix=.apk)"
trap 'rm -f "$aligned"' EXIT
"$tools/zipalign" -f -P 16 4 "$apk" "$aligned"
"$tools/apksigner" sign --ks "$signing/app-release.keystore" --ks-key-alias "$alias" \
  --ks-pass "file:$signing/store-pass" --key-pass "file:$signing/key-pass" \
  --out "$output/app-signed.apk" "$aligned"
"$tools/apksigner" verify --verbose "$output/app-signed.apk"
jarsigner -keystore "$signing/app-release.keystore" -storepass:file "$signing/store-pass" \
  -keypass:file "$signing/key-pass" -signedjar "$output/app-signed.aab" "$aab" "$alias"
jarsigner -verify "$output/app-signed.aab"
