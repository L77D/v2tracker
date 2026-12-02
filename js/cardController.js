/* =============================================================================
   DETAR — CardController: das Gehirn. Choreographie (Stand 2026-09-03):
   Karte gefunden → AKTIVIER-PHASE (gelbe Eck-Marker auf der Karte, „Karte
   gefunden / Tipp sie an!") → Tap auf die Karte → Marker ploppen (bleiben seit Build 99 auf den Ecken) → Pop-In → Begrüßung (Typewriter)
   → Menü fährt ein → HUB (Themen → Fragen) → Antwort → ggf. Weiter-Schritt
   → ggf. Rückfrage der Figur (nach der 1. und 3. Antwort) → zurück in den Hub
   → Ausstieg „Ich muss weiter" → Fazit-Rückfrage → Verabschiedung → Figur
   klappt in die Karte → RUHEZUSTAND → Tap auf die Karte → Wiedereinstieg
   (beiläufige Zeile, kein zweites Hallo) → Hub im alten Zustand.

   Der Gesprächszustand liegt in DialogEngine (js/dialogEngine.js); hier
   liegen Sprechen (Seiten + Weiter), Posen, Menü-Phasen und die Figur.
   Ablauf und Regeln: Dialogsystem/DETAR_Dialogsystem.md, Abschnitt 6.
   Weiter-Knopf an genau drei Stellen: zwischen zwei Seiten, vor einer
   Rückfrage, vor dem Öffnen eines Links (Nutzergeste für window.open).

   Phasen: waiting → attract → intro → live → resting (Karte ruht) → live …
   ============================================================================= */
import { CHOREO, ACTFX, poseFor } from "./config.js";
import { sound } from "./sound.js";
import { DialogEngine } from "./dialogEngine.js";

export class CardController {
  /* onRescan(done): Dev-Replay — der Aufrufer zeigt den Suchrahmen und ruft
     done() nach seiner Verzögerung (experience.js; Stufe 3e: der Controller
     fasst kein DOM an). Fehlt der Hook, folgt der „Scan" sofort.
     onSearch(on): Suchrahmen + „Halte auf die Karte" an/aus (Build 99) — nach
     CHOREO.trackingLostMs Verlust an, beim Fund sofort aus (arSession.js). */
  constructor({ card, nodes, bubble, face, wander, activation, menu, fx, onRescan = null, onSearch = null }) {
    this.data = card;
    this.engine = new DialogEngine(card);
    this.nodes = nodes;
    this.bubble = bubble;
    this.face = face;
    this.wander = wander;
    this.activation = activation;
    this.menu = menu;
    this.fx = fx ?? null;
    this.onRescan = onRescan;
    this.onSearch = onSearch;
    this.searching = false;   // Suchrahmen nach Verlust steht (onSearch(true) gerufen)
    // Timer nach Namen (2026-09-15): idle = Lesezeit, next = automatisches
    // Weiter, lost = Menü einfrieren nach Tracking-Verlust, lively = Beginn
    // der Lebendig-Phase nach einer Antwort (2026-10-14). setT/clearT statt
    // drei Feldern mit je eigenem clearTimeout-Block.
    this.timers = {};
    this.pendingContinue = null;
    this.speaking = false;
    this.phase = "waiting";    // waiting → attract → intro → live → resting
    this.redenZwei = true;     // Rig V2: Körpervariante reden2 im Wechsel (E33), beginnt mit reden
    this.setPose("idle");
  }

  /* Replay (Dev-Panel): kompletter Reset + erneuter „Scan". */
  replay() {
    this.clearTimers();
    this.wander.setLively(false);
    this.setSearching(false);
    this.activation.cancel();
    this.fx?.stop();
    this.bubble.hide();
    this.face.setTalking(false);
    this.face.reset?.();
    this.engine.reset();
    this.menu.reset();
    this.setPose("idle");
    this.nodes.FigureRoot.position.copy(this.nodes.FIGURE_HOME.pos);
    this.nodes.FigureRoot.scale.copy(this.nodes.FIGURE_HOME.scale);
    this.wander.reset();
    this.phase = "waiting";
    // Suchrahmen wieder an + Verzögerung (CHOREO.replayRescanMs) macht der Aufrufer
    if (this.onRescan) this.onRescan(() => this.onCardSeen());
    else this.onCardSeen();
  }
  /* Timer-Verwaltung: ein laufender Timer gleichen Namens wird ersetzt. */
  setT(name, fn, ms) {
    this.clearT(name);
    this.timers[name] = setTimeout(() => { this.timers[name] = null; fn(); }, ms);
  }
  clearT(name) {
    if (this.timers[name]) { clearTimeout(this.timers[name]); this.timers[name] = null; }
  }
  clearTimers() {
    for (const name of Object.keys(this.timers)) this.clearT(name);
    this.pendingContinue = null;
  }
  /* Kompatibilität (trackingHint etc.): „schon mal gestartet?" */
  get greeted() { return this.phase !== "waiting"; }

