/* =============================================================
   script.js – Food Roulette Hauptlogik

   Aufbau:
   1.  Konstanten (Farben, Emojis)
   2.  Globale Variablen
   3.  Initialisierung
   4.  Gerichte laden (dishes.json + localStorage)
   5.  Navigation
   6.  Button-Listener
   7.  Glücksrad: Vorbereitung + Starten
   8.  Ergebnis einblenden
   9.  Nochmal würfeln
   10. Filter-Logik & Live-Trefferzahl
   11. Zubereitung-Toggle-Buttons
   12. Gerichtliste aufbauen
   13. Formular-Validierung & Speichern
   ============================================================= */


/* -------------------------------------------------------------
   1. KONSTANTEN
   ------------------------------------------------------------- */

/* Hintergrundfarbe der Ergebniskarte – je nach Küche */
const KUECHE_FARBEN = {
  'italienisch':   '#B83225',
  'asiatisch':     '#6C3483',
  'schweizerisch': '#154360',
  'mexikanisch':   '#A04000',
  'indisch':       '#9A6700',
  'mediterran':    '#0E6655',
  'amerikanisch':  '#1A6E3A'
};

/* Emoji pro Küche für die Ergebniskarte */
const KUECHE_EMOJIS = {
  'italienisch':   '🇮🇹',
  'asiatisch':     '🥢',
  'schweizerisch': '🇨🇭',
  'mexikanisch':   '🌮',
  'indisch':       '🍛',
  'mediterran':    '🫒',
  'amerikanisch':  '🍔'
};


/* -------------------------------------------------------------
   2. GLOBALE VARIABLEN
   ------------------------------------------------------------- */

let alleGerichte    = [];    // JSON-Gerichte + eigene aus localStorage
let radGerichte     = [];    // Aktuelle Auswahl auf dem Rad (max. 12)
let letztesErgebnis = null;  // Zuletzt angezeigtes Gericht (für „Nochmal")
let letzterModus    = null;  // 'ueberrasch' oder 'praeferenzen'
let drehtGerade     = false; // Verhindert Doppelklick während Drehung
let radTimeoutId    = null;  // Timeout für automatischen Screen-Wechsel nach Stopp
let vorherigerScreen = 'start'; // Screen vor Rad/Ergebnis ('start' oder 'praeferenzen')

// Aktive Filterwerte
// zubereitung ist ein ARRAY: ['kochen','bestellen'] = beide; ['kochen'] = nur kochen
let aktuelleFilter = {
  zeit:        'egal',
  kueche:      'egal',
  preis:       'egal',
  ernaehrung:  'egal',
  zubereitung: ['kochen', 'bestellen']  // beide aktiv = kein Filter
};


/* -------------------------------------------------------------
   3. INITIALISIERUNG
   ------------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', function () {
  gerichte_laden().then(function () {
    kuechen_filter_befuellen();
    filter_listener_registrieren();
    zubereitung_toggle_registrieren();
    button_listener_registrieren();
    formular_listener_registrieren();
  });
});


/* -------------------------------------------------------------
   4. GERICHTE LADEN
   ------------------------------------------------------------- */

/** Lädt dishes.json und führt sie mit dem localStorage zusammen. */
function gerichte_laden() {
  return fetch('dishes.json')
    .then(function (antwort) { return antwort.json(); })
    .then(function (jsonGerichte) {
      alleGerichte = jsonGerichte.concat(eigene_gerichte_lesen());
      treffer_aktualisieren();
    })
    .catch(function (fehler) {
      console.error('dishes.json nicht geladen:', fehler);
      alleGerichte = eigene_gerichte_lesen();
      treffer_aktualisieren();
    });
}

function eigene_gerichte_lesen() {
  try {
    const daten = localStorage.getItem('eigeneGerichte');
    return daten ? JSON.parse(daten) : [];
  } catch (e) { return []; }
}

