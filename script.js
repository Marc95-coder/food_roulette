/* =============================================================
   script.js – Food Roulette Hauptlogik
   ============================================================= */


/* -------------------------------------------------------------
   1. KONSTANTEN
   ------------------------------------------------------------- */

const KUECHE_FARBEN = {
  'italienisch':   '#6B1A28',
  'asiatisch':     '#4A2060',
  'schweizerisch': '#1E3A6E',
  'mexikanisch':   '#6B3010',
  'indisch':       '#7A5200',
  'mediterran':    '#1A4A5A',
  'amerikanisch':  '#1A3A5A',
  'französisch':   '#1A2860',
  'allgemein':     '#3A3540'
};

const KUECHE_EMOJIS = {
  'italienisch':   '🇮🇹',
  'asiatisch':     '🥢',
  'schweizerisch': '🇨🇭',
  'mexikanisch':   '🌮',
  'indisch':       '🍛',
  'mediterran':    '🫒',
  'amerikanisch':  '🍔',
  'französisch':   '🇫🇷',
  'allgemein':     '🍽️'
};


/* -------------------------------------------------------------
   2. GLOBALE VARIABLEN
   ------------------------------------------------------------- */

let alleGerichte         = [];
let radGerichte          = [];
let letztesErgebnis      = null;
let letzterModus         = null;
let drehtGerade          = false;
let radTimeoutId         = null;
let aktuellerScreen      = 'start';
let quellenFilter        = 'alle';   // Präferenzen: 'alle' | 'standard' | 'eigen'
let listenQuellenFilter  = 'alle';   // Liste: 'alle' | 'standard' | 'eigen'
let bearbeitungsGericht  = null;     // Name des Gerichts im Edit-Modus, sonst null
let loeschBestaetigungTimer = null;
let loeschAktiverBtn     = null;
let aktuelleVariante          = null;
let rezepte                   = {};
let aktuellePersonen          = 2;
let aktuellesRezeptZutaten    = [];

let aktuelleFilter = {
  zeit:        'egal',
  kueche:      'egal',
  preis:       'egal',
  ernaehrung:  'egal',
  zubereitung: ['kochen', 'bestellen']
};

var einkaufLoeschenBestaetigung = false;
var einkaufLoeschenTimer        = null;

var wakeLockSentinel   = null;
var wakeLockEinstellung = true;

var kalenderWocheStart        = null;
var kalenderZiel              = null;
var kalenderOverlayGericht    = null;
var kalenderOverlayDatum      = null;
var kalenderOverlayMahlzeit   = 'abend';
var kalenderBestaetigungTimer = null;


/* -------------------------------------------------------------
   3. INITIALISIERUNG
   ------------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', function () {
  history.replaceState({ screen: 'start' }, '', '#start');

  window.addEventListener('popstate', function (event) {
    if (drehtGerade) {
      history.pushState({ screen: aktuellerScreen }, '', '#' + aktuellerScreen);
      return;
    }
    var id = (event.state && event.state.screen) ? event.state.screen : 'start';
    if (radTimeoutId) { clearTimeout(radTimeoutId); radTimeoutId = null; }
    if (aktuellerScreen === 'hinzufuegen') formular_zuruecksetzen();
    screen_wechseln(id, true);
  });

  Promise.all([gerichte_laden(), rezepte_laden()]).then(function () {
    kuechen_filter_befuellen();
    filter_listener_registrieren();
    zubereitung_toggle_registrieren();
    quellen_toggle_registrieren();
    listen_tabs_registrieren();
    button_listener_registrieren();
    formular_listener_registrieren();
    einkaufsliste_listener_registrieren();
    einkaufsliste_badge_aktualisieren();
    kalender_listener_registrieren();
    nav_aktualisieren('start');
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js');
    }
  });

  try {
    var gespeichert = localStorage.getItem('wakeLockAktiv');
    wakeLockEinstellung = gespeichert === null ? true : gespeichert === 'true';
  } catch (e) {}

  if ('wakeLock' in navigator) {
    var wlZeile = document.getElementById('rezept-wakelock-zeile');
    if (wlZeile) wlZeile.classList.remove('versteckt');
    var wlToggle = document.getElementById('wakelock-toggle');
    if (wlToggle) {
      wlToggle.checked = wakeLockEinstellung;
      wlToggle.addEventListener('change', function () {
        wakeLockEinstellung = this.checked;
        try { localStorage.setItem('wakeLockAktiv', String(wakeLockEinstellung)); } catch (e) {}
        if (wakeLockEinstellung) {
          if (aktuellerScreen === 'rezept') wakelock_anfordern();
        } else {
          wakelock_freigeben();
        }
      });
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && aktuellerScreen === 'rezept' && wakeLockEinstellung) {
      wakelock_anfordern();
    }
  });
});


/* -------------------------------------------------------------
   4. GERICHTE LADEN
   ------------------------------------------------------------- */

function gerichte_laden() {
  return fetch('dishes.json')
    .then(function (antwort) { return antwort.json(); })
    .then(function (jsonGerichte) {
      const ausgeblendet = ausgeblendete_lesen();
      alleGerichte = jsonGerichte
        .filter(function (g) { return !ausgeblendet.includes(g.name); })
        .map(function (g) { return Object.assign({}, g, { herkunft: 'standard' }); })
        .concat(eigene_gerichte_lesen().map(function (g) {
          return Object.assign({}, g, { herkunft: 'eigen' });
        }));
      treffer_aktualisieren();
    })
    .catch(function (fehler) {
      console.error('dishes.json nicht geladen:', fehler);
      alleGerichte = eigene_gerichte_lesen().map(function (g) {
        return Object.assign({}, g, { herkunft: 'eigen' });
      });
      treffer_aktualisieren();
    });
}

function ausgeblendete_lesen() {
  try {
    const d = localStorage.getItem('ausgeblendeteGerichte');
    return d ? JSON.parse(d) : [];
  } catch (e) { return []; }
}

function eigene_gerichte_lesen() {
  try {
    const daten = localStorage.getItem('eigeneGerichte');
    if (!daten) return [];
    const liste = JSON.parse(daten);
    let geaendert = false;
    const migriert = liste.map(function (g) {
      if (!Array.isArray(g.ernaehrung)) {
        geaendert = true;
        const alter = g.ernaehrung === 'alles' ? 'fleisch' : (g.ernaehrung || 'fleisch');
        return Object.assign({}, g, { ernaehrung: [alter] });
      }
      return g;
    });
    if (geaendert) {
      localStorage.setItem('eigeneGerichte', JSON.stringify(migriert));
    }
    return migriert;
  } catch (e) { return []; }
}

function gericht_speichern_storage(gericht) {
  const liste = eigene_gerichte_lesen();
  liste.push(gericht);
  localStorage.setItem('eigeneGerichte', JSON.stringify(liste));
}

function favoriten_lesen() {
  try { var d = localStorage.getItem('favoriten'); return d ? JSON.parse(d) : []; } catch (e) { return []; }
}
function favoriten_speichern(liste) { localStorage.setItem('favoriten', JSON.stringify(liste)); }

function gesperrt_lesen() {
  try { var d = localStorage.getItem('gesperrt'); return d ? JSON.parse(d) : []; } catch (e) { return []; }
}
function gesperrt_speichern(liste) { localStorage.setItem('gesperrt', JSON.stringify(liste)); }

function favorit_umschalten(name) {
  var favs = favoriten_lesen();
  if (favs.includes(name)) {
    favoriten_speichern(favs.filter(function (n) { return n !== name; }));
  } else {
    favoriten_speichern(favs.concat([name]));
    var gesp = gesperrt_lesen();
    if (gesp.includes(name)) gesperrt_speichern(gesp.filter(function (n) { return n !== name; }));
  }
}

function gesperrt_umschalten(name) {
  var gesp = gesperrt_lesen();
  if (gesp.includes(name)) {
    gesperrt_speichern(gesp.filter(function (n) { return n !== name; }));
  } else {
    gesperrt_speichern(gesp.concat([name]));
    var favs = favoriten_lesen();
    if (favs.includes(name)) favoriten_speichern(favs.filter(function (n) { return n !== name; }));
  }
}

function alleGerichte_neu_aufbauen() {
  return fetch('dishes.json')
    .then(function (antwort) { return antwort.json(); })
    .then(function (jsonGerichte) {
      const ausgeblendet = ausgeblendete_lesen();
      alleGerichte = jsonGerichte
        .filter(function (g) { return !ausgeblendet.includes(g.name); })
        .map(function (g) { return Object.assign({}, g, { herkunft: 'standard' }); })
        .concat(eigene_gerichte_lesen().map(function (g) {
          return Object.assign({}, g, { herkunft: 'eigen' });
        }));
      kuechen_filter_neu_befuellen();
      treffer_aktualisieren();
      liste_aufbauen(document.getElementById('suche-input').value);
    })
    .catch(function () {
      alleGerichte = eigene_gerichte_lesen().map(function (g) {
        return Object.assign({}, g, { herkunft: 'eigen' });
      });
      kuechen_filter_neu_befuellen();
      treffer_aktualisieren();
      liste_aufbauen(document.getElementById('suche-input').value);
    });
}

function rezepte_laden() {
  return fetch('recipes.json')
    .then(function (antwort) { return antwort.json(); })
    .then(function (d) { rezepte = d; })
    .catch(function () { rezepte = {}; });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


/* -------------------------------------------------------------
   4b. WAKE LOCK
   ------------------------------------------------------------- */

async function wakelock_anfordern() {
  if (!('wakeLock' in navigator)) return;
  if (!wakeLockEinstellung) return;
  if (wakeLockSentinel) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
  } catch (e) {}
}

function wakelock_freigeben() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(function () {});
    wakeLockSentinel = null;
  }
}


/* -------------------------------------------------------------
   5. NAVIGATION
   ------------------------------------------------------------- */

function screen_wechseln(id, ausVerlauf) {
  const vonStart  = aktuellerScreen === 'start';
  const vonRezept = aktuellerScreen === 'rezept';
  if (aktuellerScreen === 'ergebnis' && id !== 'ergebnis' && id !== 'rad') {
    kalenderZiel = null;
  }
  document.querySelectorAll('.screen').forEach(function (s) {
    s.classList.remove('aktiv');
  });
  document.getElementById('screen-' + id).classList.add('aktiv');
  aktuellerScreen = id;
  nav_aktualisieren(id);
  if (!ausVerlauf) {
    if (vonStart && id !== 'start') {
      history.pushState({ screen: id }, '', '#' + id);
    } else {
      history.replaceState({ screen: id }, '', '#' + id);
    }
  }
  if (id === 'rezept') {
    wakelock_anfordern();
  } else if (vonRezept) {
    wakelock_freigeben();
  }
}

