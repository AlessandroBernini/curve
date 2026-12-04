# Curve

Prototipo che, dati partenza e destinazione scelte su OpenStreetMap, prende il percorso più veloce, ne estrae le curve dalla geometria della strada e propone per ognuna un **range di velocità** in stile rally (non da pista, non da navigatore). Registrando la tua guida con il GPS, confronta le velocità reali con quelle consigliate e ricava un coefficiente personale `k`.

> Prototipo di analisi della geometria stradale. Le velocità sono stime a scopo di test e non sostituiscono segnaletica, limiti di velocità o giudizio del guidatore. Non usare l'app mentre guidi: fissa il telefono e avvia la registrazione da fermo.

## Come si usa

1. **Percorso**: 📍 imposta la partenza dalla tua posizione, poi cerca la destinazione (risultati dal più vicino) o toccala sulla mappa. Premi *Calcola curve*.
2. **Curve**: una striscia per curva con direzione, range di velocità, raggio, angolo e gravità (1–6). Rotonde, incroci, partenza e arrivo sono righe grigie senza range.
3. **Guida**: *Registra percorso*, conto alla rovescia di 3 s, poi velocità a tutto schermo. Schermo tenuto acceso. *Stop* per fermare.
4. **Confronto**: per ogni curva esito SOTTO / DENTRO / SOPRA il range e `k` implicito. Ogni passaggio viene salvato sul telefono (max 10 per strada) e si ricava il miglior passaggio per curva.

Export: CSV e JSON delle curve, CSV del confronto, traccia GPS grezza.

## Come funziona

- Percorso: OSRM (`driving`, geometria completa, manovre). Ricerca: Nominatim, ordinata per distanza.
- Curvatura: punti ricampionati ogni 10 m, curvatura da tre punti (Menger); curve con isteresi (entra 1/200 m, esce 1/300 m), angolo minimo 12°, unione di curve nella stessa direzione entro 50 m.
- Velocità: `v = √(k · a_lat · R)` con `a_lat = 4,0 m/s²` e `k` tra 0,50 e 0,75 (modificabili in *Parametri*). Valori iniziali prudenti, da calibrare: sono ipotesi, non misure. I limiti di velocità **non** entrano nel calcolo.
- Confronto: la traccia GPS viene agganciata alla strada solo in avanti; `k` implicito = accelerazione laterale reale / `a_lat`. Il `k` mediano usa solo curve con almeno 2 punti, R ≤ 150 m e velocità minima ≥ 10 km/h.
- Limiti noti: raggi sotto ~15 m leggermente sovrastimati; in Safari il GPS si ferma a schermo bloccato (nell'app nativa no); il server OSRM pubblico è solo per test.

## Provarla

- **Web** (iPhone e Android): <https://alessandrobernini.github.io/curve/> — su iPhone consenti la posizione per il sito in Safari.
- **Android nativo**: Actions → *Android APK* → *Run workflow* → scarica `curve-debug-apk` e installalo (origini sconosciute). GPS in background anche a schermo spento.
- **iOS nativo**: richiede Apple Developer Program (workflow *iOS TestFlight* pronto, non ancora usato). Dettagli in [`native/README.md`](native/README.md).

## Struttura

| Percorso | Contenuto |
|---|---|
| `index.html` | App completa in un solo file, generata da `src/` |
| `src/` | `core.js` (logica pura), `template.html` (interfaccia), `build.js` (`cd src && node build.js`) |
| `native/` | Guscio Capacitor per Android/iOS (usa `../index.html`) |
| `.github/workflows/` | Build APK Android e upload TestFlight iOS |

## Licenza

Vedi [`LICENSE`](LICENSE).
