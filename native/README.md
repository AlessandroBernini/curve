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
