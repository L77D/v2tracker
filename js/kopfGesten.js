/* =============================================================================
   DETAR — Kopfgesten (Rig V2, Build 114; aus dem Rig-Viewer, E22, E23):
   kurzes Nicken (`ja`), Kopf leicht gehoben (`stolz`, gehalten solange der
   Ausdruck gilt), Kopfschütteln (ohne Tag). Die Gesten addieren sich NACH
   IdleWander auf HeadPivot (Drehen) und HeadNod (Nicken); die Summe wird auf
   die Kopf-Grenzwinkel der Figur begrenzt.
   ============================================================================= */
import { FACE, IDLE } from "./config.js";
import { kopfGrenzen } from "./figurVorlage.js";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class KopfGesten {
  constructor(nodes) {
    this.nodes = nodes;
    this.liste = [];
    this.heben = 0;
    this.hebenZiel = 0;
  }
  start(name) {
    if (name === "nicken" || name === "schuetteln") this.liste.push({ name, t: 0, p: 0 });
  }
  /* Kopf gehoben halten (Ausdruck „stolz") bzw. wieder lösen. */
  halteHeben(an) { this.hebenZiel = an ? 1 : 0; }
  reset() { this.liste = []; this.heben = 0; this.hebenZiel = 0; }
  tick(dt) {
    let yaw = 0, pitch = 0;
    for (const g of this.liste) {
      g.t += dt;
      if (g.name === "nicken") {
        g.p = g.t / FACE.gestureSec;
        if (g.p < 1) pitch += FACE.nodAmp * Math.sin(Math.PI * g.p);
      } else {
        g.p = g.t / (FACE.gestureSec * 2.4);
        if (g.p < 1) yaw += FACE.shakeAmp * Math.sin(g.p * Math.PI * 5) * Math.sin(Math.PI * g.p);
      }
    }
    this.liste = this.liste.filter((g) => g.p < 1);
    this.heben += (this.hebenZiel - this.heben) * Math.min(1, dt * 8);
    pitch -= FACE.liftAmp * this.heben; // Aufblick = negativ auf HeadNod.rotation.x
    if (yaw === 0 && pitch === 0) return;
    const G = kopfGrenzen(this.nodes.rig, IDLE), n = this.nodes;
    n.HeadPivot.rotation.y = clamp(n.HeadPivot.rotation.y + yaw, -G.yaw, G.yaw);
    n.HeadNod.rotation.x = clamp(n.HeadNod.rotation.x + pitch, -G.pitch, G.pitch);
  }
}
