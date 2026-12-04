# Curve nativo (Capacitor)

L'app web (`../index.html`) in un guscio nativo, con GPS in background.

## Android (senza Mac, gratis)
GitHub → Actions → "Android APK" → Run workflow. A fine build scarichi `curve-debug-apk`, lo
installi sul telefono (consenti "origini sconosciute"). Se Play Protect avvisa, è un APK di debug non firmato.

## iOS (serve un Mac con Xcode)
```
cd native && npm install
npx cap add ios && npm run sync
npx cap open ios      # in Xcode: Signing → il tuo team → Run sul tuo iPhone
```
Con Apple ID gratuito l'app scade dopo 7 giorni. Con Apple Developer (99 $/anno) → TestFlight, fino a 10.000 tester, 90 giorni a build.

## iOS senza Mac: TestFlight da GitHub (serve Apple Developer)
1. developer.apple.com → Account → Membership: copia il **Team ID**.
2. appstoreconnect.apple.com → Users and Access → Integrations → App Store Connect API → crea una chiave con ruolo **Admin**; scarica il file `.p8` (una volta sola), annota **Key ID** e **Issuer ID**.
3. App Store Connect → Apps → "+" → Nuova app, iOS, bundle ID `it.bernini.curve` (se non compare, registralo in Certificates, Identifiers & Profiles).
4. Repo GitHub → Settings → Secrets and variables → Actions → crea: `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (incolla tutto il contenuto del .p8).
5. Actions → "iOS TestFlight" → Run workflow. Dopo ~10–20 min la build compare in TestFlight; aggiungi te stesso come tester interno e installa con l'app TestFlight.
