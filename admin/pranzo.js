/* ==========================================================
   Zanzibar — pannello, scheda "Sito bar" → Pausa pranzo
   I dati servono al sito del bar (zanzibartorre.com), che li legge senza login.
   Collezioni (dettagli in PRANZO-DATI.md):
     "lunchDishes"   { name, group ("primo" | "secondo" | "contorno" | ID di un gruppo in lunchGroups),
                       price (euro o null), available, hasPhoto, siteImage, order }
     "lunchGroups"   { name (max 40), order } → gruppi dei piatti (vuota = Primi, Secondi, Contorni)
     "lunchThumbs"   { data } → foto piccola (240 px, sotto i 25 KB), stesso ID del piatto
     "lunchPhotos"   { data } → foto grande (900 px, sotto i 150 KB), stesso ID del piatto
     "lunchSettings/main" { rotationChangedAt, offerActive, offerPrice, ordersActive, ordersFrom, ordersTo, ordersDays }
   ========================================================== */
import {
  collection, doc, getDocs, onSnapshot, setDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

// Gruppi predefiniti: valgono finché la collezione lunchGroups è vuota.
// Primi e Secondi esistono sempre (servono all'offerta "Primo + secondo + caffè") e non si eliminano.
const DEFAULT_GROUPS = [
  { id: "primo", name: "Primi", order: 1, add: "un primo" },
  { id: "secondo", name: "Secondi", order: 2, add: "un secondo" },
  { id: "contorno", name: "Contorni", order: 3, add: "un contorno" }
];
const FIXED_GROUPS = ["primo", "secondo"];
const GROUP_KEYS = DEFAULT_GROUPS.map((g) => g.id);   // gruppi dell'importazione
const GROUP_NAME_MAX = 40;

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
  const groupsCol = collection(db, "lunchGroups");

  let dishes = [];
  let groupDocs = [];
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
      onSnapshot(groupsCol, (snap) => {
        groupDocs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        if (loaded) renderList();
        if (!drawer.hidden) fillGroupSelect(F.group.value);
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

  /* ---------- Gruppi ---------- */
  // Elenco dei gruppi nell'ordine giusto: documenti di lunchGroups (o i tre predefiniti se è vuota),
  // sempre con Primi e Secondi. In fondo, gli eventuali piatti con un gruppo che non c'è più.
  function groupList() {
    const def = (id) => DEFAULT_GROUPS.find((x) => x.id === id);
    let list;
    if (!groupDocs.length) list = DEFAULT_GROUPS.map((g) => ({ ...g, saved: false }));
    else {
      list = groupDocs.map((g) => ({
        id: g.id, name: String(g.name || "").trim() || (def(g.id) ? def(g.id).name : "Gruppo"),
        order: Number(g.order) || 0, add: def(g.id) ? def(g.id).add : "", saved: true
      }));
      FIXED_GROUPS.forEach((id) => { if (!list.some((g) => g.id === id)) list.push({ ...def(id), saved: false }); });
    }
    list.sort(byOrder);
    dishes.forEach((d) => {
      if (d.group && !list.some((g) => g.id === d.group)) {
        list.push({ id: d.group, name: def(d.group) ? def(d.group).name : "Senza gruppo", order: 1e6, add: "", saved: false, orphan: true });
      }
    });
    return list;
  }
  const realGroups = () => groupList().filter((g) => !g.orphan);

  // Scrive l'elenco completo dei gruppi (posizioni 1, 2, 3…) solo dove il documento manca o cambia
  function writeGroups(batch, list) {
    list.forEach((g, i) => {
      const cur = groupDocs.find((x) => x.id === g.id);
      if (cur && cur.name === g.name && Number(cur.order) === i + 1) return;
      const data = { name: g.name, order: i + 1, updatedAt: serverTimestamp() };
      if (!cur) data.createdAt = serverTimestamp();
      batch.set(doc(groupsCol, g.id), data, { merge: true });
    });
  }
  const cleanName = (t) => String(t).replace(/\s+/g, " ").trim();
  function nameError(name, selfId) {
    if (!name) return "Scrivi il nome del gruppo.";
    if (name.length > GROUP_NAME_MAX) return `Il nome può avere al massimo ${GROUP_NAME_MAX} caratteri.`;
    const same = realGroups().find((g) => g.id !== selfId && g.name.toLocaleLowerCase("it") === name.toLocaleLowerCase("it"));
    return same ? `Esiste già un gruppo che si chiama "${same.name}".` : "";
  }

  async function createGroup(name) {
    const list = realGroups();
    const ref = doc(groupsCol);
    list.push({ id: ref.id, name });
    const batch = writeBatch(db);
    writeGroups(batch, list);
    await confirmed(batch.commit());
    showToast(`Gruppo "${name}" creato`);
    return ref.id;
  }
  async function renameGroup(id, name) {
    const batch = writeBatch(db);
    writeGroups(batch, realGroups().map((g) => (g.id === id ? { ...g, name } : g)));
    await confirmed(batch.commit());
    showToast(`Gruppo rinominato in "${name}"`);
  }
  async function moveGroup(id, dir) {
    const list = realGroups();
    const i = list.findIndex((g) => g.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const batch = writeBatch(db);
    writeGroups(batch, list);
    try { await confirmed(batch.commit()); } catch (err) { reportError("Spostamento gruppo", err); }
  }
  function askDeleteGroup(g) {
    if (FIXED_GROUPS.includes(g.id)) return;
    const n = ofGroup(g.id).length;
    if (n) {
      showToast(`"${g.name}" ha ${n === 1 ? "un piatto" : n + " piatti"}: spostali in un altro gruppo o eliminali, poi elimina il gruppo.`, true);
      return;
    }
    askConfirm({
      title: "Eliminare il gruppo?",
      text: `Il gruppo "${g.name}" è vuoto e verrà eliminato. Non si può annullare.`,
      ok: "Elimina",
      run: async () => {
        if (ofGroup(g.id).length) { showToast("Nel frattempo il gruppo ha ricevuto dei piatti: non è stato eliminato.", true); return; }
        const batch = writeBatch(db);
        writeGroups(batch, realGroups().filter((x) => x.id !== g.id));
        batch.delete(doc(groupsCol, g.id));
        await confirmed(batch.commit());
        showToast(`Gruppo "${g.name}" eliminato`);
      }
    });
  }

  // Finestra "Nuovo gruppo" / "Rinomina gruppo" (con il suo ritorno del focus: può aprirsi sopra il modulo del piatto)
  const groupDialog = $("#groupDialog");
  const groupForm = $("#groupForm");
  const groupMsg = $("#groupFormMsg");
  const groupSave = $("#groupSaveBtn");
  let groupTarget = null;   // { id } per rinominare, { pick: true } se aperto dal modulo del piatto
  let groupReturn = null;
  function openGroupDialog(target) {
    groupTarget = target || {};
    groupReturn = document.activeElement;
    const g = groupTarget.id ? groupList().find((x) => x.id === groupTarget.id) : null;
    groupForm.reset();
    groupMsg.textContent = "";
    groupForm.elements.name.classList.remove("is-invalid");
    groupForm.elements.name.value = g ? g.name : "";
    $("#groupFormTitle").textContent = g ? "Rinomina il gruppo" : "Nuovo gruppo";
    $("#groupHint").textContent = g
      ? (FIXED_GROUPS.includes(g.id) ? "Serve all'offerta “Primo + secondo + caffè”: si può rinominare ma non eliminare." : "Il nome compare anche sul sito del bar.")
      : "Il gruppo compare in fondo all'elenco: puoi spostarlo con le frecce.";
    groupSave.textContent = g ? "Salva" : "Crea";
    groupDialog.hidden = false;
    document.body.classList.add("no-scroll");
    requestAnimationFrame(() => requestAnimationFrame(() => groupDialog.classList.add("is-open")));
    if (window.matchMedia("(hover: hover)").matches) setTimeout(() => groupForm.elements.name.focus({ preventScroll: true }), 300);
  }
  function closeGroupDialog(focusBack = true) {
    if (groupDialog.hidden) return;
    groupDialog.classList.remove("is-open");
    if (!$$(".drawer, .modal").some((x) => x !== groupDialog && !x.hidden)) document.body.classList.remove("no-scroll");
    setTimeout(() => { if (!groupDialog.classList.contains("is-open")) groupDialog.hidden = true; }, 450);
    if (focusBack && groupReturn && document.contains(groupReturn)) groupReturn.focus({ preventScroll: true });
  }
  $$("[data-close-group]").forEach((el) => el.addEventListener("click", () => closeGroupDialog()));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !groupDialog.hidden && $("#confirmDialog").hidden) closeGroupDialog();
  });
  groupForm.addEventListener("input", () => { groupForm.elements.name.classList.remove("is-invalid"); groupMsg.textContent = ""; });
  groupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = cleanName(groupForm.elements.name.value);
    const err = nameError(name, groupTarget.id);
    if (err) { groupForm.elements.name.classList.add("is-invalid"); groupMsg.textContent = err; return; }
    groupSave.disabled = true;
    const label = groupSave.textContent;
    groupSave.textContent = "Salvataggio…";
    try {
      if (groupTarget.id) await renameGroup(groupTarget.id, name);
      else {
        const id = await createGroup(name);
        if (groupTarget.pick && !drawer.hidden) fillGroupSelect(id, { id, name });
      }
      closeGroupDialog();
    } catch (err2) {
      groupMsg.textContent = reportError("Salvataggio gruppo", err2);
    } finally {
      groupSave.disabled = false;
      groupSave.textContent = label;
    }
  });
  $("#lunchGroupNewBtn").addEventListener("click", () => openGroupDialog());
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
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>'
  };
  const iconBtn = (action, icon, label, disabled = false) =>
    `<button type="button" class="icon-btn${/delete$/.test(action) ? " icon-btn--danger" : ""}" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}"${disabled ? " disabled" : ""}>${icons[icon]}</button>`;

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
    const groups = groupList();
    const real = groups.filter((g) => !g.orphan);
    $("#lunchGroups").innerHTML = empty ? "" : groups.map((g) => {
      const all = ofGroup(g.id);
      const list = onlyAvailable ? all.filter((d) => d.available === true) : all;
      if (onlyAvailable && !list.length) return "";
      shown += list.length;
      const n = all.filter((d) => d.available === true).length;
      const k = real.indexOf(g);
      const actions = onlyAvailable || g.orphan ? "" : `<div class="lgroup__actions">
              ${iconBtn("group-up", "up", `Sposta su il gruppo ${g.name}`, k === 0)}${iconBtn("group-down", "down", `Sposta giù il gruppo ${g.name}`, k === real.length - 1)}
              ${FIXED_GROUPS.includes(g.id) ? '<span class="lgroup__spazio" aria-hidden="true"></span>' : iconBtn("group-delete", "trash", `Elimina il gruppo ${g.name}`)}</div>`;
      return `
        <section class="group lgroup" data-group="${esc(g.id)}">
          <header class="lgroup__head">
            <div class="lgroup__name"><h2 class="lgroup__title">${esc(g.name)}</h2>${g.orphan ? "" : iconBtn("group-rename", "edit", `Rinomina il gruppo ${g.name}`)}</div>
            <div class="lgroup__side"><span class="lgroup__count">${n} su ${all.length} disponibili</span>${actions}</div>
          </header>
          <div class="group__rows">${list.map((d) => rowHtml(d, all.indexOf(d), all.length)).join("") ||
            `<p class="group__empty">Nessun piatto in questo gruppo.</p>`}</div>
          ${onlyAvailable || g.orphan ? "" : `<button type="button" class="group__add" data-action="lunch-add">+ Aggiungi ${g.add ? esc(g.add) : "un piatto a “" + esc(g.name) + "”"}</button>`}
        </section>`;
    }).join("");
    $("#lunchNoResults").hidden = empty || !onlyAvailable || shown > 0;
    const others = groups.filter((g) => g.orphan);
    if (others.length) console.warn("[admin] Piatti con un gruppo che non esiste più:", others.map((g) => g.id));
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
    sortBtn.textContent = on ? "Fatto" : "Ordina o elimina";
    groupsEl.classList.toggle("is-sorting", on);
  });
  groupsEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn || btn.disabled) return;
    const row = btn.closest(".lrow");
    const dish = row ? dishById(row.dataset.id) : null;
    const group = btn.closest(".lgroup");
    const g = group ? groupList().find((x) => x.id === group.dataset.group) : null;
    switch (btn.dataset.action) {
      case "group-rename": return g && openGroupDialog({ id: g.id });
      case "group-up": return g && moveGroup(g.id, -1);
      case "group-down": return g && moveGroup(g.id, 1);
      case "group-delete": return g && askDeleteGroup(g);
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
    fillGroupSelect(d.group || group || "primo");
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

  // Menu "Gruppo" del modulo: tutti i gruppi (anche quelli nuovi)
  function fillGroupSelect(value, extra) {
    const list = realGroups();
    if (extra && !list.some((g) => g.id === extra.id)) list.push(extra);
    const orphan = groupList().find((g) => g.orphan && g.id === value);
    if (orphan) list.push(orphan);
    F.group.innerHTML = list.map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("");
    F.group.value = list.some((g) => g.id === value) ? value : "primo";
  }
  $("#lGroupNew").addEventListener("click", () => openGroupDialog({ pick: true }));

  $("#lunchNewBtn").addEventListener("click", () => openForm(null));
  $("#lunchEmptyNew").addEventListener("click", () => openForm(null));
  $$("[data-close-lunch]").forEach((el) => el.addEventListener("click", closeForm));
  document.addEventListener("keydown", (e) => {
    // se è aperta la finestra di conferma, la chiude admin.js
    if (e.key === "Escape" && !drawer.hidden && $("#confirmDialog").hidden && groupDialog.hidden) closeForm();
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
    const group = groupList().some((g) => g.id === F.group.value) ? F.group.value : "primo";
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

  /* ---------- Prenotazioni online (attive se ordersActive non è false) ---------- */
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
  const ordersOn = () => settings.ordersActive !== false; // campo mancante = attive
  function ordersStateText() {
    if (!ordersOn()) return "Sospese";
    if (!savedDays().length) return "Nessun giorno scelto";
    const hours = settings.ordersFrom && settings.ordersTo ? `${settings.ordersFrom}–${settings.ordersTo}` : "orario del bar";
    return `Attive · ${hours} · ${daysText(savedDays())}`;
  }
  function fillOrders() {
    $("#ordersState").textContent = ordersStateText();
    if (ordersDirty) return;
    R.ordersActive.checked = ordersOn();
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
      showToast(active ? "Prenotazioni online salvate" : "Prenotazioni online sospese");
      if (active && !days.length) {
        msg.classList.add("is-ok");
        msg.textContent = "Salvato. Nessun giorno scelto: sul sito non si può prenotare in nessun giorno.";
      }
    } catch (err) {
      msg.textContent = reportError("Salvataggio prenotazioni", err);
    } finally {
      btn.disabled = false;
    }
  });

  return { listen };
}
