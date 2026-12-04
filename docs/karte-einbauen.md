# DETAR — Karte einbauen

Stand 13.10.2026. Wie eine Karte aus `dialog.json` und Faktenblatt in die App
kommt. Bis 13.10.2026 Abschnitt „Einbau“ in `docs/dialog-regelwerk.md`; das
Regelwerk endet seitdem mit der Abgabe von `dialog.json` und Faktenblatt.

## Ablauf

Eine Karte besteht aus zwei Dateien (seit Build 72, 2026-10-08): `daten.json`
(Kartendaten) und `dialog.json` (Dialog). Produktionskarten heißen nach ihrer
Nummer: `karten/001/`, Aufruf `?k=001`.

1. Ordner `karten/<nr>/` anlegen (Vorlage: `Vorlagen/_Karte/Export/NNN/` im
   Projektordner) und `daten.json` setzen — nur diese Felder:

   | Feld | Inhalt |
   |---|---|
   | `format` | 2 |
   | `id` | Kartennummer, dreistellig (`"001"`) |
   | `profession` | Beruf oder Studiengang, Schreibweise Regelwerk A7, z. B. „Elektroniker*in für Betriebstechnik" oder „Elektro- und Informationstechnik – duales Studium" |
   | `company` | Firmenname (für `{firma}` und den Splash) |
   | `companyLogo` | `logo.webp` (fehlt in der Public-Fassung automatisch) |
   | `companyNeutral` | „der Betrieb" (Notnagel, falls `{firma}` in der Public-Fassung steht) |
   | `idleReturnMs` | Haltezeit nach einem Text, Standard 16000 |
   | `vorschau` | `vorschau.jpg` (Kartenbild für `?desktop`) |
   | `figur` | `posen` (Pose → Bild, `idle` Pflicht), `kopf`, `gesicht` (`neutral`, `blink`, `talk`) — Format 2. Format 3 (Rig V2, Build 114): Pfad der `figur.json`, s. `docs/figur-rig.md` |
   | `designs` | je Fassung ein Erkennungsbild: `id`, `fassung` (`schule`/`firma`/`public`, fehlt = `firma`), `name`, `target`, `breiteMm` (63), `qr` (nur Testdrucke: Link wie im gedruckten QR-Code), `notiz` |

   - Pfade gelten relativ zum Kartenordner `karten/<nr>/`.
   - Drei Fassungen, drei Kartenbilder (seit Build 116): `?k=<nr>` nimmt das
     erste Design mit `"fassung": "schule"` (Schulkarte: ohne Link-Frage, ohne
     Firmenblock im Splash), `?k=<nr>B` das erste mit `"fassung": "firma"`
     (Business: Logo und Link-Frage), `?k=<nr>P` das erste mit
     `"fassung": "public"` (Karte ohne Logo, neutrale Texte). Fehlt das Design
     einer Fassung, gilt das erste Design der Karte. Seriennummern gehören
     nicht hierher — sie sind nur intern vermerkt (Projektordner).
   - Figur: Die Ebenen kommen direkt aus dem Grafikprogramm in `figur/` — WebP
     mit Transparenz, alle Ebenen auf derselben Fläche 768 × 1152 px
     (Halsgelenk ~36 % von oben, Fußpunkt ~98 %). Exportnamen: `body_idle`
     (Pflicht), `body_<tag>` je weitere Pose (Tag-Namen aus A11), `head`,
     `face_neutral`, `face_blink`, `face_talk`. Ungenutzte Posen aus `posen`
     streichen.
2. Den geprüften Dialogteil als `dialog.json` daneben legen (`art`, `persona`,
   `firmenbegriffe`, `themen`, `initial`, `greeting`, `asks`, `questions`,
   `reentry`).
3. Karte in `karten/katalog.json` eintragen. Kartenbilder fürs Tracking:
   `docs/kartendesigns.md`.
4. Prüfseite mit `?k=<id>` laufen lassen — keine Fehler.
5. Am Handy durchspielen: Schulfassung (`?k=<nr>`), Business-Fassung (`?k=<nr>B`) und Public-Fassung (`?k=<nr>P`).

## Skill „detar-karte“: kennt die Schulfassung noch nicht (Stand 2026-12-04)

Der Skill „detar-karte“ (Claude-Plugin; baut und prüft eine Karte für
`L77D/detar-temp`) ist auf dem Stand vor Build 116 und kennt nur die Fassungen
`firma` und `public`. Seine Quelle liegt in keinem der Repos (laut seinem
README unter `detar-temp/.claude/skills/detar-karte/`, dort gibt es das
Verzeichnis nicht) — er muss dort nachgezogen werden, wo das Plugin gepflegt
wird. Bis dahin gilt:

| Stelle im Skill | Stand | Soll |
|---|---|---|
| `scripts/check-card.mjs`, Prüfung der Designs („fassung must be "firma" or "public"“) | meldet `"fassung": "schule"` als **Fehler** — Karte 001 in `detar-temp` fällt damit durch | `schule`, `firma`, `public` zulassen |
| `scripts/check-card.mjs`, Warnung „No design with fassung "firma" — ?k=<id> falls back to the first design“ | geht davon aus, dass `?k=<nr>` die Firmenfassung ist | `?k=<nr>` = Schule (Design `schule`), `?k=<nr>B` = Business (Design `firma`), `?k=<nr>P` = Public; je Fassung warnen, wenn ihr Design fehlt |
| `scripts/check-card.mjs`, Warnung zur Karten-Id („the public edition ?k=<nr>P only works for numbers“) | nennt nur P | auch B gilt nur hinter einer Nummer; Karten mit Namen laufen als Firmenfassung |
| `SKILL.md` („The first design in the list is the default for ?k=<id>“, „A public edition needs … a second design“) | zwei Fassungen | drei Fassungen, je ein Kartenbild; Standard für `?k=<nr>` ist das erste Design mit `"fassung": "schule"` |
| `references/formate.md`, `designs[]` (`fassung`: `firma` \| `public`) und das Beispiel | zwei Werte | `schule` \| `firma` \| `public` |

Solange der Skill nicht angepasst ist: den Fehler zu `"fassung": "schule"`
als bekannt übergehen und die Karte mit `tools/kartenpruefung.html` bzw. den
Tests dieses Repos prüfen — die kennen alle drei Fassungen. Regeln der Engine:
`CLAUDE.md` → „Editionen“.
