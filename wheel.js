/* ==========================================================
   wheel.js – Casino Roulette Rad mit Kugel-Animation

   Öffentliche API (unverändert gegenüber vorheriger Version):
   - zeichneRad(gerichte, winkelOffset)
   - dreheRad(gerichte, zielIndex, fertigCallback)
   ========================================================== */

const DAUER = 7000; // Gesamtdauer der Animation in ms

// Kugelzustand (modul-intern, persistent zwischen Frames)
let _kugel = { winkel: 0, r: 0, sichtbar: false };

/* ----------------------------------------------------------
   zeichneRad – Rad + Kugel auf den Canvas zeichnen
   ---------------------------------------------------------- */
function zeichneRad(gerichte, winkelOffset, gewinnIndex) {
  const canvas = document.getElementById('gluecksrad');
  const ctx    = canvas.getContext('2d');
  const W  = canvas.width;
  const H  = canvas.height;
  const mx = W / 2;
  const my = H / 2;

  const radius     = Math.min(W, H) / 2 - 30; // Segmentradius
  const ringRadius = radius + 22;              // Aussenkante des goldenen Rings

  ctx.clearRect(0, 0, W, H);
  if (gerichte.length === 0) return;

  const winkelProSeg = (2 * Math.PI) / gerichte.length;

  // Goldener Aussenring
  ctx.beginPath();
  ctx.arc(mx, my, ringRadius, 0, 2 * Math.PI);
  ctx.fillStyle = '#D4AF37';
  ctx.fill();

  // Segmente abwechselnd Rot / Schwarz mit goldenen Trennlinien
  gerichte.forEach(function (_, i) {
    const start = winkelOffset + i * winkelProSeg;
    const ende  = start + winkelProSeg;

    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.arc(mx, my, radius, start, ende);
    ctx.closePath();
    ctx.fillStyle = (i % 2 === 0) ? '#C0392B' : '#1A1A1A';
    ctx.fill();

    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth   = 1.5;
    ctx.stroke();
  });

  // Segmenttexte (weiss, fett)
  const fontSize = berechneFontGroesse(gerichte.length);
  gerichte.forEach(function (g, i) {
    const mittel = winkelOffset + i * winkelProSeg + winkelProSeg / 2;
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mittel);
    ctx.textAlign   = 'right';
    ctx.fillStyle   = '#FFFFFF';
    ctx.font        = 'bold ' + fontSize + 'px "Segoe UI", Arial, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur  = 3;
    ctx.fillText(kuerzeText(ctx, g.name, radius * 0.72), radius - 14, 5);
    ctx.restore();
  });

  // Gewinner-Hervorhebung
  if (gewinnIndex !== undefined && gewinnIndex >= 0 && gewinnIndex < gerichte.length) {
    const gStart = winkelOffset + gewinnIndex * winkelProSeg;
    const gEnde  = gStart + winkelProSeg;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.arc(mx, my, radius, gStart, gEnde);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, radius - 4, gStart, gEnde);
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth   = 6;
    ctx.shadowColor = 'rgba(255,215,0,0.6)';
    ctx.shadowBlur  = 12;
    ctx.stroke();
    ctx.shadowBlur  = 0;
  }

  // Nabe (goldener Kreis mit schwarzem Kern)
  ctx.beginPath();
  ctx.arc(mx, my, 16, 0, 2 * Math.PI);
  ctx.fillStyle = '#D4AF37';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx, my, 9, 0, 2 * Math.PI);
  ctx.fillStyle = '#1A1A1A';
  ctx.fill();

  // Weisse Kugel mit Schatten
  if (_kugel.sichtbar) {
    const bx = mx + Math.cos(_kugel.winkel) * _kugel.r;
    const by = my + Math.sin(_kugel.winkel) * _kugel.r;
    ctx.save();
    ctx.shadowColor   = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur    = 8;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 2;
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, 2 * Math.PI);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }
}

/* ----------------------------------------------------------
   Hilfsfunktionen
   ---------------------------------------------------------- */
function berechneFontGroesse(anzahl) {
  if (anzahl <= 4)  return 16;
  if (anzahl <= 8)  return 13;
  if (anzahl <= 12) return 11;
  return 9;
}