  /* ---- Aktivierung ------------------------------------------------------ */
  /* Erster onTargetFound der Karte. Nur beim ersten Mal (Phase waiting). */
  onCardSeen() {
    if (this.phase !== "waiting" || !this.data) return;
    this.wander.setBusy(true);
    this.activation.prime(); // Figur SOFORT verstecken (kein Aufblitzen)
    if (this.fx && CHOREO.requireTap) {
      this.phase = "attract";
      sound.cardFound(); // Ping: „da ist was auf der Karte"
      this.fx.play();          // Eck-Marker auf der Karte
      this.menu.showAttract(); // „Karte gefunden / → Tipp sie an!"
      // Lokal-Prototyp: Icon springt aus dem Panel und landet auf der Karte
      if (ACTFX.hopper) this.menu.jumpIconOut(() => this.fx.landIcon());
    } else {
      this.phase = "intro";
      this.menu.hideOnboarding();
      sound.popIn();
      this.activation.play(() => this.startGreeting());
    }
  }
  /* Tap-Auswertung (js/experience.js → handleTap): in welcher Phase zählt
     welcher Tap? Karte = Aktivier-Phase und Ruhezustand, Figur = Gespräch.
     (Bis Build 86 verglich main.js die Phasen-Strings selbst.) */
  get acceptsCardTap() { return this.phase === "attract" || this.phase === "resting"; }
  get acceptsFigureTap() { return this.phase === "live"; }
  /* Tap auf die Karte (Raycast in js/experience.js): startet die Figur (attract)
     oder holt sie aus dem Ruhezustand zurück (resting). Liefert "start" /
     "reentry" / false — beim Start setzt der Aufrufer den PoseStabilizer neu
     auf (Nutzer hält still). Auch Hook onReentry des Menüs. */
  onCardTapped() {
    if (this.phase === "resting") { this.reentry(); return "reentry"; }
    if (this.phase !== "attract") return false;
    this.phase = "intro";
    this.menu.hideOnboarding();
    sound.cardTapped(); // Swoosh in den Burst hinein
    this.fx.burst(() => {
      sound.popIn();
      this.activation.play(() => this.startGreeting());
    });
    return "start";
  }
  startGreeting() {
    this.phase = "live";
    this.wander.setBusy(false);
    const g = this.data.greeting;
    const text = typeof g === "string" ? g : g.text;
    const tag = typeof g === "string" ? CHOREO.greetingPose : g.tag;
    this.say(text, tag, () => {
      sound.uiReveal(); // Chime synchron zur Menü-Einfahrt
      this.menu.revealUI(); // Begrüßung fertig getippt → JETZT fährt das Menü ein
      this.scheduleIdleReturn();
    }, { first: true });
  }

  /* ---- Sprechen ----------------------------------------------------------
     say(): paginiert und blättert mit Weiter durch; Pose aus dem Tag.
     Die Blase bleibt stehen, bis die nächste Zeile kommt oder die Lesezeit
     (idleReturn) abläuft — aber nie, solange ein Weiter-Schritt wartet. */
  say(markup, tag, onDone, opts = {}) {
    this.cancelIdleReturn();
    this.pendingContinue = null;
    this.clearT("next");
    const pages = this.bubble.paginate(markup);
    const step = (i) => {
      this.menu.clear();
      this.endLively();
      this.speaking = true;
      this.wander.setAttending(!opts.first);
      this.face.setTalking(true);
      this.setAusdruck(tag);
      // Anfangston nur auf Seite 1 (2026-10-14, Michael) — Weiterblättern bleibt still
      if (i === 0) sound.bubbleOpen();
      const label = pages.length > 1 ? (i + 1) + "/" + pages.length : ""; // Seitenzähler; Anzeige per TYPO.pageLabel (seit Build 30 aus)
      this.bubble.setText(pages[i], () => {
        this.speaking = false;
        this.face.setTalking(false);
        this.scheduleLively();
        if (i + 1 < pages.length) this.waitContinue(() => step(i + 1), "Weiter");
        else onDone?.();
      }, label);
    };
    step(0);
  }
  /* Weiterschalten nach dem Text: erzwungen (Knopf) oder automatisch. */
  advance(fn, { force = false, label = "Weiter", delay = CHOREO.continueDelayMs } = {}) {
    if (force) this.waitContinue(fn, label);
    else this.setT("next", fn, delay);
  }
  /* RPG-Muster: Text bleibt stehen, bis der Nutzer weitertippt (Knopf oder Blase). */
  waitContinue(fn, label) {
    this.pendingContinue = () => { this.pendingContinue = null; fn(); };
    this.menu.showNext(label);
  }
  /* Tap auf die Sprechblase (Raycast in js/experience.js). */
  onBubbleTapped() {
    if (this.speaking) { this.bubble.skip(); return true; }
    if (this.pendingContinue) { this.pendingContinue(); return true; }
    return false;
  }
  /* Weiter-Knopf im Menü. */
  onNext() {
    if (this.pendingContinue) this.pendingContinue();
  }