function zur_startseite_navigieren() {
  if (aktuellerScreen !== 'start') {
    history.back();
  }
}

function nav_aktualisieren(screenId) {
  const zurueck = document.getElementById('nav-zurueck');
  if (screenId === 'start') {
    zurueck.classList.add('nav-invisible');
  } else {
    zurueck.classList.remove('nav-invisible');
  }
  document.querySelectorAll('.nav-link, .nav-link-mobil').forEach(function (btn) {
    btn.classList.toggle('aktiv', btn.dataset.screen === screenId);
  });
}

function nav_deaktivieren(deaktiv) {
  ['nav-zurueck', 'nav-logo-btn', 'nav-hamburger'].forEach(function (id) {
    document.getElementById(id).disabled = deaktiv;
  });
  document.querySelectorAll('.nav-link, .nav-link-mobil').forEach(function (btn) {
    btn.disabled = deaktiv;
  });
  if (deaktiv) nav_dropdown_schliessen();
}

function nav_dropdown_schliessen() {
  document.getElementById('nav-dropdown').classList.add('versteckt');
}

function nav_link_klick(screenId) {
  if (screenId === 'praeferenzen') {
    treffer_aktualisieren();
    screen_wechseln('praeferenzen');
  } else if (screenId === 'liste') {
    document.getElementById('suche-input').value = '';
    liste_aufbauen('');
    screen_wechseln('liste');
  } else if (screenId === 'hinzufuegen') {
    formular_zuruecksetzen();
    screen_wechseln('hinzufuegen');
  } else if (screenId === 'einkaufsliste') {
    einkaufsliste_aufbauen();
    screen_wechseln('einkaufsliste');
  } else if (screenId === 'kalender') {
    if (!kalenderWocheStart) kalenderWocheStart = woche_start_berechnen(new Date());
    kalender_aufbauen();
    screen_wechseln('kalender');
  }
  nav_dropdown_schliessen();
}


/* -------------------------------------------------------------
   6. BUTTON-LISTENER
   ------------------------------------------------------------- */

function button_listener_registrieren() {

  /* ---- Globale Navigation ---- */

  document.getElementById('nav-zurueck').addEventListener('click', function () {
    history.back();
  });

  document.getElementById('nav-logo-btn').addEventListener('click', function () {
    zur_startseite_navigieren();
  });

  document.querySelectorAll('.nav-link, .nav-link-mobil').forEach(function (btn) {
    btn.addEventListener('click', function () {
      nav_link_klick(this.dataset.screen);
    });
  });

  document.getElementById('nav-hamburger').addEventListener('click', function (e) {
    e.stopPropagation();
    document.getElementById('nav-dropdown').classList.toggle('versteckt');
  });

  document.addEventListener('click', function () {
    nav_dropdown_schliessen();
    if (loeschAktiverBtn) {
      loeschen_btn_zuruecksetzen(loeschAktiverBtn);
      if (loeschBestaetigungTimer) { clearTimeout(loeschBestaetigungTimer); loeschBestaetigungTimer = null; }
      loeschAktiverBtn = null;
    }
    if (einkaufLoeschenBestaetigung) {
      var eBtn = document.getElementById('einkauf-loeschen-btn');
      if (eBtn) {
        clearTimeout(einkaufLoeschenTimer);
        einkaufLoeschenTimer = null;
        einkaufLoeschenBestaetigung = false;
        eBtn.textContent = 'Alles löschen';
        eBtn.classList.remove('loeschen-bestaetigung');
      }
    }
  });

  /* ---- Startseite ---- */

  document.getElementById('btn-ueberrasch').addEventListener('click', function () {
    filter_werte_zuruecksetzen();
    letzterModus    = 'ueberrasch';
    letztesErgebnis = null;
    var gesp = gesperrt_lesen();
    var basis = alleGerichte.filter(function (g) { return !gesp.includes(g.name); });
    rad_starten(basis);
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

  document.getElementById('btn-rad-drehen').addEventListener('click', function () {
    const treffer = gerichte_filtern();
    if (treffer.length === 0) return;
    letzterModus    = 'praeferenzen';
    letztesErgebnis = null;
    rad_starten(treffer);
  });

  document.getElementById('btn-filter-reset').addEventListener('click', filter_ui_zuruecksetzen);
  document.getElementById('btn-filter-anpassen').addEventListener('click', function () {
    document.getElementById('kein-treffer').classList.add('versteckt');
  });
  document.getElementById('btn-alle-zuruecksetzen').addEventListener('click', filter_ui_zuruecksetzen);

  /* ---- Rad-Screen ---- */

  document.getElementById('btn-nochmal-rad').addEventListener('click', function () {
    if (radTimeoutId) { clearTimeout(radTimeoutId); radTimeoutId = null; }
    nochmal_wuerfeln();
  });

  document.getElementById('btn-zurueck-praeferenzen-rad').addEventListener('click', function () {
    if (radTimeoutId) { clearTimeout(radTimeoutId); radTimeoutId = null; }
    history.back();
  });

  /* ---- Ergebnis-Screen ---- */

  document.getElementById('btn-nehme-ich').addEventListener('click', function () {
    if (kalenderZiel && letztesErgebnis) {
      var plan = essensplan_lesen();
      if (!plan[kalenderZiel.datum]) plan[kalenderZiel.datum] = { morgen: null, mittag: null, abend: null };
      plan[kalenderZiel.datum][kalenderZiel.mahlzeit] = { name: letztesErgebnis.name, variante: null, personen: 2 };
      essensplan_speichern(plan);
      var kzTeile  = kalenderZiel.datum.split('-');
      var kzDatObj = new Date(parseInt(kzTeile[0]), parseInt(kzTeile[1]) - 1, parseInt(kzTeile[2]));
      kalenderWocheStart = woche_start_berechnen(kzDatObj);
      var kzTagText  = tag_bezeichnung(kzDatObj);
      var kzMhlLabel = { morgen: 'Morgen', mittag: 'Mittag', abend: 'Abend' }[kalenderZiel.mahlzeit];
      kalenderZiel = null;
      kalender_aufbauen();
      screen_wechseln('kalender');
      kalender_bestaetigung_zeigen('Eingetragen: ' + kzTagText + ', ' + kzMhlLabel);
    } else if (letztesErgebnis) {
      rezept_screen_zeigen(letztesErgebnis);
    } else {
      zur_startseite_navigieren();
    }
  });

  document.getElementById('btn-nochmal-ergebnis').addEventListener('click', nochmal_wuerfeln);

  document.getElementById('btn-kalender-ergebnis').addEventListener('click', function () {
    if (!letztesErgebnis) return;
    var variante = (aktuelleFilter.ernaehrung !== 'egal') ? aktuelleFilter.ernaehrung : null;
    kalender_overlay_oeffnen(letztesErgebnis.name, variante, 2);
  });

  document.getElementById('btn-teilen-ergebnis').addEventListener('click', function () {
    if (letztesErgebnis) gericht_teilen(letztesErgebnis.name);
  });

  document.getElementById('btn-praeferenzen-aendern').addEventListener('click', function () {
    screen_wechseln('praeferenzen');
    treffer_aktualisieren();
  });

  document.getElementById('btn-ergebnis-favorit').addEventListener('click', function () {
    if (!letztesErgebnis) return;
    favorit_umschalten(letztesErgebnis.name);
    ergebnis_praef_aktualisieren();
  });

  document.getElementById('btn-ergebnis-gesperrt').addEventListener('click', function () {
    if (!letztesErgebnis) return;
    gesperrt_umschalten(letztesErgebnis.name);
    ergebnis_praef_aktualisieren();
    var istGesperrt = gesperrt_lesen().includes(letztesErgebnis.name);
    var meldung = document.getElementById('ergebnis-gesperrt-meldung');
    meldung.classList.toggle('versteckt', !istGesperrt);
    var nochmal = document.getElementById('btn-nochmal-ergebnis');
    nochmal.classList.toggle('btn-hervorgehoben', istGesperrt);
  });

  /* ---- Gerichtliste ---- */

  document.getElementById('suche-input').addEventListener('input', function () {
    liste_aufbauen(this.value);
  });

  document.getElementById('btn-standard-wiederherstellen').addEventListener('click', function () {
    localStorage.removeItem('ausgeblendeteGerichte');
    alleGerichte_neu_aufbauen();
  });

  /* ---- Formular ---- */

  document.getElementById('btn-abbrechen').addEventListener('click', function () {
    const zielIstListe = bearbeitungsGericht !== null;
    formular_zuruecksetzen();
    if (zielIstListe) {
      screen_wechseln('liste');
    } else {
      zur_startseite_navigieren();
    }
  });
}


/* -------------------------------------------------------------
   7. GLÜCKSRAD: VORBEREITUNG + STARTEN
   ------------------------------------------------------------- */

function rad_starten(basis) {
  if (drehtGerade) return;
  drehtGerade = true;

  document.getElementById('btn-zurueck-praeferenzen-rad').disabled = true;
  nav_deaktivieren(true);

  radGerichte = zufaellige_auswahl(basis, 12);

  const zielIndex   = gewichteter_ziel_index(radGerichte);
  const zielGericht = radGerichte[zielIndex];

  screen_wechseln('rad');
  document.getElementById('btn-nochmal-rad').disabled = true;
  document.getElementById('rad-label').textContent   = 'Das Glücksrad dreht sich…';

  zeichneRad(radGerichte, -Math.PI / 2);

  dreheRad(radGerichte, zielIndex, function () {
    drehtGerade = false;
    letztesErgebnis = zielGericht;

    document.getElementById('btn-zurueck-praeferenzen-rad').disabled = false;
    nav_deaktivieren(false);

    document.getElementById('rad-label').textContent = '🎉 ' + zielGericht.name;
    document.getElementById('btn-nochmal-rad').disabled = false;

    radTimeoutId = setTimeout(function () {
      radTimeoutId = null;
      ergebnis_zeigen(zielGericht);
    }, 1500);
  });
}

function zufaellige_auswahl(arr, maxAnzahl) {
  const kopie = arr.slice();
  for (let i = kopie.length - 1; i > 0; i--) {
    const j   = Math.floor(Math.random() * (i + 1));
    const tmp = kopie[i]; kopie[i] = kopie[j]; kopie[j] = tmp;
  }
  return kopie.slice(0, Math.min(maxAnzahl, kopie.length));
}

function gewichteter_ziel_index(gerichte) {
  var favs = favoriten_lesen();
  var pool = [];
  gerichte.forEach(function (g, i) {
    pool.push(i);
    if (favs.includes(g.name)) pool.push(i);
  });
  return pool[Math.floor(Math.random() * pool.length)];
}


/* -------------------------------------------------------------
   8. ERGEBNIS EINBLENDEN
   ------------------------------------------------------------- */

function ergebnis_zeigen(gericht) {
  const farbe = KUECHE_FARBEN[gericht.kueche] || '#3D4D5C';
  const emoji = KUECHE_EMOJIS[gericht.kueche] || '🍽️';

  document.getElementById('ergebnis-header').style.backgroundColor = farbe;
  document.getElementById('ergebnis-emoji').textContent = emoji;
  document.getElementById('ergebnis-name').textContent  = gericht.name;

  document.getElementById('ergebnis-kueche').textContent =
    gericht.kueche.charAt(0).toUpperCase() + gericht.kueche.slice(1);
  const ernaehrungWrap = document.getElementById('ergebnis-ernaehrung-wrap');
  if (letzterModus === 'praeferenzen' && aktuelleFilter.ernaehrung !== 'egal') {
    const f = aktuelleFilter.ernaehrung;
    ernaehrungWrap.innerHTML = '<span class="e-tag e-tag-ernaehrung">' + f.charAt(0).toUpperCase() + f.slice(1) + '</span>';
  } else {
    ernaehrungWrap.innerHTML = gericht.ernaehrung.map(function (e) {
      return '<span class="e-tag e-tag-ernaehrung">' + e.charAt(0).toUpperCase() + e.slice(1) + '</span>';
    }).join('');
  }
  document.getElementById('ergebnis-zubereitung').textContent =
    gericht.zubereitung === 'beides' ? 'Kochen oder bestellen' :
    gericht.zubereitung.charAt(0).toUpperCase() + gericht.zubereitung.slice(1);

  document.getElementById('ergebnis-zeit').textContent  = gericht.zeit + ' Min.';
  document.getElementById('ergebnis-preis').textContent = gericht.preis + ' CHF';

  const infoEl     = document.getElementById('ergebnis-filter-info');
  const filterText = aktive_filter_text();

  if (letzterModus === 'praeferenzen' && filterText) {
    infoEl.innerHTML = '<span class="filter-herkunft">🎛️ ' + filterText + '</span>';
  } else {
    infoEl.innerHTML = '<span class="filter-herkunft">🎲 Zufällig aus ' + alleGerichte.length + ' Gerichten</span>';
  }

  ergebnis_praef_aktualisieren();
  var btnNehme = document.getElementById('btn-nehme-ich');
  if (kalenderZiel) {
    var kzTeile  = kalenderZiel.datum.split('-');
    var kzDat    = new Date(parseInt(kzTeile[0]), parseInt(kzTeile[1]) - 1, parseInt(kzTeile[2]));
    var kzLabels = { morgen: 'Morgen', mittag: 'Mittag', abend: 'Abend' };
    btnNehme.textContent = 'Eintragen für ' + tag_bezeichnung(kzDat) + ', ' + kzLabels[kalenderZiel.mahlzeit];
  } else {
    btnNehme.textContent = 'Das nehme ich ✓';
  }
  screen_wechseln('ergebnis');
}

function ergebnis_praef_aktualisieren() {
  if (!letztesErgebnis) return;
  var name = letztesErgebnis.name;
  var istFav  = favoriten_lesen().includes(name);
  var istGesp = gesperrt_lesen().includes(name);
  var btnFav  = document.getElementById('btn-ergebnis-favorit');
  var btnGesp = document.getElementById('btn-ergebnis-gesperrt');
  var meldung = document.getElementById('ergebnis-gesperrt-meldung');
  var nochmal = document.getElementById('btn-nochmal-ergebnis');
  btnFav.classList.toggle('aktiv-favorit', istFav);
  btnGesp.classList.toggle('aktiv-gesperrt', istGesp);
  meldung.classList.toggle('versteckt', !istGesp);
  nochmal.classList.toggle('btn-hervorgehoben', istGesp);
}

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
   9. NOCHMAL DREHEN
   ------------------------------------------------------------- */

function nochmal_wuerfeln() {
  var pool;
  if (letzterModus === 'praeferenzen') {
    pool = gerichte_filtern();
  } else {
    var gesp = gesperrt_lesen();
    pool = alleGerichte.filter(function (g) { return !gesp.includes(g.name); });
  }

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

function kuechen_filter_befuellen() {
  kuechen_filter_neu_befuellen();
}

function kuechen_filter_neu_befuellen() {
  const select       = document.getElementById('filter-kueche');
  const aktuellerWert = select.value;
  while (select.options.length > 1) { select.remove(1); }
  const kuechen = [...new Set(alleGerichte.map(function (g) { return g.kueche; }))].sort();
  kuechen.forEach(function (k) {
    const opt       = document.createElement('option');
    opt.value       = k;
    opt.textContent = k.charAt(0).toUpperCase() + k.slice(1);
    select.appendChild(opt);
  });
  if ([...select.options].some(function (o) { return o.value === aktuellerWert; })) {
    select.value = aktuellerWert;
  } else {
    select.value           = 'egal';
    aktuelleFilter.kueche  = 'egal';
  }
}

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

function zubereitung_toggle_registrieren() {
  document.querySelectorAll('#toggle-zubereitung .zub-toggle').forEach(function (btn) {
    btn.addEventListener('click', function () {
      this.classList.toggle('aktiv');
      aktuelleFilter.zubereitung = Array.from(
        document.querySelectorAll('#toggle-zubereitung .zub-toggle.aktiv')
      ).map(function (b) { return b.dataset.wert; });
      treffer_aktualisieren();
    });
  });
}

function quellen_toggle_registrieren() {
  document.querySelectorAll('#toggle-quellen-pref .zub-toggle').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('#toggle-quellen-pref .zub-toggle').forEach(function (b) {
        b.classList.remove('aktiv');
      });
      this.classList.add('aktiv');
      quellenFilter = this.dataset.wert;
      treffer_aktualisieren();
    });
  });
}

