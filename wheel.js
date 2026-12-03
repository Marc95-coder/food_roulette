/* ==========================================================
   wheel.js - Realistisches Casino-Roulette mit Kugel-Animation

   Oeffentliche API (unveraendert):
   - zeichneRad(gerichte, winkelOffset, gewinnIndex)
   - dreheRad(gerichte, zielIndex, fertigCallback)
   Neu:
   - zeichneMiniRad(canvas)  (Logo in der Navigationsleiste)
   ========================================================== */

const DAUER    = 7000; // Gesamtdauer der Animation in ms
const GROESSE  = 500;  // Zeichenflaeche in CSS-Pixeln

// Radien (CSS-Pixel, Mittelpunkt 250/250, Segmentradius 220)
const R_HOLZ_AUSSEN   = 248;
const R_HOLZ_INNEN    = 236;
const R_BAHN_INNEN    = 212;
const R_RAUTEN        = 224;
const R_KONUS_AUSSEN  = 95;
const R_FACH_KUGEL    = 200; // hier liegt die Kugel am Ende (aussen im Fach)
const R_TEXT_ENDE     = 184; // Text endet vor dem Kugelbereich
const R_NABE          = 28;
const R_KREUZ_ENDE    = 75;

const FARBE_ROT     = '#A4161A';
const FARBE_SCHWARZ = '#141414';
const FARBE_GRUEN   = '#0B6E3B';
const GOLD          = '#D4AF37';

// Kugelzustand (modul-intern, persistent zwischen Frames)
let _kugel = { winkel: 0, r: 0, sichtbar: false };
let _dpr = 0;

/* ----------------------------------------------------------
   Canvas einmalig fuer hochaufloesende Displays einrichten
   ---------------------------------------------------------- */
function _initCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  if (_dpr === dpr && canvas.width === Math.round(GROESSE * dpr)) return dpr;
  _dpr = dpr;
  // Die Anzeigegroesse regelt style.css (#gluecksrad: max-width + height auto)
  canvas.width  = Math.round(GROESSE * dpr);
  canvas.height = Math.round(GROESSE * dpr);
  return dpr;
}

/* ----------------------------------------------------------
   Farbe eines Fachs: abwechselnd Rot/Schwarz,
   bei ungerader Anzahl ist das letzte Fach gruen
   ---------------------------------------------------------- */
function _fachFarbe(i, anzahl) {
  if (anzahl % 2 === 1 && i === anzahl - 1) return FARBE_GRUEN;
  return (i % 2 === 0) ? FARBE_ROT : FARBE_SCHWARZ;
}

function _abdunkeln(hex, faktor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * faktor);
  const g = Math.round(((n >> 8) & 255) * faktor);
  const b = Math.round((n & 255) * faktor);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// Ringpfad (Donut) zwischen zwei Radien
function _ringPfad(ctx, mx, my, rAussen, rInnen) {
  ctx.beginPath();
  ctx.arc(mx, my, rAussen, 0, 2 * Math.PI, false);
  ctx.arc(mx, my, rInnen, 0, 2 * Math.PI, true);
  ctx.closePath();
}

function _goldRing(ctx, mx, my, r, breite) {
  ctx.beginPath();
  ctx.arc(mx, my, r, 0, 2 * Math.PI);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = breite;
  ctx.stroke();
}

/* ----------------------------------------------------------
   zeichneRad - Rad + Kugel auf den Canvas zeichnen
   ---------------------------------------------------------- */
