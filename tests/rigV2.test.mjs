/* Rig V2 (Build 114, 2026-12-02): Rig-Daten, Tabellen Tag → Ausdruck,
   Ersatzkette der Posen, Rig-Aufbau aus zugeschnittenen Ebenen (Knotenbaum als
   Snapshot), Gesicht in Kanälen, Blick, Kopfgesten, IdleWander mit Rig-Daten,
   CardController mit Pose + Ausdruck. Grundlage ist die Testkarte karten/rig/
   (Master-Figur aus dem Rig-Viewer, tools/master-figur-export.mjs).
   three.js läuft in Node; Texturen lädt eine document-Attrappe (kein Bild). */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.js";
import { leseJson } from "./karte.mjs";
import { pruefeSnapshot, mitZufall } from "./snapshot.mjs";

globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) };
globalThis.location = { href: "https://x.test/v2tracker/index.html" };
globalThis.window = {};
const { FIGUR_VORLAGE, rigDaten, kopfGrenzen, ORDNUNG, KOERPER, MUENDER } = await import("../js/figurVorlage.js");
const { TAGS, ALT_TAGS, TAG_TABELLE, BRAUEN_FORM, tagName, ausdruckZeile } = await import("../js/ausdruck.js");
const { POSES, poseFor, IDLE, FACE, SCENE } = await import("../js/config.js");
const { buildRig, applyRigDaten, applyNodAxis } = await import("../js/rig.js");
const { figurV2 } = await import("../js/kartenLader.js");
const { Gesicht } = await import("../js/gesicht.js");
const { IdleWander, roamHalf } = await import("../js/idleWander.js");
const { CardController } = await import("../js/cardController.js");
const { benoetigtePosen } = await import("../js/experience.js");
const { sound } = await import("../js/sound.js");

const figurJson = () => leseJson("karten/rig/figur/figur.json");
const figur = (json = figurJson()) => figurV2(json, "https://x.test/v2tracker/karten/rig/figur/figur.json").figur;
const baue = (json, opts) => { const root = new THREE.Group(); return { root, nodes: buildRig(root, figur(json), opts) }; };
const p3 = (o) => [o.position.x, o.position.y, o.position.z];

test("Rig-Daten: Vorlage = Master-Figur, eine Figur gibt nur Abweichungen an", () => {
  const r = rigDaten({ hals: [290, 300], augen: { bereich: [2, 3] }, blase: { ueber: 10 }, posen: { zeigen: { zeigt: "links" } }, groesse: null });
  assert.deepEqual(r.hals, [290, 300]);
  assert.deepEqual(r.augen, { mitte: [288, 207], bereich: [2, 3] }, "verschachtelte Blöcke feldweise");
  assert.deepEqual(r.blase, { x: 288, ueber: 10, skalierung: 1.06 });
  assert.equal(r.groesse, 1, "null = Vorlage");
  assert.equal(r.posen.zeigen.zeigt, "links");
  assert.deepEqual(FIGUR_VORLAGE.hals, [288, 295], "Vorlage unverändert");
  assert.deepEqual(rigDaten(), FIGUR_VORLAGE);
  // Kopf-Grenzen: Figur in Grad, ohne Rig-Daten die globalen Werte
  const g = kopfGrenzen(r, IDLE);
  assert.ok(Math.abs(g.yaw - (29 * Math.PI) / 180) < 1e-12 && Math.abs(g.pitch - (20 * Math.PI) / 180) < 1e-12);
  assert.deepEqual(kopfGrenzen(null, IDLE), { yaw: IDLE.headLookMax, pitch: IDLE.headPitchMax });
});

test("Tags: zehn kurze Tags, alte Namen aus dialog.json werden übersetzt, jede Zeile ist vollständig", () => {
  assert.equal(TAGS.length, 10);
  assert.deepEqual(Object.keys(TAG_TABELLE), TAGS);
  for (const [alt, neu] of Object.entries(ALT_TAGS)) { assert.ok(TAGS.includes(neu), alt); assert.equal(ausdruckZeile(alt), TAG_TABELLE[neu]); }
  for (const z of Object.values(TAG_TABELLE)) {
    assert.ok(z.brauen === "gruss" || BRAUEN_FORM[z.brauen], z.brauen);
    assert.ok(MUENDER.includes(z.mund), z.mund);
    assert.ok(["", "nicken", "heben"].includes(z.geste));
  }
  assert.equal(tagName("zweihaendig"), "reden");
  assert.equal(ausdruckZeile("gibtsnicht"), TAG_TABELLE.neutral);
  assert.equal(ausdruckZeile("ueberrascht").mund, "rund");
  // Jeder Tag der Dialoge im Repo hat eine Zeile (dialog.json bleibt unverändert, E5)
  for (const k of ["000", "rig"]) {
    const tags = JSON.stringify(leseJson("karten/" + k + "/dialog.json")).match(/"tag":"(\w+)"/g).map((t) => t.slice(7, -1));
    for (const t of tags) assert.ok(TAG_TABELLE[tagName(t)], k + ": " + t);
  }
});

