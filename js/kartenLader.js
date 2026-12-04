/* =============================================================================
   DETAR — Kartenlader (2026-10-06, Build 63): Engine und Karten sind getrennt.

   Die Engine (js/, css/, assets/, vendor/) liegt einmal zentral; jede Karte ist
   ein reiner Daten-Ordner karten/<id>/ mit daten.json (Beruf, Firma, Logo,
   Figur, Designs, Vorschau) und dialog.json (Dialog), Figurenbildern,
   Kartenbildern fürs Tracking (targets/) und Desktop-Vorschau. Seit Build 72
   (Michael 2026-10-08) zwei Dateien statt einer karte.json; Produktionskarten
   heißen nach ihrer Nummer (karten/001/ → ?k=001, kurze URLs).
   Welche Karte läuft, steht im QR-Code: ?k=<id>. Die Fassung hängt an der
   Nummer (Build 116, Michael 2026-12-04): ?k=001 = Schule, ?k=001B = Business
   ("firma"), ?k=001P = Public (Buchstabe auch klein) — gleicher Ordner, je
   Fassung ein eigenes Erkennungsbild (Design mit "fassung": "schule" | "firma"
   | "public", sonst das erste Design). Das P gibt es seit Build 75 (Michael
   2026-10-08, ersetzt das Flag ?public); bis Build 115 war die Nummer ohne
   Buchstabe die Firmenfassung.
   Seriennummern spielen im Code keine Rolle. Ohne ?k startet KEINE Karte
   (Michael 2026-10-08, Build 74) — main.js zeigt dann die Auffang-Seite;
   einzige Ausnahme ist der Lokal-Prototyp (Doppelklick, keine URL-Parameter),
   der die erste aktive Karte des Katalogs nimmt (Firmenfassung). das Kartenbild per ?design=<id> (ohne = erstes Design
   der Karte). Pro Sitzung genau eine Karte und ein Target.
   Zweite Grammatik nur für die Testdrucke (Build 80): ?karte=<design> (z. B.
   ?karte=p01) — Karte und Fassung ergeben sich aus dem Design.

   FORMAT: daten.json trägt "format" (Nummer des Aufbaus; 3 = Figur im Rig V2:
   "figur" ist der Pfad einer figur.json mit Rig-Daten und zugeschnittenen
   Ebenen, Build 114; 2 = daten.json + dialog.json mit Figur aus ganzen Ebenen
   (posen, kopf, gesicht) — läuft unverändert weiter; 1 = alte karte.json bis
   Build 71, nicht mehr unterstützt — es gab keine gedruckten Karten). Die Engine versteht alle Formate bis
   KARTEN_FORMAT; ändert sich der Aufbau, Nummer hochzählen und ältere Formate
   hier übersetzen — gedruckte Karten bleiben so lesbar.

   Pfade in daten.json (figur, vorschau, companyLogo, designs[].target) gelten
   relativ zum Kartenordner und werden hier zu absoluten URLs aufgelöst.
   ============================================================================= */
import { prepareCard, FASSUNGEN } from "./edition.js";

export const KARTEN_DIR = "./karten/";
const KATALOG_URL = KARTEN_DIR + "katalog.json";
// Höchstes Kartenformat, das diese Engine liest (fehlt "format" → 1).
export const KARTEN_FORMAT = 3;
const BREITE_MM_STANDARD = 63; // Druckspezifikation 63 × 88 mm

/* JSON frisch holen (no-store wie bisher bei karten.json/Targets: Safari
   cached jede Datei einzeln, eine alte Karte soll nie an neuer Engine hängen). */
async function holeJson(url) {
  const res = await fetch(url, { cache: "no-store" }); // (Patch-Anker build-lokal-prototyp.py — Wortlaut halten)
  if (!res.ok) throw new Error("HTTP " + res.status + ": " + url);
  return res.json();
}