  /* ---- Hub ---------------------------------------------------------------- */
  renderHub() {
    this.pendingContinue = null;
    this.menu.showHub();
    this.scheduleIdleReturn();
  }
  onTheme(id) {
    if (this.phase !== "live" || this.speaking) return;
    this.engine.enterThema(id);
    this.menu.showThema(id);
  }
  onBack() {
    if (this.phase !== "live" || this.speaking) return;
    this.engine.leaveThema();
    this.menu.showThemen();
  }
  /* Frage aus dem Menü (auch Ausstieg-Kachel und Link-Frage). */
  answerQuestion(q) {
    if (this.phase !== "live" || this.speaking) return;
    if (typeof q === "string") q = this.engine.questionById(q);
    if (!q) return;
    const again = this.engine.markAsked(q);

    if (q.end) {
      const farewell = () => this.say(q.text, q.tag, () => {
        this.setT("next", () => this.collapse(), CHOREO.collapseDelayMs);
      });
      const fazit = this.engine.askOnExit();
      if (fazit) this.askBack(fazit, farewell); else farewell();
      return;
    }
    const nextAsk = again ? null : this.engine.askAfterAnswers();
    const after = () => {
      // Link: Seite öffnen (synchron in der Geste des Weiter-Tipps). Eine
      // fällige Rückfrage folgt trotzdem (2026-10-28, Build 112): bis Build 111
      // ging es hier direkt zurück in den Hub — war der Link die 1. oder 3.
      // Antwort, kam die Rückfrage nie (afterAnswers prüft auf Gleichheit).
      if (q.link) window.open(q.url, "_blank", "noopener");
      if (nextAsk) { this.askBack(nextAsk, () => this.backTo()); return; }
      this.backTo();
    };
    // q.wait / o.wait / r.wait: Kartenfeld „Weiter-Knopf erzwingen" — im
    // Vokabular vorgesehen, von karten/000/dialog.json heute nicht genutzt.
    this.say(q.text, q.tag, () => this.advance(after, {
      force: !!nextAsk || !!q.link || !!q.wait,
      label: q.link ? "Seite öffnen" : "Weiter",
    }));
  }
  /* Rückkehr nach einer Antwort: im Thema bleiben, bis es leer ist. */
  backTo() {
    this.engine.settleView();
    this.renderHub();
  }
  /* Rückfrage der Figur: Prompt, Auswahl, Reaktion — danach weiter mit `done`. */
  askBack(ask, done) {
    this.engine.beginAsk(ask);
    this.say(ask.prompt, ask.tag, () => {
      this.pendingContinue = null;
      this.menu.showOptions(ask.options);
      this.currentAsk = { ask, done };
    });
  }
  onOption(o) {
    if (!this.currentAsk || this.speaking) return;
    const { done } = this.currentAsk;
    this.currentAsk = null;
    this.engine.applyOption(o);
    this.say(o.reply, o.tag, () => this.advance(done, { force: !!o.wait }));
  }

  /* ---- Ausstieg / Ruhezustand / Wiedereinstieg ---------------------------- */
  /* Figur klappt in die Karte zurück; Tracking läuft weiter, Zustand bleibt. */
  collapse() {
    this.cancelIdleReturn();
    this.endLively();
    this.phase = "resting";
    this.bubble.hide();
    this.face.setTalking(false);
    this.wander.setAttending(false);
    this.wander.setBusy(true);
    this.ruhePose();
    // Karte gerade weg (Suchrahmen steht): Panel trägt gleich „Halte auf die Karte",
    // der mittige Hinweis geht (lostHintWanted ist im Ruhezustand false)
    this.menu.showIdle(this.searching);
    if (this.searching) this.onSearch?.(true);
    this.activation.playOut(() => {
      this.nodes.FigureRoot.position.copy(this.nodes.FIGURE_HOME.pos);
    }, CHOREO.collapseSec);
  }
  /* Erneuter Tap: kein zweites Hallo, sondern eine beiläufige Zeile. */
  reentry() {
    if (this.phase !== "resting") return;
    this.phase = "intro";
    this.menu.clear();
    sound.popIn();
    this.activation.play(() => {
      this.phase = "live";
      this.wander.setBusy(false);
      const r = this.engine.reenter();
      if (!r) { this.renderHub(); return; }
      this.say(r.text, r.tag, () => this.advance(() => this.renderHub(), { force: !!r.wait }));
    });
  }