function listen_tabs_registrieren() {
  document.querySelectorAll('#listen-quellen-tabs .listen-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('#listen-quellen-tabs .listen-tab').forEach(function (b) {
        b.classList.remove('aktiv');
      });
      this.classList.add('aktiv');
      listenQuellenFilter = this.dataset.wert;
      liste_aufbauen(document.getElementById('suche-input').value);
    });
  });
}

function gerichte_filtern() {
  var gesperrtListe = gesperrt_lesen();
  var favoritenListe = favoriten_lesen();
  return alleGerichte.filter(function (g) {

    // Gesperrte immer ausschliessen
    if (gesperrtListe.includes(g.name)) return false;

    // Quellen-Filter
    if (quellenFilter === 'favoriten') {
      if (!favoritenListe.includes(g.name)) return false;
    } else if (quellenFilter !== 'alle' && g.herkunft !== quellenFilter) return false;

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

    // Ernährungsweise
    if (aktuelleFilter.ernaehrung !== 'egal') {
      const f = aktuelleFilter.ernaehrung;
      if (f === 'vegetarisch') {
        if (!g.ernaehrung.includes('vegetarisch') && !g.ernaehrung.includes('vegan')) return false;
      } else {
        if (!g.ernaehrung.includes(f)) return false;
      }
    }

    // Zubereitung
    if (aktuelleFilter.zubereitung.length === 1) {
      const filterZub = aktuelleFilter.zubereitung[0];
      if (g.zubereitung !== filterZub && g.zubereitung !== 'beides') return false;
    }

    return true;
  });
}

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

function filter_werte_zuruecksetzen() {
  aktuelleFilter = {
    zeit: 'egal', kueche: 'egal', preis: 'egal', ernaehrung: 'egal',
    zubereitung: ['kochen', 'bestellen']
  };
}

function filter_ui_zuruecksetzen() {
  ['filter-zeit', 'filter-kueche', 'filter-preis', 'filter-ernaehrung'].forEach(function (id) {
    document.getElementById(id).value = 'egal';
  });
  document.querySelectorAll('#toggle-zubereitung .zub-toggle').forEach(function (btn) {
    btn.classList.add('aktiv');
  });
  document.querySelectorAll('#toggle-quellen-pref .zub-toggle').forEach(function (btn, i) {
    btn.classList.toggle('aktiv', i === 0);
  });
  quellenFilter = 'alle';
  filter_werte_zuruecksetzen();
  treffer_aktualisieren();
}


/* -------------------------------------------------------------
   11. GERICHTLISTE AUFBAUEN
   ------------------------------------------------------------- */