function zeichneRad(gerichte, winkelOffset, gewinnIndex) {
  const canvas = document.getElementById('gluecksrad');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = _initCanvas(canvas);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, GROESSE, GROESSE);
  if (!gerichte || gerichte.length === 0) return;

  const mx = GROESSE / 2;
  const my = GROESSE / 2;
  const anzahl = gerichte.length;
  const winkelProSeg = (2 * Math.PI) / anzahl;

  // 1. Schatten unter dem Rad
  ctx.save();
  ctx.shadowColor   = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur    = 16;
  ctx.shadowOffsetY = 5;
  ctx.beginPath();
  ctx.arc(mx, my, R_HOLZ_AUSSEN - 2, 0, 2 * Math.PI);
  ctx.fillStyle = '#2A1A0D';
  ctx.fill();
  ctx.restore();

  // 2. Faecher (drehen mit)
  for (let i = 0; i < anzahl; i++) {
    const start = winkelOffset + i * winkelProSeg;
    const ende  = start + winkelProSeg;
    const farbe = _fachFarbe(i, anzahl);

    ctx.beginPath();
    ctx.arc(mx, my, R_BAHN_INNEN, start, ende, false);
    ctx.arc(mx, my, R_KONUS_AUSSEN, ende, start, true);
    ctx.closePath();
    const grad = ctx.createRadialGradient(mx, my, R_KONUS_AUSSEN, mx, my, R_BAHN_INNEN);
    grad.addColorStop(0, _abdunkeln(farbe, 0.75));
    grad.addColorStop(1, farbe);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Silberne Trennstege
  if (anzahl > 1) {
    for (let i = 0; i < anzahl; i++) {
      const w = winkelOffset + i * winkelProSeg;
      ctx.beginPath();
      ctx.moveTo(mx + Math.cos(w) * R_KONUS_AUSSEN, my + Math.sin(w) * R_KONUS_AUSSEN);
      ctx.lineTo(mx + Math.cos(w) * R_BAHN_INNEN, my + Math.sin(w) * R_BAHN_INNEN);
      ctx.strokeStyle = '#D0D0D0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Feine Linie, die den Kugelbereich der Faecher abgrenzt
  ctx.beginPath();
  ctx.arc(mx, my, R_TEXT_ENDE + 5, 0, 2 * Math.PI);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3. Gewinner-Hervorhebung
  if (gewinnIndex !== undefined && gewinnIndex >= 0 && gewinnIndex < anzahl) {
    const gStart = winkelOffset + gewinnIndex * winkelProSeg;
    const gEnde  = gStart + winkelProSeg;
    ctx.save();
    ctx.beginPath();
    ctx.arc(mx, my, R_BAHN_INNEN, gStart, gEnde, false);
    ctx.arc(mx, my, R_KONUS_AUSSEN, gEnde, gStart, true);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, R_BAHN_INNEN - 6, gStart + 0.02, gEnde - 0.02);
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth   = 5;
    ctx.shadowColor = 'rgba(255,215,0,0.7)';
    ctx.shadowBlur  = 12;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Gerichtnamen
  const fontSize = berechneFontGroesse(anzahl);
  for (let i = 0; i < anzahl; i++) {
    const mittel = winkelOffset + i * winkelProSeg + winkelProSeg / 2;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mittel);
    ctx.textAlign    = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle    = '#FFFFFF';
    ctx.font         = 'bold ' + fontSize + 'px "Outfit", "Segoe UI", Arial, sans-serif';
    ctx.shadowColor  = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur   = 3;
    ctx.fillText(kuerzeText(ctx, gerichte[i].name, 85), R_TEXT_ENDE, 0);
    ctx.restore();
  }

  // 5. Innerer Konus aus Holz (dreht mit)
  _ringPfad(ctx, mx, my, R_KONUS_AUSSEN, R_NABE);
  const konusGrad = ctx.createRadialGradient(mx, my, R_NABE, mx, my, R_KONUS_AUSSEN);
  konusGrad.addColorStop(0, '#A0703F');
  konusGrad.addColorStop(0.6, '#7A4F28');
  konusGrad.addColorStop(1, '#5C3A1C');
  ctx.fillStyle = konusGrad;
  ctx.fill('evenodd');

  // Dezente Holzmaserung
  for (let k = 0; k < 24; k++) {
    const w = winkelOffset + k * (2 * Math.PI / 24);
    ctx.beginPath();
    ctx.moveTo(mx + Math.cos(w) * (R_NABE + 4), my + Math.sin(w) * (R_NABE + 4));
    ctx.lineTo(mx + Math.cos(w) * (R_KONUS_AUSSEN - 3), my + Math.sin(w) * (R_KONUS_AUSSEN - 3));
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 6. Chrom-Kreuz (dreht mit)
  _zeichneKreuz(ctx, mx, my, winkelOffset);

  // 7. Kugelbahn (fest)
  _ringPfad(ctx, mx, my, R_HOLZ_INNEN, R_BAHN_INNEN);
  const bahnGrad = ctx.createRadialGradient(mx, my, R_BAHN_INNEN, mx, my, R_HOLZ_INNEN);
  bahnGrad.addColorStop(0, '#0E0E0E');
  bahnGrad.addColorStop(0.5, '#262626');
  bahnGrad.addColorStop(1, '#151515');
  ctx.fillStyle = bahnGrad;
  ctx.fill('evenodd');

  // Glanzbogen oben links auf der Bahn
  ctx.beginPath();
  ctx.arc(mx, my, R_RAUTEN, Math.PI * 1.05, Math.PI * 1.45);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 14;
  ctx.stroke();

  // 8. Goldene Rauten (fest)
  for (let k = 0; k < 8; k++) {
    const w = k * (Math.PI / 4) + Math.PI / 8;
    ctx.save();
    ctx.translate(mx + Math.cos(w) * R_RAUTEN, my + Math.sin(w) * R_RAUTEN);
    ctx.rotate(w);
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-3, 0);
    ctx.closePath();
    const rGrad = ctx.createLinearGradient(-3, -5, 3, 5);
    rGrad.addColorStop(0, '#F7E39A');
    rGrad.addColorStop(0.5, GOLD);
    rGrad.addColorStop(1, '#8C6D1F');
    ctx.fillStyle = rGrad;
    ctx.fill();
    ctx.restore();
  }

  // 9. Holzrand (fest)
  _ringPfad(ctx, mx, my, R_HOLZ_AUSSEN, R_HOLZ_INNEN);
  const holzGrad = ctx.createRadialGradient(mx, my, R_HOLZ_INNEN, mx, my, R_HOLZ_AUSSEN);
  holzGrad.addColorStop(0, '#6B4423');
  holzGrad.addColorStop(0.5, '#4A2E17');
  holzGrad.addColorStop(1, '#3B2412');
  ctx.fillStyle = holzGrad;
  ctx.fill('evenodd');

  // Goldringe an allen Uebergaengen
  _goldRing(ctx, mx, my, R_HOLZ_AUSSEN - 1, 2);
  _goldRing(ctx, mx, my, R_HOLZ_INNEN, 2);
  _goldRing(ctx, mx, my, R_BAHN_INNEN, 2);
  _goldRing(ctx, mx, my, R_KONUS_AUSSEN, 1.5);

  // 10. Glanz ueber allem (fest)
  const glanz = ctx.createRadialGradient(mx - 90, my - 110, 0, mx - 90, my - 110, 320);
  glanz.addColorStop(0, 'rgba(255,255,255,0.12)');
  glanz.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(mx, my, R_HOLZ_AUSSEN, 0, 2 * Math.PI);
  ctx.fillStyle = glanz;
  ctx.fill();

  // 11. Kugel
  if (_kugel.sichtbar) {
    _zeichneKugel(ctx, mx + Math.cos(_kugel.winkel) * _kugel.r, my + Math.sin(_kugel.winkel) * _kugel.r);
  }
}

/* ----------------------------------------------------------
   Chrom-Kreuz in der Mitte
   ---------------------------------------------------------- */
function _zeichneKreuz(ctx, mx, my, winkelOffset) {
  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(winkelOffset + k * Math.PI / 2 + Math.PI / 4);

    const armGrad = ctx.createLinearGradient(0, -4, 0, 4);
    armGrad.addColorStop(0, '#8A8A8A');
    armGrad.addColorStop(0.45, '#FFFFFF');
    armGrad.addColorStop(1, '#7A7A7A');
    ctx.fillStyle = armGrad;
    ctx.fillRect(R_NABE - 4, -4, R_KREUZ_ENDE - R_NABE + 4, 8);

    const kGrad = ctx.createRadialGradient(R_KREUZ_ENDE - 2, -2, 1, R_KREUZ_ENDE, 0, 6);
    kGrad.addColorStop(0, '#FFFFFF');
    kGrad.addColorStop(0.6, '#BDBDBD');
    kGrad.addColorStop(1, '#6E6E6E');
    ctx.beginPath();
    ctx.arc(R_KREUZ_ENDE, 0, 6, 0, 2 * Math.PI);
    ctx.fillStyle = kGrad;
    ctx.fill();
    ctx.restore();
  }

  // Nabe
  const nGrad = ctx.createRadialGradient(mx - 8, my - 8, 2, mx, my, R_NABE);
  nGrad.addColorStop(0, '#FFFFFF');
  nGrad.addColorStop(0.5, '#BDBDBD');
  nGrad.addColorStop(1, '#7A7A7A');
  ctx.beginPath();
  ctx.arc(mx, my, R_NABE, 0, 2 * Math.PI);
  ctx.fillStyle = nGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Knauf
  const kn = ctx.createRadialGradient(mx - 3, my - 3, 1, mx, my, 10);
  kn.addColorStop(0, '#FFFFFF');
  kn.addColorStop(1, '#8F8F8F');
  ctx.beginPath();
  ctx.arc(mx, my, 10, 0, 2 * Math.PI);
  ctx.fillStyle = kn;
  ctx.fill();
}

