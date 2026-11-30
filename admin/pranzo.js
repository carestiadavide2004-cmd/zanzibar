/* ==========================================================
   Zanzibar — pannello, scheda "Sito bar" → Pausa pranzo
   I dati servono al sito del bar (zanzibartorre.com), che li legge senza login.
   Collezioni (dettagli in PRANZO-DATI.md):
     "lunchDishes"   { name, group ("primo" | "secondo" | "contorno"), price (euro o null), available,
                       hasPhoto, siteImage, order }
     "lunchThumbs"   { data } → foto piccola (240 px, sotto i 25 KB), stesso ID del piatto
     "lunchPhotos"   { data } → foto grande (900 px, sotto i 150 KB), stesso ID del piatto
     "lunchSettings/main" { rotationChangedAt, offerActive, offerPrice, ordersActive, ordersFrom, ordersTo, ordersDays }
   ========================================================== */
import {
  collection, doc, getDocs, onSnapshot, setDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

const GROUPS = [
  { key: "primo", title: "Primi", add: "un primo" },
  { key: "secondo", title: "Secondi", add: "un secondo" },
  { key: "contorno", title: "Contorni", add: "un contorno" }
];
const GROUP_KEYS = GROUPS.map((g) => g.key);

// Foto già presenti nel sito del bar (assets/img/<nome>-640.webp e -1280.webp)
const SITE_IMG = "https://zanzibartorre.com/assets/img/";
const ROTATION_DAYS = 15;
const DAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Gio"], [5, "Ven"], [6, "Sab"], [0, "Dom"]];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// Foto: piccola quadrata per l'elenco, grande per vederla toccandola
const THUMB = { side: 240, square: true, maxBytes: 25 * 1024 };
const LARGE = { side: 900, square: false, maxBytes: 150 * 1024 };

// "Importa i piatti della pausa pranzo": esattamente questi, in quest'ordine,
// tutti senza prezzo e non disponibili. Il secondo valore è la foto già presente nel sito del bar.
const IMPORT_LIST = {
  primo: [
    ["Amatriciana", "pranzo-amatriciana"],
    ["Penne all'arrabbiata"],
    ["Gnocchi al sugo", "pranzo-gnocchi"],
    ["Chitarra al ragù"],
    ["Timballo al ragù"],
    ["Timballo bianco funghi e piselli"],
    ["Timballo bianco carciofi"],
    ["Pasta al forno"],
    ["Cannelloni ricotta e spinaci"],
    ["Parmigiana"],
    ["Trofie zucca"],
    ["Mezze maniche broccoli e salsiccia"],
    ["Fettuccine alla boscaiola"],
    ["Sagne e ceci", "pranzo-sagne-ceci"],
    ["Sagne e fagioli", "pranzo-sagne-fagioli"],
    ["Zucca, speck e gorgonzola"],
    ["Orecchiette alle cime di rapa", "pranzo-orecchiette"]
  ],
  secondo: [
    ["Pallotte (5 pz)"],
    ["Scamorza porcini e guanciale"],
    ["Spinacine cotoletta"],
    ["Pollo al forno", "pranzo-pollo"],
    ["Galletto Vallespluga"],
    ["Salsiccia (2 pz)", "pranzo-salsicce"],
    ["Spezzatino di vitello"],
    ["Spezzatino di tacchino"],
    ["Capocollo di maiale cbt"],
    ["Polpette", "pranzo-polpette"],
    ["Coscia di tacchino arrosto"],
    ["Arrosto di maiale"],
    ["Pancetta porchettata"],
    ["Hamburger", "pranzo-hamburger"],
    ["Rollè di tacchino", "pranzo-rolle"]
  ],
  contorno: [
    ["Patate al forno"],
    ["Cicoria ripassata / spinaci / bieta"],
    ["Insalata verde"],
    ["Verdure grigliate"],
    ["Purè di patate"]
  ]
};

const money = (n) => Number(n).toFixed(2).replace(".", ",");
const hasPrice = (v) => typeof v === "number" && isFinite(v);
const byOrder = (a, b) => ((Number(a.order) || 0) - (Number(b.order) || 0)) || String(a.name).localeCompare(String(b.name), "it");
const nextOrder = (list) => list.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0) + 1;