function liste_aufbauen(suchbegriff) {
  const grid     = document.getElementById('gerichte-grid');
  const anzahlEl = document.getElementById('liste-anzahl');
  const suche    = suchbegriff.trim().toLowerCase();
  var favoritenListe = favoriten_lesen();
  var gesperrtListe  = gesperrt_lesen();

  const gefiltert = alleGerichte.filter(function (g) {
    if (listenQuellenFilter === 'favoriten') {
      if (!favoritenListe.includes(g.name)) return false;
    } else if (listenQuellenFilter === 'gesperrt') {
      if (!gesperrtListe.includes(g.name)) return false;
    } else if (listenQuellenFilter !== 'alle' && g.herkunft !== listenQuellenFilter) {
      return false;
    }
    if (!suche) return true;
    return g.name.toLowerCase().includes(suche) || g.kueche.toLowerCase().includes(suche);
  });

  anzahlEl.textContent = gefiltert.length + (gefiltert.length === 1 ? ' Gericht' : ' Gerichte');

  const hatAusgeblendet = ausgeblendete_lesen().length > 0;
  document.getElementById('btn-standard-wiederherstellen')
    .classList.toggle('versteckt', !hatAusgeblendet);

  if (gefiltert.length === 0) {
    grid.innerHTML = '<p class="keine-treffer-liste">Keine Gerichte gefunden.</p>';
    return;
  }

  grid.innerHTML = gefiltert.map(function (g) {
    const farbe       = KUECHE_FARBEN[g.kueche] || '#3D4D5C';
    const nameEscaped = escapeHtml(g.name);
    const istFav      = favoritenListe.includes(g.name);
    const istGesp     = gesperrtListe.includes(g.name);

    var labelHtml = '';
    if (g.herkunft === 'eigen')  labelHtml += '<span class="gericht-eigen-label">Eigenes</span>';
    if (istFav)  labelHtml += '<span class="gericht-status-label favorit">Favorit</span>';
    if (istGesp) labelHtml += '<span class="gericht-status-label gesperrt">Gesperrt</span>';

    return (
      '<div class="gericht-karte' + (istGesp ? ' gesperrt' : '') + '" tabindex="0" role="button" data-name="' + nameEscaped + '">' +
        '<div class="gericht-karte-akzent" style="background:' + farbe + '"></div>' +
        '<div class="gericht-karte-inhalt">' +
          '<div class="gericht-karte-name">' + nameEscaped + labelHtml + '</div>' +
          '<div class="gericht-karte-tags">' +
            '<span class="gericht-mini-tag">' + escapeHtml(g.kueche) + '</span>' +
            '<span class="gericht-mini-tag">⏱ ' + g.zeit + ' Min.</span>' +
            '<span class="gericht-mini-tag">💰 ' + g.preis + ' CHF</span>' +
            g.ernaehrung.map(function (e) { return '<span class="gericht-mini-tag">' + escapeHtml(e) + '</span>'; }).join('') +
          '</div>' +
        '</div>' +
        '<div class="gericht-karte-aktionen">' +
          '<button class="gericht-aktion-btn gericht-favorit-btn' + (istFav ? ' aktiv' : '') + '" data-name="' + nameEscaped + '" title="Favorit">★</button>' +
          '<button class="gericht-aktion-btn gericht-gesperrt-btn' + (istGesp ? ' aktiv' : '') + '" data-name="' + nameEscaped + '" title="Mag ich nicht">✕</button>' +
          '<button class="gericht-aktion-btn gericht-bearbeiten-btn" data-name="' + nameEscaped + '">Bearbeiten</button>' +
          '<button class="gericht-aktion-btn gericht-loeschen-btn" data-name="' + nameEscaped + '">Löschen</button>' +
          '<button class="gericht-aktion-btn gericht-kalender-btn" data-name="' + nameEscaped + '">Kalender</button>' +
        '</div>' +
      '</div>'
    );
  }).join('');

  grid.querySelectorAll('.gericht-favorit-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      favorit_umschalten(this.dataset.name);
      liste_aufbauen(document.getElementById('suche-input').value);
    });
  });

  grid.querySelectorAll('.gericht-gesperrt-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      gesperrt_umschalten(this.dataset.name);
      liste_aufbauen(document.getElementById('suche-input').value);
    });
  });

  grid.querySelectorAll('.gericht-bearbeiten-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      gericht_bearbeiten_oeffnen(this.dataset.name);
    });
  });

  grid.querySelectorAll('.gericht-loeschen-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      gericht_loeschen_klick(this);
    });
  });

  grid.querySelectorAll('.gericht-kalender-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var variante = (aktuelleFilter.ernaehrung !== 'egal') ? aktuelleFilter.ernaehrung : null;
      kalender_overlay_oeffnen(this.dataset.name, variante, 2);
    });
  });

  grid.querySelectorAll('.gericht-karte').forEach(function (karte) {
    karte.addEventListener('click', function () {
      var name = this.dataset.name;
      var gericht = alleGerichte.find(function (g) { return g.name === name; });
      if (gericht) rezept_screen_zeigen(gericht);
    });
    karte.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        var name = this.dataset.name;
        var gericht = alleGerichte.find(function (g) { return g.name === name; });
        if (gericht) rezept_screen_zeigen(gericht);
      }
    });
  });
}


/* -------------------------------------------------------------
   12. LÖSCHEN
   ------------------------------------------------------------- */

function gericht_loeschen_klick(btn) {
  if (btn.dataset.bestaetigung === 'true') {
    if (loeschBestaetigungTimer) { clearTimeout(loeschBestaetigungTimer); loeschBestaetigungTimer = null; }
    loeschAktiverBtn = null;
    gericht_loeschen(btn.dataset.name);
  } else {
    if (loeschAktiverBtn && loeschAktiverBtn !== btn) {
      loeschen_btn_zuruecksetzen(loeschAktiverBtn);
    }
    btn.dataset.bestaetigung = 'true';
    btn.textContent = 'Wirklich löschen?';
    btn.classList.add('loeschen-bestaetigung');
    loeschAktiverBtn = btn;

    if (loeschBestaetigungTimer) clearTimeout(loeschBestaetigungTimer);
    loeschBestaetigungTimer = setTimeout(function () {
      loeschen_btn_zuruecksetzen(btn);
      loeschBestaetigungTimer = null;
      loeschAktiverBtn = null;
    }, 3000);
  }
}

function loeschen_btn_zuruecksetzen(btn) {
  btn.dataset.bestaetigung = 'false';
  btn.textContent = 'Löschen';
  btn.classList.remove('loeschen-bestaetigung');
}

function gericht_loeschen(name) {
  const gericht = alleGerichte.find(function (g) { return g.name === name; });
  if (!gericht) return;

  if (gericht.herkunft === 'eigen') {
    const liste = eigene_gerichte_lesen().filter(function (g) { return g.name !== name; });
    localStorage.setItem('eigeneGerichte', JSON.stringify(liste));
  } else {
    const ausgeblendet = ausgeblendete_lesen();
    if (!ausgeblendet.includes(name)) {
      ausgeblendet.push(name);
      localStorage.setItem('ausgeblendeteGerichte', JSON.stringify(ausgeblendet));
    }
  }

  favoriten_speichern(favoriten_lesen().filter(function (n) { return n !== name; }));
  gesperrt_speichern(gesperrt_lesen().filter(function (n) { return n !== name; }));
  alleGerichte_neu_aufbauen();
}


/* -------------------------------------------------------------
   13. BEARBEITEN
   ------------------------------------------------------------- */

function gericht_bearbeiten_oeffnen(name) {
  const gericht = alleGerichte.find(function (g) { return g.name === name; });
  if (!gericht) return;

  bearbeitungsGericht = name;

  document.getElementById('feld-name').value       = gericht.name;
  document.getElementById('feld-kueche').value     = gericht.kueche;
  document.getElementById('feld-zeit').value       = gericht.zeit;
  document.getElementById('feld-preis').value      = gericht.preis;
  document.querySelectorAll('#form-toggle-ernaehrung .zub-toggle').forEach(function (btn) {
    btn.classList.toggle('aktiv', gericht.ernaehrung.includes(btn.dataset.wert));
  });
  document.getElementById('feld-ernaehrung').value = gericht.ernaehrung.join(',');

  const zubWert = gericht.zubereitung;
  document.querySelectorAll('#form-toggle-zubereitung .zub-toggle').forEach(function (btn) {
    if (zubWert === 'beides') {
      btn.classList.add('aktiv');
    } else {
      btn.classList.toggle('aktiv', btn.dataset.wert === zubWert);
    }
  });
  document.getElementById('feld-zubereitung').value = zubWert;
  document.getElementById('feld-rezeptlink').value  = gericht.rezeptLink || '';

  ['name', 'kueche', 'zeit', 'preis', 'ernaehrung', 'zubereitung', 'rezeptlink'].forEach(function (f) {
    feld_validieren(f);
  });
  speichern_btn_aktualisieren();

  document.getElementById('form-titel').textContent      = 'Gericht bearbeiten';
  document.getElementById('btn-speichern').textContent   = 'Änderungen speichern';

  screen_wechseln('hinzufuegen');
}


/* -------------------------------------------------------------
   14. FORMULAR-VALIDIERUNG & SPEICHERN
   ------------------------------------------------------------- */

function formular_listener_registrieren() {
  ['name', 'kueche', 'zeit', 'preis'].forEach(function (feld) {
    const el = document.getElementById('feld-' + feld);
    el.addEventListener('blur',   function () { feld_validieren(feld); speichern_btn_aktualisieren(); });
    el.addEventListener('input',  function () { feld_validieren(feld); speichern_btn_aktualisieren(); });
    el.addEventListener('change', function () { feld_validieren(feld); speichern_btn_aktualisieren(); });
  });

  const rezeptLinkEl = document.getElementById('feld-rezeptlink');
  rezeptLinkEl.addEventListener('blur',  function () { feld_validieren('rezeptlink'); speichern_btn_aktualisieren(); });
  rezeptLinkEl.addEventListener('input', function () { feld_validieren('rezeptlink'); speichern_btn_aktualisieren(); });

  document.querySelectorAll('#form-toggle-ernaehrung .zub-toggle').forEach(function (btn) {
    btn.addEventListener('click', function () {
      this.classList.toggle('aktiv');
      const aktiveWerte = Array.from(
        document.querySelectorAll('#form-toggle-ernaehrung .zub-toggle.aktiv')
      ).map(function (b) { return b.dataset.wert; });
      document.getElementById('feld-ernaehrung').value = aktiveWerte.join(',');
      feld_validieren('ernaehrung');
      speichern_btn_aktualisieren();
    });
  });

  document.querySelectorAll('#form-toggle-zubereitung .zub-toggle').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const aktive = document.querySelectorAll('#form-toggle-zubereitung .zub-toggle.aktiv');
      if (this.classList.contains('aktiv') && aktive.length === 1) return;
      this.classList.toggle('aktiv');
      const aktiveWerte = Array.from(
        document.querySelectorAll('#form-toggle-zubereitung .zub-toggle.aktiv')
      ).map(function (b) { return b.dataset.wert; });
      const versteckt = document.getElementById('feld-zubereitung');
      versteckt.value = aktiveWerte.length === 2 ? 'beides' : aktiveWerte[0];
      feld_validieren('zubereitung');
      speichern_btn_aktualisieren();
    });
  });

  document.getElementById('gericht-formular').addEventListener('submit', function (e) {
    e.preventDefault();
    gericht_im_formular_speichern();
  });
}

