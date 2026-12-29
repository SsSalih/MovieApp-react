#!/usr/bin/env bash
# Yeni APK'yı GitHub'da derletir, emülatör denemesi geçerse sunucuda yayınlar.
# Uygulama açıldığında "Yeni sürüm hazır" diye haber verir.
# Kullanım: bash android/yayinla.sh 1.2.0 "Yeni logo."   (değişiklikler önce push edilmeli)
set -euo pipefail
version="${1:?sürüm ver, örn. 1.2.0}"; notes="${2:?neyin değiştiğini kısaca yaz}"
repo=SsSalih/MovieApp-react; host="${HOST:-salih@192.168.0.153}"
[[ "$version" =~ ^[0-9]+(\.[0-9]+)+$ ]] || { echo "Sürüm 1.2.0 gibi olmalı"; exit 1; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

run="${RUN:-}" # bitmiş bir derlemeyi yayınlamak için RUN=<numara>
if [ -z "$run" ]; then
  last="$(gh run list -R $repo -w apk.yml -L 1 --json databaseId -q '.[0].databaseId // 0')"
  gh workflow run apk.yml -R $repo --ref main -f version="$version"
  for _ in $(seq 20); do
    sleep 3
    run="$(gh run list -R $repo -w apk.yml -L 1 --json databaseId -q '.[0].databaseId // 0')"
    [ "$run" != "$last" ] && break
  done
  [ "$run" != "$last" ] || { echo "Derleme başlamadı"; exit 1; }
fi
gh run watch "$run" -R $repo --exit-status --interval 15 > /dev/null || { echo "Derleme ya da deneme geçmedi: gh run view $run -R $repo --log-failed"; exit 1; }
code="$(gh run view "$run" -R $repo --json number -q .number)"
gh run download "$run" -R $repo -n movieapp-apk -D "$(cygpath -m "$tmp" 2>/dev/null || echo "$tmp")"

VERSION="$version" CODE="$code" NOTES="$notes" node -e '
  const { CODE, VERSION, NOTES } = process.env;
  process.stdout.write(JSON.stringify({ code: Number(CODE), name: VERSION, notes: NOTES }));' > "$tmp/latest.json"
scp -q "$tmp/app-release.apk" "$host:movieapp/app/yeni.apk"
scp -q "$tmp/latest.json" "$host:movieapp/app/yeni.json"
# Önce APK, sonra haber dosyası değişir.
ssh "$host" 'cd ~/movieapp/app && chmod 644 yeni.* && mv yeni.apk MovieApp.apk && mv yeni.json latest.json && cat latest.json && echo'
echo "Yayınlandı: $version (kod $code)"
