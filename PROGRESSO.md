# Progresso — Pausa pranzo nel pannello + foto a tutto schermo

Lavoro iniziato il 30/11/2026. Si tocca solo la cartella "sito zanzibar".

- [x] 1. Pannello: schede "Sito bar" / "Menù" (all'accesso si apre "Menù")
- [x] 2. Scheda "Sito bar" → Pausa pranzo (piatti, foto in due misure, rotazione, offerta, ordini, importazione): provata con gli emulatori a 390/768/1440
- [x] 3. firestore.rules: collezioni del pranzo + prove con l'emulatore: 65 prove ok (NON pubblicate)
- [x] 4. PRANZO-DATI.md (esempio REST provato sull'emulatore senza login)
- [x] 5. Menù pubblico: foto a tutto schermo con zoom (provata a 390/768/1440, anche movimento ridotto)
- [x] 6. Controlli 390 / 768 / 1440 (menù e pannello con emulatori): nessun errore in console, nessuno scorrimento laterale, nessun cookie
- [x] 7. Push e verifica di menu.zanzibartorre.com (30/11/2026)

## Da fare a mano
- Pubblicare le nuove regole: console Firebase → Firestore Database → Regole → incollare `firestore.rules` → Pubblica.
- Poi, dal pannello: scheda "Sito bar" → "Importa i piatti della pausa pranzo".
- Il sito del bar (cartella "zanzibar bar") non legge ancora questi dati: lavoro successivo (vedi PRANZO-DATI.md).

# Progresso — Gruppi di piatti creati dal titolare (30/11/2026, sera)

- [x] firestore.rules: collezione lunchGroups + gruppo del piatto valido se predefinito o esistente (94 prove ok con l'emulatore, NON pubblicate)
- [x] Pannello: "+ Nuovo gruppo", rinomina (matita), sposta su/giù, elimina se vuoto (non Primi e Secondi)
- [x] Modulo del piatto: menu "Gruppo" con tutti i gruppi e "+" per crearne uno al volo
- [x] PRANZO-DATI.md: lunchGroups e come leggerli
- [x] Controlli 390 / 768 / 1440 con gli emulatori: 30 prove ok, nessun errore in console, nessuno scorrimento laterale
- [x] Push e verifica di menu.zanzibartorre.com (30/11/2026, sera)

## Da fare a mano (gruppi)
- Pubblicare le nuove regole (lunchGroups): console Firebase → Firestore Database → Regole → incollare `firestore.rules` → Pubblica.
  Finché non sono pubblicate, "+ Nuovo gruppo" dà "Permesso negato".

# Progresso — Prenotazioni online sempre attive (1/12/2026)

- [x] Riquadro "Prenotazioni online del pranzo": interruttore "Prenotazioni online attive", acceso se ordersActive manca
- [x] "Dalle" e "Alle" facoltativi, con la frase sull'orario di apertura del bar; giorni come prima
- [x] Stato nel titolo del riquadro: "Attive · orario del bar · tutti i giorni", "Attive · 11:30–14:00 · …", "Sospese"
- [x] PRANZO-DATI.md: attive se ordersActive non è false; orari del pannello o apertura del bar
- [x] firestore.rules NON cambiate (permettono già orari vuoti e il sì/no)
- [x] Prove con gli emulatori a 390/768/1440: tutto ok, nessun errore, nessuno scorrimento laterale

# Progresso — Scheda prodotto su tutte le voci (1/12/2026)

- [x] Ogni voce (Food e Drink) apre la scheda: tutta la riga è un pulsante (Invio e Spazio), "›" a destra, fotocamera solo se c'è la foto
- [x] Scheda: categoria, nome, descrizione se c'è, prezzi con etichetta; foto scaricata solo all'apertura, segnaposto con il nome se manca
- [x] Scheda aperta + salvataggio dal pannello: descrizione e foto si aggiornano subito (firebase-menu.js passa `photoVer` = updatedAt della voce e rilegge la foto se è cambiato)
- [x] Prove con gli emulatori a 390/768/1440: 60 prove ok (X, Esc, tocco fuori, swipe, indietro, zoom), nessun errore, nessuno scorrimento laterale

# Progresso — Foto indicative per ogni voce (1/12/2026)

- [x] 1. Foto da Pexels: 23 voci su 45 (22 senza foto credibile, elenco in credits.md), 4:3, img/menu/<voce>-640.webp e -1280.webp, credits.md
- [x] 2. foto-menu.js: ID della voce nel database (letto in sola lettura) → foto; riserva per nome (menù di data.js)
- [x] 3. Scheda prodotto: foto del pannello > foto indicativa (con "Foto indicativa") > segnaposto; fotocamera nella lista su tutte le voci con foto
- [x] 4. Pannello: anteprima della foto indicativa nella modifica di una voce senza foto caricata
- [x] 5. Prove con gli emulatori a 390/768/1440 (menù e pannello): 92 prove ok, 14 schede diverse (indicativa, senza foto, foto del pannello, voce rinominata, ID nuovo), nessun errore, nessuno scorrimento laterale, nessuna foto al caricamento
- [x] 6. Push e verifica di menu.zanzibartorre.com (1/12/2026): 45 voci, 23 con foto indicativa, nessuna foto al caricamento, nessun errore