// "8,50" → 8.5 · vuoto → null · non valido → NaN
function parsePrice(text) {
  const t = String(text).replace(/[\s€]/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : NaN;
}

const pad = (n) => String(n).padStart(2, "0");
const TIMES = Array.from({ length: 96 }, (_, i) => pad(Math.floor(i / 4)) + ":" + pad((i % 4) * 15));

function daysText(list) {
  const set = new Set(list);
  if (set.size === 7) return "tutti i giorni";
  if (!set.size) return "nessun giorno";
  return DAYS.filter(([d]) => set.has(d)).map(([, l]) => l).join(", ");
}

export function initPranzo(ctx) {
  const {
    db, showToast, reportError, friendlyError, confirmed, askConfirm, openLayer, closeLayer,
    loadImage, toBlob, blobToDataURL, esc
  } = ctx;

  const dishesCol = collection(db, "lunchDishes");
  const thumbsCol = collection(db, "lunchThumbs");
  const settingsRef = doc(db, "lunchSettings", "main");

  let dishes = [];
  let thumbs = {};
  let settings = {};
  let loaded = false;
  let filter = "all";

  /* ---------- Schede "Sito bar" / "Menù" ---------- */
  const tabs = $$(".tabs__btn");
  const panes = { bar: $("#paneBar"), menu: $("#paneMenu") };

  function showTab(name, focus = false) {
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    Object.entries(panes).forEach(([k, el]) => { el.hidden = k !== name; });
  }
  tabs.forEach((t) => {
    t.addEventListener("click", () => {
      if (t.getAttribute("aria-selected") === "true") return;
      showTab(t.dataset.tab);
      window.scrollTo(0, 0);
    });
    t.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const i = tabs.indexOf(t);
      const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      showTab(next.dataset.tab, true);
    });
  });

  /* ---------- Dati in tempo reale ---------- */
  function listen() {
    showTab("menu");   // all'accesso si apre sempre il menù
    loaded = false;
    $("#lunchGroups").innerHTML = '<p class="muted lunch-loading">Caricamento dei piatti…</p>';
    const onError = (err) => {
      console.error("[admin] Pausa pranzo:", err);
      showToast(friendlyError(err), true);
    };
    return [
      onSnapshot(dishesCol, (snap) => {
        dishes = snap.docs.map((d) => ({ ...d.data({ serverTimestamps: "estimate" }), id: d.id })).sort(byOrder);
        loaded = true;
        render();
      }, onError),
      onSnapshot(thumbsCol, (snap) => {
        thumbs = {};
        snap.docs.forEach((d) => { const v = d.data().data; if (typeof v === "string") thumbs[d.id] = v; });
        if (loaded) renderList();
      }, onError),
      onSnapshot(settingsRef, (snap) => {
        settings = snap.exists() ? snap.data({ serverTimestamps: "estimate" }) : {};
        renderRotation();
        fillOffer();
        fillOrders();
      }, onError)
    ];
  }

  const ofGroup = (g) => dishes.filter((d) => d.group === g);
  const dishById = (id) => dishes.find((d) => d.id === id);

  function render() {
    renderRotation();
    renderList();
  }

  /* ---------- Ultimo cambio della rotazione ---------- */
  function renderRotation() {
    const ts = settings.rotationChangedAt;
    const date = ts && typeof ts.toDate === "function" ? ts.toDate() : null;
    const el = $("#lunchRotationDate");
    let warn = false;
    if (date) {
      const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const days = Math.round((startOf(new Date()) - startOf(date)) / 86400000);
      const ago = days <= 0 ? "oggi" : days === 1 ? "ieri" : days + " giorni fa";
      el.textContent = date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }) + " (" + ago + ")";
      warn = Date.now() - date.getTime() > ROTATION_DAYS * 86400000;
    } else {
      el.textContent = "non ancora registrato";
    }
    $("#lunchRotationWarn").hidden = !warn;
    $("#lunchRotation").classList.toggle("is-late", warn);
    const n = dishes.filter((d) => d.available === true).length;
    $("#lunchCount").textContent = loaded && dishes.length
      ? `${n} ${n === 1 ? "piatto disponibile" : "piatti disponibili"} su ${dishes.length}`
      : "";
  }

  /* ---------- Elenco dei piatti ---------- */
  const icons = {
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'
  };
  const iconBtn = (action, icon, label, disabled = false) =>
    `<button type="button" class="icon-btn${action === "lunch-delete" ? " icon-btn--danger" : ""}" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}"${disabled ? " disabled" : ""}>${icons[icon]}</button>`;

  // Miniatura: foto caricata dal pannello, altrimenti quella del sito del bar, altrimenti l'iniziale
  function thumbHtml(d) {
    if (d.hasPhoto && thumbs[d.id]) return `<img src="${esc(thumbs[d.id])}" alt="" width="56" height="56">`;
    if (d.siteImage) return `<img src="${esc(SITE_IMG + d.siteImage)}-640.webp" alt="" width="56" height="56" loading="lazy" decoding="async">`;
    return `<span class="lrow__initial" aria-hidden="true">${esc(String(d.name || "?").charAt(0))}</span>`;
  }

  function rowHtml(d, pos, total) {
    const on = d.available === true;
    const photo = d.hasPhoto ? "Foto" : d.siteImage ? "Foto del sito" : "";
    return `
      <div class="lrow${on ? "" : " is-off"}" data-id="${esc(d.id)}">
        <button type="button" class="lrow__main" data-action="lunch-edit" aria-label="Modifica ${esc(d.name)}">
          <span class="lrow__thumb">${thumbHtml(d)}</span>
          <span class="lrow__text">
            <span class="lrow__name">${esc(d.name)}</span>
            <span class="lrow__meta">
              <span class="row__price${hasPrice(d.price) ? "" : " is-empty"}">${hasPrice(d.price) ? "€ " + money(d.price) : "Senza prezzo"}</span>
              ${photo ? `<span class="badge badge--soft">${photo}</span>` : ""}
            </span>
          </span>
        </button>
        <div class="lrow__side">
          <label class="switch switch--row">
            <input type="checkbox" data-action="lunch-available"${on ? " checked" : ""}>
            <span class="switch__track" aria-hidden="true"></span>
            <span class="switch__label">Disponibile<span class="sr-only">: ${esc(d.name)}</span></span>
          </label>
          <div class="lrow__actions">
            ${filter === "all" ? iconBtn("lunch-up", "up", `Sposta su ${d.name}`, pos === 0) + iconBtn("lunch-down", "down", `Sposta giù ${d.name}`, pos === total - 1) : ""}
            ${iconBtn("lunch-delete", "trash", `Elimina ${d.name}`)}
          </div>
        </div>
      </div>`;
  }

  function renderList() {
    if (!loaded) return;
    const empty = dishes.length === 0;
    $("#lunchEmpty").hidden = !empty;
    $("#lunchToolbar").hidden = empty;
    const onlyAvailable = filter === "available";
    let shown = 0;
    $("#lunchGroups").innerHTML = empty ? "" : GROUPS.map((g) => {
      const all = ofGroup(g.key);
      const list = onlyAvailable ? all.filter((d) => d.available === true) : all;
      if (onlyAvailable && !list.length) return "";
      shown += list.length;
      const n = all.filter((d) => d.available === true).length;
      return `
        <section class="group lgroup" data-group="${g.key}">
          <header class="lgroup__head">
            <h2 class="lgroup__title">${g.title}</h2>
            <span class="lgroup__count">${n} su ${all.length} disponibili</span>
          </header>
          <div class="group__rows">${list.map((d) => rowHtml(d, all.indexOf(d), all.length)).join("") ||
            `<p class="group__empty">Nessun piatto in questo gruppo.</p>`}</div>
          ${onlyAvailable ? "" : `<button type="button" class="group__add" data-action="lunch-add">+ Aggiungi ${g.add}</button>`}
        </section>`;
    }).join("");
    $("#lunchNoResults").hidden = empty || !onlyAvailable || shown > 0;
    // dati di piatti senza gruppo valido (non dovrebbe succedere: le regole lo impediscono)
    const others = dishes.filter((d) => !GROUP_KEYS.includes(d.group));
    if (others.length) console.warn("[admin] Piatti con gruppo non valido:", others.map((d) => d.id));
  }

  $$('input[name="lunchFilter"]').forEach((r) => r.addEventListener("change", () => {
    filter = r.value;
    renderList();
  }));

  const groupsEl = $("#lunchGroups");

  // Telefono: frecce e cestino compaiono solo in modalità "Ordina o elimina" (righe più corte)
  const sortBtn = $("#lunchSortBtn");
  sortBtn.addEventListener("click", () => {
    const on = sortBtn.getAttribute("aria-pressed") !== "true";
    sortBtn.setAttribute("aria-pressed", on ? "true" : "false");
    sortBtn.textContent = on ? "Fatto" : "Ordina o elimina piatti";
    groupsEl.classList.toggle("is-sorting", on);
  });
  groupsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn || btn.disabled) return;
    const row = btn.closest(".lrow");
    const dish = row ? dishById(row.dataset.id) : null;
    const group = btn.closest(".lgroup");
    switch (btn.dataset.action) {
      case "lunch-edit": return dish && openForm(dish);
      case "lunch-up": return dish && reorder(dish, -1);
      case "lunch-down": return dish && reorder(dish, 1);
      case "lunch-delete": return dish && askDelete(dish);
      case "lunch-add": return group && openForm(null, group.dataset.group);
    }
  });
  groupsEl.addEventListener("change", (e) => {
    const box = e.target.closest('input[data-action="lunch-available"]');
    if (!box) return;
    const dish = dishById(box.closest(".lrow").dataset.id);
    if (dish) setAvailable(dish, box.checked, box);
  });

  // Ogni cambio di disponibilità aggiorna anche la data dell'ultimo cambio della rotazione
  const touchRotation = (batch) =>
    batch.set(settingsRef, { rotationChangedAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });

  async function setAvailable(dish, available, box) {
    box.disabled = true;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "lunchDishes", dish.id), { available, updatedAt: serverTimestamp() });
      touchRotation(batch);
      await confirmed(batch.commit());
      showToast(`"${dish.name}" ${available ? "disponibile" : "non disponibile"}`);
    } catch (err) {
      box.checked = !available;
      reportError("Cambio disponibilità", err);
    } finally {
      box.disabled = false;
    }
  }

  // Scambia il piatto con il vicino del suo gruppo e riscrive le posizioni 1, 2, 3… solo dove cambiano
  async function reorder(dish, dir) {
    const arr = ofGroup(dish.group);
    const i = arr.indexOf(dish);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    const batch = writeBatch(db);
    let changes = 0;
    arr.forEach((x, k) => {
      if (Number(x.order) !== k + 1) {
        batch.update(doc(db, "lunchDishes", x.id), { order: k + 1, updatedAt: serverTimestamp() });
        changes++;
      }
    });
    if (!changes) return;
    try {
      await confirmed(batch.commit());
    } catch (err) {
      reportError("Riordino piatti", err);
    }
  }

  function askDelete(dish) {
    askConfirm({
      title: "Eliminare il piatto?",
      text: `"${dish.name}" verrà eliminato dall'elenco, insieme alla sua foto. Non si può annullare. ` +
        "Se per ora non lo prepari, basta spegnere “Disponibile”.",
      ok: "Elimina",
      run: async () => {
        const batch = writeBatch(db);
        batch.delete(doc(db, "lunchDishes", dish.id));
        batch.delete(doc(db, "lunchThumbs", dish.id));
        batch.delete(doc(db, "lunchPhotos", dish.id));
        if (dish.available === true) touchRotation(batch);
        await confirmed(batch.commit());
        showToast(`"${dish.name}" eliminato`);
      }
    });
  }

  /* ---------- Importazione della lista dei piatti ---------- */
  function askImport() {
    if (!loaded) return;
    if (dishes.length) {
      showToast("L'importazione funziona solo quando l'elenco dei piatti è vuoto.", true);
      return;
    }
    const n = GROUP_KEYS.map((k) => IMPORT_LIST[k].length);
    askConfirm({
      title: "Importare i piatti?",
      text: `Verranno creati ${n[0] + n[1] + n[2]} piatti (${n[0]} primi, ${n[1]} secondi, ${n[2]} contorni), ` +
        "tutti senza prezzo e non disponibili. Poi scegli tu quali ci sono in questa rotazione.",
      ok: "Importa",
      run: async () => {
        // ricontrolla sul database che l'elenco sia davvero vuoto
        const snap = await confirmed(getDocs(dishesCol));
        if (!snap.empty) {
          showToast("L'elenco non è più vuoto: importazione annullata.", true);
          return;
        }
        const batch = writeBatch(db);
        GROUP_KEYS.forEach((group) => {
          IMPORT_LIST[group].forEach(([name, siteImage], i) => {
            batch.set(doc(dishesCol), {
              name, group, price: null, available: false, hasPhoto: false,
              siteImage: siteImage || "", order: i + 1,
              createdAt: serverTimestamp(), updatedAt: serverTimestamp()
            });
          });
        });
        await confirmed(batch.commit(), 30000);
        showToast(`Importati ${n[0] + n[1] + n[2]} piatti`);
      }
    });
  }
  $$("[data-lunch-import]").forEach((b) => b.addEventListener("click", askImport));

  /* ---------- Compressione della foto in due misure ---------- */
  async function encode(img, { side, square, maxBytes }) {
    const w = img.naturalWidth, h = img.naturalHeight;
    let sx = 0, sy = 0, sw = w, sh = h;
    if (square) {   // ritaglio quadrato centrale, come le foto del sito del bar
      const m = Math.min(w, h);
      sx = (w - m) / 2; sy = (h - m) / 2; sw = sh = m;
    }
    let scale = Math.min(1, side / Math.max(sw, sh));
    const canvas = document.createElement("canvas");
    const c = canvas.getContext("2d");
    for (let round = 0; round < 6; round++) {
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      c.fillStyle = "#fff";
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.imageSmoothingQuality = "high";
      c.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      for (const q of [0.82, 0.74, 0.66, 0.58, 0.5]) {
        const blob = await toBlob(canvas, q);
        if (blob && blob.size <= maxBytes) {
          return { dataUrl: await blobToDataURL(blob), bytes: blob.size, width: canvas.width, height: canvas.height };
        }
      }
      scale *= 0.85;
    }
    throw { code: "photo/too-large" };
  }

  async function compressLunchPhoto(file) {
    if (!file || !/^image\//.test(file.type || "image/")) throw { code: "photo/not-image" };
    if (file.size > 40 * 1024 * 1024) throw { code: "photo/too-large-file" };
    const img = await loadImage(file);
    const small = await encode(img, THUMB);
    const large = await encode(img, LARGE);
    return { small, large };
  }

  /* ---------- Form del piatto ---------- */
  const drawer = $("#lunchDrawer");
  const form = $("#lunchForm");
  const F = form.elements;
  const formMsg = $("#lunchFormMsg");
  const saveBtn = $("#lunchSaveBtn");
  const photoBox = $("#lPhotoBox");
  const photoImg = $("#lPhotoImg");
  const photoInput = $("#lPhoto");
  const photoHint = $("#lPhotoHint");
  const photoRemove = $("#lPhotoRemove");
  const PHOTO_HINT = photoHint.textContent;
  let editing = null;
  // next: undefined = foto invariata · { small, large } = nuova · null = da togliere
  let photo = { next: undefined, token: 0 };
  let siteImage = "";

  form.addEventListener("input", (e) => {
    e.target.classList.remove("is-invalid");
    if (!$(".is-invalid", form)) formMsg.textContent = "";
  });

  function setHint(text, kind) {
    photoHint.textContent = text;
    photoHint.classList.toggle("is-ok", kind === "ok");
    photoHint.classList.toggle("is-error", kind === "error");
  }
  function setBusy(on) {
    photoBox.classList.toggle("is-busy", on);
    $("#lPhotoBusy").hidden = !on;
  }
  // Cosa mostra l'anteprima: "own" (foto caricata dal pannello), "site" (foto del sito del bar) o niente
  function previewKind() {
    if (photo.next) return "own";
    if (photo.next === undefined && editing && editing.hasPhoto) return "own";
    return siteImage ? "site" : "";
  }
  function showPreview() {
    const kind = previewKind();
    let src = "";
    if (kind === "own") src = photo.next ? photo.next.small.dataUrl : thumbs[editing.id] || "";
    else if (kind === "site") src = SITE_IMG + siteImage + "-640.webp";
    photoBox.classList.toggle("has-photo", !!kind);
    photoImg.hidden = !src;
    if (src) photoImg.src = src; else photoImg.removeAttribute("src");
    $("#lPhotoEmpty").hidden = !!src;
    photoRemove.hidden = !kind;
    photoRemove.textContent = kind === "site" ? "Non usarla" : "Rimuovi";
    $("#lPhotoPickLabel").textContent = kind ? "Sostituisci" : "Scegli foto";
  }

  function openForm(dish, group) {
    editing = dish;
    form.reset();
    formMsg.textContent = "";
    $$(".is-invalid", form).forEach((el) => el.classList.remove("is-invalid"));
    $("#lunchFormEyebrow").textContent = dish ? "Modifica piatto" : "Nuovo piatto";
    $("#lunchFormTitle").textContent = dish ? dish.name : "Pausa pranzo";
    saveBtn.textContent = dish ? "Salva" : "Aggiungi";
    const d = dish || {};
    F.name.value = d.name || "";
    F.group.value = GROUP_KEYS.includes(d.group) ? d.group : GROUP_KEYS.includes(group) ? group : "primo";
    F.price.value = hasPrice(d.price) ? money(d.price) : "";
    F.available.checked = dish ? d.available === true : false;
    photo = { next: undefined, token: photo.token + 1 };
    siteImage = d.siteImage || "";
    photoInput.value = "";
    setBusy(false);
    setHint(siteImage && !d.hasPhoto ? "Questa è la foto del sito del bar. Puoi sostituirla con una tua." : PHOTO_HINT);
    showPreview();
    openLayer(drawer, F.name);
  }
  const closeForm = () => closeLayer(drawer, 700);

  $("#lunchNewBtn").addEventListener("click", () => openForm(null));
  $("#lunchEmptyNew").addEventListener("click", () => openForm(null));
  $$("[data-close-lunch]").forEach((el) => el.addEventListener("click", closeForm));
  document.addEventListener("keydown", (e) => {
    // se è aperta la finestra di conferma, la chiude admin.js
    if (e.key === "Escape" && !drawer.hidden && $("#confirmDialog").hidden) closeForm();
  });

  photoInput.addEventListener("change", async () => {
    const file = photoInput.files && photoInput.files[0];
    if (!file) return;
    const token = photo.token;
    setBusy(true);
    setHint("Compressione della foto…");
    try {
      const out = await compressLunchPhoto(file);
      if (token !== photo.token) return;
      photo.next = out;
      showPreview();
      setHint(`Foto pronta (piccola ${Math.round(out.small.bytes / 1024)} KB, grande ${out.large.width}×${out.large.height} px ` +
        `${Math.round(out.large.bytes / 1024)} KB). Verrà salvata con "Salva".`, "ok");
    } catch (err) {
      if (token !== photo.token) return;
      console.error("[admin] Foto del piatto non valida:", err);
      setHint(friendlyError(err), "error");
    } finally {
      if (token === photo.token) setBusy(false);
      photoInput.value = "";
    }
  });

  photoRemove.addEventListener("click", () => {
    if (previewKind() === "own") {
      photo.next = null;
      setHint(editing && editing.hasPhoto ? 'La foto verrà rimossa quando premi "Salva".' : PHOTO_HINT, editing && editing.hasPhoto ? "ok" : undefined);
    } else {
      siteImage = "";
      setHint('La foto del sito non verrà più usata per questo piatto (quando premi "Salva").', "ok");
    }
    showPreview();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    formMsg.textContent = "";
    const name = F.name.value.trim();
    const group = GROUP_KEYS.includes(F.group.value) ? F.group.value : "primo";
    const price = parsePrice(F.price.value);
    const errors = [];
    F.name.classList.toggle("is-invalid", !name);
    if (!name) errors.push("il nome del piatto");
    F.price.classList.toggle("is-invalid", Number.isNaN(price));
    if (Number.isNaN(price)) errors.push("un prezzo valido (es. 8,50) oppure lascialo vuoto");
    if (errors.length) { formMsg.textContent = "Inserisci " + errors.join(" e ") + "."; return; }
    if (photoBox.classList.contains("is-busy")) { formMsg.textContent = "Attendi che la foto sia pronta."; return; }

    const hadPhoto = !!(editing && editing.hasPhoto);
    const photoChanged = photo.next !== undefined && (photo.next !== null || hadPhoto);
    if (photoChanged && !navigator.onLine) {
      formMsg.textContent = reportError("Salvataggio foto", { code: "photo/offline" });
      return;
    }
    const available = F.available.checked;
    const keepOrder = editing && editing.group === group;
    const data = {
      name, group, price, available,
      hasPhoto: photo.next !== undefined ? !!photo.next : hadPhoto,
      siteImage,
      order: keepOrder ? Number(editing.order) || 0 : nextOrder(ofGroup(group)),
      createdAt: (editing && editing.createdAt) || serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    saveBtn.disabled = true;
    const label = saveBtn.textContent;
    saveBtn.textContent = "Salvataggio…";
    try {
      // piatto e foto insieme: o tutto o niente
      const batch = writeBatch(db);
      const ref = editing ? doc(db, "lunchDishes", editing.id) : doc(dishesCol);
      batch.set(ref, data);
      if (photoChanged) {
        const tRef = doc(db, "lunchThumbs", ref.id);
        const pRef = doc(db, "lunchPhotos", ref.id);
        if (photo.next) {
          batch.set(tRef, { data: photo.next.small.dataUrl, updatedAt: serverTimestamp() });
          batch.set(pRef, { data: photo.next.large.dataUrl, updatedAt: serverTimestamp() });
        } else {
          batch.delete(tRef);
          batch.delete(pRef);
        }
      }
      if (editing ? editing.available !== available : available) touchRotation(batch);
      await confirmed(batch.commit(), photoChanged ? 30000 : 15000);
      showToast(editing ? `"${name}" aggiornato` : `"${name}" aggiunto ai piatti`);
      closeForm();
    } catch (err) {
      formMsg.textContent = reportError("Salvataggio piatto", err);
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = label;
    }
  });

  /* ---------- Offerta menù ---------- */
  const offerForm = $("#offerForm");
  const O = offerForm.elements;
  let offerDirty = false;
  offerForm.addEventListener("input", (e) => { offerDirty = true; e.target.classList.remove("is-invalid"); });

  function offerStateText(active, price) {
    if (!active) return "Spenta";
    return hasPrice(price) ? "Attiva · € " + money(price) : "Attiva ma senza prezzo: non compare";
  }
  function fillOffer() {
    $("#offerState").textContent = offerStateText(settings.offerActive === true, settings.offerPrice);
    if (offerDirty) return;   // non cancella quello che si sta scrivendo
    O.offerActive.checked = settings.offerActive === true;
    O.offerPrice.value = hasPrice(settings.offerPrice) ? money(settings.offerPrice) : "";
  }

  offerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#offerMsg");
    msg.textContent = "";
    msg.classList.remove("is-ok");
    const price = parsePrice(O.offerPrice.value);
    if (Number.isNaN(price)) {
      O.offerPrice.classList.add("is-invalid");
      msg.textContent = "Scrivi un prezzo valido (es. 10,00) oppure lascialo vuoto.";
      return;
    }
    const btn = $("#offerSave");
    btn.disabled = true;
    try {
      await confirmed(setDoc(settingsRef, { offerActive: O.offerActive.checked, offerPrice: price, updatedAt: serverTimestamp() }, { merge: true }));
      offerDirty = false;
      fillOffer();
      showToast("Offerta salvata");
      if (O.offerActive.checked && price === null) {
        msg.classList.add("is-ok");
        msg.textContent = "Salvata. Senza prezzo l'offerta non compare sul sito.";
      }
    } catch (err) {
      msg.textContent = reportError("Salvataggio offerta", err);
    } finally {
      btn.disabled = false;
    }
  });

  /* ---------- Ordini online ---------- */
  const ordersForm = $("#ordersForm");
  const R = ordersForm.elements;
  let ordersDirty = false;
  const timeOptions = '<option value="">—</option>' + TIMES.map((t) => `<option value="${t}">${t}</option>`).join("");
  R.ordersFrom.innerHTML = timeOptions;
  R.ordersTo.innerHTML = timeOptions;
  $("#ordersDays").innerHTML = DAYS.map(([d, l]) =>
    `<label class="day"><input type="checkbox" name="day" value="${d}" checked><span>${l}</span></label>`).join("");
  ordersForm.addEventListener("input", (e) => { ordersDirty = true; e.target.classList.remove("is-invalid"); });
  ordersForm.addEventListener("change", () => { ordersDirty = true; });

  const savedDays = () => (Array.isArray(settings.ordersDays) ? settings.ordersDays : ALL_DAYS);
  function ordersStateText() {
    if (settings.ordersActive !== true) return "Spenti";
    if (!settings.ordersFrom || !settings.ordersTo) return "Attivi ma senza orari: il pulsante non compare";
    return `Attivi · ${settings.ordersFrom}–${settings.ordersTo} · ${daysText(savedDays())}`;
  }
  function fillOrders() {
    $("#ordersState").textContent = ordersStateText();
    if (ordersDirty) return;
    R.ordersActive.checked = settings.ordersActive === true;
    R.ordersFrom.value = TIMES.includes(settings.ordersFrom) ? settings.ordersFrom : "";
    R.ordersTo.value = TIMES.includes(settings.ordersTo) ? settings.ordersTo : "";
    const days = new Set(savedDays());
    $$('input[name="day"]', ordersForm).forEach((c) => { c.checked = days.has(Number(c.value)); });
  }

  ordersForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#ordersMsg");
    msg.textContent = "";
    msg.classList.remove("is-ok");
    const from = R.ordersFrom.value;
    const to = R.ordersTo.value;
    if (!!from !== !!to) {
      (from ? R.ordersTo : R.ordersFrom).classList.add("is-invalid");
      msg.textContent = "Scegli sia “dalle” sia “alle”, oppure lasciali vuoti tutti e due.";
      return;
    }
    if (from && to <= from) {
      R.ordersTo.classList.add("is-invalid");
      msg.textContent = "L'orario “alle” deve essere dopo “dalle”.";
      return;
    }
    const days = $$('input[name="day"]:checked', ordersForm).map((c) => Number(c.value)).sort((a, b) => a - b);
    const active = R.ordersActive.checked;
    const btn = $("#ordersSave");
    btn.disabled = true;
    try {
      await confirmed(setDoc(settingsRef, {
        ordersActive: active, ordersFrom: from, ordersTo: to, ordersDays: days, updatedAt: serverTimestamp()
      }, { merge: true }));
      ordersDirty = false;
      fillOrders();
      showToast("Ordini online salvati");
      if (active && (!from || !days.length)) {
        msg.classList.add("is-ok");
        msg.textContent = !from
          ? "Salvato. Senza orari il pulsante per ordinare non compare sul sito."
          : "Salvato. Nessun giorno scelto: il pulsante per ordinare non compare.";
      }
    } catch (err) {
      msg.textContent = reportError("Salvataggio ordini", err);
    } finally {
      btn.disabled = false;
    }
  });

  return { listen };
}
