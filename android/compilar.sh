#!/usr/bin/env bash
# Compila la app SIN Android Studio (lo normal es usar Android Studio: ver LEEME.md).
# Necesita: JDK, aapt2, dx (dalvik-exchange), zipalign, apksigner y un android.jar de API 34:
#   ANDROID_JAR=/ruta/android-34.jar ./compilar.sh
# Toma la versión de app/build.gradle.kts y firma con firma/partes-ceiba.jks.
set -euo pipefail
cd "$(dirname "$0")"
ANDROID_JAR="${ANDROID_JAR:?Indica la ruta de android.jar en ANDROID_JAR}"
DX="${DX:-dalvik-exchange}"
M=app/src/main
VC=$(grep -oP 'versionCode = \K[0-9]+' app/build.gradle.kts)
VN=$(grep -oP 'versionName = "\K[^"]+' app/build.gradle.kts)
PKG=$(grep -oP 'applicationId = "\K[^"]+' app/build.gradle.kts)
MIN=$(grep -oP 'minSdk = \K[0-9]+' app/build.gradle.kts)
TGT=$(grep -oP 'targetSdk = \K[0-9]+' app/build.gradle.kts)
B=build-manual
rm -rf "$B" && mkdir -p "$B/gen" "$B/classes" "$B/res"

echo "1/5 Recursos ($PKG $VN, versionCode $VC)"
sed "s#<manifest #<manifest package=\"$PKG\" #" "$M/AndroidManifest.xml" > "$B/AndroidManifest.xml"
aapt2 compile --dir "$M/res" -o "$B/res/res.zip"
aapt2 link -I "$ANDROID_JAR" --manifest "$B/AndroidManifest.xml" --java "$B/gen" \
  --min-sdk-version "$MIN" --target-sdk-version "$TGT" --version-code "$VC" --version-name "$VN" \
  -o "$B/base.apk" "$B/res/res.zip" --auto-add-overlay

echo "2/5 Java"
CP=$(ls app/libs/*.jar | tr '\n' ':')
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$ANDROID_JAR" -cp "$CP" \
  -d "$B/classes" $(find "$M/java" "$B/gen" -name '*.java')

echo "3/5 Dex"
"$DX" --dex --min-sdk-version="$MIN" --output="$B/classes.dex" "$B/classes" app/libs/*.jar

echo "4/5 Empaquetar"
cp "$B/base.apk" "$B/sin_firmar.apk"
(cd "$B" && zip -q -j sin_firmar.apk classes.dex)
zipalign -f -p 4 "$B/sin_firmar.apk" "$B/alineado.apk"

echo "5/5 Firmar"
PASS=$(grep -oP 'storePassword=\K.*' firma/firma.properties)
apksigner sign --ks firma/partes-ceiba.jks --ks-pass "pass:$PASS" --ks-key-alias partes \
  --key-pass "pass:$PASS" --out "$B/PartesCeiba.apk" "$B/alineado.apk"
apksigner verify "$B/PartesCeiba.apk"
echo "APK listo: $B/PartesCeiba.apk"
