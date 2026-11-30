# Pausa pranzo — dati per il sito del bar

I dati della "Pausa pranzo" si gestiscono dal pannello del menù (`/admin`, scheda **Sito bar**)
e stanno nel database Firestore del progetto **`zanzibar-torredepasseri`**.
Il sito del bar (zanzibartorre.com) li **legge senza login**: le regole (`firestore.rules`)
permettono a tutti di leggere queste collezioni e solo ai proprietari (Davide e Cristiano) di scriverle.

> Le nuove regole vanno **pubblicate a mano** nella console Firebase (Firestore → Regole),
> altrimenti il pannello dà "Permesso negato" e la lettura pubblica non funziona.

## Collezioni

### `lunchDishes` — un documento per piatto

| Campo | Tipo | Significato |
|---|---|---|
| `name` | testo (1–80) | Nome del piatto, es. "Amatriciana" |
| `group` | `"primo"` · `"secondo"` · `"contorno"` oppure l'ID di un documento di `lunchGroups` | Gruppo in cui mostrarlo |
| `price` | numero (0–1000) oppure `null` | Prezzo in euro. **`null` = sul sito nessun prezzo** |
| `available` | sì/no | **Solo i piatti con `true` vanno mostrati sul sito** (rotazione di ~15 giorni) |
| `hasPhoto` | sì/no | `true` se c'è una foto caricata dal pannello (in `lunchThumbs` e `lunchPhotos`) |
| `siteImage` | testo (`a-z`, `0-9`, `-`) o vuoto | Foto già presente nel sito del bar: `assets/img/<siteImage>-640.webp` e `-1280.webp` |
| `order` | numero | Posizione dentro il gruppo (1, 2, 3…): ordinare dal più piccolo |
| `createdAt`, `updatedAt` | data | Date di creazione e ultima modifica |

**Quale foto mostrare:** se `hasPhoto` è `true` vale la foto caricata dal pannello;
altrimenti, se `siteImage` non è vuoto, la foto del sito; altrimenti nessuna foto (icona).

### `lunchGroups` — i gruppi di piatti (Primi, Secondi, Contorni, Dolci…)

Il titolare crea, rinomina, sposta ed elimina i gruppi dal pannello (scheda **Sito bar** → **+ Nuovo gruppo**).

| Campo | Tipo | Significato |
|---|---|---|
| `name` | testo (1–40) | Nome del gruppo come va scritto sul sito, es. "Dolci" |
| `order` | numero | Posizione nell'elenco (1, 2, 3…): ordinare dal più piccolo |
| `createdAt`, `updatedAt` | data | Facoltative |

- **ID dei documenti:** `primo`, `secondo` e `contorno` per i tre gruppi di sempre; un ID automatico per quelli nuovi.
  Il campo `group` di ogni piatto contiene l'ID del suo gruppo.