/* Figur im Rig V2 (Format 3, Build 114): figur.json → { leinwand?, rig?,
   ebenen: { <name>: { bild, rect: [x, y, w, h] } } } — rect in Pixeln der
   Leinwand, bild relativ zur figur.json. Liefert die Figur für rig.js
   ({ v2, rig, ebenen: {name: {url, rect}}, posen: {pose: url} }) oder einen
   Fehlertext. Pflicht: koerper_neutral und kopf (docs/figur-rig.md). */
export function figurV2(json, basisUrl) {
  const ebenen = {};
  const posen = {};
  for (const [name, e] of Object.entries(json?.ebenen ?? {})) {
    const r = e?.rect;
    if (typeof e?.bild !== "string" || !Array.isArray(r) || r.length !== 4 || !r.every((n) => Number.isFinite(n)) || r[2] <= 0 || r[3] <= 0) {
      return { fehler: "Ebene „" + name + "“ braucht bild und rect [x, y, w, h]" };
    }
    const url = new URL(e.bild, basisUrl).href;
    ebenen[name] = { url, rect: r.slice() };
    if (name.indexOf("koerper_") === 0) posen[name.slice(8)] = url;
  }
  for (const pflicht of ["koerper_neutral", "kopf"]) if (!ebenen[pflicht]) return { fehler: "Ebene „" + pflicht + "“ fehlt" };
  const rig = { ...(json.rig ?? {}) };
  if (Array.isArray(json.leinwand)) rig.leinwand = json.leinwand;
  return { figur: { v2: true, rig, ebenen, posen } };
}

/* Karte laden und für die Edition vorbereiten. Liefert
   { card, design } oder { error, ids, hinweis?, beruf? } (boot() zeigt dann den Hinweis im
   Splash, Start-Button bleibt aus — wie bisher bei unbekanntem Design) oder
   { keineKarte: true } ohne ?k (Auffang-Seite). */