function feld_validieren(feld) {
  const el       = document.getElementById('feld-' + feld);
  const fehlerEl = document.getElementById('fehler-' + feld);
  const wert     = el.value.trim();
  let fehlermeldung = '';

  if (feld === 'name') {
    if (wert.length < 2)       fehlermeldung = 'Name muss mindestens 2 Zeichen haben.';
    else if (wert.length > 40) fehlermeldung = 'Name darf maximal 40 Zeichen haben.';
    else if (name_existiert(wert, bearbeitungsGericht)) fehlermeldung = 'Dieses Gericht gibt es bereits.';
  }
  else if (feld === 'kueche')      { if (wert === '')  fehlermeldung = 'Bitte eine Küche auswählen.'; }
  else if (feld === 'ernaehrung')  { if (wert === '')  fehlermeldung = 'Bitte mindestens eine Ernährungsweise wählen.'; }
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
  else if (feld === 'rezeptlink') {
    if (wert !== '' && !wert.startsWith('http://') && !wert.startsWith('https://')) {
      fehlermeldung = 'Der Link muss mit http:// oder https:// beginnen.';
    }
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

function name_existiert(name, ausnahme) {
  const n = name.trim().toLowerCase();
  return alleGerichte.some(function (g) {
    if (ausnahme && g.name.trim().toLowerCase() === ausnahme.trim().toLowerCase()) return false;
    return g.name.trim().toLowerCase() === n;
  });
}

function speichern_btn_aktualisieren() {
  const pflichtOk = ['name', 'kueche', 'zeit', 'preis', 'ernaehrung', 'zubereitung'].every(function (f) {
    return document.getElementById('feld-' + f).classList.contains('gueltig');
  });
  const linkOk = !document.getElementById('feld-rezeptlink').classList.contains('ungueltig');
  document.getElementById('btn-speichern').disabled = !(pflichtOk && linkOk);
}

function gericht_im_formular_speichern() {
  const neues = {
    name:        document.getElementById('feld-name').value.trim(),
    kueche:      document.getElementById('feld-kueche').value,
    zeit:        parseInt(document.getElementById('feld-zeit').value, 10),
    preis:       parseFloat(document.getElementById('feld-preis').value),
    ernaehrung:  document.getElementById('feld-ernaehrung').value.split(',').filter(Boolean),
    zubereitung: document.getElementById('feld-zubereitung').value
  };
  const rezeptLinkWert = document.getElementById('feld-rezeptlink').value.trim();
  if (rezeptLinkWert) neues.rezeptLink = rezeptLinkWert;

  if (bearbeitungsGericht !== null) {
    const original = alleGerichte.find(function (g) { return g.name === bearbeitungsGericht; });

    if (original && original.herkunft === 'eigen') {
      if (original.rezeptVon) neues.rezeptVon = original.rezeptVon;
      const liste = eigene_gerichte_lesen().map(function (g) {
        return g.name === bearbeitungsGericht ? neues : g;
      });
      localStorage.setItem('eigeneGerichte', JSON.stringify(liste));
    } else {
      neues.rezeptVon = bearbeitungsGericht;
      const ausgeblendet = ausgeblendete_lesen();
      if (!ausgeblendet.includes(bearbeitungsGericht)) {
        ausgeblendet.push(bearbeitungsGericht);
        localStorage.setItem('ausgeblendeteGerichte', JSON.stringify(ausgeblendet));
      }
      gericht_speichern_storage(neues);
    }
  } else {
    gericht_speichern_storage(neues);
  }

  if (bearbeitungsGericht !== null && neues.name !== bearbeitungsGericht) {
    var favs = favoriten_lesen();
    var fi = favs.indexOf(bearbeitungsGericht);
    if (fi >= 0) { favs[fi] = neues.name; favoriten_speichern(favs); }
    var gesp = gesperrt_lesen();
    var gi = gesp.indexOf(bearbeitungsGericht);
    if (gi >= 0) { gesp[gi] = neues.name; gesperrt_speichern(gesp); }
  }

  document.getElementById('speicher-erfolg').classList.remove('versteckt');

  setTimeout(function () {
    formular_zuruecksetzen();
    alleGerichte_neu_aufbauen().then(function () {
      screen_wechseln('liste');
    });
  }, 1800);
}

function formular_zuruecksetzen() {
  bearbeitungsGericht = null;
  document.getElementById('gericht-formular').reset();
  document.getElementById('speicher-erfolg').classList.add('versteckt');
  document.getElementById('btn-speichern').disabled    = true;
  document.getElementById('btn-speichern').textContent = 'Gericht speichern';
  document.getElementById('form-titel').textContent    = 'Gericht hinzufügen';
  document.querySelectorAll('#form-toggle-zubereitung .zub-toggle, #form-toggle-ernaehrung .zub-toggle').forEach(function (btn) {
    btn.classList.remove('aktiv');
  });
  ['name', 'kueche', 'zeit', 'preis', 'ernaehrung', 'zubereitung', 'rezeptlink'].forEach(function (f) {
    const el = document.getElementById('feld-' + f);
    el.classList.remove('gueltig', 'ungueltig');
    document.getElementById('fehler-' + f).textContent = '';
  });
}


/* -------------------------------------------------------------
   15. REZEPT-SCREEN
   ------------------------------------------------------------- */

var BRUECHE_WERTE = {
  '½': 0.5,   '¼': 0.25,  '¾': 0.75,
  '⅓': 1/3,  '⅔': 2/3,
  '⅕': 0.2,  '⅖': 0.4,  '⅗': 0.6,  '⅘': 0.8,
  '⅙': 1/6,  '⅚': 5/6,
  '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875
};

function preis_formatieren(wert) {
  var gerundet = Math.round(wert * 2) / 2;
  return gerundet % 1 === 0 ? String(gerundet) : gerundet.toFixed(2);
}

function zahl_formatieren(wert) {
  if (wert >= 10) return String(Math.round(wert));
  var gerundet = Math.round(wert * 10) / 10;
  var ganz     = Math.floor(gerundet);
  var rest     = Math.round((gerundet - ganz) * 10);
  if (rest === 5) return ganz === 0 ? '½' : ganz + '½';
  if (rest === 0) return String(ganz);
  return String(gerundet).replace('.', ',');
}

function zutat_skalieren(zutat, faktor) {
  if (faktor === 1) return zutat;
  var bereichReg = /^(\d+(?:[,.]\d+)?)\s*([–\-])\s*(\d+(?:[,.]\d+)?)/;
  var m = zutat.match(bereichReg);
  if (m) {
    var z1 = parseFloat(m[1].replace(',', '.')) * faktor;
    var z2 = parseFloat(m[3].replace(',', '.')) * faktor;
    return zahl_formatieren(z1) + m[2] + zahl_formatieren(z2) + zutat.slice(m[0].length);
  }
  var bruchReg = /^([½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/;
  var mb = zutat.match(bruchReg);
  if (mb) {
    return zahl_formatieren((BRUECHE_WERTE[mb[1]] || 0) * faktor) + zutat.slice(mb[1].length);
  }
  var zahlReg = /^(\d+(?:[,.]\d+)?)/;
  var mz = zutat.match(zahlReg);
  if (mz) {
    return zahl_formatieren(parseFloat(mz[1].replace(',', '.')) * faktor) + zutat.slice(mz[1].length);
  }
  return zutat;
}

function chefkoch_url(name, variante) {
  var suchbegriff = name;
  if (variante === 'fisch')            suchbegriff += ' Fisch';
  else if (variante === 'vegetarisch') suchbegriff += ' vegetarisch';
  else if (variante === 'vegan')       suchbegriff += ' vegan';
  return 'https://www.chefkoch.de/rs/s0/' + encodeURIComponent(suchbegriff) + '/Rezepte.html';
}

function rezept_screen_zeigen(gericht, initialVariante, initialPersonen) {
  const rezeptDaten = rezepte[gericht.name]
    || (gericht.rezeptVon ? rezepte[gericht.rezeptVon] : null)
    || null;
  const container = document.getElementById('rezept-inhalt');
  if (rezeptDaten) {
    rezept_mit_daten_zeigen(container, gericht, rezeptDaten, initialVariante, initialPersonen);
  } else {
    rezept_ohne_daten_zeigen(container, gericht);
  }
  screen_wechseln('rezept');
}

function rezept_mit_daten_zeigen(container, gericht, rezeptDaten, initialVariante, initialPersonen) {
  aktuellePersonen = initialPersonen || 2;
  aktuellesRezeptZutaten = rezeptDaten.zutaten;

  const variantenReihenfolge = ['fleisch', 'fisch', 'vegetarisch', 'vegan'];
  const variantenLabel = { fleisch: 'Fleisch', fisch: 'Fisch', vegetarisch: 'Vegetarisch', vegan: 'Vegan' };
  const verfuegbar = variantenReihenfolge.filter(function (v) {
    return rezeptDaten.varianten && rezeptDaten.varianten[v];
  });

  if (verfuegbar.length > 0) {
    if (initialVariante && verfuegbar.includes(initialVariante)) {
      aktuelleVariante = initialVariante;
    } else if (aktuelleFilter.ernaehrung !== 'egal' && verfuegbar.includes(aktuelleFilter.ernaehrung)) {
      aktuelleVariante = aktuelleFilter.ernaehrung;
    } else {
      aktuelleVariante = verfuegbar[0];
    }
  } else {
    aktuelleVariante = null;
  }

  const zubText = gericht.zubereitung === 'beides'
    ? 'Kochen oder bestellen'
    : gericht.zubereitung.charAt(0).toUpperCase() + gericht.zubereitung.slice(1);

  const chipsHtml = verfuegbar.length > 0
    ? '<div class="rezept-varianten">' +
        verfuegbar.map(function (v) {
          return '<button type="button" class="zub-toggle rezept-variante-chip' +
            (v === aktuelleVariante ? ' aktiv' : '') +
            '" data-variante="' + v + '">' + variantenLabel[v] + '</button>';
        }).join('') +
      '</div>'
    : '';

  const variantText = aktuelleVariante && rezeptDaten.varianten[aktuelleVariante]
    ? rezeptDaten.varianten[aktuelleVariante] : '';

  const variantenBoxHtml = variantText
    ? '<div class="rezept-varianten-box" id="rezept-varianten-box">' + escapeHtml(variantText) + '</div>'
    : '';

  const zutatenHtml = rezeptDaten.zutaten.map(function (z, i) {
    return '<li class="rezept-zutat">' +
      '<label class="rezept-zutat-label">' +
        '<input type="checkbox" class="rezept-checkbox" id="zutat-' + i + '" />' +
        '<span class="rezept-checkbox-custom"></span>' +
        '<span class="rezept-zutat-text">' + escapeHtml(z) + '</span>' +
      '</label>' +
    '</li>';
  }).join('');

  const schritteHtml = rezeptDaten.schritte.map(function (s) {
    return '<li class="rezept-schritt">' + escapeHtml(s) + '</li>';
  }).join('');

  container.innerHTML =
    '<h2 class="rezept-titel">' + escapeHtml(gericht.name) + '</h2>' +
    '<div class="rezept-meta">' +
      '<div class="rezept-meta-item"><span>⏱</span><span>' + gericht.zeit + ' Min.</span></div>' +
      '<div class="rezept-meta-item"><span>💰</span><span id="rezept-preis-anzeige">ca. ' + preis_formatieren(gericht.preis) + ' CHF<small class="rezept-preis-personen"> für 2 Personen</small></span></div>' +
      '<div class="rezept-meta-item"><span>🍳</span><span>' + escapeHtml(zubText) + '</span></div>' +
    '</div>' +
    '<div class="rezept-personen">' +
      '<button type="button" class="portionen-btn" id="portionen-minus">&#8722;</button>' +
      '<input type="number" id="portionen-zahl" class="portionen-input" value="' + aktuellePersonen + '" min="1" max="12">' +
      '<button type="button" class="portionen-btn" id="portionen-plus">+</button>' +
      '<span class="portionen-label">Personen</span>' +
    '</div>' +
    chipsHtml +
    variantenBoxHtml +
    '<p class="rezept-section-titel">Zutaten</p>' +
    '<ul class="rezept-zutaten-liste">' + zutatenHtml + '</ul>' +
    '<button type="button" id="btn-zutaten-einkaufsliste" class="btn-einkaufsliste">Zutaten auf die Einkaufsliste</button>' +
    '<p class="rezept-section-titel">Zubereitung</p>' +
    '<ol class="rezept-schritte-liste">' + schritteHtml + '</ol>' +
    '<div class="rezept-buttons">' +
      '<a href="' + chefkoch_url(gericht.name, aktuelleVariante) + '" target="_blank" rel="noopener" ' +
        'id="rezept-chefkoch-link" class="btn btn-outline">Mehr Rezepte auf Chefkoch</a>' +
      '<button type="button" id="btn-kalender-rezept" class="btn btn-outline">In Kalender</button>' +
      '<button type="button" id="btn-teilen-rezept" class="btn btn-outline">Teilen</button>' +
      '<button type="button" id="btn-rezept-startseite" class="btn btn-primaer">Zur Startseite</button>' +
    '</div>';

  container.querySelectorAll('.rezept-variante-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      aktuelleVariante = this.dataset.variante;
      container.querySelectorAll('.rezept-variante-chip').forEach(function (c) { c.classList.remove('aktiv'); });
      this.classList.add('aktiv');
      var box = document.getElementById('rezept-varianten-box');
      if (box) box.textContent = rezeptDaten.varianten[aktuelleVariante] || '';
      var link = document.getElementById('rezept-chefkoch-link');
      if (link) link.href = chefkoch_url(gericht.name, aktuelleVariante);
    });
  });

  var einkaufBtn = container.querySelector('#btn-zutaten-einkaufsliste');
  if (einkaufBtn) {
    einkaufBtn.addEventListener('click', function () {
      var faktor = aktuellePersonen / 2;
      var skaliert = aktuellesRezeptZutaten.map(function (z) { return zutat_skalieren(z, faktor); });
      zutaten_auf_einkaufsliste(gericht.name, skaliert);
      var btn = this;
      btn.textContent = 'Auf der Einkaufsliste';
      btn.classList.add('bestaetigt');
      btn.disabled = true;
      setTimeout(function () {
        btn.textContent = 'Zutaten auf die Einkaufsliste';
        btn.classList.remove('bestaetigt');
        btn.disabled = false;
      }, 2000);
    });
  }

  var porMinus = container.querySelector('#portionen-minus');
  var porPlus  = container.querySelector('#portionen-plus');
  var porInput = container.querySelector('#portionen-zahl');

  function portionen_setzen(wert) {
    wert = Math.max(1, Math.min(12, wert));
    aktuellePersonen = wert;
    porInput.value   = wert;
    var faktor = aktuellePersonen / 2;
    container.querySelectorAll('.rezept-zutat').forEach(function (li, i) {
      if (i < aktuellesRezeptZutaten.length) {
        li.querySelector('.rezept-zutat-text').textContent = zutat_skalieren(aktuellesRezeptZutaten[i], faktor);
      }
    });
    var preisEl = document.getElementById('rezept-preis-anzeige');
    if (preisEl) {
      var skaliert = preis_formatieren(gericht.preis * aktuellePersonen / 2);
      preisEl.innerHTML = 'ca. ' + skaliert + ' CHF<small class="rezept-preis-personen"> für ' + aktuellePersonen + ' Personen</small>';
    }
  }

  porMinus.addEventListener('click', function () { portionen_setzen(aktuellePersonen - 1); });
  porPlus.addEventListener('click',  function () { portionen_setzen(aktuellePersonen + 1); });
  porInput.addEventListener('input', function () {
    var v = parseInt(this.value, 10);
    if (!isNaN(v)) portionen_setzen(v);
  });
  porInput.addEventListener('change', function () {
    var v = parseInt(this.value, 10);
    portionen_setzen(isNaN(v) ? 1 : v);
  });

  if (aktuellePersonen !== 2) portionen_setzen(aktuellePersonen);

  container.querySelector('#btn-kalender-rezept').addEventListener('click', function () {
    kalender_overlay_oeffnen(gericht.name, aktuelleVariante, aktuellePersonen);
  });

  document.getElementById('btn-teilen-rezept').addEventListener('click', function () {
    gericht_teilen(gericht.name);
  });
  document.getElementById('btn-rezept-startseite').addEventListener('click', zur_startseite_navigieren);
}

function rezept_ohne_daten_zeigen(container, gericht) {
  var aktionHtml;
  var kalenderBtn = '<button type="button" id="btn-kalender-rezept" class="btn btn-outline">In Kalender</button>';

  if (gericht.rezeptLink) {
    aktionHtml =
      '<p class="rezept-kein-text">Für dieses Gericht hast du einen Rezept-Link gespeichert.</p>' +
      '<div class="rezept-buttons">' +
        '<a href="' + escapeHtml(gericht.rezeptLink) + '" target="_blank" rel="noopener" ' +
          'class="btn btn-outline">Rezept öffnen</a>' +
        kalenderBtn +
        '<button type="button" id="btn-teilen-rezept" class="btn btn-outline">Teilen</button>' +
        '<button type="button" id="btn-rezept-startseite" class="btn btn-primaer">Zur Startseite</button>' +
      '</div>';
  } else {
    aktionHtml =
      '<p class="rezept-kein-text">Für dieses Gericht ist noch kein Rezept hinterlegt.</p>' +
      '<div class="rezept-buttons">' +
        '<a href="' + chefkoch_url(gericht.name, null) + '" target="_blank" rel="noopener" ' +
          'class="btn btn-outline">Rezept auf Chefkoch suchen</a>' +
        kalenderBtn +
        '<button type="button" id="btn-teilen-rezept" class="btn btn-outline">Teilen</button>' +
        '<button type="button" id="btn-rezept-startseite" class="btn btn-primaer">Zur Startseite</button>' +
      '</div>';
  }

  container.innerHTML = '<h2 class="rezept-titel">' + escapeHtml(gericht.name) + '</h2>' + aktionHtml;
  document.getElementById('btn-kalender-rezept').addEventListener('click', function () {
    kalender_overlay_oeffnen(gericht.name, null, 2);
  });
  document.getElementById('btn-teilen-rezept').addEventListener('click', function () {
    gericht_teilen(gericht.name);
  });
  document.getElementById('btn-rezept-startseite').addEventListener('click', zur_startseite_navigieren);
}


/* -------------------------------------------------------------
   16. EINKAUFSLISTE
   ------------------------------------------------------------- */

function einkaufsliste_lesen() {
  try {
    var d = localStorage.getItem('einkaufsliste');
    return d ? JSON.parse(d) : [];
  } catch (e) { return []; }
}

function einkaufsliste_speichern(liste) {
  localStorage.setItem('einkaufsliste', JSON.stringify(liste));
}

function einkauf_id_erstellen() {
  return Date.now() + '-' + Math.random().toString(36).slice(2, 7);
}

function einkaufsliste_badge_aktualisieren() {
  var offen = einkaufsliste_lesen().filter(function (e) { return !e.erledigt; }).length;
  document.querySelectorAll('.nav-badge-einkauf').forEach(function (el) {
    if (offen > 0) {
      el.textContent = offen;
      el.classList.remove('versteckt');
    } else {
      el.textContent = '';
      el.classList.add('versteckt');
    }
  });
}

function suchbegriff_bereinigen(text) {
  var t = text.trim();
  // 1. Mengenangabe am Anfang entfernen (Zahlen, Brüche, Bereiche, Einheiten)
  t = t.replace(/^[0-9½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞][0-9½¼¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞0-9,.\-–— ]*/u, '');
  t = t.replace(/^(g|kg|dl|cl|ml|l|EL|TL|Prise|Dosen?|Bund|St[uü]ck|Stk|Scheiben?|Briefchen?|Packung|Pkg|Tassen?|oz)\.?\s+/iu, '');
  var ohneEinheit = t.trim();
  // 2. Klammern inkl. Inhalt entfernen
  t = t.replace(/\([^)]*\)/g, '');
  // 3. Bei " oder ", " bzw. ", "/" teilen – ersten Teil nehmen, ausser er endet mit "-"
  var trennMuster = /\s+oder\s+|\s+bzw\.\s+|\s*\/\s*/i;
  var teile = t.split(trennMuster);
  if (teile.length > 1) {
    var ersterTeil = teile[0].trim();
    t = ersterTeil.endsWith('-') ? teile[1].trim() : ersterTeil;
  }
  // 4. Beim ersten Komma abschneiden
  t = t.split(',')[0];
  // 5. Füllwörter am Anfang entfernen
  t = t.replace(/^(z\.\s*B\.|ca\.|etwa|frisch[er]*)\s+/i, '');
  t = t.trim();
  // 6. Fallback auf Text ohne Mengenangabe, falls Ergebnis leer
  return t || ohneEinheit;
}

