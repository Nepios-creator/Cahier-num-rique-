#!/bin/sh
# Prépare les fichiers web de l'application Android (APK et mises à jour automatiques).
set -e
V=$(git log -1 --format=%ct)
rm -rf android-app/www && mkdir -p android-app/www
cp index.html manifest.webmanifest *.png *.js android-app/www/
sed -i "s/__CN_WEB__/$V/" android-app/www/cn-update.js
echo "$V"