test("Ersatzkette der Posen: Name → kurzer Tag → Ersatz (drei Körper) → neutral → idle", () => {
  const v2 = Object.fromEntries(KOERPER.map((k) => [k, 1]));
  const drei = { idle: 1, affirm: 1, think: 1 };
  for (const t of TAGS) assert.equal(poseFor(t, v2), t === "muede" ? "neutral" : t, t);
  assert.equal(poseFor("erklaeren", v2), "reden");
  assert.equal(poseFor("zweihaendig", v2), "reden");
  assert.equal(poseFor("idle", v2), "neutral");
  assert.equal(poseFor("gibtsnicht", v2), "neutral");
  // Figuren im Format 2: dieselbe Zuordnung wie bis Build 113
  const bis113 = { neutral: "idle", erklaeren: "idle", halten: "idle", zweihaendig: "idle", winken: "affirm", bestaetigen: "affirm", stolz: "affirm", zeigen: "affirm", denken: "think", schulterzucken: "think", erschoepft: "think" };
  for (const [tag, pose] of Object.entries(bis113)) assert.equal(poseFor(tag, drei), pose, tag);
  assert.equal(poseFor("erklaeren", { idle: 1, erklaeren: 1 }), "erklaeren", "Sonderpose mit genau dem Tag-Namen gewinnt");
  assert.deepEqual(Object.keys(POSES).sort(), [...TAGS].sort());
});

test("figurV2: Pfade relativ zur figur.json, Pflicht-Ebenen, Posenliste", () => {
  const f = figur();
  assert.equal(Object.keys(f.ebenen).length, 21);
  assert.deepEqual(Object.keys(f.posen), KOERPER);
  assert.ok(Object.values(f.ebenen).every((e) => e.url.startsWith("https://x.test/v2tracker/karten/rig/figur/") && e.rect.length === 4));
  assert.match(figurV2({ ebenen: {} }, "https://x.test/").fehler, /koerper_neutral/);
  assert.match(figurV2({ ebenen: { kopf: { bild: "k.webp", rect: [0, 0, 0, 5] } } }, "https://x.test/").fehler, /kopf/);
});

test("Rig-Aufbau: Knotenbaum, Lage der Ebenen und Zeichenreihenfolge (Snapshot)", () => {
  const { root, nodes } = baue();
  root.updateMatrixWorld(true);
  const welt = (o) => o.getWorldPosition(new THREE.Vector3()).toArray();
  const liste = (obj) => Object.fromEntries(Object.entries(obj).map(([k, m]) => [k, { welt: welt(m), ordnung: m.renderOrder, sichtbar: m.visible, breite: m.geometry.parameters.width, hoehe: m.geometry.parameters.height }]));
  pruefeSnapshot("rigV2.aufbau", {
    FigureRoot: { pos: p3(nodes.FigureRoot), scale: nodes.FigureRoot.scale.x }, HeadPivot: p3(nodes.HeadPivot), HeadNod: p3(nodes.HeadNod),
    FaceRoot: p3(nodes.FaceRoot), BubbleRoot: { pos: p3(nodes.BubbleRoot), scale: nodes.BubbleRoot.scale.x }, home: nodes.FIGURE_HOME.pos.toArray(),
    koerper: liste(nodes.bodies), kopf: liste({ kopf: nodes.Head }), augen: liste(nodes.eyes), brauen: liste(nodes.brows), mund: liste(nodes.mouths),
    maske: liste({ maske: nodes.maske.mesh, leer: nodes.maske.leer }),
  });
  // Füße stehen auf der Karte: Unterkante des Körpers = y 0 (2 px Rand der Leinwand)
  const b = nodes.bodies.neutral, s = nodes.FigureRoot.scale.x;
  assert.ok(Math.abs((b.position.y - b.geometry.parameters.height / 2) * s) < 1e-12);
  assert.equal(nodes.FigureRoot.scale.x, 0.12759215518606418 * SCENE.figureScale);
  assert.deepEqual(Object.keys(nodes.bodies), KOERPER);
  assert.deepEqual(Object.keys(nodes.mouths), MUENDER);
  assert.deepEqual(nodes.tapMeshes, [...Object.values(nodes.bodies), nodes.Head]);
  assert.equal(nodes.v2, true);
  applyNodAxis(nodes); // Legacy-Regler des Dev-Panels: ohne Wirkung
  assert.ok(Math.abs(nodes.HeadNod.position.y - 45 / 864) < 1e-12);
});

