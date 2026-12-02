/* =============================================================================
   DETAR — Gesicht des Rig V2 (Build 114; aus dem Rig-Viewer, E17–E19, E23,
   E28): drei Kanäle statt dreier ganzer Gesichter — Augen (zwei Bilder,
   Blinzeln in jeder Blickstellung), Brauen (je Seite ein Bild, Zustände als
   Bewegung, springen direkt) und Mund (Ruhemund des Ausdrucks, beim Reden im
   Wechsel mit „offen"). Der Ausdruck kommt aus dem Dialog-Tag (js/ausdruck.js).

   Gleiche Schnittstelle wie der FaceAnimator der Legacy-Figur (setTalking,
   tick, holdFace, showFace, talking, blinkActive), dazu setAusdruck(tag).
   Besitzt Blick und Kopfgesten und tickt sie mit: im Render-Loop steht dieser
   Tick NACH IdleWander (experience.js), die Gesten addieren sich also auf die
   Kopfhaltung des Wanderns.

   Fehlt einer Figur ein Bild (augen_zu, ein Mund, die Brauen), bleibt der
   Kanal beim vorhandenen Bild bzw. leer — Pflicht sind nur Körper und Kopf.
   ============================================================================= */
import { FACE } from "./config.js";
import { rand } from "./util.js";
import { BRAUEN_FORM, TAG_TABELLE, ausdruckZeile, tagName } from "./ausdruck.js";
import { Blick } from "./blick.js";
import { KopfGesten } from "./kopfGesten.js";

const spiegel = (p) => ({ dy: p.dy, rot: -p.rot, sy: p.sy });

export class Gesicht {
  constructor(nodes) {
    this.nodes = nodes;
    this.blick = new Blick(nodes);
    this.gesten = new KopfGesten(nodes);
    this.talking = false;
    this.holdFace = null;       // "talk" = Mund offen halten (Figur-Sprung)
    this.talkTimer = 0;
    this.talkOpen = false;
    this.blinkActive = false;
    this.blinkElapsed = 0;
    this.seite = -1;            // Seite der gehobenen Braue bei „schief" (E19)
    this.gruss = 0;
    this.zeile = TAG_TABELLE.neutral;
    this.blinkTimer = this.randBlinkInterval();
    this.setAusdruck("neutral");
  }
  /* Ausdruck aus dem Dialog-Tag (alt oder neu) oder freier Ausdruck. */
  setAusdruck(name) {
    const zeile = ausdruckZeile(name);
    this.ausdruck = name;
    this.zeile = zeile;
    this.seite = Math.random() < 0.5 ? -1 : 1;
    this.gruss = zeile.brauen === "gruss" ? FACE.browGreetSec : 0;
    const pose = this.nodes.rig.posen[tagName(name)];
    this.blick.setProgramm(zeile.blick, pose && pose.zeigt);
    this.gesten.halteHeben(zeile.geste === "heben");
    if (zeile.geste === "nicken" || zeile.geste === "schuetteln") this.gesten.start(zeile.geste);
  }
  setTalking(value) {
    this.talking = value;
    this.talkTimer = 0;
    if (!value) this.talkOpen = false;
  }
  /* Replay-Reset (Dev-Panel). */
  reset() {
    this.setTalking(false);
    this.holdFace = null;
    this.blinkActive = false;
    this.gesten.reset();
    this.blick.reset();
    this.setAusdruck("neutral");
    this.apply();
  }
  showFace() { this.apply(); } // Schnittstelle des Legacy-FaceAnimators (figureJump.js)
  randBlinkInterval() {
    return rand(FACE.blinkIntervalMin, FACE.blinkIntervalMax) * (this.zeile.blinzeln || 1);
  }
  tick(dt) {
    if (this.talking) {
      this.talkTimer -= dt * 1000;
      if (this.talkTimer <= 0) { this.talkOpen = !this.talkOpen; this.talkTimer = FACE.talkFrameMs; }
    }
    if (this.blinkActive) {
      this.blinkElapsed += dt;
      if (this.blinkElapsed >= FACE.blinkDuration) { this.blinkActive = false; this.blinkTimer = this.randBlinkInterval(); }
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) { this.blinkActive = true; this.blinkElapsed = 0; }
    }
    if (this.gruss > 0) this.gruss -= dt;
    this.blick.tick(dt);
    this.gesten.tick(dt);
    this.apply();
  }
  apply() {
    const n = this.nodes, z = this.zeile, H = n.rig.leinwand[1];
    // Augen
    const zu = this.blinkActive && !!n.eyes.zu;
    if (n.eyes.neutral) n.eyes.neutral.visible = !zu;
    if (n.eyes.zu) n.eyes.zu.visible = zu;
    // Brauen: Gruß = kurz „hoch", dann neutral
    const brauen = this.gruss > 0 ? "hoch" : (z.brauen === "gruss" ? "neutral" : z.brauen);
    const form = BRAUEN_FORM[brauen] || BRAUEN_FORM.neutral;
    const zx = this.blick.ziel.x;
    if (zx < -0.15) this.seite = -1; else if (zx > 0.15) this.seite = 1;
    // „schief" ist links gehoben definiert; Blick nach rechts → Seiten tauschen (E19)
    const gespiegelt = brauen === "schief" && this.seite > 0;
    const ziel = gespiegelt ? { l: spiegel(form.r), r: spiegel(form.l) } : form;
    for (const s of ["l", "r"]) {
      const m = n.brows[s];
      if (!m) continue;
      m.position.y = m.userData.basis.y - ziel[s].dy / H;
      m.rotation.z = -(ziel[s].rot * Math.PI) / 180;
      m.scale.y = ziel[s].sy;
    }
    // Mund: fehlt der Zustand, bleibt der Ruhemund bzw. „neutral"
    const offen = this.holdFace === "talk" || (this.talking && this.talkOpen);
    let mund = offen && n.mouths.offen ? "offen" : z.mund;
    if (!n.mouths[mund]) mund = "neutral";
    for (const k of Object.keys(n.mouths)) n.mouths[k].visible = k === mund;
    this.status = { brauen, gespiegelt, mund, augen: zu ? "zu" : "neutral" };
  }
}
