/* ==========================================================
   wheel.js – Glücksrad zeichnen und animieren

   Enthält:
   - zeichneRad(gerichte, winkelOffset)  → zeichnet das Rad neu
   - dreheRad(gerichte, zielIndex, fertigCallback) → startet Animation
   ========================================================== */

/* Farben für die Rad-Segmente (werden reihum vergeben) */
const RAD_FARBEN = [
  '#e85d04', '#f4a261', '#2a9d8f', '#264653',
  '#e9c46a', '#f77f00', '#457b9d', '#a8dadc',
  '#e63946', '#06d6a0', '#118ab2', '#ffd166'
];

/**
 * Zeichnet das Glücksrad auf den Canvas.
 *
 * @param {Array}  gerichte     - Array von Gericht-Objekten
 * @param {number} winkelOffset - Aktueller Drehwinkel in Radiant
 */
function zeichneRad(gerichte, winkelOffset) {
  const canvas = document.getElementById('gluecksrad');
  const ctx = canvas.getContext('2d');
  const breite = canvas.width;
  const hoehe = canvas.height;
  const mitte = { x: breite / 2, y: hoehe / 2 };
  const radius = Math.min(breite, hoehe) / 2 - 8; // Etwas Rand lassen

  // Canvas leeren
  ctx.clearRect(0, 0, breite, hoehe);

  if (gerichte.length === 0) return;

  // Winkel pro Segment berechnen
  const winkelProSegment = (2 * Math.PI) / gerichte.length;

  gerichte.forEach(function (gericht, index) {
    // Start- und Endwinkel dieses Segments
    const startWinkel = winkelOffset + index * winkelProSegment;
    const endWinkel   = startWinkel + winkelProSegment;
    const mittelWinkel = startWinkel + winkelProSegment / 2;

    // --- Segment zeichnen ---
    ctx.beginPath();
    ctx.moveTo(mitte.x, mitte.y);
    ctx.arc(mitte.x, mitte.y, radius, startWinkel, endWinkel);
    ctx.closePath();
    ctx.fillStyle = RAD_FARBEN[index % RAD_FARBEN.length];
    ctx.fill();

    // Dünne Trennlinie zwischen Segmenten
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // --- Name im Segment anzeigen ---
    ctx.save();
    // Zum Mittelpunkt des Segments rotieren
    ctx.translate(mitte.x, mitte.y);
    ctx.rotate(mittelWinkel);

    // Text-Einstellungen
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.font = berechneFontGroesse(gerichte.length) + 'px "Segoe UI", Arial, sans-serif';
    ctx.fontWeight = '600';

    // Text mit Schatten für bessere Lesbarkeit
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 3;

    // Text etwas vom Rand einrücken und ggf. kürzen
    const maxTextBreite = radius * 0.75;
    const name = kuerzeText(ctx, gericht.name, maxTextBreite);
    ctx.fillText(name, radius - 14, 5);

    ctx.restore();
  });

  // Mittelpunkt-Kreis (Nabe)
  ctx.beginPath();
  ctx.arc(mitte.x, mitte.y, 18, 0, 2 * Math.PI);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Berechnet eine passende Schriftgrösse je nach Anzahl Segmente.
 *
 * @param {number} anzahl - Anzahl der Gerichte auf dem Rad
 * @returns {number} Schriftgrösse in Pixeln
 */
function berechneFontGroesse(anzahl) {
  if (anzahl <= 4)  return 16;
  if (anzahl <= 8)  return 13;
  if (anzahl <= 12) return 11;
  return 9;
}

/**
 * Kürzt einen Text, wenn er breiter ist als das erlaubte Maximum.
 * Hängt „…" an, wenn der Text gekürzt wird.
 *
 * @param {CanvasRenderingContext2D} ctx        - Canvas-Kontext
 * @param {string}                  text        - Originaltext
 * @param {number}                  maxBreite   - Maximalbreite in Pixeln
 * @returns {string} Ggf. gekürzter Text
 */
function kuerzeText(ctx, text, maxBreite) {
  if (ctx.measureText(text).width <= maxBreite) {
    return text;
  }
  // Zeichen einzeln abschneiden, bis es passt
  let gekuerzt = text;
  while (gekuerzt.length > 1 && ctx.measureText(gekuerzt + '…').width > maxBreite) {
    gekuerzt = gekuerzt.slice(0, -1);
  }
  return gekuerzt + '…';
}

/**
 * Dreht das Rad und stoppt genau auf dem Ziel-Segment.
 *
 * Funktionsweise:
 * 1. Aus dem zielIndex wird berechnet, bei welchem Winkel das Segment
 *    unter dem Zeiger (oben, also -π/2) liegt.
 * 2. Das Rad dreht sich 5–8 volle Umdrehungen plus den Restwinkel.
 * 3. Eine Ease-Out-Kurve sorgt für natürliches Abbremsen.
 *
 * @param {Array}    gerichte        - Die Gerichte auf dem Rad
 * @param {number}   zielIndex       - Index des zu treffenden Gerichts
 * @param {Function} fertigCallback  - Wird nach dem Stopp aufgerufen
 */
function dreheRad(gerichte, zielIndex, fertigCallback) {
  const canvas       = document.getElementById('gluecksrad');
  const winkelProSeg = (2 * Math.PI) / gerichte.length;

  // Zeiger ist oben (−π/2). Das Segment startet bei Index × Winkel.
  // Wir wollen, dass die Segmentmitte oben steht.
  const zielMitte    = zielIndex * winkelProSeg + winkelProSeg / 2;

  // Zielwinkel: Segmentmitte soll oben zeigen (−π/2)
  // Das Rad wird im Uhrzeigersinn gedreht, also addieren wir volle Umdrehungen.
  const voelleUmdrehungen = (5 + Math.floor(Math.random() * 4)) * 2 * Math.PI;
  const zielWinkel = voelleUmdrehungen + (-Math.PI / 2 - zielMitte);

  // Animationsdauer: 3 bis 5 Sekunden
  const dauer = 3000 + Math.random() * 2000;
  const startZeit = performance.now();
  const startWinkel = 0; // Wir starten immer von 0

  /**
   * Ease-Out-Quartic: schnell starten, langsam stoppen.
   * t ist ein Wert zwischen 0 und 1 (Fortschritt).
   */
  function easeOutQuart(t) {
    return 1 - Math.pow(1 - t, 4);
  }

  /**
   * Animations-Schleife: wird bei jedem Frame aufgerufen.
   */
  function animationsFrame(jetzt) {
    const vergangen  = jetzt - startZeit;
    const fortschritt = Math.min(vergangen / dauer, 1); // 0 bis 1
    const aktuellerWinkel = startWinkel + easeOutQuart(fortschritt) * zielWinkel;

    zeichneRad(gerichte, aktuellerWinkel);

    if (fortschritt < 1) {
      // Noch nicht fertig → nächsten Frame anfordern
      requestAnimationFrame(animationsFrame);
    } else {
      // Animation abgeschlossen
      fertigCallback();
    }
  }

  // Animation starten
  requestAnimationFrame(animationsFrame);
}