function gericht_speichern_storage(gericht) {
  const liste = eigene_gerichte_lesen();
  liste.push(gericht);
  localStorage.setItem('eigeneGerichte', JSON.stringify(liste));
}


/* -------------------------------------------------------------
   5. NAVIGATION
   ------------------------------------------------------------- */

/** Versteckt alle Screens, zeigt nur den gewünschten an. */
function screen_wechseln(id) {
  document.querySelectorAll('.screen').forEach(function (s) {
    s.classList.remove('aktiv');
  });
  document.getElementById('screen-' + id).classList.add('aktiv');
}


/* -------------------------------------------------------------
   6. BUTTON-LISTENER
   ------------------------------------------------------------- */

function button_listener_registrieren() {

  /* ---- Startseite ---- */

  document.getElementById('btn-ueberrasch').addEventListener('click', function () {
    filter_werte_zuruecksetzen();
    letzterModus    = 'ueberrasch';
    letztesErgebnis = null;
    vorherigerScreen = 'start';
    rad_starten(alleGerichte);
  });

  document.getElementById('btn-praeferenzen').addEventListener('click', function () {
    screen_wechseln('praeferenzen');
    treffer_aktualisieren();
  });

  document.getElementById('btn-liste-start').addEventListener('click', function () {
    document.getElementById('suche-input').value = '';
    liste_aufbauen('');
    screen_wechseln('liste');
  });

  document.getElementById('btn-hinzufuegen-start').addEventListener('click', function () {
    formular_zuruecksetzen();
    screen_wechseln('hinzufuegen');
  });

  /* ---- Präferenzen ---- */

  document.getElementById('nav-zurueck-praeferenzen').addEventListener('click', function () {
    screen_wechseln('start');
  });

  document.getElementById('btn-rad-drehen').addEventListener('click', function () {
    const treffer = gerichte_filtern();
    if (treffer.length === 0) return;
    letzterModus    = 'praeferenzen';
    letztesErgebnis = null;
    vorherigerScreen = 'praeferenzen';
    rad_starten(treffer);
  });

  document.getElementById('btn-filter-reset').addEventListener('click', filter_ui_zuruecksetzen);
  document.getElementById('btn-filter-anpassen').addEventListener('click', function () {
    document.getElementById('kein-treffer').classList.add('versteckt');
  });
  document.getElementById('btn-alle-zuruecksetzen').addEventListener('click', filter_ui_zuruecksetzen);

  /* ---- Rad-Screen ---- */

  document.getElementById('btn-nochmal-rad').addEventListener('click', function () {
    // Laufenden Timeout für Screen-Wechsel abbrechen und nochmal drehen
    if (radTimeoutId) { clearTimeout(radTimeoutId); radTimeoutId = null; }
    nochmal_wuerfeln();
  });

  document.getElementById('btn-zurueck-praeferenzen-rad').addEventListener('click', function () {
    if (radTimeoutId) { clearTimeout(radTimeoutId); radTimeoutId = null; }
    screen_wechseln(vorherigerScreen);
    if (vorherigerScreen === 'praeferenzen') treffer_aktualisieren();
  });

  document.getElementById('nav-zurueck-rad').addEventListener('click', function () {
    if (radTimeoutId) { clearTimeout(radTimeoutId); radTimeoutId = null; }
    screen_wechseln(vorherigerScreen);
    if (vorherigerScreen === 'praeferenzen') treffer_aktualisieren();
  });

  /* ---- Ergebnis-Screen ---- */

  document.getElementById('nav-zurueck-ergebnis').addEventListener('click', function () {
    screen_wechseln(vorherigerScreen);
    if (vorherigerScreen === 'praeferenzen') treffer_aktualisieren();
  });

  document.getElementById('btn-nehme-ich').addEventListener('click', function () {
    screen_wechseln('start');
  });

  document.getElementById('btn-nochmal-ergebnis').addEventListener('click', nochmal_wuerfeln);

  document.getElementById('btn-praeferenzen-aendern').addEventListener('click', function () {
    screen_wechseln('praeferenzen');
    treffer_aktualisieren();
  });

  /* ---- Gerichtliste ---- */

  document.getElementById('nav-zurueck-liste').addEventListener('click', function () {
    screen_wechseln('start');
  });

  document.getElementById('suche-input').addEventListener('input', function () {
    liste_aufbauen(this.value);
  });

  /* ---- Formular ---- */

  document.getElementById('nav-zurueck-hinzufuegen').addEventListener('click', function () {
    screen_wechseln('start');
  });

  document.getElementById('btn-abbrechen').addEventListener('click', function () {
    screen_wechseln('start');
  });

  document.querySelectorAll('.logo-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      screen_wechseln('start');
    });
  });
}