test("Gesichtsmaske: Stencil schreiben (leer 0 → Maske 1), nur Augen/Brauen/Mund werden beschnitten", () => {
  const { nodes } = baue();
  const { mesh, leer } = nodes.maske;
  for (const m of [mesh, leer]) {
    assert.equal(m.material.colorWrite, false); assert.equal(m.material.stencilWrite, true); assert.equal(m.material.transparent, true);
    assert.equal(m.material.stencilFunc, THREE.AlwaysStencilFunc); assert.equal(m.material.stencilZPass, THREE.ReplaceStencilOp);
  }
  assert.equal(leer.material.stencilRef, 0); assert.equal(mesh.material.stencilRef, 1);
  assert.ok(mesh.material.alphaMap && mesh.material.alphaTest === 0.5);
  assert.ok(ORDNUNG.kopf < leer.renderOrder && leer.renderOrder < mesh.renderOrder && mesh.renderOrder < ORDNUNG.augen);
  const teile = [...Object.values(nodes.eyes), ...Object.values(nodes.brows), ...Object.values(nodes.mouths)];
  assert.equal(teile.length, 9);
  for (const m of teile) { assert.equal(m.material.stencilFunc, THREE.EqualStencilFunc); assert.equal(m.material.stencilRef, 1); assert.equal(m.material.stencilWrite, true); }
  for (const m of [nodes.Head, ...Object.values(nodes.bodies)]) assert.equal(m.material.stencilWrite, false);
  // Maske hängt am Kopf, nicht am Blick
  assert.equal(mesh.parent, nodes.HeadNod); assert.equal(nodes.eyes.neutral.parent, nodes.EyesRoot);
});

test("Optionale Ebenen: nur Körper + Kopf; fehlende brauen_r = brauen_l gespiegelt; Körper nach Bedarf; kopf_hinten/kopf_vorne", () => {
  const j = figurJson();
  const nur = { leinwand: j.leinwand, ebenen: { koerper_neutral: j.ebenen.koerper_neutral, kopf: j.ebenen.kopf } };
  const karg = baue(nur).nodes;
  assert.equal(karg.maske, null); assert.deepEqual(Object.keys(karg.eyes), []); assert.deepEqual(Object.keys(karg.mouths), []);
  const g = mitZufall(1, () => new Gesicht(karg));
  for (const t of TAGS) { g.setAusdruck(t); g.setTalking(true); g.tick(0.2); } // läuft ohne Gesichtsteile durch

  delete j.ebenen.brauen_r; delete j.ebenen.maske;
  j.ebenen.kopf_hinten = { bild: "zopf.webp", rect: [300, 100, 120, 400] };
  j.ebenen.kopf_vorne = { bild: "bart.webp", rect: [250, 220, 80, 60] };
  const { nodes } = baue(j, { posen: ["neutral", "idle", "reden", "reden2"] });
  assert.deepEqual(Object.keys(nodes.bodies), ["neutral", "reden", "reden2"]);
  const l = nodes.brows.l, r = nodes.brows.r;
  assert.equal(r.scale.x, -1);
  const mitte = (288 - 288) / 864; // Gesichtsmitte relativ zum Hals
  assert.ok(Math.abs((l.position.x + r.position.x) / 2 - mitte) < 1e-12 && l.position.y === r.position.y);
  assert.equal(nodes.eyes.neutral.material.stencilWrite, false, "ohne Maske kein Beschnitt");
  assert.equal(nodes.KopfHinten.renderOrder, ORDNUNG.kopfHinten); assert.ok(nodes.KopfHinten.position.z < 0);
  assert.equal(nodes.KopfHinten.parent, nodes.HeadNod); assert.equal(nodes.KopfVorne.renderOrder, ORDNUNG.vorne);
  // Rig-Daten ändern und neu anwenden: nur die Drehpunkte wandern, die Grafik bleibt stehen
  const { root: root2, nodes: n2 } = baue();
  root2.updateMatrixWorld(true);
  const vorher = n2.Head.getWorldPosition(new THREE.Vector3());
  n2.rig.nickAchse = 200; n2.rig.hals = [288, 310]; applyRigDaten(n2); root2.updateMatrixWorld(true);
  assert.ok(vorher.distanceTo(n2.Head.getWorldPosition(new THREE.Vector3())) < 1e-12);
});

