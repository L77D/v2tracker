# Figuren-Rig V2 — Grafik-Spezifikation und Einbau

Stand 2026-12-02 · Build 114 · Quelle der Entscheidungen: `L77D/detar-rig-viewer`
→ `PLAN-rig-v2.md` (E1–E33, Viewer Fassung 13). Dieses Dokument beschreibt, was
die Engine liest; die Begründungen stehen im Plan.

## Zwei Aufbauten

| | Format 2 (Legacy) | Format 3 (Rig V2) |
|---|---|---|
| Karten | 000, Demo | `rig` (Testkarte), alle neuen Figuren |
| `figur` in `daten.json` | Objekt `posen`, `kopf`, `gesicht` | Pfad der `figur.json` |
| Ebenen | ganze Leinwand 1024 × 1536 je Bild | zugeschnitten, mit Rechteck auf der Leinwand 576 × 864 |
| Körper | idle, affirm, think | neutral + bis zu neun Posen |
| Gesicht | drei ganze Bilder | Augen, Brauen, Mund getrennt, Gesichtsmaske |
| Gelenke | Konstanten in `rig.js` | Rig-Daten je Figur |
| Verhalten | wie Build 113, unverändert | dazu Ausdruck je Tag, Blick, Kopfgesten, organisches Umorientieren |

Karten im Format 2 laufen unverändert weiter (Snapshots der Tests sind gleich
geblieben). Welcher Aufbau gilt, entscheidet allein `figur` in `daten.json`.

## Ebenen einer Figur

Alle Ebenen werden auf derselben Leinwand **576 × 864** (2:3) an ihrer richtigen
Stelle gezeichnet und danach auf den sichtbaren Inhalt + 2 px Rand zugeschnitten.
Das Rechteck `[x, y, breite, höhe]` (Leinwand-Pixel, Ursprung oben links) steht
in `figur.json`. Die Bilddatei darf höher aufgelöst sein als ihr Rechteck (z. B.
2×), das Rechteck bleibt in Leinwand-Pixeln.

| Ebene | Pflicht | Inhalt |
|---|---|---|
| `koerper_neutral` | ja | Grundpose |
| `koerper_<pose>` | nein | `winken`, `reden`, `reden2`, `denken`, `ja`, `halten`, `zucken`, `stolz`, `zeigen` |
| `kopf` | ja | ganzer Kopf mit Nase, Ohren, Haar, Mütze, Bart, Brillengestell |
| `maske` | nein | Graustufen: Weiß = sichtbare Haut von `kopf`, Schwarz = Haar, Mütze, Gestell und ihre Linien; weiche Kante ≈ 1 px. Darf die volle Leinwand sein (`rect` `[0, 0, 576, 864]`) |
| `augen_neutral`, `augen_zu` | nein | Augenpaar offen / geschlossen |
| `brauen_l`, `brauen_r` | nein | je eine Braue in Ruhelage, nicht gedreht; fehlt `brauen_r`, spiegelt die Engine `brauen_l` an der Gesichtsmitte |
| `mund_neutral`, `mund_froh`, `mund_offen`, `mund_rund`, `mund_unten` | nein | Mundzustände; fehlt einer, bleibt `mund_neutral` |
| `kopf_hinten` | nein | Haar hinter dem Körper (Zopf), hängt am Kopf |
| `kopf_vorne` | nein | reservierte Vorderebene, normalerweise leer |

Reihenfolge (von der Engine festgelegt): `kopf_hinten` → Körper → `kopf` → Maske
→ Augen → Brauen → Mund → `kopf_vorne` → Sprechblase. Nur Augen, Brauen und Mund
werden von der Maske beschnitten; die Maske dreht und nickt mit dem Kopf, bewegt
sich aber nicht mit Blick, Brauen oder Mund — eine gehobene Braue verschwindet
hinter Pony oder Mützenrand.

Dateien: WebP mit Alpha (Körper/Kopf verlustbehaftet q ≈ 85–90, Gesichtsteile
verlustfrei), Maske als PNG oder verlustfreies WebP. Budget (Vorschlag aus dem
Plan): Figur ≤ 700 KB, Grafikspeicher ≤ 40 MB.

## figur.json

```json
{
  "leinwand": [576, 864],
  "rig": { "hals": [288, 295], "posen": { "zeigen": { "zeigt": "rechts" } } },
  "ebenen": {
    "koerper_neutral": { "bild": "koerper_neutral.webp", "rect": [102, 282, 372, 582] },
    "kopf": { "bild": "kopf.webp", "rect": [199, 93, 177, 211] }
  }
}
```

`bild` gilt relativ zur `figur.json`. `rig` nennt nur, was von der Vorlage
abweicht (`js/figurVorlage.js` → `FIGUR_VORLAGE` = Maße der Master-Figur):

| Wert | Wofür | Vorlage |
|---|---|---|
| `groesse` | Faktor zur globalen `SCENE.figureScale`; Blase und Lauffeld wachsen mit | 1,0 |
| `fuss` | Standpunkt auf der Karte | (288, 864) |
| `hals` | Drehpunkt Kopf links/rechts | (288, 295) |
| `nickAchse` | y der Nick-Achse ≈ Kopfmitte | 250 |
| `blase` | `x`, `ueber` (px über der Leinwand-Oberkante), `skalierung` | 288, −30, 1,06 |
| `fussbreite` | Fußbreite als Anteil der Leinwandbreite (Lauffeld) | 0,46 |
| `kopfGrenzen` | `drehen` / `nicken` in Grad | 29 / 20 |
| `gesichtsmitte` | Spiegelachse der Brauen | 288 |
| `augen` | `mitte`, `bereich` (Blickgrenze als Ellipse rx/ry) | (288, 207), (4, 6) |
| `posen.<pose>.zeigt` | Blickrichtung bei `zeigen`: `links`, `rechts`, `vorn` | rechts |

