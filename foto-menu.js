/* ==========================================================
   Zanzibar — foto indicative delle voci del menù
   ----------------------------------------------------------
   Foto gratuite (Pexels) che danno un'idea del piatto finché il titolare
   non carica la sua dal pannello (Modifica voce → Foto): la foto caricata
   dal pannello vale sempre di più. Autori e link in credits.md.

   Ogni voce è collegata con l'ID del database (così se il titolare la
   rinomina la foto resta) e, come riserva, con il nome (menù di data.js).
   File: img/menu/<foto>-640.webp e img/menu/<foto>-1280.webp (4:3).
   Per togliere una foto indicativa basta cancellare la sua riga.
   ========================================================== */
(function () {
  "use strict";

  var VOCI = [
    { id: "62YS3oNfEGH21WZ4yAQR", nome: "Tagliere salumi e formaggi", foto: "tagliere-salumi-e-formaggi" },
    { id: "Kz7t6EFdNY5mePga04rN", nome: "Tagliere Plus", foto: "tagliere-plus" },
    { id: "OE4N12p2fIC439nKdiCd", nome: "Tagliere Zanzibar", foto: "tagliere-zanzibar" },
    { id: "COwyht36MPE2gIn0SmuS", nome: "Aperitivo cenato", foto: "aperitivo-cenato" },
    { id: "aqmC6e0dpZvtc2LBb707", nome: "Classic Burger", foto: "classic-burger" },
    { id: "DdNimvyOQ4ACdGh1RtAA", nome: "Cheese Burger", foto: "cheese-burger" },
    { id: "SXXjsoBSs91bblg4Xvl6", nome: "Patatosa", foto: "patatosa" },
    { id: "LX0N44F0CnMiTlL0Hicn", nome: "Tacos", foto: "tacos" },
    { id: "sVOHZwsRxU7gL5wfFeQJ", nome: "Hot Dog", foto: "hot-dog" },
    { id: "PoNTB0XVSCZuZPbvfDZO", nome: "Crispy Chicken Burger", foto: "crispy-chicken-burger" },
    { id: "b3D0GZYALjENLDCyVInh", nome: "Zanzi Burger", foto: "zanzi-burger" },
    { id: "mCQ2AzPyg8P0JvUdRf8B", nome: "Mega Burger", foto: "mega-burger" },
    { id: "g1iAedAeVyjQ2yNRRqO4", nome: "Dippers", foto: "dippers" },
    { id: "wSLzNvblEhxtNseOSLHW", nome: "Patatine cheddar e bacon", foto: "patatine-cheddar-e-bacon" },
    { id: "G7b4Ri20RdGGBFXY5a4j", nome: "Stick di patatine fritte", foto: "stick-di-patatine-fritte" },
    { id: "0tMXyoA3tclAZRbAuxjP", nome: "Nuggets di pollo (5 pz)", foto: "nuggets-di-pollo" },
    { id: "DcaowqraqsCjnJ78HJVs", nome: "Alette di pollo (5 pz)", foto: "alette-di-pollo" },
    { id: "fQ2wmi6gRbpnrz7r2IdB", nome: "Mini supplì (5 pz)", foto: "mini-suppli" },
    { id: "5ZH5OK5yGvDVAyaUaCtW", nome: "Jalapeños (5 pz)", foto: "jalapenos" },
    { id: "crat2HWFywOtTIqnGFvD", nome: "Gamberi in tempura (5 pz)", foto: "gamberi-in-tempura" },
    { id: "l3GTC5TPPU6nFTPPyh6k", nome: "Mix fritto (5 pz)", foto: "mix-fritto" },
    { id: "fqCFZyTxIvN703VhqyhW", nome: "Mango Spritz", foto: "mango-spritz" },
    { id: "U9Ux4jUzaQJVmprg029L", nome: "Violet Spritz", foto: "violet-spritz" }
  ];

  // nome senza maiuscole, accenti, spazi doppi e "(5 pz)": "Mini supplì (5 pz)" → "mini suppli"
  function chiave(nome) {
    return String(nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  }

  var perId = {}, perNome = {};
  VOCI.forEach(function (v) { perId[v.id] = v.foto; perNome[chiave(v.nome)] = v.foto; });

  window.ZanzibarFoto = {
    // nome del file della foto indicativa di una voce, o null
    trova: function (id, nome) {
      if (id && perId[id]) return perId[id];        // l'ID vince: se la voce viene rinominata la foto resta
      return perNome[chiave(nome)] || null;          // menù di data.js o voce ricreata con lo stesso nome
    },
    // percorsi delle due misure; "radice" è "" per il menù e "../" per il pannello
    src: function (foto, radice) {
      var b = (radice || "") + "img/menu/" + foto;
      return { small: b + "-640.webp", large: b + "-1280.webp", srcset: b + "-640.webp 640w, " + b + "-1280.webp 1280w" };
    }
  };
})();