export async function ladeKarte(params) {
  let katalog;
  try { katalog = await holeJson(KATALOG_URL); }
  catch (e) { return { error: "Kartenkatalog nicht ladbar: " + KATALOG_URL, ids: [] }; }
  const liste = Array.isArray(katalog?.karten) ? katalog.karten : [];
  const ids = liste.filter((k) => k.aktiv !== false).map((k) => k.id);
  const kartenHinweis = " (Parameter ?k, Katalog: " + KATALOG_URL.slice(2) + ")";

  const k = (params.get("k") || "").trim();
  // Fassung aus der Kartennummer (Build 116, Michael 2026-12-04): Nummer allein
  // = Schule, Nummer + B = Business ("firma"), Nummer + P = Public (Buchstabe
  // groß oder klein), z. B. 001 · 001B · 001P. Karten mit Namen statt Nummer
  // (Testkarten demo, rig) kennen kein Suffix und bleiben "firma" wie bisher.
  const nr = /^(\d+)([pPbB])?$/.exec(k);
  let id = nr ? nr[1] : k;
  let fassung = !nr ? "firma" : !nr[2] ? "schule" : /[pP]/.test(nr[2]) ? "public" : "firma";
  let roh = null, druckDesign = null;

  // Testdrucke (Figma „Druck MeinSpiel 63x88", Build 80): deren QR-Codes tragen
  // ?karte=<design> (z. B. ?karte=p01) statt ?k — gedruckt, also nicht änderbar.
  // Gesucht wird das Design in den aktiven Karten; Fassung = "fassung" des Designs.
  const druck = !id && (params.get("karte") || "").trim().toLowerCase();
  if (druck) {
    for (const kid of ids) {
      let daten;
      try { daten = await holeJson(KARTEN_DIR + kid + "/daten.json"); } catch (e) { continue; }
      const d = (Array.isArray(daten.designs) ? daten.designs : []).find((x) => String(x.id).toLowerCase() === druck);
      if (d) { id = kid; roh = daten; druckDesign = d.id; fassung = FASSUNGEN.indexOf(d.fassung) >= 0 ? d.fassung : "firma"; break; }
    }
    if (!id) return { error: "Unbekannte Testkarte „" + druck + "“", ids, hinweis: " (Parameter ?karte = Design-Id eines Testdrucks in daten.json)" };
  }

  if (!id) id = window.__LOKAL ? ids[0] : null;
  if (!id) return { keineKarte: true, ids };
  const eintrag = liste.find((k) => k.id === id);
  if (!eintrag) return { error: "Unbekannte Karte „" + id + "“", ids, hinweis: kartenHinweis };
  if (eintrag.aktiv === false) return { error: "Karte „" + id + "“ ist nicht mehr verfügbar", ids, hinweis: kartenHinweis };

  const ordner = KARTEN_DIR + id + "/";
  let dialog;
  if (!roh) {
    try { roh = await holeJson(ordner + "daten.json"); }
    catch (e) { return { error: "Kartendaten nicht ladbar: " + ordner + "daten.json", ids: [] }; }
  }
  try { dialog = await holeJson(ordner + "dialog.json"); }
  catch (e) { return { error: "Dialog nicht ladbar: " + ordner + "dialog.json", ids: [] }; }

  const format = roh.format ?? 1;
  if (typeof format !== "number" || format < 2 || format > KARTEN_FORMAT) {
    return { error: "Karte „" + id + "“ hat Format " + format + ", diese Engine liest bis Format " +
      KARTEN_FORMAT + " — Seite neu laden", ids: [] };
  }
  // Relative Pfade gegen den Kartenordner auflösen
  const basis = new URL(ordner, location.href);
  const abs = (p) => (typeof p === "string" && p ? new URL(p, basis).href : p);
  const mapAbs = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, abs(v)]));
  let figur;
  if (typeof roh.figur === "string" && format >= 3) {
    // Rig V2: "figur" = Pfad der figur.json im Kartenordner
    let fj;
    try { fj = await holeJson(ordner + roh.figur); }
    catch (e) { return { error: "Figur nicht ladbar: " + ordner + roh.figur, ids: [] }; }
    const f = figurV2(fj, abs(roh.figur));
    if (f.fehler) return { error: "Karte „" + id + "“: Figur unvollständig (" + f.fehler + ")", ids: [] };
    figur = f.figur;
  } else {
    if (!roh.figur?.posen?.idle) return { error: "Karte „" + id + "“ ohne Figur (figur.posen.idle fehlt)", ids: [] };
    figur = { ...roh.figur, posen: mapAbs(roh.figur.posen), kopf: abs(roh.figur.kopf), gesicht: mapAbs(roh.figur.gesicht) };
  }

  // Design (Kartenbild fürs Tracking) wählen: ?design=<id> (Test) oder das
  // erste Design der Fassung ("fassung": "schule" | "firma" | "public", fehlt =
  // "firma"); hat die Karte kein Design dieser Fassung, gilt das erste Design.
  const designs = Array.isArray(roh.designs) ? roh.designs : [];
  const designIds = designs.map((d) => d.id);
  const passend = designs.find((x) => (x.fassung || "firma") === fassung) || designs[0];
  const designId = params.get("design") || druckDesign || passend?.id;
  const d = designs.find((x) => x.id === designId);
  if (!d) {
    return { error: "Unbekanntes Design „" + designId + "“ der Karte „" + id + "“", ids: designIds,
      hinweis: " (Parameter ?design, Liste: " + ordner.slice(2) + "daten.json)", beruf: roh.profession };
  }
  const breite = Number(d.breiteMm);
  const design = {
    id: d.id, name: d.name || d.id, fassung: d.fassung || "firma", target: d.target, targetUrl: abs(d.target),
    breiteMm: Number.isFinite(breite) && breite > 0 ? breite : BREITE_MM_STANDARD, notiz: d.notiz || "",
  };

  // Dialog und Kartendaten zu EINEM Kartenobjekt (wie bisher karte.json) — der Rest der Engine bleibt gleich
  const karte = { ...dialog, ...roh, format, figur, vorschau: abs(roh.vorschau), companyLogo: abs(roh.companyLogo) };
  return { card: prepareCard(karte, { fassung }), design, fassung, publicMode: fassung === "public" };
}