function einkaufsliste_aufbauen() {
  var container = document.getElementById('einkauf-liste-container');
  var liste = einkaufsliste_lesen();

  if (liste.length === 0) {
    container.innerHTML = '<p class="einkauf-leer">Deine Einkaufsliste ist leer. Füge Zutaten aus einem Rezept hinzu.</p>';
    return;
  }

  var gruppen = {};
  var reihenfolge = [];
  liste.forEach(function (eintrag) {
    var key = eintrag.gericht || 'Sonstiges';
    if (!gruppen[key]) { gruppen[key] = []; reihenfolge.push(key); }
    gruppen[key].push(eintrag);
  });
  reihenfolge.sort(function (a, b) {
    if (a === 'Sonstiges') return 1;
    if (b === 'Sonstiges') return -1;
    return 0;
  });

  var html = '';
  reihenfolge.forEach(function (gruppenname) {
    html += '<div class="einkauf-gruppe">';
    html += '<p class="einkauf-gruppe-name">' + escapeHtml(gruppenname) + '</p>';
    gruppen[gruppenname].forEach(function (eintrag) {
      var suchbegriff = encodeURIComponent(suchbegriff_bereinigen(eintrag.text));
      var shopLinks = !eintrag.erledigt
        ? '<a href="https://www.migros.ch/de/search?query=' + suchbegriff + '" target="_blank" rel="noopener" class="einkauf-shop-link">Migros</a>' +
          '<a href="https://www.coop.ch/de/search/?text=' + suchbegriff + '" target="_blank" rel="noopener" class="einkauf-shop-link">Coop</a>'
        : '';
      html +=
        '<div class="einkauf-eintrag' + (eintrag.erledigt ? ' erledigt' : '') + '" data-id="' + escapeHtml(eintrag.id) + '">' +
          '<label class="einkauf-checkbox-label">' +
            '<input type="checkbox" class="einkauf-checkbox"' + (eintrag.erledigt ? ' checked' : '') + '>' +
            '<span class="einkauf-checkbox-custom"></span>' +
          '</label>' +
          '<span class="einkauf-text">' + escapeHtml(eintrag.text) + '</span>' +
          '<div class="einkauf-links">' + shopLinks + '</div>' +
          '<button type="button" class="einkauf-entfernen-btn" data-id="' + escapeHtml(eintrag.id) + '">Entfernen</button>' +
        '</div>';
    });
    html += '</div>';
  });

  container.innerHTML = html;

  container.querySelectorAll('.einkauf-checkbox').forEach(function (cb) {
    cb.addEventListener('change', function () {
      var id = this.closest('.einkauf-eintrag').dataset.id;
      var l = einkaufsliste_lesen();
      var idx = l.findIndex(function (e) { return e.id === id; });
      if (idx >= 0) {
        l[idx].erledigt = this.checked;
        einkaufsliste_speichern(l);
        einkaufsliste_aufbauen();
        einkaufsliste_badge_aktualisieren();
      }
    });
  });

  container.querySelectorAll('.einkauf-entfernen-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = this.dataset.id;
      einkaufsliste_speichern(einkaufsliste_lesen().filter(function (e) { return e.id !== id; }));
      einkaufsliste_aufbauen();
      einkaufsliste_badge_aktualisieren();
    });
  });
}