## Tag → Pose und Ausdruck

Der Dialog-Tag steuert beides; `dialog.json`, Regelwerk und Dialog-Skill bleiben
unverändert. Die alten Tag-Namen übersetzt die Engine (`js/ausdruck.js` →
`ALT_TAGS`): `erklaeren`/`zweihaendig` → `reden`, `bestaetigen` → `ja`,
`schulterzucken` → `zucken`, `erschoepft` → `muede`.

| Tag | Körper | Brauen | Mund | Blick | Kopfgeste |
|---|---|---|---|---|---|
| neutral | neutral | neutral | neutral | Kamera | – |
| winken | winken | Gruß (0,4 s hoch) | froh | Kamera | – |
| reden | reden / reden2 im Wechsel | neutral | neutral | Kamera, ab und zu zur Seite | – |
| denken | denken | schief (folgt dem Blick) | neutral | seitlich oben | – |
| ja | ja | neutral | froh | Kamera | kurzes Nicken |
| halten | halten | neutral | neutral | kurz unten, dann Kamera | – |
| zucken | zucken | hoch | unten | Kamera | – |
| stolz | stolz | neutral | froh | Kamera | Kopf gehoben |
| muede | neutral | tief | unten | unten | – (Blinzeln × 1,6 langsamer) |
| zeigen | zeigen | neutral | neutral | Zeigerichtung, dann Kamera | – |

Fehlt einer Figur ein Körper, gilt die Ersatzkette (`config.js` → `poseFor`):
Name → kurzer Tag → Ersatz aus `POSES` (drei Körper) → `neutral` → `idle`.
Geladen werden nur die Körper, die der Dialog der Karte erreicht
(`experience.js` → `benoetigtePosen`). Beim Reden wechselt der Mund zwischen
dem Ruhemund und `mund_offen`. Nach `CHOREO.livelyAfterMs` kehren Pose und
Ausdruck in die Ruhe zurück (wie bisher die Pose).

## Module

| Datei | Inhalt |
|---|---|
| `js/figurVorlage.js` | Vorlage, `rigDaten()`, Tiefenstufen, Zeichenreihenfolge |
| `js/ausdruck.js` | Tags, `ALT_TAGS`, `TAG_TABELLE`, `BRAUEN_FORM` |
| `js/rig.js` | `buildRig()` wählt den Aufbau; `buildRigV2`, `applyRigDaten`, Maske |
| `js/gesicht.js` | Augen, Brauen, Mund; besitzt Blick und Kopfgesten |
| `js/blick.js` | Blick-Programme, Augen gleiten in der Blickgrenze |
| `js/kopfGesten.js` | Nicken, Kopf heben, Kopfschütteln |
| `js/idleWander.js` | mit Rig-Daten: Augen voraus beim Umschauen, organisches Umorientieren, Kopf-Grenzen und Lauffeld der Figur |
| `js/cardController.js` | `setAusdruck(tag)`, Wechsel reden/reden2 |
| `js/kartenLader.js` | Format 3, `figurV2()` |

## Neue Figur einbauen

1. Ebenen und `figur.json` nach `karten/<id>/figur/` legen.
2. In `daten.json`: `"format": 3` und `"figur": "figur/figur.json"`.
3. `?k=<id>&desktop&dev` öffnen; in der Konsole stehen unter `window.__detar`
   `nodes.rig` (Rig-Daten, nach einer Änderung `applyRigDaten` aus `rig.js`),
   `face.setAusdruck("<tag>")` und `controller.setAusdruck("<tag>")`.
4. `node --test 'tests/*.test.mjs'`.

Testkarte: `karten/rig/` (Master-Figur des Rig-Viewers als Platzhalter, Dialog
und Erkennungsbild der Karte 000). Neu erzeugen:
`node tools/master-figur-export.mjs ../detar-rig-viewer/rig-viewer.html karten/rig/figur`.

## Gesichtsmaske in der AR-Sitzung

Die Maske arbeitet mit dem Stencil-Puffer. Die 8th-Wall-Engine legt den
WebGL-Kontext selbst an und fordert keinen Stencil-Puffer; `arSession.js` gibt
deshalb `glContextConfig: { stencil: true }` mit — nur bei Figuren mit `maske`.
Ohne Stencil-Puffer bleiben die Gesichtsteile unbeschnitten, sonst ändert sich
nichts. Der Renderer der Engine löscht den Stencil nicht je Frame, deshalb setzt
eine unsichtbare Ebene (`maskeLeer`) ihn vor der Maske im Kopfbereich zurück.
**Am Gerät noch nicht geprüft** (Schritt in `docs/pruefschritte-manuell.md`, 8).

## Offen

- Echte Figuren im neuen Format und das Export-Werkzeug dafür (Master-PNGs →
  zugeschnittene Ebenen + `figur.json`).
- Gerätetest: Maske, Grafikspeicher, Ladezeit mit zehn Körpern.
- Kante der Maske: wirkt sie gestuft, folgt ein Shader mit weicher Kante (E32).
- Ob „überrascht" und Kopfschütteln einen Tag bekommen (E23, E24).
- Prüfseite (`tools/kartenpruefung.js`) kennt `figur.json` noch nicht.