- **Collezione vuota** (nessun gruppo mai modificato): valgono **Primi, Secondi, Contorni**, in quest'ordine.
  Alla prima modifica il pannello scrive i documenti di tutti i gruppi, quindi da quel momento l'elenco è completo
  (un gruppo eliminato, anche Contorni, non c'è più).
- **Primi e Secondi esistono sempre** (servono all'offerta "Primo + secondo + caffè"): se il loro documento manca,
  valgono "Primi" e "Secondi". Non si possono eliminare.
- Un gruppo si elimina solo quando è vuoto. Sul sito un gruppo **senza piatti disponibili non compare**.

### `lunchThumbs/{id del piatto}` — foto piccola per l'elenco
`data`: foto JPEG come data URL (`data:image/jpeg;base64,…`), quadrata 240×240 px, sotto i 25 KB.
Si può mostrare direttamente: `<img src="(data)">`.

### `lunchPhotos/{id del piatto}` — foto grande
`data`: foto JPEG come data URL, lato lungo 900 px, sotto i 150 KB.
**Da scaricare solo quando il cliente tocca la foto** (ogni foto è un documento da leggere a parte).

### `lunchSettings/main` — impostazioni (un solo documento)

Tutti i campi possono mancare (il documento nasce al primo salvataggio): usare i valori predefiniti.

| Campo | Tipo | Predefinito | Significato |
|---|---|---|---|
| `rotationChangedAt` | data | — | Ultimo cambio della disponibilità dei piatti |
| `offerActive` | sì/no | `false` | Offerta "Primo + secondo + caffè" attiva |
| `offerPrice` | numero o `null` | `null` | Prezzo dell'offerta. **Mostrare l'offerta solo se `offerActive` è `true` e il prezzo c'è** |
| `ordersActive` | sì/no | **`true`** | Prenotazioni online del pranzo attive. **Attive se non è `false`** (anche quando il campo manca) |
| `ordersFrom`, `ordersTo` | `"HH:MM"` (passi di 15 min) o `""` | `""` | Orario delle prenotazioni, es. `"11:30"` – `"14:00"` (ora italiana). **Vuoti = tutto l'orario di apertura del bar** |
| `ordersDays` | lista di numeri 0–6 | `[0,1,2,3,4,5,6]` | Giorni delle prenotazioni: 0 = domenica, 1 = lunedì … 6 = sabato. Lista vuota = nessun giorno |
| `updatedAt` | data | — | Ultima modifica |

**Prenotazioni online (dal 1/12/2026):** con almeno un piatto disponibile, i piatti si possono prenotare
se `ordersActive` **non è `false`** e oggi è in `ordersDays`. In tutti gli altri casi: niente prenotazioni,
solo il contatto WhatsApp.

**Orari che si possono scegliere:** se `ordersFrom` e `ordersTo` ci sono, quelli (compresi gli estremi);
altrimenti l'orario di apertura del bar di oggi (sul sito del bar: `config.js → orari`), mai oltre le 23:45.
Ogni 15 minuti, dal primo quarto d'ora almeno 30 minuti dopo adesso (ora italiana).

## Lettura pubblica con l'API REST (senza login, senza librerie)

Indirizzo base:

```
https://firestore.googleapis.com/v1/projects/zanzibar-torredepasseri/databases/(default)/documents
```

- Un documento: `GET …/documents/lunchSettings/main`
  (meglio `POST …/documents:batchGet`: se il documento non esiste risponde "missing" invece di un errore 404 in console)
- I gruppi: `GET …/documents/lunchGroups?pageSize=100`
- Una collezione: `GET …/documents/lunchDishes?pageSize=300`
- Solo i piatti disponibili: `POST …/documents:runQuery` con il filtro su `available`
  (nel codice qui sotto). L'ordinamento si fa nel browser, così non serve creare indici.

Si può aggiungere `?key=<apiKey>` (la chiave pubblica di `firebase-config.js`), ma non è obbligatoria.
Firestore restituisce i valori "incartati" per tipo (`stringValue`, `integerValue`, `doubleValue`,
`booleanValue`, `nullValue`, `timestampValue`, `arrayValue`): la funzione `plain()` li trasforma in valori normali.

```js
const FS = "https://firestore.googleapis.com/v1/projects/zanzibar-torredepasseri/databases/(default)/documents";

// { stringValue: "x" } → "x", { integerValue: "3" } → 3, { nullValue: null } → null …
function plain(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(plain);
  if ("mapValue" in v) return fields(v.mapValue.fields);
  return undefined;
}
function fields(f) {
  const out = {};
  for (const k in f || {}) out[k] = plain(f[k]);
  return out;
}

// Piatti disponibili, divisi per gruppo e ordinati
async function piattiDisponibili() {
  const res = await fetch(FS + ":runQuery", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: "lunchDishes" }],
      where: { fieldFilter: { field: { fieldPath: "available" }, op: "EQUAL", value: { booleanValue: true } } }
    } })
  });
  if (!res.ok) throw new Error("Firestore " + res.status);
  const rows = await res.json();
  const piatti = rows.filter((r) => r.document).map((r) => ({
    id: r.document.name.split("/").pop(),
    ...fields(r.document.fields)
  }));
  const ordina = (a, b) => (a.order - b.order) || a.name.localeCompare(b.name, "it");
  return {
    primi: piatti.filter((p) => p.group === "primo").sort(ordina),
    secondi: piatti.filter((p) => p.group === "secondo").sort(ordina),
    contorni: piatti.filter((p) => p.group === "contorno").sort(ordina)
  };
}

// Impostazioni con i valori predefiniti
async function impostazioniPranzo() {
  const res = await fetch(FS + "/lunchSettings/main");
  const s = res.ok ? fields((await res.json()).fields) : {};   // 404 = non ancora salvate
  return {
    offerActive: s.offerActive === true,
    offerPrice: typeof s.offerPrice === "number" ? s.offerPrice : null,
    ordersActive: s.ordersActive !== false,   // campo mancante = attive
    ordersFrom: s.ordersFrom || "",
    ordersTo: s.ordersTo || "",
    ordersDays: Array.isArray(s.ordersDays) ? s.ordersDays : [0, 1, 2, 3, 4, 5, 6]
  };
}

// Foto piccola (per l'elenco) e grande (solo al tocco): restituiscono il data URL o null
async function foto(collezione, id) {   // collezione: "lunchThumbs" oppure "lunchPhotos"
  const res = await fetch(FS + "/" + collezione + "/" + encodeURIComponent(id));
  return res.ok ? fields((await res.json()).fields).data || null : null;
}

// Gruppi nell'ordine giusto (con i predefiniti se la collezione è vuota)
const PREDEFINITI = [
  { id: "primo", name: "Primi", order: 1 },
  { id: "secondo", name: "Secondi", order: 2 },
  { id: "contorno", name: "Contorni", order: 3 }
];
async function gruppiPranzo() {
  const res = await fetch(FS + "/lunchGroups?pageSize=100");
  const docs = res.ok ? ((await res.json()).documents || []) : [];
  let gruppi = docs.map((d) => ({ id: d.name.split("/").pop(), ...fields(d.fields) }))
    .filter((g) => typeof g.name === "string" && g.name.trim());
  if (!gruppi.length) return PREDEFINITI;
  // Primi e Secondi ci sono sempre
  PREDEFINITI.slice(0, 2).forEach((p) => { if (!gruppi.some((g) => g.id === p.id)) gruppi.push(p); });
  return gruppi.sort((a, b) => (a.order - b.order) || a.name.localeCompare(b.name, "it"));
}
// Poi: per ogni gruppo, i piatti con p.group === gruppo.id (un gruppo senza piatti non si mostra)
```

Esempio d'uso:

```js
const { primi, secondi, contorni } = await piattiDisponibili();
const imp = await impostazioniPranzo();
const mostraOfferta = imp.offerActive && imp.offerPrice !== null;                        // "Primo + secondo + caffè"
const oggi = new Date().getDay();   // sul sito del bar si usa il giorno in ora italiana (Europe/Rome)
const prenotabile = imp.ordersActive && imp.ordersDays.includes(oggi);   // orari: ordersFrom/To oppure apertura del bar
const prezzo = (p) => (p.price === null ? "" : "€ " + p.price.toFixed(2).replace(".", ","));
const src = async (p) => p.hasPhoto ? await foto("lunchThumbs", p.id)
  : p.siteImage ? "assets/img/" + p.siteImage + "-640.webp" : null;
```

**Privacy:** queste letture vanno a `firestore.googleapis.com` (Google). Nel sito del bar vanno
indicate nella privacy (Firebase è già tra i servizi esterni) e, se si vuole zero richieste al caricamento,
si possono fare solo quando la sezione `#pranzo` sta per comparire sullo schermo.