function einkaufsliste_manuell_hinzufuegen() {
  var input = document.getElementById('einkauf-eingabe');
  var text = input.value.trim();
  if (!text) return;
  var l = einkaufsliste_lesen();
  l.push({ id: einkauf_id_erstellen(), text: text, erledigt: false, gericht: '' });
  einkaufsliste_speichern(l);
  input.value = '';
  einkaufsliste_aufbauen();
  einkaufsliste_badge_aktualisieren();
}

function zutaten_auf_einkaufsliste(gerichtName, zutatenTexte) {
  var l = einkaufsliste_lesen().filter(function (e) { return e.gericht !== gerichtName; });
  zutatenTexte.forEach(function (text) {
    l.push({ id: einkauf_id_erstellen(), text: text, erledigt: false, gericht: gerichtName });
  });
  einkaufsliste_speichern(l);
  einkaufsliste_badge_aktualisieren();
  if (aktuellerScreen === 'einkaufsliste') einkaufsliste_aufbauen();
}

function einkaufsliste_teilen() {
  var offen = einkaufsliste_lesen().filter(function (e) { return !e.erledigt; });
  if (offen.length === 0) return;

  var gruppen = {};
  var reihenfolge = [];
  offen.forEach(function (e) {
    var key = e.gericht || 'Sonstiges';
    if (!gruppen[key]) { gruppen[key] = []; reihenfolge.push(key); }
    gruppen[key].push(e.text);
  });
  reihenfolge.sort(function (a, b) {
    if (a === 'Sonstiges') return 1;
    if (b === 'Sonstiges') return -1;
    return 0;
  });

  var text = 'Einkaufsliste\n\n';
  reihenfolge.forEach(function (name) {
    text += name + '\n';
    gruppen[name].forEach(function (t) { text += '- ' + t + '\n'; });
    text += '\n';
  });
  text = text.trim();

  if (navigator.share) {
    navigator.share({ title: 'Einkaufsliste', text: text }).catch(function () {});
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
}

function einkaufsliste_loeschen_klick() {
  var btn = document.getElementById('einkauf-loeschen-btn');
  if (einkaufLoeschenBestaetigung) {
    clearTimeout(einkaufLoeschenTimer);
    einkaufLoeschenTimer = null;
    einkaufLoeschenBestaetigung = false;
    btn.textContent = 'Alles löschen';
    btn.classList.remove('loeschen-bestaetigung');
    einkaufsliste_speichern([]);
    einkaufsliste_aufbauen();
    einkaufsliste_badge_aktualisieren();
  } else {
    einkaufLoeschenBestaetigung = true;
    btn.textContent = 'Wirklich alles löschen?';
    btn.classList.add('loeschen-bestaetigung');
    einkaufLoeschenTimer = setTimeout(function () {
      einkaufLoeschenBestaetigung = false;
      btn.textContent = 'Alles löschen';
      btn.classList.remove('loeschen-bestaetigung');
      einkaufLoeschenTimer = null;
    }, 3000);
  }
}

/* -------------------------------------------------------------
   17. TEILEN
   ------------------------------------------------------------- */

function gericht_teilen(gerichtName) {
  var appUrl = location.origin + location.pathname;
  var text = 'Heute gibt\'s ' + gerichtName + '! Ausgewählt mit Food Roulette: ' + appUrl;
  if (navigator.share) {
    navigator.share({ title: 'Food Roulette', text: text }).catch(function () {});
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
}


/* -------------------------------------------------------------
   18. EINKAUFSLISTE LISTENER
   ------------------------------------------------------------- */

function einkaufsliste_listener_registrieren() {
  document.getElementById('einkauf-hinzufuegen-btn').addEventListener('click', einkaufsliste_manuell_hinzufuegen);

  document.getElementById('einkauf-eingabe').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') einkaufsliste_manuell_hinzufuegen();
  });

  document.getElementById('einkauf-whatsapp-btn').addEventListener('click', einkaufsliste_teilen);

  document.getElementById('einkauf-erledigt-btn').addEventListener('click', function () {
    einkaufsliste_speichern(einkaufsliste_lesen().filter(function (e) { return !e.erledigt; }));
    einkaufsliste_aufbauen();
    einkaufsliste_badge_aktualisieren();
  });

  document.getElementById('einkauf-loeschen-btn').addEventListener('click', function (e) {
    e.stopPropagation();
    einkaufsliste_loeschen_klick();
  });
}


/* -------------------------------------------------------------
   19. ESSENSPLAN / KALENDER
   ------------------------------------------------------------- */

function essensplan_lesen() {
  try {
    var d = localStorage.getItem('essensplan');
    return d ? JSON.parse(d) : {};
  } catch (e) { return {}; }
}

function essensplan_speichern(plan) {
  try { localStorage.setItem('essensplan', JSON.stringify(plan)); } catch (e) {}
}

function datum_zu_string(datum) {
  var y = datum.getFullYear();
  var m = String(datum.getMonth() + 1).padStart('2', '0');
  var d = String(datum.getDate()).padStart('2', '0');
  return y + '-' + m + '-' + d;
}

function woche_start_berechnen(datum) {
  var d = new Date(datum);
  d.setHours(0, 0, 0, 0);
  var tag = d.getDay();
  d.setDate(d.getDate() + (tag === 0 ? -6 : 1 - tag));
  return d;
}

var WOCHENTAGE_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
var MONATE_LANG     = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
                       'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function tag_bezeichnung(datum) {
  return WOCHENTAGE_KURZ[datum.getDay()] + ' ' + datum.getDate() + '.' + (datum.getMonth() + 1) + '.';
}

function woche_text(wocheStart) {
  var ende = new Date(wocheStart);
  ende.setDate(ende.getDate() + 6);
  if (wocheStart.getMonth() === ende.getMonth()) {
    return wocheStart.getDate() + '. – ' + ende.getDate() + '. ' +
      MONATE_LANG[ende.getMonth()] + ' ' + ende.getFullYear();
  }
  return wocheStart.getDate() + '. ' + MONATE_LANG[wocheStart.getMonth()] +
    ' – ' + ende.getDate() + '. ' + MONATE_LANG[ende.getMonth()] + ' ' + ende.getFullYear();
}

function kalender_aufbauen() {
  var heute      = datum_zu_string(new Date());
  var plan       = essensplan_lesen();
  var container  = document.getElementById('kalender-tage-container');
  var html       = '';

  for (var i = 0; i < 7; i++) {
    var datum    = new Date(kalenderWocheStart);
    datum.setDate(datum.getDate() + i);
    var datumStr = datum_zu_string(datum);
    var istHeute    = datumStr === heute;
    var istVergangen = datumStr < heute;

    var eintrag = plan[datumStr] || { morgen: null, mittag: null, abend: null };

    var klassen = 'kalender-tag-karte';
    if (istHeute)    klassen += ' heute';
    if (istVergangen) klassen += ' vergangen';

    html += '<div class="' + klassen + '">';
    html += '<div class="kalender-tag-titel">' + escapeHtml(tag_bezeichnung(datum)) + '</div>';

    ['morgen', 'mittag', 'abend'].forEach(function (mahlzeit) {
      var label   = mahlzeit.charAt(0).toUpperCase() + mahlzeit.slice(1);
      var eintragM = eintrag[mahlzeit];
      html += '<div class="kalender-mahlzeit-zeile">';
      html += '<span class="kalender-mahlzeit-label">' + label + '</span>';
      if (eintragM) {
        html += '<span class="kalender-mahlzeit-name" role="button" tabindex="0"' +
          ' data-datum="' + escapeHtml(datumStr) + '" data-mahlzeit="' + mahlzeit + '">' +
          escapeHtml(eintragM.name) + '</span>';
        html += '<button type="button" class="kalender-entfernen-btn" aria-label="Entfernen"' +
          ' data-datum="' + escapeHtml(datumStr) + '" data-mahlzeit="' + mahlzeit + '">&times;</button>';
      } else {
        html += '<span class="kalender-mahlzeit-frei">frei</span>';
        html += '<button type="button" class="kalender-drehen-btn"' +
          ' data-datum="' + escapeHtml(datumStr) + '" data-mahlzeit="' + mahlzeit + '">Drehen</button>';
      }
      html += '</div>';
    });

    html += '</div>';
  }

  container.innerHTML = html;
  document.getElementById('kalender-woche-text').textContent = woche_text(kalenderWocheStart);

  container.querySelectorAll('.kalender-mahlzeit-name').forEach(function (el) {
    el.addEventListener('click',   function () { kalender_gericht_oeffnen(this); });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); kalender_gericht_oeffnen(this); }
    });
  });

  container.querySelectorAll('.kalender-entfernen-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var dat = this.dataset.datum;
      var mhl = this.dataset.mahlzeit;
      var p   = essensplan_lesen();
      if (p[dat]) {
        p[dat][mhl] = null;
        if (!p[dat].morgen && !p[dat].mittag && !p[dat].abend) delete p[dat];
        essensplan_speichern(p);
      }
      kalender_aufbauen();
    });
  });

  container.querySelectorAll('.kalender-drehen-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      kalenderZiel    = { datum: this.dataset.datum, mahlzeit: this.dataset.mahlzeit };
      letzterModus    = 'ueberrasch';
      letztesErgebnis = null;
      var gesp  = gesperrt_lesen();
      var basis = alleGerichte.filter(function (g) { return !gesp.includes(g.name); });
      rad_starten(basis);
    });
  });
}