function kuerzeText(ctx, text, maxBreite) {
  if (ctx.measureText(text).width <= maxBreite) return text;
  let gekuerzt = text;
  while (gekuerzt.length > 1 && ctx.measureText(gekuerzt + '…').width > maxBreite) {
    gekuerzt = gekuerzt.slice(0, -1);
  }
  return gekuerzt + '…';
}

/* ----------------------------------------------------------
   dreheRad – Casino-Animation (5000 ms)

   Phase 1 (t 0 → 0.75):
     Kugel läuft auf dem Aussenring gegen den Uhrzeigersinn
     mit easeOutCubic; kommt bei t = 0.75 genau oben an.

   Phase 2 (t 0.75 → 1):
     Kugel dreht mit dem Zielsegment (Winkel = Radwinkel +
     Segmentmitte); Radius fällt mit 2 gedämpften Hüpfern
     vom Aussenring auf 75 % des Segmentradius.

   Das Rad dreht die gesamten 5 s mit easeOutQuart (CW).
   ---------------------------------------------------------- */
function dreheRad(gerichte, zielIndex, fertigCallback) {
  const canvas = document.getElementById('gluecksrad');
  const W = canvas.width;
  const H = canvas.height;

  const radius     = Math.min(W, H) / 2 - 30;
  const ballTrackR = radius + 10;    // Kugelbahnradius (auf dem Aussenring)
  const ballFinalR = radius * 0.75;  // Zielradius im Zielsegment

  const winkelProSeg = (2 * Math.PI) / gerichte.length;
  const zielMitte    = zielIndex * winkelProSeg + winkelProSeg / 2;

  // Rad startet bei -PI/2 (Zeiger oben), dreht im Uhrzeigersinn,
  // sodass das Zielsegment am Ende wieder bei -PI/2 liegt.
  const startWinkelRad  = -Math.PI / 2;
  const normOffset      = ((-zielMitte % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const totalWheelAngle = 5 * 2 * Math.PI + normOffset;

  // Kugel Phase 1: startet bei Winkel 0 (rechts), 3 Runden CCW, endet oben
  const ballStartWinkel = 0;
  const ballEndWinkel1  = -Math.PI / 2 - 3 * 2 * Math.PI;

  _kugel.sichtbar = false; // wird im ersten Animationsframe gesetzt
  _kugel.winkel   = ballStartWinkel;
  _kugel.r        = ballTrackR;

  const startZeit = performance.now();

  function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function animFrame(jetzt) {
    _kugel.sichtbar = true;

    const vergangen = jetzt - startZeit;
    const t = Math.min(vergangen / DAUER, 1);

    // Radwinkel (Uhrzeigersinn, easeOutQuart über volle 5 s)
    const radWinkel = startWinkelRad + easeOutQuart(t) * totalWheelAngle;

    if (t <= 0.75) {
      // Phase 1: Kugel auf Aussenring, gegen Uhrzeigersinn
      const t1      = t / 0.75;
      _kugel.winkel = ballStartWinkel + easeOutCubic(t1) * (ballEndWinkel1 - ballStartWinkel);
      _kugel.r      = ballTrackR;
    } else {
      // Phase 2: Kugel dreht mit Zielsegment, fällt mit Hüpfern hinein
      const t2      = (t - 0.75) / 0.25;
      _kugel.winkel = radWinkel + zielMitte;
      const rBase   = ballTrackR + (ballFinalR - ballTrackR) * easeOutCubic(t2);
      // 2 gedämpfte Hüpfer, Amplitude max. 12 px
      const rBounce = 12 * Math.exp(-4 * t2) * Math.sin(4 * Math.PI * t2);
      _kugel.r      = rBase + rBounce;
    }

    zeichneRad(gerichte, radWinkel);

    if (t < 1) {
      requestAnimationFrame(animFrame);
    } else {
      // Endposition exakt fixieren
      _kugel.winkel = startWinkelRad + totalWheelAngle + zielMitte;
      _kugel.r      = ballFinalR;
      zeichneRad(gerichte, startWinkelRad + totalWheelAngle, zielIndex);
      fertigCallback();
    }
  }

  requestAnimationFrame(animFrame);
}