/* -------------------------------------------------------------
   7. GLÜCKSRAD: VORBEREITUNG + STARTEN
   ------------------------------------------------------------- */

/**
 * Bereitet das Rad vor und startet die Drehanimation.
 * Wählt bis zu 12 zufällige Gerichte aus dem Pool,
 * dreht das Rad und wechselt nach dem Stopp zum Ergebnis-Screen.
 *
 * @param {Array} basis - Pool von Gerichten (gefiltert oder alle)
 */
function rad_starten(basis) {
  if (drehtGerade) return;
  drehtGerade = true;

  document.getElementById('nav-zurueck-rad').disabled = true;
  document.getElementById('btn-zurueck-praeferenzen-rad').disabled = true;
  document.querySelectorAll('.logo-btn').forEach(function (b) { b.disabled = true; });

  // Max. 12 zufällig gemischte Gerichte für das Rad
  radGerichte = zufaellige_auswahl(basis, 12);

  // Zufälliges Zielgericht
  const zielIndex  = Math.floor(Math.random() * radGerichte.length);
  const zielGericht = radGerichte[zielIndex];

  // Zum Rad-Screen wechseln und Zustand vorbereiten
  screen_wechseln('rad');
  document.getElementById('btn-nochmal-rad').disabled = true;
  document.getElementById('rad-label').textContent   = 'Das Glücksrad dreht sich…';

  // Rad in Startposition zeichnen
  zeichneRad(radGerichte, -Math.PI / 2);

  // Rad drehen (dreheRad ist in wheel.js definiert)
  dreheRad(radGerichte, zielIndex, function () {
    drehtGerade = false;
    letztesErgebnis = zielGericht;

    document.getElementById('nav-zurueck-rad').disabled = false;
    document.getElementById('btn-zurueck-praeferenzen-rad').disabled = false;
    document.querySelectorAll('.logo-btn').forEach(function (b) { b.disabled = false; });

    // Ergebnisname im Label anzeigen, Nochmal-Button freischalten
    document.getElementById('rad-label').textContent = '🎉 ' + zielGericht.name;
    document.getElementById('btn-nochmal-rad').disabled = false;

    // Nach kurzer Pause automatisch zum Ergebnis-Screen
    radTimeoutId = setTimeout(function () {
      radTimeoutId = null;
      ergebnis_zeigen(zielGericht);
    }, 1500);
  });
}

/**
 * Mischt ein Array per Fisher-Yates und gibt die ersten maxAnzahl zurück.
 *
 * @param {Array}  arr       - Quell-Array (wird nicht verändert)
 * @param {number} maxAnzahl - Maximale Rückgabe-Länge
 * @returns {Array}
 */
function zufaellige_auswahl(arr, maxAnzahl) {
  const kopie = arr.slice();
  for (let i = kopie.length - 1; i > 0; i--) {
    const j   = Math.floor(Math.random() * (i + 1));
    const tmp = kopie[i]; kopie[i] = kopie[j]; kopie[j] = tmp;
  }
  return kopie.slice(0, Math.min(maxAnzahl, kopie.length));
}


/* -------------------------------------------------------------
   8. ERGEBNIS EINBLENDEN
   ------------------------------------------------------------- */