function kalender_gericht_oeffnen(el) {
  var dat  = el.dataset.datum;
  var mhl  = el.dataset.mahlzeit;
  var p    = essensplan_lesen();
  var eintrag = p[dat] && p[dat][mhl];
  if (!eintrag) return;
  var gericht = alleGerichte.find(function (g) { return g.name === eintrag.name; });
  if (gericht) {
    rezept_screen_zeigen(gericht, eintrag.variante || null, eintrag.personen || 2);
  } else {
    rezept_screen_zeigen({ name: eintrag.name, kueche: 'allgemein', zeit: 0, preis: 0, zubereitung: 'kochen', ernaehrung: [] });
  }
}

function kalender_overlay_oeffnen(gerichtName, variante, personen) {
  kalenderOverlayGericht  = { name: gerichtName, variante: variante || null, personen: personen || 2 };
  kalenderOverlayMahlzeit = 'abend';

  var heute = new Date();
  heute.setHours(0, 0, 0, 0);
  kalenderOverlayDatum = datum_zu_string(heute);

  var tageHtml = '';
  for (var i = 0; i < 7; i++) {
    var d   = new Date(heute);
    d.setDate(d.getDate() + i);
    var str = datum_zu_string(d);
    var label;
    if (i === 0)      label = 'Heute';
    else if (i === 1) label = 'Morgen';
    else              label = tag_bezeichnung(d);
    tageHtml += '<button type="button" class="kalender-tag-btn' + (i === 0 ? ' aktiv' : '') +
      '" data-datum="' + str + '">' + escapeHtml(label) + '</button>';
  }
  document.getElementById('kalender-overlay-tage').innerHTML = tageHtml;
  document.getElementById('kalender-datum-feld').value = kalenderOverlayDatum;

  document.querySelectorAll('.kalender-mahlzeit-btn').forEach(function (btn) {
    btn.classList.toggle('aktiv', btn.dataset.wert === 'abend');
  });

  kalender_overlay_ersetzt_aktualisieren();
  document.getElementById('kalender-overlay').classList.remove('versteckt');

  var ersterBtn = document.querySelector('#kalender-overlay-tage .kalender-tag-btn');
  if (ersterBtn) ersterBtn.focus();
}

function kalender_overlay_schliessen() {
  document.getElementById('kalender-overlay').classList.add('versteckt');
  kalenderOverlayGericht = null;
}

function kalender_overlay_ersetzt_aktualisieren() {
  var plan    = essensplan_lesen();
  var ersetzt = document.getElementById('kalender-overlay-ersetzt');
  var eintrag = kalenderOverlayDatum && plan[kalenderOverlayDatum] &&
                plan[kalenderOverlayDatum][kalenderOverlayMahlzeit];
  if (eintrag) {
    ersetzt.textContent = 'Ersetzt: ' + eintrag.name;
    ersetzt.classList.remove('versteckt');
  } else {
    ersetzt.classList.add('versteckt');
  }
}

function kalender_eintrag_eintragen() {
  if (!kalenderOverlayGericht || !kalenderOverlayDatum) return;
  var plan = essensplan_lesen();
  if (!plan[kalenderOverlayDatum]) {
    plan[kalenderOverlayDatum] = { morgen: null, mittag: null, abend: null };
  }
  plan[kalenderOverlayDatum][kalenderOverlayMahlzeit] = {
    name:     kalenderOverlayGericht.name,
    variante: kalenderOverlayGericht.variante,
    personen: kalenderOverlayGericht.personen
  };
  essensplan_speichern(plan);

  var teile   = kalenderOverlayDatum.split('-');
  var datObj  = new Date(parseInt(teile[0]), parseInt(teile[1]) - 1, parseInt(teile[2]));
  var tagText = tag_bezeichnung(datObj);
  var mhlLabel = { morgen: 'Morgen', mittag: 'Mittag', abend: 'Abend' }[kalenderOverlayMahlzeit];
  kalender_overlay_schliessen();
  kalender_bestaetigung_zeigen('Eingetragen: ' + tagText + ', ' + mhlLabel);
  if (aktuellerScreen === 'kalender') kalender_aufbauen();
}

function kalender_bestaetigung_zeigen(text) {
  var el = document.getElementById('kalender-bestaetigung');
  el.textContent = text;
  el.classList.remove('versteckt');
  if (kalenderBestaetigungTimer) clearTimeout(kalenderBestaetigungTimer);
  kalenderBestaetigungTimer = setTimeout(function () {
    el.classList.add('versteckt');
    kalenderBestaetigungTimer = null;
  }, 2000);
}

function kalender_woche_auf_einkaufsliste() {
  var heute         = datum_zu_string(new Date());
  var plan          = essensplan_lesen();
  var anzahl        = 0;
  var neueEintraege = [];
  var gruppenNamen  = [];

  for (var i = 0; i < 7; i++) {
    var datum    = new Date(kalenderWocheStart);
    datum.setDate(datum.getDate() + i);
    var datumStr = datum_zu_string(datum);
    if (datumStr < heute) continue;

    var tagesEintrag = plan[datumStr];
    if (!tagesEintrag) continue;

    ['morgen', 'mittag', 'abend'].forEach(function (mahlzeit) {
      var eintrag = tagesEintrag[mahlzeit];
      if (!eintrag) return;

      var rezeptDaten = rezepte[eintrag.name] || null;
      if (!rezeptDaten) {
        var g = alleGerichte.find(function (x) { return x.name === eintrag.name; });
        if (g && g.rezeptVon) rezeptDaten = rezepte[g.rezeptVon] || null;
      }
      if (!rezeptDaten || !rezeptDaten.zutaten || rezeptDaten.zutaten.length === 0) return;

      var faktor      = (eintrag.personen || 2) / 2;
      var skaliert    = rezeptDaten.zutaten.map(function (z) { return zutat_skalieren(z, faktor); });
      var tagText     = tag_bezeichnung(datum);
      var gruppenname = eintrag.name + ' (' + tagText + ')';

      if (gruppenNamen.indexOf(gruppenname) < 0) gruppenNamen.push(gruppenname);
      skaliert.forEach(function (text) {
        neueEintraege.push({ id: einkauf_id_erstellen(), text: text, erledigt: false, gericht: gruppenname });
      });
      anzahl++;
    });
  }

  if (anzahl === 0) {
    kalender_bestaetigung_zeigen('Keine Rezepte in dieser Woche');
    return;
  }

  var l = einkaufsliste_lesen().filter(function (e) { return gruppenNamen.indexOf(e.gericht) < 0; });
  neueEintraege.forEach(function (item) { l.push(item); });
  einkaufsliste_speichern(l);
  einkaufsliste_badge_aktualisieren();
  if (aktuellerScreen === 'einkaufsliste') einkaufsliste_aufbauen();

  kalender_bestaetigung_zeigen(anzahl + (anzahl === 1 ? ' Gericht' : ' Gerichte') + ' auf der Einkaufsliste');
}

function kalender_listener_registrieren() {
  document.getElementById('kalender-zurueck-btn').addEventListener('click', function () {
    kalenderWocheStart.setDate(kalenderWocheStart.getDate() - 7);
    kalender_aufbauen();
  });

  document.getElementById('kalender-vor-btn').addEventListener('click', function () {
    kalenderWocheStart.setDate(kalenderWocheStart.getDate() + 7);
    kalender_aufbauen();
  });

  document.getElementById('kalender-heute-btn').addEventListener('click', function () {
    kalenderWocheStart = woche_start_berechnen(new Date());
    kalender_aufbauen();
  });

  document.getElementById('kalender-woche-einkaufsliste-btn').addEventListener('click', kalender_woche_auf_einkaufsliste);

  document.getElementById('kalender-overlay-tage').addEventListener('click', function (e) {
    var btn = e.target.closest('.kalender-tag-btn');
    if (!btn) return;
    document.querySelectorAll('.kalender-tag-btn').forEach(function (b) { b.classList.remove('aktiv'); });
    btn.classList.add('aktiv');
    kalenderOverlayDatum = btn.dataset.datum;
    document.getElementById('kalender-datum-feld').value = kalenderOverlayDatum;
    kalender_overlay_ersetzt_aktualisieren();
  });

  document.getElementById('kalender-datum-feld').addEventListener('change', function () {
    if (!this.value) return;
    kalenderOverlayDatum = this.value;
    document.querySelectorAll('.kalender-tag-btn').forEach(function (b) {
      b.classList.toggle('aktiv', b.dataset.datum === kalenderOverlayDatum);
    });
    kalender_overlay_ersetzt_aktualisieren();
  });

  document.querySelectorAll('.kalender-mahlzeit-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.kalender-mahlzeit-btn').forEach(function (b) { b.classList.remove('aktiv'); });
      this.classList.add('aktiv');
      kalenderOverlayMahlzeit = this.dataset.wert;
      kalender_overlay_ersetzt_aktualisieren();
    });
  });

  document.getElementById('kalender-eintragen-btn').addEventListener('click', kalender_eintrag_eintragen);
  document.getElementById('kalender-abbrechen-btn').addEventListener('click', kalender_overlay_schliessen);

  document.getElementById('kalender-overlay').addEventListener('click', function (e) {
    if (e.target === this) kalender_overlay_schliessen();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' &&
        !document.getElementById('kalender-overlay').classList.contains('versteckt')) {
      kalender_overlay_schliessen();
    }
  });
}
