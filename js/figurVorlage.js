/* =============================================================================
   DETAR — Figuren-Vorlage des Rig V2 (Build 114, 2026-12-02): Rig-Daten einer
   Figur als DATEN statt Konstanten im Code. Übernommen aus dem Rig-Viewer
   (L77D/detar-rig-viewer, Fassung 13, Plan E1–E33); Spezifikation für die
   Grafik: docs/figur-rig.md.

   Alle Positionen in Pixeln der gemeinsamen Leinwand (576 × 864, Ursprung oben
   links). FIGUR_VORLAGE = Maße der Master-Figur (E25) — eine Figur gibt in
   karten/<id>/figur/figur.json → "rig" nur an, was davon abweicht (E6).
   Karten im Format 2 (ganze Ebenen 1024 × 1536, drei Körper, drei Gesichter)
   laufen unverändert über den Legacy-Aufbau in rig.js und lesen hier nichts.
   ============================================================================= */

export const FIGUR_VORLAGE = {
  leinwand: [576, 864],
  groesse: 1.0,                 // Faktor zur globalen SCENE.figureScale (E20); Blase und Lauffeld wachsen mit
  fuss: [288, 864],             // Standpunkt auf der Karte, Drehachse beim Gehen
  hals: [288, 295],             // Drehpunkt Kopf links/rechts
  nickAchse: 250,               // y der Nick-Achse ≈ Kopfmitte
  blase: { x: 288, ueber: -30, skalierung: 1.06 },   // Anker der Sprechblase: px über der Leinwand-Oberkante
  fussbreite: 0.46,             // Fußbreite als Anteil der Leinwandbreite (Lauffeld)
  kopfGrenzen: { drehen: 29, nicken: 20 },            // Grad (E22)
  gesichtsmitte: 288,           // Spiegelachse der Brauen (E19, E33) — schreibt der Export
  augen: { mitte: [288, 207], bereich: [4, 6] },      // Ruhelage + Blickgrenze (Ellipse rx/ry)
  posen: {},                    // je Pose: { zeigt: "links" | "rechts" | "vorn" }
};

/* Tiefenstufen je Ebenengruppe (E21, E32), in Figur-Einheiten (Leinwandhöhe = 1),
   relativ zum Kopf; kopfHinten liegt HINTER dem Kopf. Nicht pro Figur wählbar. */
export const TIEFE = { kopf: 0.01, gesicht: 0.0023, kopfHinten: 0.012, maske: 0.0005, vorne: 0.0035 };

/* Zeichenreihenfolge (E27, E32), von der Engine festgelegt. Eck-Marker der
   Karte liegen bei −1, die Sprechblase bei 20 (speechBubble.js). `maskeLeer`
   setzt den Stencil im Kopfbereich zurück, bevor `maske` ihn schreibt — der
   Renderer der AR-Sitzung löscht den Stencil nicht selbst (autoClear aus). */
export const ORDNUNG = {
  kopfHinten: -0.1, koerper: 0, kopf: 1, maskeLeer: 1.04, maske: 1.05,
  augen: 1.1, brauen: 1.2, mund: 1.3, vorne: 1.4,
};

/* Körper einer Figur (E33): neutral + neun Posen. `reden2` ist eine Variante
   zu `reden`, kein Tag; `muede` hat keinen eigenen Körper. */
export const KOERPER = ["neutral", "winken", "reden", "reden2", "denken", "ja", "halten", "zucken", "stolz", "zeigen"];
export const MUENDER = ["neutral", "froh", "offen", "rund", "unten"];

const kopie = (o) => JSON.parse(JSON.stringify(o));

/* Vorlage + Abweichungen der Figur. Verschachtelte Blöcke (blase, kopfGrenzen,
   augen) werden feldweise ergänzt, eine Figur darf also nur `augen.bereich`
   angeben. */
export function rigDaten(figurRig) {
  const rig = kopie(FIGUR_VORLAGE);
  for (const [k, v] of Object.entries(figurRig || {})) {
    if (v == null) continue;
    if (typeof v === "object" && !Array.isArray(v) && typeof rig[k] === "object" && !Array.isArray(rig[k])) {
      rig[k] = Object.assign({}, rig[k], kopie(v));
    } else rig[k] = kopie(v);
  }
  return rig;
}

/* Kopf-Grenzwinkel in Bogenmaß; ohne Rig-Daten (Legacy) gelten die globalen
   Werte aus IDLE (headLookMax / headPitchMax). */
export function kopfGrenzen(rig, IDLE) {
  const g = rig && rig.kopfGrenzen;
  return {
    yaw: g && Number.isFinite(g.drehen) ? (g.drehen * Math.PI) / 180 : IDLE.headLookMax,
    pitch: g && Number.isFinite(g.nicken) ? (g.nicken * Math.PI) / 180 : IDLE.headPitchMax,
  };
}
