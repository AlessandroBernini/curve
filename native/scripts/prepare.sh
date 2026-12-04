#!/bin/sh
# Copia l'app web in www/ e, se le piattaforme esistono, applica i permessi di posizione.
set -e
cd "$(dirname "$0")/.."
mkdir -p www
cp ../index.html www/index.html
# Leaflet dentro l'app (niente dipendenza dalla CDN)
if [ -d node_modules/leaflet/dist ]; then
  mkdir -p www/leaflet
  cp node_modules/leaflet/dist/leaflet.js node_modules/leaflet/dist/leaflet.css www/leaflet/
  cp -r node_modules/leaflet/dist/images www/leaflet/
  sed -i 's|https://unpkg.com/leaflet@1.9.4/dist/|leaflet/|g' www/index.html
fi

# Runtime JS di Capacitor (registerPlugin): il ponte nativo da solo non lo fornisce
CAP=node_modules/@capacitor/core/dist/capacitor.js
if [ -f "$CAP" ]; then
  cp "$CAP" www/capacitor.js
  sed -i 's|<script src="leaflet/leaflet.js"></script>|<script src="capacitor.js"></script>\n&|; s|<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>|<script src="capacitor.js"></script>\n&|' www/index.html
  grep -q 'src="capacitor.js"' www/index.html || { echo "ERRORE: capacitor.js non inserito in www/index.html"; exit 1; }
else
  echo "ERRORE: $CAP mancante (npm install?)"; exit 1
fi

PLIST=ios/App/App/Info.plist
if [ -f "$PLIST" ] && ! grep -q NSLocationWhenInUseUsageDescription "$PLIST"; then
  python3 - "$PLIST" <<'PY'
import sys
p=sys.argv[1]; s=open(p).read()
add='''	<key>NSLocationWhenInUseUsageDescription</key>
	<string>Curve usa il GPS per posizionarti sul percorso e registrare la tua guida.</string>
	<key>NSLocationAlwaysAndWhenInUseUsageDescription</key>
	<string>Curve registra la guida anche con lo schermo spento.</string>
	<key>ITSAppUsesNonExemptEncryption</key>
	<false/>
	<key>UIBackgroundModes</key>
	<array><string>location</string></array>
'''
s=s.replace('</dict>\n</plist>',add+'</dict>\n</plist>')
open(p,'w').write(s)
PY
  echo "Info.plist aggiornato"
fi

MAN=android/app/src/main/AndroidManifest.xml
if [ -f "$MAN" ] && ! grep -q ACCESS_FINE_LOCATION "$MAN"; then
  python3 - "$MAN" <<'PY'
import sys
p=sys.argv[1]; s=open(p).read()
perm='''    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
'''
s=s.replace('</manifest>',perm+'</manifest>')
open(p,'w').write(s)
PY
  echo "AndroidManifest aggiornato"
fi
