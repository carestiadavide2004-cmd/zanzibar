# Decisioni — Pausa pranzo

- Collezioni nuove (nomi in inglese come quelle già esistenti): `lunchDishes`, `lunchThumbs` (foto piccola),
  `lunchPhotos` (foto grande), `lunchSettings/main` (rotazione, offerta, ordini). Le foto stanno in due collezioni
  diverse perché Firestore scarica sempre il documento intero: così il sito del bar legge la piccola senza la grande.
- Il codice del pranzo sta in un file a parte, `admin/pranzo.js`, per non toccare la logica del menù in `admin.js`.
- Prova in locale con gli emulatori: Playwright sostituisce al volo `firebase-config.js` e `admin.js` (progetto
  `demo-zanzibar`, collegamento agli emulatori). I file veri non cambiano modo di caricare Firebase.
