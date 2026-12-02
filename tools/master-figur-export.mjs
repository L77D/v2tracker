#!/usr/bin/env node
/* DETAR — Master-Figur als Figur im Rig V2 exportieren (Build 114, 2026-12-02).

   Es gibt noch keine fertige Grafik im neuen Format (Plan E7). Damit das Rig V2
   in der App läuft und geprüft werden kann, schreibt dieses Werkzeug die
   Platzhalterfigur des Rig-Viewers (L77D/detar-rig-viewer, rig-viewer.html:
   Master-Figur, zehn Körper, Kopf, Augen, Brauen, fünf Münder, Gesichtsmaske)
   als Ebenen-Dateien + figur.json — so, wie später der echte Export liefert:
   jede Ebene auf sichtbaren Inhalt + 2 px zugeschnitten, mit ihrem Rechteck auf
   der Leinwand 576 × 864 (docs/figur-rig.md).

   Die Zeichenfunktionen werden NICHT kopiert, sondern aus der Viewer-Quelle
   gelesen (Abschnitte 1–3 der Seite) und in headless Chromium ausgeführt
   (Playwright wie tools/browser-check.mjs).

   Aufruf:  node tools/master-figur-export.mjs <pfad/rig-viewer.html> <zielordner>
   Beispiel: node tools/master-figur-export.mjs ../detar-rig-viewer/rig-viewer.html karten/rig/figur
   Kein Ersatz für das Export-Werkzeug der echten Figuren (Master-PNGs →
   Ebenen), das entsteht mit der ersten gelieferten Grafik. */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [quelle, ziel] = process.argv.slice(2);
if (!quelle || !ziel) { console.error("Aufruf: node tools/master-figur-export.mjs <rig-viewer.html> <zielordner>"); process.exit(1); }

function ladePlaywright() {
  for (const p of [process.env.NODE_PATH, (() => { try { return execSync("npm root -g").toString().trim(); } catch { return null; } })()]) {
    if (!p) continue;
    try { return createRequire(p + "/").call(null, "playwright"); } catch { /* nächster */ }
  }
  return createRequire(import.meta.url)("playwright");
}

// Abschnitte 1–3 des Viewers: Konfiguration, Rig-Daten, Platzhalterfigur
const html = fs.readFileSync(quelle, "utf8");
const von = html.lastIndexOf("/*", html.indexOf("1 · KONFIGURATION"));
const bis = html.lastIndexOf("/*", html.indexOf("4 · RIG-AUFBAU"));
if (von < 0 || bis <= von) throw new Error("Abschnitte 1–3 in " + quelle + " nicht gefunden (Viewer umgebaut?)");
const fassung = (html.match(/Fassung (\d+)/) || [])[1] || "?";
const code = html.slice(von, bis);

const { chromium } = ladePlaywright();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent("<!doctype html><meta charset='utf-8'><body></body>");
  const ebenen = await page.evaluate(async (code) => {
    const THREE = { MathUtils: { clamp: (v, a, b) => Math.min(b, Math.max(a, v)), degToRad: (g) => (g * Math.PI) / 180 } };
    const fn = new Function("THREE", code + "\nreturn { E: zeichnePlatzhalterfigur(), rig: PLATZHALTER_RIG, leinwand: [W, H] };");
    const { E, rig, leinwand } = fn(THREE);
    const out = { rig, leinwand, ebenen: {} };
    for (const [name, e] of Object.entries(E)) {
      if (/^kopf_(hinten_zopf|pony|muetze)$/.test(name)) continue; // Accessoires des Viewers: Platzhalter, keine Ebenen der Master-Figur
      const koerper = e.gruppe === "koerper" || e.gruppe === "kopf";
      // Körper/Kopf verlustbehaftet (q 0,9), Gesichtsteile verlustfrei, Maske als PNG (Grauwert zählt)
      const url = name === "maske" ? e.canvas.toDataURL("image/png") : e.canvas.toDataURL("image/webp", koerper ? 0.9 : 1);
      out.ebenen[name] = { rect: e.rect, daten: url };
    }
    return out;
  }, code);

  fs.mkdirSync(ziel, { recursive: true });
  const figur = { leinwand: ebenen.leinwand, rig: { posen: ebenen.rig.posen }, ebenen: {} };
  let bytes = 0, gpu = 0;
  for (const [name, e] of Object.entries(ebenen.ebenen)) {
    const [, typ, b64] = e.daten.match(/^data:image\/(\w+);base64,(.*)$/);
    const datei = name + "." + typ;
    const buf = Buffer.from(b64, "base64");
    fs.writeFileSync(path.join(ziel, datei), buf);
    figur.ebenen[name] = { bild: datei, rect: e.rect };
    bytes += buf.length;
    gpu += (e.rect[2] * e.rect[3] * 4 * 1.33) / 1048576;
  }
  fs.writeFileSync(path.join(ziel, "figur.json"), JSON.stringify(figur, null, 2) + "\n");
  console.log("Master-Figur (Viewer Fassung " + fassung + "): " + Object.keys(figur.ebenen).length + " Ebenen, " +
    Math.round(bytes / 1024) + " KB, ≈ " + gpu.toFixed(1) + " MB Grafikspeicher → " + ziel);
} finally {
  await browser.close();
}