/**
 * Füllt die Ergebnis-Karte und wechselt zum Ergebnis-Screen.
 *
 * @param {Object} gericht - Das Gericht-Objekt
 */
function ergebnis_zeigen(gericht) {
  const farbe = KUECHE_FARBEN[gericht.kueche] || '#E8450A';
  const emoji = KUECHE_EMOJIS[gericht.kueche] || '🍽️';

  // Header-Farbe setzen
  document.getElementById('ergebnis-header').style.backgroundColor = farbe;
  document.getElementById('ergebnis-emoji').textContent = emoji;
  document.getElementById('ergebnis-name').textContent  = gericht.name;

  // Tags
  document.getElementById('ergebnis-kueche').textContent =
    gericht.kueche.charAt(0).toUpperCase() + gericht.kueche.slice(1);
  document.getElementById('ergebnis-ernaehrung').textContent =
    gericht.ernaehrung.charAt(0).toUpperCase() + gericht.ernaehrung.slice(1);
  document.getElementById('ergebnis-zubereitung').textContent =
    gericht.zubereitung.charAt(0).toUpperCase() + gericht.zubereitung.slice(1);

  // Infos
  document.getElementById('ergebnis-zeit').textContent  = gericht.zeit + ' Min.';
  document.getElementById('ergebnis-preis').textContent = gericht.preis + ' CHF';

  // Herkunfts-Hinweis
  const infoEl     = document.getElementById('ergebnis-filter-info');
  const filterText = aktive_filter_text();

  if (letzterModus === 'praeferenzen' && filterText) {
    infoEl.innerHTML = '<span class="filter-herkunft">🎛️ ' + filterText + '</span>';
  } else {
    infoEl.innerHTML = '<span class="filter-herkunft">🎲 Zufällig aus ' + alleGerichte.length + ' Gerichten</span>';
  }

  screen_wechseln('ergebnis');
}

/**
 * Erstellt lesbaren Text aus den aktiven Filtern (z. B. „vegetarisch · bis 20 CHF").
 * Gibt '' zurück, wenn alle auf Standard stehen.
 */
function aktive_filter_text() {
  const teile = [];
  if (aktuelleFilter.zeit !== 'egal') {
    teile.push(aktuelleFilter.zeit === '60+' ? 'über 60 Min.' : 'bis ' + aktuelleFilter.zeit + ' Min.');
  }
  if (aktuelleFilter.kueche !== 'egal')     teile.push(aktuelleFilter.kueche);
  if (aktuelleFilter.preis !== 'egal') {
    teile.push(aktuelleFilter.preis === '20+' ? 'über 20 CHF' : 'bis ' + aktuelleFilter.preis + ' CHF');
  }
  if (aktuelleFilter.ernaehrung !== 'egal') teile.push(aktuelleFilter.ernaehrung);
  if (aktuelleFilter.zubereitung.length === 1) teile.push(aktuelleFilter.zubereitung[0]);
  return teile.join(' · ');
}


/* -------------------------------------------------------------
   9. NOCHMAL WÜRFELN
   ------------------------------------------------------------- */

/**
 * Dreht das Rad erneut mit denselben Einstellungen.
 * Schliesst das zuletzt angezeigte Gericht aus (ausser es ist das einzige).
 */
function nochmal_wuerfeln() {
  const pool = letzterModus === 'praeferenzen' ? gerichte_filtern() : alleGerichte.slice();

  // Letztes Ergebnis ausschliessen
  const ohneLetzte = pool.filter(function (g) {
    return letztesErgebnis ? g.name !== letztesErgebnis.name : true;
  });
  const basis = ohneLetzte.length > 0 ? ohneLetzte : pool;
  if (basis.length === 0) return;

  letztesErgebnis = null;
  rad_starten(basis);
}


/* -------------------------------------------------------------
   10. FILTER-LOGIK & LIVE-TREFFERZAHL
   ------------------------------------------------------------- */

