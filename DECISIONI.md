# Decisioni — Pausa pranzo

- Collezioni nuove (nomi in inglese come quelle già esistenti): `lunchDishes`, `lunchThumbs` (foto piccola),
  `lunchPhotos` (foto grande), `lunchSettings/main` (rotazione, offerta, ordini). Le foto stanno in due collezioni
  diverse perché Firestore scarica sempre il documento intero: così il sito del bar legge la piccola senza la grande.
- Il codice del pranzo sta in un file a parte, `admin/pranzo.js`, per non toccare la logica del menù in `admin.js`.
- Prova in locale con gli emulatori: Playwright sostituisce al volo `firebase-config.js` e `admin.js` (progetto
  `demo-zanzibar`, collegamento agli emulatori). I file veri non cambiano modo di caricare Firebase.
- Foto piccola ritagliata quadrata al centro (240×240, come le foto quadrate del sito del bar); foto grande
  con il lato lungo di 900 px, non ritagliata. Entrambe JPEG (data URL), come le foto del menù.
- Se un piatto ha sia una foto caricata dal pannello sia `siteImage`, vale la foto caricata.
  Nel modulo "Non usarla" toglie il collegamento alla foto del sito (`siteImage` vuoto).
- "Ultimo cambio della rotazione" si aggiorna quando cambia la disponibilità (interruttore o modulo),
  quando si crea un piatto già disponibile e quando si elimina un piatto disponibile.
  L'avviso compare se sono passati più di 15 giorni (15 × 24 ore).
- Impostazioni salvate con `merge`: ogni riquadro (offerta, ordini) scrive solo i suoi campi.
  Se mancano, valgono i valori predefiniti (offerta e ordini spenti, giorni tutti spuntati).
- Ordini: "dalle" e "alle" vanno scelti tutti e due (o nessuno) e "alle" deve essere dopo "dalle".
- Telefono: ogni piatto sta su una riga (foto, nome, prezzo, interruttore). Frecce e cestino compaiono
  premendo "Ordina o elimina piatti", così la lista di 37 piatti resta corta. Sul computer sono sempre visibili.
  Con il filtro "Solo disponibili" le frecce spariscono (l'ordine si cambia sulla lista completa).
- Nel pannello le foto del sito del bar si vedono caricandole da zanzibartorre.com (solo nel pannello,
  mai nel menù pubblico).