/* ----------------------------------------------------------
   Kugel mit Verlauf, Glanzpunkt und Schatten
   ---------------------------------------------------------- */
function _zeichneKugel(ctx, bx, by) {
  ctx.save();
  ctx.shadowColor   = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur    = 8;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 3;
  const g = ctx.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(1, '#CFCFCF');
  ctx.beginPath();
  ctx.arc(bx, by, 9, 0, 2 * Math.PI);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(bx - 3, by - 3, 2.5, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
}

/* ----------------------------------------------------------
   Hilfsfunktionen
   ---------------------------------------------------------- */
function berechneFontGroesse(anzahl) {
  if (anzahl <= 4)  return 16;
  if (anzahl <= 8)  return 14;
  if (anzahl <= 12) return 13;
  return 10;
}

function kuerzeText(ctx, text, maxBreite) {
  if (ctx.measureText(text).width <= maxBreite) return text;
  let gekuerzt = text;
  while (gekuerzt.length > 1 && ctx.measureText(gekuerzt + '\u2026').width > maxBreite) {
    gekuerzt = gekuerzt.slice(0, -1);
  }
  return gekuerzt + '\u2026';
}

/* ----------------------------------------------------------
   dreheRad - Casino-Animation (Logik unveraendert)

   Phase 1 (t 0 -> 0.75): Kugel laeuft auf der Kugelbahn gegen
   den Uhrzeigersinn und kommt bei t = 0.75 oben an.
   Phase 2 (t 0.75 -> 1): Kugel dreht mit dem Zielfach und
   faellt mit 2 gedaempften Huepfern in den aeusseren Teil des Fachs.
   ---------------------------------------------------------- */
function dreheRad(gerichte, zielIndex, fertigCallback) {
  const W = GROESSE;
  const H = GROESSE;

  const radius     = Math.min(W, H) / 2 - 30;
  const ballTrackR = radius + 10;    // 230: Mitte der Kugelbahn
  const ballFinalR = R_FACH_KUGEL;   // 200: aussen im Fach, ueber dem Text

  const winkelProSeg = (2 * Math.PI) / gerichte.length;
  const zielMitte    = zielIndex * winkelProSeg + winkelProSeg / 2;

  const startWinkelRad  = -Math.PI / 2;
  const normOffset      = ((-zielMitte % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const totalWheelAngle = 5 * 2 * Math.PI + normOffset;

  const ballStartWinkel = 0;
  const ballEndWinkel1  = -Math.PI / 2 - 3 * 2 * Math.PI;

  _kugel.sichtbar = false;
  _kugel.winkel   = ballStartWinkel;
  _kugel.r        = ballTrackR;

  const startZeit = performance.now();

  function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function animFrame(jetzt) {
    _kugel.sichtbar = true;

    const vergangen = jetzt - startZeit;
    const t = Math.min(vergangen / DAUER, 1);

    const radWinkel = startWinkelRad + easeOutQuart(t) * totalWheelAngle;

    if (t <= 0.75) {
      const t1      = t / 0.75;
      _kugel.winkel = ballStartWinkel + easeOutCubic(t1) * (ballEndWinkel1 - ballStartWinkel);
      _kugel.r      = ballTrackR;
    } else {
      const t2      = (t - 0.75) / 0.25;
      _kugel.winkel = radWinkel + zielMitte;
      const rBase   = ballTrackR + (ballFinalR - ballTrackR) * easeOutCubic(t2);
      const rBounce = 12 * Math.exp(-4 * t2) * Math.sin(4 * Math.PI * t2);
      _kugel.r      = rBase + rBounce;
    }

    zeichneRad(gerichte, radWinkel);

    if (t < 1) {
      requestAnimationFrame(animFrame);
    } else {
      _kugel.winkel = startWinkelRad + totalWheelAngle + zielMitte;
      _kugel.r      = ballFinalR;
      zeichneRad(gerichte, startWinkelRad + totalWheelAngle, zielIndex);
      fertigCallback();
    }
  }

  requestAnimationFrame(animFrame);
}

/* ----------------------------------------------------------
   zeichneMiniRad - kleines Roulette-Rad fuer das Logo
   ---------------------------------------------------------- */
function zeichneMiniRad(canvas, groesse) {
  const s   = groesse || 28;
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = Math.round(s * dpr);
  canvas.height = Math.round(s * dpr);
  canvas.style.width  = s + 'px';
  canvas.style.height = s + 'px';

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, s, s);

  const m      = s / 2;
  const rAus   = s / 2 - 0.5;
  const rFach  = rAus * 0.80;
  const rNabe  = rAus * 0.22;
  const linie  = Math.max(0.8, s / 32);
  const n      = 16;
  const wSeg   = (2 * Math.PI) / n;

  // Holzrand
  _ringPfad(ctx, m, m, rAus, rFach);
  const holz = ctx.createRadialGradient(m, m, rFach, m, m, rAus);
  holz.addColorStop(0, '#6B4423');
  holz.addColorStop(1, '#3B2412');
  ctx.fillStyle = holz;
  ctx.fill('evenodd');

  // Faecher
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * wSeg;
    ctx.beginPath();
    ctx.moveTo(m, m);
    ctx.arc(m, m, rFach, a, a + wSeg);
    ctx.closePath();
    ctx.fillStyle = (i % 2 === 0) ? FARBE_ROT : FARBE_SCHWARZ;
    ctx.fill();
  }

  // Goldringe
  _goldRing(ctx, m, m, rFach, linie);
  _goldRing(ctx, m, m, rAus - linie / 2, linie);

  // Silberne Nabe
  const nabe = ctx.createRadialGradient(m - rNabe * 0.4, m - rNabe * 0.4, 0.5, m, m, rNabe);
  nabe.addColorStop(0, '#FFFFFF');
  nabe.addColorStop(1, '#8F8F8F');
  ctx.beginPath();
  ctx.arc(m, m, rNabe, 0, 2 * Math.PI);
  ctx.fillStyle = nabe;
  ctx.fill();
}

/* ----------------------------------------------------------
   Logo: bestehende .logo-kreis Elemente durch Canvas ersetzen.
   Die Klasse bleibt erhalten, damit die Hover-Drehung weiter wirkt.
   ---------------------------------------------------------- */
function _logoInitialisieren() {
  document.querySelectorAll('.logo-kreis').forEach(function (el) {
    if (el.tagName === 'CANVAS') {
      zeichneMiniRad(el, el.getBoundingClientRect().width || 28);
      return;
    }
    const groesse = Math.round(el.getBoundingClientRect().width) || 28;
    const c = document.createElement('canvas');
    c.className = el.className;
    c.setAttribute('aria-hidden', 'true');
    c.style.background = 'none';
    c.style.border = 'none';
    c.style.borderRadius = '50%';
    c.style.display = 'block';
    el.replaceWith(c);
    zeichneMiniRad(c, groesse);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', _logoInitialisieren);
} else {
  _logoInitialisieren();
}
