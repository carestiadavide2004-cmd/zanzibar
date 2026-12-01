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

# Decisioni — Gruppi di piatti (lunchGroups)

- ID dei gruppi: "primo", "secondo", "contorno" per i tre di sempre (i 37 piatti importati non cambiano); ID automatico per quelli nuovi.
- Finché lunchGroups è vuoto valgono Primi, Secondi, Contorni (in quest'ordine). Alla prima modifica dei gruppi
  (nuovo, rinomina, sposta, elimina) il pannello scrive i documenti di tutti i gruppi dell'elenco nella stessa operazione:
  così l'elenco nel database è completo e un gruppo eliminato (anche Contorni) non "ritorna".
- Primi e Secondi esistono sempre, anche se manca il loro documento: servono all'offerta. Le regole ne vietano l'eliminazione.
- Un gruppo si elimina solo se non ha piatti (controllo del pannello: le regole non possono contare i piatti).
- Nelle regole il gruppo nuovo si verifica con existsAfter: gruppo e piatto si possono creare nella stessa operazione.
- ID dei gruppi limitato a lettere, cifre, "-" e "_" (max 40): niente "/" nei percorsi delle regole.
- "+ Nuovo gruppo" sta in alto accanto a "+ Piatto". Il nome si cambia con la matita accanto al titolo del gruppo
  (sempre visibile); frecce e cestino dei gruppi seguono la regola dei piatti (sul telefono solo in "Ordina o elimina").
- Il pulsante "Ordina o elimina piatti" ora si chiama "Ordina o elimina" (vale anche per i gruppi).
- Nel modulo del piatto il gruppo si sceglie da un menu (con tanti gruppi i tre pulsanti non bastavano più);
  il "+" accanto apre la stessa finestra "Nuovo gruppo" e il gruppo creato resta già scelto.
- La finestra del gruppo gestisce da sola il ritorno del focus (può aprirsi sopra il modulo del piatto),
  senza toccare openLayer di admin.js. In admin.js cambia solo il ?v= di pranzo.js.
- Nomi dei gruppi: spazi doppi tolti, niente doppioni (senza distinguere maiuscole e minuscole).

# Decisioni — Prenotazioni online (1/12/2026)

- ordersActive mancante = prenotazioni attive (il pannello mostra l'interruttore acceso). Si sospendono solo con false.
- Nessun giorno scelto = nessun giorno prenotabile: lo stato lo dice ("Nessun giorno scelto") e il salvataggio avvisa.
- "Dalle" senza "Alle" (o il contrario) resta un errore: o tutti e due o nessuno.
- Le regole non cambiano: accettavano già "" per gli orari e un sì/no per ordersActive.

# Decisioni — Foto indicative (1/12/2026)

- Fonte: Pexels. unsplash.com e la ricerca di pexels.com bloccano i programmi automatici (pagine anti-robot): non le aggiro.
  Le foto si trovano con la ricerca web, l'autore si legge dalla pagina della foto, il file si scarica da images.pexels.com.
- Voci prese dal database vero (45, lettura pubblica come un cliente qualsiasi) + i nomi di data.js per la riserva.
- Una foto diversa per voce; se non c'è una foto credibile la voce resta senza (meglio il segnaposto che una foto sbagliata).
- Scelte guardando le foto: scartate quelle con bandiere, scritte, loghi (es. carta stampata, bicchiere con marchio) o che non mostrano il piatto.
- Una foto senza pagina verificabile (licenza e autore non leggibili) è stata scartata.
- Gin (Dyro, Gin Mare, Bulldog…): sono marchi, una foto di gin tonic generica non li rappresenta → senza foto.
- Spritz particolari (Venturo, Beer, Ginger, Watermelon): nessuna foto credibile come spritz → senza foto.
- Nomi dei file senza "(5 pz)": es. img/menu/nuggets-di-pollo-640.webp. Ritaglio 4:3 al centro, WebP q78 (640) e q72 (1280).
- foto-menu.js: l'ID vince sul nome; il nome vale per data.js e per voci ricreate (es. menù reimportato con ID nuovi).
- Scheda: la scritta "Foto indicativa" compare anche nella foto a tutto schermo (sennò sembrerebbe il piatto vero).
- Sul telefono la foto indicativa usa un riquadro 4:3 (le foto sono 4:3); le foto del pannello restano nel riquadro 4:5 di prima.
- Se la foto del pannello non si scarica, la scheda prova la foto indicativa.
- Pannello: la foto indicativa è solo un'anteprima (elemento a parte, non entra nel salvataggio). Compare se la voce non ha
  una foto caricata, anche dopo "Rimuovi" (è quella che i clienti vedranno). Le voci nuove non la mostrano.
- Frase sotto la foto nel pannello aggiornata: ora tutte le voci si aprono, non solo quelle con foto.
- Mango Spritz: ritaglio spostato in alto (al centro il bicchiere restava tagliato).