test("Gesicht: Ausdruck je Tag, Mundtakt, Brauen-Gruß, Spiegeln von „schief“, Blick gleitet in der Blickgrenze (Snapshot)", () => {
  const { nodes } = baue();
  const verlauf = mitZufall(7, () => {
    const g = new Gesicht(nodes);
    const out = [];
    for (const tag of [...TAGS, "erklaeren", "ueberrascht"]) {
      g.setAusdruck(tag); g.setTalking(true);
      for (let i = 0; i < 90; i++) {
        if (i === 45) g.setTalking(false);
        nodes.HeadPivot.rotation.y = 0; nodes.HeadNod.rotation.x = 0; // wie IdleWander davor
        g.tick(1 / 60);
        const e = nodes.EyesRoot.position;
        assert.ok(Math.hypot(e.x / (4 / 864), e.y / (6 / 864)) <= 1 + 1e-9, "Augen in der Blickgrenze");
        if (i % 15 === 14) out.push([tag, i, g.status.brauen, g.status.gespiegelt, g.status.mund, g.status.augen, e.x, e.y,
          nodes.brows.l.position.y - nodes.brows.l.userData.basis.y, nodes.brows.l.rotation.z, nodes.brows.r.rotation.z, nodes.brows.l.scale.y,
          nodes.HeadPivot.rotation.y, nodes.HeadNod.rotation.x]);
      }
    }
    return out;
  });
  pruefeSnapshot("rigV2.gesicht", verlauf);
  const bei = (tag, i) => verlauf.find((z) => z[0] === tag && z[1] === i);
  assert.equal(bei("winken", 14)[2], "hoch", "Gruß: erst hoch"); assert.equal(bei("winken", 44)[2], "neutral");
  assert.equal(bei("zucken", 89)[4], "unten"); assert.equal(bei("muede", 89)[2], "tief");
  assert.ok(verlauf.some((z) => z[4] === "offen") && verlauf.filter((z) => z[1] > 60).every((z) => z[4] !== "offen"), "Mund offen nur beim Reden");
  assert.ok(bei("ja", 14)[13] > 0.05, "ja: Nicken"); assert.ok(bei("stolz", 89)[13] < -0.1, "stolz: Kopf gehoben");
  assert.ok(Math.abs(bei("stolz", 89)[13]) <= (20 * Math.PI) / 180 + 1e-12);

  // Spiegeln (E19): Blick nach rechts → die rechte Braue ist die gehobene
  const g = mitZufall(3, () => new Gesicht(nodes));
  g.setAusdruck("denken"); g.blick.seite = 1; g.tick(0.5);
  assert.equal(g.status.gespiegelt, true);
  assert.ok(nodes.brows.r.position.y - nodes.brows.r.userData.basis.y > nodes.brows.l.position.y - nodes.brows.l.userData.basis.y);
  g.setAusdruck("denken"); g.blick.seite = -1; g.tick(0.5);
  assert.equal(g.status.gespiegelt, false);
  // Figur-Sprung hält den Mund offen (Schnittstelle des FaceAnimators)
  g.setAusdruck("neutral"); g.holdFace = "talk"; g.tick(0.016); assert.equal(g.status.mund, "offen");
  g.holdFace = null; g.showFace("neutral"); assert.equal(g.status.mund, "neutral");
  g.reset(); assert.deepEqual(p3(nodes.EyesRoot), [0, 0, 0]);
  assert.equal(FACE.browGreetSec, 0.4);
});