/** Befüllt das Küchen-Dropdown dynamisch aus alleGerichte. */
function kuechen_filter_befuellen() {
  const select  = document.getElementById('filter-kueche');
  const kuechen = [...new Set(alleGerichte.map(function (g) { return g.kueche; }))].sort();
  kuechen.forEach(function (k) {
    const opt       = document.createElement('option');
    opt.value       = k;
    opt.textContent = k.charAt(0).toUpperCase() + k.slice(1);
    select.appendChild(opt);
  });
}

/** Registriert Change-Events auf den vier Dropdown-Filtern. */
function filter_listener_registrieren() {
  ['filter-zeit', 'filter-kueche', 'filter-preis', 'filter-ernaehrung'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', function () {
      aktuelleFilter.zeit       = document.getElementById('filter-zeit').value;
      aktuelleFilter.kueche     = document.getElementById('filter-kueche').value;
      aktuelleFilter.preis      = document.getElementById('filter-preis').value;
      aktuelleFilter.ernaehrung = document.getElementById('filter-ernaehrung').value;
      treffer_aktualisieren();
    });
  });
}

/**
 * Registriert Click-Events auf den Zubereitung-Toggle-Buttons.
 * Ein Klick schaltet den Button an/aus.
 * aktuelleFilter.zubereitung ist ein Array mit den aktiven Werten.
 */
function zubereitung_toggle_registrieren() {
  document.querySelectorAll('.zub-toggle').forEach(function (btn) {
    btn.addEventListener('click', function () {
      this.classList.toggle('aktiv');

      // Aktive Werte aus den Buttons lesen
      aktuelleFilter.zubereitung = Array.from(
        document.querySelectorAll('.zub-toggle.aktiv')
      ).map(function (b) { return b.dataset.wert; });

      treffer_aktualisieren();
    });
  });
}

/**
 * Filtert alleGerichte nach den aktiven Filterwerten.
 *
 * Zubereitung-Logik (Array):
 * - 2 Werte oder 0 Werte → kein Filter (egal)
 * - 1 Wert → nur Gerichte mit diesem Zubereitungstyp
 *
 * @returns {Array} Gefilterte Gerichte
 */
function gerichte_filtern() {
  return alleGerichte.filter(function (g) {

    // Zeitaufwand
    if (aktuelleFilter.zeit !== 'egal') {
      if (aktuelleFilter.zeit === '60+') {
        if (g.zeit <= 60) return false;
      } else {
        if (g.zeit > parseInt(aktuelleFilter.zeit, 10)) return false;
      }
    }

    // Küche
    if (aktuelleFilter.kueche !== 'egal') {
      if (g.kueche !== aktuelleFilter.kueche) return false;
    }

    // Budget
    if (aktuelleFilter.preis !== 'egal') {
      if (aktuelleFilter.preis === '20+') {
        if (g.preis <= 20) return false;
      } else {
        if (g.preis > parseInt(aktuelleFilter.preis, 10)) return false;
      }
    }

    // Ernährungsweise (vegetarisch schliesst vegan mit ein)
    if (aktuelleFilter.ernaehrung !== 'egal') {
      if (aktuelleFilter.ernaehrung === 'vegetarisch') {
        if (g.ernaehrung !== 'vegetarisch' && g.ernaehrung !== 'vegan') return false;
      } else {
        if (g.ernaehrung !== aktuelleFilter.ernaehrung) return false;
      }
    }

    // Zubereitung (Array: genau 1 Wert = Filter aktiv)
    if (aktuelleFilter.zubereitung.length === 1) {
      if (g.zubereitung !== aktuelleFilter.zubereitung[0]) return false;
    }

    return true;
  });
}

/** Aktualisiert Trefferzahl-Anzeige und Button-Status. */
function treffer_aktualisieren() {
  const anzahl  = gerichte_filtern().length;
  document.getElementById('treffer-zahl').textContent = anzahl;

  const btn      = document.getElementById('btn-rad-drehen');
  const keinBox  = document.getElementById('kein-treffer');

  if (anzahl === 0) {
    btn.disabled = true;
    keinBox.classList.remove('versteckt');
  } else {
    btn.disabled = false;
    keinBox.classList.add('versteckt');
  }
}

