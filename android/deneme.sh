#!/usr/bin/env bash
# Emülatörde: sunucu kapalıyken uyarı, açılınca site görünmeli.
set -euo pipefail
mkdir -p ekranlar
sees() { # metin ekranda görünene kadar bekler
  for _ in $(seq 20); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
    if adb shell cat /sdcard/ui.xml 2> /dev/null | grep -q "$1"; then return 0; fi
    sleep 2
  done
  echo "Görünmedi: $1"; adb exec-out screencap -p > ekranlar/hata.png; adb logcat -d -t 400 > ekranlar/logcat.txt; return 1
}
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.sssalih.movieapp/.MainActivity
sees 'Sunucuya ulaşılamadı'
adb exec-out screencap -p > ekranlar/1-kapali.png
npx vite preview --host 0.0.0.0 --port 4200 > /dev/null 2>&1 &
sleep 4
adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell am start -n com.sssalih.movieapp/.MainActivity
sees 'Hesap oluştur'
sleep 5
adb exec-out screencap -p > ekranlar/2-acik.png
