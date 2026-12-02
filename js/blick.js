/* =============================================================================
   DETAR — Blick (Rig V2, Build 114; aus dem Rig-Viewer, E18, E29): die Augen
   sind zwei Bilder (neutral, zu) und GLEITEN zu einem Ziel in −1…1 je Achse,
   begrenzt auf die Blickgrenze der Figur (Ellipse rig.augen.bereich). Das Ziel
   kommt aus dem Blick-Programm des Ausdrucks (js/ausdruck.js, Spalte blick)
   oder als Impuls vom Umschauen (IdleWander: Augen zuerst, Kopf folgt).

   E29: Die Augen folgen der Kamera nicht von selbst — beim Blick „Kamera"
   folgt der KOPF (IdleWander), die Augen bleiben in Ruhelage; sonst liefen sie
   dem Kopf voraus und glitten danach zurück.
   ============================================================================= */
import { FACE, IDLE } from "./config.js";
import { rand } from "./util.js";

const MITTE = { x: 0, y: 0 };

export class Blick {
  constructor(nodes) {
    this.nodes = nodes;
    this.g = { x: 0, y: 0 };      // aktuelle Stellung
    this.ziel = { x: 0, y: 0 };   // Ziel (liest gesicht.js fürs Spiegeln der Brauen)
    this.impuls = null;
    this.setProgramm("kamera");
  }
  /* Programm des Ausdrucks; zeigt = Zeigerichtung der Pose ("links" | "rechts" | "vorn"). */
  setProgramm(name, zeigt) {
    this.prog = name;
    this.t = 0;
    this.seite = Math.random() < 0.5 ? -1 : 1;
    this.zeigZiel = zeigt === "links" ? { x: -1, y: 0 } : zeigt === "vorn" ? { x: 0, y: -0.4 } : { x: 1, y: 0 };
    this.glOn = false;
    this.glTimer = rand(1.5, 3);
  }
  /* Umschauen: die Augen gehen sofort zur Seite x (−1/1), der Kopf folgt nach IDLE.eyeLeadSec. */
  setImpuls(x, dauer) { this.impuls = { x, t: 0, dauer }; }
  programm(dt) {
    switch (this.prog) {
      case "seitlich_oben": return { x: this.seite * 0.8, y: 0.7 };
      case "unten": return { x: 0, y: -0.85 };
      case "unten_dann_kamera": return this.t < 0.9 ? { x: 0, y: -0.9 } : MITTE;
      case "zeigen_dann_kamera": return this.t < 1.0 ? this.zeigZiel : MITTE;
      case "seite_kurz": // Kamera, ab und zu kurz zur Seite
        this.glTimer -= dt;
        if (this.glTimer <= 0) {
          this.glOn = !this.glOn;
          if (this.glOn) { this.glSeite = Math.random() < 0.5 ? -1 : 1; this.glTimer = 0.5; }
          else this.glTimer = rand(2.5, 5);
        }
        return this.glOn ? { x: this.glSeite * 0.8, y: 0 } : MITTE;
      default: return MITTE; // "kamera"
    }
  }
  reset() {
    this.g.x = this.g.y = 0;
    this.impuls = null;
    this.setProgramm("kamera");
    this.nodes.EyesRoot.position.set(0, 0, 0);
  }
  tick(dt) {
    this.t += dt;
    let z = this.programm(dt);
    if (this.impuls) {
      const i = this.impuls;
      i.t += dt;
      if (i.t >= i.dauer) this.impuls = null;
      else z = { x: i.t < IDLE.eyeLeadSec + 0.35 ? i.x : i.x * 0.25, y: 0 };
    }
    const len = Math.hypot(z.x, z.y);
    this.ziel.x = len > 1 ? z.x / len : z.x;
    this.ziel.y = len > 1 ? z.y / len : z.y;
    const a = FACE.gazeTauMs <= 0 ? 1 : 1 - Math.exp(-dt / (FACE.gazeTauMs / 1000));
    this.g.x += (this.ziel.x - this.g.x) * a;
    this.g.y += (this.ziel.y - this.g.y) * a;
    const rig = this.nodes.rig;
    const H = rig.leinwand[1];
    this.nodes.EyesRoot.position.set((this.g.x * rig.augen.bereich[0]) / H, (this.g.y * rig.augen.bereich[1]) / H, 0);
  }
}