/** Setzt alle Filterwerte intern auf Standardwerte zurück. */
function filter_werte_zuruecksetzen() {
  aktuelleFilter = {
    zeit: 'egal', kueche: 'egal', preis: 'egal', ernaehrung: 'egal',
    zubereitung: ['kochen', 'bestellen']
  };
}

/** Setzt Filterwerte zurück UND aktualisiert die UI (Dropdowns + Toggle-Buttons). */
function filter_ui_zuruecksetzen() {
  ['filter-zeit', 'filter-kueche', 'filter-preis', 'filter-ernaehrung'].forEach(function (id) {
    document.getElementById(id).value = 'egal';
  });
  document.querySelectorAll('.zub-toggle').forEach(function (btn) {
    btn.classList.add('aktiv');
  });
  filter_werte_zuruecksetzen();
  treffer_aktualisieren();
}


/* -------------------------------------------------------------
   11. GERICHTLISTE AUFBAUEN
   ------------------------------------------------------------- */

/**
 * Baut das Gerichtraster auf – optional nach Suchbegriff gefiltert.
 *
 * @param {string} suchbegriff - Text aus dem Suchfeld
 */
function liste_aufbauen(suchbegriff) {
  const grid     = document.getElementById('gerichte-grid');
  const anzahlEl = document.getElementById('liste-anzahl');
  const suche    = suchbegriff.trim().toLowerCase();

  const gefiltert = alleGerichte.filter(function (g) {
    if (!suche) return true;
    return g.name.toLowerCase().includes(suche) || g.kueche.toLowerCase().includes(suche);
  });

  anzahlEl.textContent = gefiltert.length + (gefiltert.length === 1 ? ' Gericht' : ' Gerichte');

  if (gefiltert.length === 0) {
    grid.innerHTML = '<p class="keine-treffer-liste">Keine Gerichte gefunden.</p>';
    return;
  }

  grid.innerHTML = gefiltert.map(function (g) {
    const farbe  = KUECHE_FARBEN[g.kueche] || '#E8450A';
    const ernTag = g.ernaehrung !== 'alles'
      ? '<span class="gericht-mini-tag">' + g.ernaehrung + '</span>'
      : '';
    return (
      '<div class="gericht-karte">' +
        '<div class="gericht-karte-akzent" style="background:' + farbe + '"></div>' +
        '<div class="gericht-karte-inhalt">' +
          '<div class="gericht-karte-name">' + g.name + '</div>' +
          '<div class="gericht-karte-tags">' +
            '<span class="gericht-mini-tag">' + g.kueche + '</span>' +
            '<span class="gericht-mini-tag">⏱ ' + g.zeit + ' Min.</span>' +
            '<span class="gericht-mini-tag">💰 ' + g.preis + ' CHF</span>' +
            ernTag +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }).join('');
}


/* -------------------------------------------------------------
   12. FORMULAR-VALIDIERUNG & SPEICHERN
   ------------------------------------------------------------- */

function formular_listener_registrieren() {
  ['name', 'kueche', 'zeit', 'preis', 'ernaehrung', 'zubereitung'].forEach(function (feld) {
    const el = document.getElementById('feld-' + feld);
    el.addEventListener('blur',   function () { feld_validieren(feld); speichern_btn_aktualisieren(); });
    el.addEventListener('input',  function () { feld_validieren(feld); speichern_btn_aktualisieren(); });
    el.addEventListener('change', function () { feld_validieren(feld); speichern_btn_aktualisieren(); });
  });

  document.getElementById('gericht-formular').addEventListener('submit', function (e) {
    e.preventDefault();
    gericht_im_formular_speichern();
  });
}

/** Validiert ein einzelnes Formularfeld und zeigt grünes/rotes Feedback. */
function feld_validieren(feld) {
  const el       = document.getElementById('feld-' + feld);
  const fehlerEl = document.getElementById('fehler-' + feld);
  const wert     = el.value.trim();
  let fehlermeldung = '';

  if      (feld === 'name') {
    if (wert.length < 2)       fehlermeldung = 'Name muss mindestens 2 Zeichen haben.';
    else if (wert.length > 40) fehlermeldung = 'Name darf maximal 40 Zeichen haben.';
    else if (name_existiert(wert)) fehlermeldung = 'Dieses Gericht gibt es bereits.';
  }
  else if (feld === 'kueche')      { if (wert === '')  fehlermeldung = 'Bitte eine Küche auswählen.'; }
  else if (feld === 'ernaehrung')  { if (wert === '')  fehlermeldung = 'Bitte eine Ernährungsweise wählen.'; }
  else if (feld === 'zubereitung') { if (wert === '')  fehlermeldung = 'Bitte kochen oder bestellen wählen.'; }
  else if (feld === 'zeit') {
    const z = parseInt(wert, 10);
    if (wert === '' || isNaN(z))   fehlermeldung = 'Bitte eine Zahl eingeben.';
    else if (z < 1 || z > 240)    fehlermeldung = 'Gültige Werte: 1–240 Minuten.';
    else if (!Number.isInteger(Number(el.value))) fehlermeldung = 'Bitte eine ganze Zahl.';
  }
  else if (feld === 'preis') {
    const z = parseFloat(wert);
    if (wert === '' || isNaN(z))   fehlermeldung = 'Bitte einen Betrag eingeben.';
    else if (z < 0 || z > 100)    fehlermeldung = 'Gültige Werte: 0–100 CHF.';
  }

  if (fehlermeldung) {
    fehlerEl.textContent = fehlermeldung;
    el.classList.add('ungueltig'); el.classList.remove('gueltig');
    return false;
  } else if (wert !== '') {
    fehlerEl.textContent = '';
    el.classList.add('gueltig'); el.classList.remove('ungueltig');
    return true;
  } else {
    fehlerEl.textContent = '';
    el.classList.remove('gueltig', 'ungueltig');
    return false;
  }
}

function name_existiert(name) {
  const n = name.trim().toLowerCase();
  return alleGerichte.some(function (g) { return g.name.trim().toLowerCase() === n; });
}

function speichern_btn_aktualisieren() {
  const alle = ['name', 'kueche', 'zeit', 'preis', 'ernaehrung', 'zubereitung'].every(function (f) {
    return document.getElementById('feld-' + f).classList.contains('gueltig');
  });
  document.getElementById('btn-speichern').disabled = !alle;
}

function gericht_im_formular_speichern() {
  const neues = {
    name:        document.getElementById('feld-name').value.trim(),
    kueche:      document.getElementById('feld-kueche').value,
    zeit:        parseInt(document.getElementById('feld-zeit').value, 10),
    preis:       parseFloat(document.getElementById('feld-preis').value),
    ernaehrung:  document.getElementById('feld-ernaehrung').value,
    zubereitung: document.getElementById('feld-zubereitung').value
  };

  gericht_speichern_storage(neues);
  alleGerichte.push(neues);

  document.getElementById('speicher-erfolg').classList.remove('versteckt');

  setTimeout(function () {
    formular_zuruecksetzen();
    screen_wechseln('start');
  }, 1800);
}

function formular_zuruecksetzen() {
  document.getElementById('gericht-formular').reset();
  document.getElementById('speicher-erfolg').classList.add('versteckt');
  document.getElementById('btn-speichern').disabled = true;
  ['name', 'kueche', 'zeit', 'preis', 'ernaehrung', 'zubereitung'].forEach(function (f) {
    const el = document.getElementById('feld-' + f);
    el.classList.remove('gueltig', 'ungueltig');
    document.getElementById('fehler-' + f).textContent = '';
  });
}