  /* ---- Tracking verloren --------------------------------------------------- */
  /* Build 99 (Michael 2026-10-12): die Szene faded nach der Haltezeit des
     Trackers aus (arSession.js/SceneFade); erst nach CHOREO.trackingLostMs
     friert das Menü ein UND Suchrahmen + „Halte auf die Karte" kommen zurück
     wie am Anfang (onSearch). Im Ruhezustand trägt die Panel-Zeile den Text,
     ebenfalls erst dann (bis Build 98 wechselte sie sofort). Gilt jetzt auch
     in der Aktivier-Phase (attract). */
  onTrackingLost() {
    if (this.phase === "waiting") return;
    if (this.timers.lost) return;
    this.setT("lost", () => {
      this.menu.setFrozen(true);
      if (this.phase === "resting" && this.menu.phase === "idle") this.menu.showIdle(true);
      this.setSearching(true);
    }, CHOREO.trackingLostMs);
  }
  onTrackingFound() {
    this.clearT("lost");
    this.menu.setFrozen(false);
    if (this.phase === "resting" && this.menu.phase === "idle-lost") this.menu.showIdle(false);
    this.setSearching(false);
  }
  setSearching(on) {
    if (this.searching === on) return;
    this.searching = on;
    this.onSearch?.(on);
  }
  /* Karte-verloren-Hinweis mittig nur, wenn das Panel ihn nicht selbst trägt */
  get lostHintWanted() { return this.greeted && this.phase !== "resting"; }

  /* ---- Posen / Lesezeit ---------------------------------------------------- */
  setPose(pose) {
    // Körper je Pose aus der Karte (nodes.bodies, rig.js); unbekannt → neutral
    // (Rig V2) bzw. idle (Figuren im Format 2)
    const bodies = this.nodes.bodies;
    const name = pose in bodies ? pose : ("neutral" in bodies ? "neutral" : "idle");
    for (const [k, b] of Object.entries(bodies)) b.visible = k === name;
  }
  /* Der Dialog-Tag steuert Pose UND Ausdruck (Rig V2, Build 114, E5): Körper
     über die Ersatzkette (config.js → poseFor, auf den geladenen Körpern),
     Brauen/Mund/Blick/Kopfgeste über das Gesicht (js/gesicht.js). Figuren im
     Format 2 haben kein setAusdruck — dort bleibt es bei der Pose. Bei
     `reden` wechselt der Körper zwischen reden und reden2 (Variante, E33). */
  setAusdruck(tag) {
    const bodies = this.nodes.bodies;
    let name = poseFor(tag, bodies);
    if (name === "reden" && bodies.reden2) {
      this.redenZwei = !this.redenZwei;
      name = this.redenZwei ? "reden2" : "reden";
    }
    this.setPose(name);
    this.face.setAusdruck?.(tag);
  }
  /* Ruhe: Grundpose und neutraler Ausdruck. */
  ruhePose() {
    this.setPose("idle");
    this.face.setAusdruck?.("neutral");
  }
  /* Lesezeit nach dem Typewriter: Blase weg, Pose zurück auf idle — das Menü
     bleibt. Läuft nur im Hub, nie während ein Weiter-Schritt wartet. */
  scheduleIdleReturn() {
    // Karte vor config (2026-09-15, Michael): bis Build 60 stand CHOREO zuerst
    // in der ??-Kette, der Kartenwert (8000) konnte nie greifen.
    const delay = this.data.idleReturnMs ?? CHOREO.idleReturnMs;
    this.setT("idle", () => {
      if (this.phase !== "live" || this.speaking || this.pendingContinue) return;
      this.ruhePose();
      this.wander.setBusy(false);
      this.wander.setAttending(false);
      this.face.setTalking(false);
      this.bubble.hide();
      this.menu.clearSelection();
    }, delay);
  }
  cancelIdleReturn() { this.clearT("idle"); }
  /* Lebendig-Phase (2026-10-14, Michael): die Antwort steht doppelt so lange
     (idleReturnMs), dafür bleibt die Figur nur CHOREO.livelyAfterMs nach dem
     Tippen ruhig — dann Pose zurück auf idle und Umschauen am Platz
     (IdleWander.setLively; Gewichtsverlagerung seit Build 109 raus), noch ohne Gehen,
     weil die Blase an der Figur hängt. Gilt auch, solange ein Weiter wartet.
     Gehen erst nach der Lesezeit (scheduleIdleReturn → setAttending(false)). */
  scheduleLively() {
    this.setT("lively", () => {
      if (this.phase !== "live" || this.speaking) return;
      this.ruhePose();
      this.wander.setLively(true);
    }, CHOREO.livelyAfterMs);
  }
  endLively() {
    this.clearT("lively");
    this.wander.setLively(false);
  }
}