test("IdleWander mit Rig-Daten: Lauffeld aus der Fußbreite der Figur, Augen voraus, organisches Umorientieren (Snapshot)", () => {
  const { root, nodes } = baue();
  const cam = new THREE.Vector3(0.03, 0.25, 0.35);
  const frame = { worldRoot: root, getCamLocal: (out) => out.copy(cam), toLocal: (v) => root.worldToLocal(v) };
  const { halfW, halfH } = roamHalf(nodes);
  assert.ok(Math.abs(halfW - (IDLE.markerWidth / 2 - (0.46 / 2) * (576 / 864) * nodes.FigureRoot.scale.x)) < 1e-15);
  const zustaende = new Set(), impulse = [];
  const verlauf = mitZufall(11, () => {
    const g = new Gesicht(nodes);
    const w = new IdleWander(nodes, frame);
    w.blick = { setImpuls: (x, d) => { impulse.push(x); g.blick.setImpuls(x, d); } };
    const out = [];
    for (let i = 0; i < 3000; i++) {
      if (i === 1200) w.setBusy(true);
      if (i === 1300) { w.setBusy(false); w.setAttending(true); }
      if (i === 1500) w.setLively(true);
      if (i === 1800) cam.set(-0.2, 0.2, 0.25);
      if (i === 2000) w.setLively(false);
      if (i === 2100) w.setAttending(false);
      if (i === 2400) cam.set(0.25, 0.2, -0.2);
      w.tick(1 / 60); g.tick(1 / 60);
      zustaende.add(w.state);
      const p = nodes.FigureRoot.position;
      assert.ok(Math.abs(p.x) <= halfW + 1e-12 && Math.abs(p.z) <= halfH + 1e-12, "Tick " + i);
      assert.ok(Math.abs(nodes.HeadPivot.rotation.y) <= (29 * Math.PI) / 180 + 1e-9, "Kopf-Grenzwinkel der Figur");
      if (i % 15 === 0) out.push([i, w.state, p.x, p.z, nodes.FigureRoot.rotation.y, nodes.HeadPivot.rotation.y, nodes.HeadNod.rotation.x, nodes.EyesRoot.position.x]);
    }
    return out;
  });
  pruefeSnapshot("rigV2.idleWander", verlauf);
  assert.ok(["bop", "walk", "look_around", "face_cam", "look_cam"].every((s) => zustaende.has(s)), [...zustaende].join(","));
  assert.ok(impulse.length > 0 && impulse.every((x) => x === 1 || x === -1), "Umschauen: Augen-Impuls");
  assert.equal(nodes.FigureRoot.position.y, 0);
});

test("CardController: Tag setzt Pose UND Ausdruck; reden wechselt mit reden2; Ruhe = neutral", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { nodes } = baue();
  const karte = { ...leseJson("karten/rig/dialog.json"), ...leseJson("karten/rig/daten.json"), figur: figur() };
  const ausdruecke = [];
  const face = mitZufall(2, () => new Gesicht(nodes));
  const orig = face.setAusdruck.bind(face);
  face.setAusdruck = (tag) => { ausdruecke.push(tag); orig(tag); };
  const leer = () => {};
  const bubble = { hide: leer, skip: leer, paginate: (x) => [x], setText: (x, done) => { bubble.done = done; } };
  const wander = { reset: leer, setBusy: leer, setAttending: leer, setLively: leer };
  const menu = new Proxy({ phase: "x" }, { get: (o, k) => (k in o ? o[k] : leer) });
  const altOpen = sound.bubbleOpen; sound.bubbleOpen = leer;
  try {
    const c = new CardController({ card: karte, nodes, bubble, face, wander, activation: { cancel: leer, prime: leer, play: (cb) => cb(), playOut: (cb) => cb() }, menu, fx: null });
    const pose = () => Object.entries(nodes.bodies).filter(([, b]) => b.visible).map(([k]) => k).join();
    assert.equal(pose(), "neutral");
    c.phase = "live";
    const sag = (tag) => { c.say("Text", tag, leer); return pose(); };
    assert.equal(sag("winken"), "winken");
    assert.deepEqual([sag("erklaeren"), sag("erklaeren"), sag("reden"), sag("zweihaendig")], ["reden", "reden2", "reden", "reden2"]);
    assert.equal(sag("erschoepft"), "neutral", "muede hat keinen eigenen Körper");
    assert.equal(face.zeile.brauen, "tief");
    assert.equal(sag("schulterzucken"), "zucken");
    assert.deepEqual(ausdruecke.slice(-2), ["erschoepft", "schulterzucken"]);
    bubble.done(); t.mock.timers.tick(2100); // Lebendig-Phase: zurück in die Ruhe
    assert.equal(pose(), "neutral"); assert.equal(ausdruecke.at(-1), "neutral"); assert.equal(face.zeile.mund, "neutral");
    c.clearTimers();
  } finally { sound.bubbleOpen = altOpen; }
  assert.deepEqual(benoetigtePosen(karte).sort(), ["denken", "idle", "ja", "neutral", "reden", "reden2", "stolz", "winken", "zeigen", "zucken"]);
  assert.deepEqual(benoetigtePosen({ ...leseJson("karten/000/dialog.json"), ...leseJson("karten/000/daten.json") }).sort(), ["affirm", "idle", "neutral", "think"]);
});
