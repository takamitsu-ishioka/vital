#!/usr/bin/env bash
# Build the Android app (one APK) from the patient's page and the shared scripts in web/, and the thin Java layer in app/.
# No Gradle: aapt2, javac, d8, zipalign, apksigner, one after another.
# <android_dir> holds jdk/, platform/ (android.jar), build-tools/ and the signing key vital.keystore with its password in
# vital.keystore.pass. The key is made on the first run. Keep it: a phone takes a new version only with the same key.
# <page> is the page the app opens: band.html (the patient's) or trial.html (does it go on in the background?).
set -euo pipefail
SCRIPT_NAME="$(basename "${BASH_SOURCE[0]}")"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
usage() {
  echo "$SCRIPT_NAME: $1" >&2
  echo "usage: $SCRIPT_NAME <android_dir> <page> <output.apk>" >&2
  echo "example: $SCRIPT_NAME ~/android trial.html _app/JibunDevVital_trial.apk" >&2
  awk 'NR==1{next} /^#/{sub(/^# ?/, ""); print; next} {exit}' "${BASH_SOURCE[0]}" >&2
  exit 2
}
[ "$#" -eq 3 ] || usage "Wrong number of arguments"
[ -f "$1/platform/android.jar" ] || usage "No platform/android.jar in $1"
[[ "$2" = band.html || "$2" = trial.html ]] || usage "The page must be band.html or trial.html"
A="$(cd "$1" && pwd)"; PAGE="$2"; mkdir -p "$(dirname "$3")"; OUT="$(cd "$(dirname "$3")" && pwd)/$(basename "$3")"
export PATH="$A/jdk/bin:$A/build-tools:$PATH" JAVA_HOME="$A/jdk"
echo "$SCRIPT_NAME: in: $HERE, $HERE/../web, page $PAGE; out: $OUT" >&2
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
KEY="$A/vital.keystore"
if [ ! -f "$KEY" ]; then
  (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=\n' >"$KEY.pass"
   keytool -genkeypair -keystore "$KEY" -storepass:file "$KEY.pass" -alias vital -keyalg EC -groupname secp256r1 -validity 10950 -dname "CN=vital" 2>/dev/null)
  echo "$SCRIPT_NAME: made a signing key: $KEY" >&2
fi
# The page, and only the scripts it names. bluetooth.js goes before all of them.
mkdir -p "$T/assets/web" "$T/classes" "$T/dex"; echo "$PAGE" >"$T/assets/start"; cp "$HERE/bluetooth.js" "$T/assets/web/"
[ "$PAGE" = trial.html ] && FROM="$HERE" || FROM="$HERE/../web"
sed 's#<head>#<head><script src="bluetooth.js"></script>#' "$FROM/$PAGE" >"$T/assets/web/$PAGE"
[ "$(grep -c 'src="bluetooth.js"' "$T/assets/web/$PAGE")" -eq 1 ] || { echo "$SCRIPT_NAME: no single <head> in $PAGE" >&2; exit 1; }
for f in $({ grep -o 'src="[a-z_]*\.js' "$FROM/$PAGE" || true; } | cut -c6-); do cp "$HERE/../web/$f" "$T/assets/web/"; done
aapt2 compile --dir "$HERE/res" -o "$T/res.zip"
aapt2 link -I "$A/platform/android.jar" --manifest "$HERE/AndroidManifest.xml" -A "$T/assets" --version-code "$(($(date +%s) / 60))" --version-name "1.0 ($(date +%Y-%m-%d.%H%M))" -o "$T/a.apk" "$T/res.zip"
javac -Xlint:all,-options,-serial -Werror --release 17 -cp "$A/platform/android.jar" -d "$T/classes" "$HERE"/java/jp/starship/jibundevvital/*.java
d8 --release --min-api 33 --lib "$A/platform/android.jar" --output "$T/dex" $(find "$T/classes" -name '*.class')
(cd "$T/dex" && python3 -I -c "import zipfile; zipfile.ZipFile('$T/a.apk', 'a', zipfile.ZIP_DEFLATED).write('classes.dex')")
zipalign -f 4 "$T/a.apk" "$T/b.apk"
apksigner sign --ks "$KEY" --ks-pass "file:$KEY.pass" --out "$OUT" "$T/b.apk"; rm -f "$OUT.idsig"
apksigner verify "$OUT"
echo "$SCRIPT_NAME: done, $(stat -c %s "$OUT") bytes. Next: put $OUT on the phone and open it there." >&2
