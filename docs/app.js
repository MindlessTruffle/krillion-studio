import { createDescentEngine, tiers } from "./vendor/descent.js";

const $ = (selector, parent = document) => parent.querySelector(selector);
const root = $(".ds-root");
const ocean = $("#ocean");
const controls = $("#controls");
const panel = $("#panel");
const storageKey = "krillion-studio.games.v1";
const sample = {
  id: "first-dive",
  name: "The Daily Dive",
  timed: true,
  questions: [
    {
      prompt: "Name a creature that lives in the ocean.",
      answers: [
        { text: "Shark", tier: "plankton" },
        { text: "Octopus", tier: "rare" },
        { text: "Krill", tier: "krillion" },
      ],
    },
    {
      prompt: "Name something you might find in a shipwreck.",
      answers: [
        { text: "Gold", tier: "schooler" },
        { text: "Compass", tier: "deepcut" },
      ],
    },
    {
      prompt: "Name a fish that makes its own light.",
      answers: [
        { text: "Anglerfish", tier: "rare" },
        { text: "Lanternfish", tier: "krillion" },
      ],
    },
  ],
};
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const normalize = (value) =>
  value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
// Optimal string alignment distance also counts swapped neighbors as one typo.
function typoDistance(left, right) {
  const a = Array.from(left), b = Array.from(right);
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  let older;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1,
        previous[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    older = previous;
    previous = row;
  }
  return previous[b.length];
}
function closestAnswer(input, answers) {
  if (input.length < 3 || !/\p{L}/u.test(input)) return null;
  let best = null, bestDistance = Infinity;
  for (const answer of answers) {
    const text = normalize(answer.text);
    const limit = Math.min(input.length, text.length) >= 8 ? 2 : 1;
    if (text.length < 4 || Math.abs(text.length - input.length) > limit) continue;
    const distance = typoDistance(input, text);
    if (distance > limit || distance > bestDistance) continue;
    best = distance === bestDistance ? null : answer;
    bestDistance = distance;
  }
  return best;
}
function readLibrary() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (
      saved?.games?.length &&
      saved.games.every(
        (g) =>
          typeof g.name === "string" &&
          g.questions?.length &&
          g.questions.every(
            (q) =>
              typeof q.prompt === "string" &&
              q.answers?.length &&
              q.answers.every(
                (a) =>
                  typeof a.text === "string" && Object.hasOwn(tiers, a.tier),
              ),
          ),
      )
    )
      return saved;
  } catch {
    /* The starter also works when browser storage is unavailable. */
  }
  return { active: sample.id, games: [structuredClone(sample)] };
}
const library = readLibrary();
root.classList.toggle("hide-edit", Boolean(library.hideEdit));
const studioTitle = document.title;
function applyPresentation() {
  root.classList.toggle("presentation", Boolean(library.presentation));
  document.title = library.presentation ? "Krillion" : studioTitle;
}
applyPresentation();
let game =
  library.games.find((g) => g.id === library.active) ?? library.games[0];
let engine,
  draft,
  results = [],
  phase,
  interval,
  roundStart,
  remaining,
  noticeTimer;
function notify(message) {
  $("#notice").textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    $("#notice").textContent = "";
  }, 3200);
}
function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(library));
    return true;
  } catch {
    notify("Browser storage unavailable. This dive lasts for this session.");
    return false;
  }
}
function setPhase(value) {
  phase = root.dataset.phase = value;
}
function stopClock() {
  clearInterval(interval);
}
function initSurface() {
  stopClock();
  engine?.destroy();
  results = [];
  setPhase("intro");
  const count = game.questions.length;
  engine = createDescentEngine(ocean, {
    roundCount: count,
    tagline: game.name.toUpperCase(),
    subline:
      count +
      (count === 1 ? " prompt" : " prompts") +
      (game.timed ? " · 25 seconds each" : " · untimed") +
      " · rarer answers sink deeper",
  });
  engine.intro();
  $(".ds-title").setAttribute("role", "heading");
  $(".ds-title").setAttribute("aria-level", "1");
  controls.innerHTML = `<section class="ds-intro"><div class="ds-intro-inner">
    <details class="ds-howto"><summary>how to play</summary><ul><li>Type one answer for each prompt.</li><li>Every point sinks you 10 metres.</li><li class="author-only">Edit this dive to set its questions, answers and rarity tiers.</li></ul></details>
    <div class="intro-actions"><button class="edit-promo" data-action="edit"><small>Custom dive</small><span class="sprite"><img src="assets/gen/party/puffer-0.png" alt=""></span>Edit this dive</button>
    <button class="ds-begin-btn" data-action="play" aria-label="Play · Begin descent">▼ BEGIN DESCENT ▼</button></div>
    <div class="ds-intro-meta"><span><span class="author-only">Custom </span>Dive #${String(library.games.indexOf(game) + 1).padStart(3, "0")}</span>
    <div class="meta-actions"><button data-action="settings">Settings</button><button data-action="library">My dives</button><button data-action="new">New dive +</button></div></div></div></section>`;
}
function startRound() {
  stopClock();
  const index = results.length;
  setPhase("preview");
  controls.innerHTML = `<div id="answer-correction" class="ds-correction" role="status" aria-live="polite" aria-atomic="true"></div><form class="ds-dock" autocomplete="off"><div class="ds-dock-inner">
    <div class="ds-sonar-wrap"><div class="ds-sonar-scope"><div class="ds-sweep"></div></div><div class="ds-time-digits" aria-label="Time remaining">${game.timed ? 25 : "∞"}</div></div>
    <div class="ds-input-col"><input class="ds-input" aria-label="Your answer" placeholder="type one answer…" maxlength="256" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"><div class="ds-fuse"><div class="ds-fuse-fill"></div></div></div>
    <button type="submit" class="ds-dive-btn" disabled>DIVE</button></div></form>`;
  engine.descendToRound(index, game.questions[index].prompt, 1100);
  const input = $(".ds-input");
  const form = $(".ds-dock");
  input.addEventListener("input", () => {
    $("#answer-correction").replaceChildren();
    input.removeAttribute("aria-describedby");
    $(".ds-dive-btn").disabled = !input.value.trim();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (phase !== "answering" || !input.value.trim()) return;
    engine.submitFx(input.getBoundingClientRect());
    submitAnswer(input.value.trim());
  });
  remaining = 25000;
  const currentEngine = engine;
  setTimeout(() => {
    if (engine !== currentEngine || phase !== "preview") return;
    setPhase("answering");
    if (!panel.open && !matchMedia("(pointer: coarse)").matches)
      input.focus({ preventScroll: true });
    resumeClock();
  }, 1150);
}
function resumeClock() {
  if (phase !== "answering" || !game.timed || panel.open) return;
  stopClock();
  roundStart = performance.now();
  const initial = remaining;
  interval = setInterval(() => {
    remaining = Math.max(0, initial - (performance.now() - roundStart));
    $(".ds-time-digits").textContent = Math.ceil(remaining / 1000);
    $(".ds-fuse-fill").style.transform = "scaleX(" + remaining / 25000 + ")";
    engine.setUrgency(1 - remaining / 25000);
    if (remaining === 0) submitAnswer($(".ds-input").value.trim(), true);
  }, 80);
}
function submitAnswer(raw, timedOut = false) {
  const q = game.questions[results.length];
  const input = normalize(raw);
  let match = q.answers.find((a) => normalize(a.text) === input);
  if (!match) {
    match = closestAnswer(input, q.answers);
    if (match && !timedOut && library.previewCorrections !== false) {
      const field = $(".ds-input");
      field.value = match.text;
      field.setAttribute("aria-describedby", "answer-correction");
      $("#answer-correction").innerHTML = `<div class="ds-preview-pill ds-px ds-correction-panel"><span class="ds-correction-change">“${escape(raw)}” <span class="ds-correction-arrow">→</span> <b>“${escape(match.text)}”</b></span><span class="ds-correction-hint">submit again to confirm · or edit</span></div>`;
      field.focus({ preventScroll: true });
      return;
    }
  }
  stopClock();
  engine.setUrgency(0);
  const tier = match ? tiers[match.tier] : null;
  const points = tier?.score ?? 0;
  const total = results.reduce((sum, r) => sum + r.points, points);
  const outcome = {
    answerText: match?.text ?? raw,
    tier: tier?.id ?? null,
    points,
    newScore: total,
    sub:
      tier?.blurb ??
      (raw ? "Never made it onto the reef." : "The clock beat you to it."),
  };
  results.push(outcome);
  setPhase("feedback");
  controls.replaceChildren();
  const currentEngine = engine;
  engine.plunge(outcome, () => {
    if (engine !== currentEngine || phase !== "feedback") return;
    const finished = results.length === game.questions.length;
    controls.innerHTML = `<div class="ds-next-wrap"><button class="ds-next-btn" data-action="${finished ? "finish" : "next"}">${finished ? "SURFACE ▲" : "DESCEND ▼"}</button></div>`;
  });
}
function finish() {
  engine.finale();
  setPhase("done");
  const total = results.reduce((sum, r) => sum + r.points, 0);
  controls.innerHTML = `<section class="ds-done"><div class="ds-done-inner">
    <div class="result-top"><span class="ds-done-krill">KRILLION</span><span><span class="author-only">Custom </span>Dive #${String(library.games.indexOf(game) + 1).padStart(3, "0")} complete</span></div>
    <div class="result-score" aria-label="Score ${total} of ${results.length * 100}"><strong>${total}</strong><span>-${(total * 10).toLocaleString()}m</span></div>
    <div class="result-section"><h2>THE CATCH</h2><span>${escape(game.name)}</span></div>
    ${results
      .map(
        (
          r,
          i,
        ) => `<details class="catch"><summary><span>${i + 1}</span>${r.tier ? `<img src="assets/tiers/${r.tier}.png" width="22" height="22" alt="${escape(tiers[r.tier].name)}">` : "<span>—</span>"}<div><small>${escape(game.questions[i].prompt)}</small><strong>${escape(r.answerText || "No answer")}</strong></div><b style="color:var(--tier-${r.tier ?? "miss"})">${r.points}</b></summary>
    <div class="accepted">${game.questions[i].answers.map((a) => `<p>${escape(a.text)} <span>${escape(tiers[a.tier].name)} · ${tiers[a.tier].score}</span></p>`).join("")}</div></details>`,
      )
      .join("")}
    <div class="result-actions"><button class="btn-descend" data-action="replay">PLAY AGAIN</button><button class="btn-quiet" data-action="home">BACK TO SURFACE</button></div></div></section>`;
}
function openDialog(title, body, footer = "") {
  stopClock();
  panel.innerHTML = `<header><h2 id="panel-title">${title}</h2><button type="button" class="close" aria-label="Close dialog" data-action="close">×</button></header>${body}${footer}`;
  if (!panel.open) panel.showModal();
}
function openSettings() {
  openDialog("Settings", `<div class="panel-body settings-list"><label><input id="preview-corrections" type="checkbox" ${library.previewCorrections !== false ? "checked" : ""}> Preview answer corrections before scoring</label><label><input id="presentation" type="checkbox" ${library.presentation ? "checked" : ""}> Presentation mode · hide Studio branding and controls</label><label><input id="hide-edit" type="checkbox" ${library.hideEdit ? "checked" : ""}> Hide “Edit this dive” button</label></div>`);
}
panel.addEventListener("change", (event) => {
  if (event.target.id === "preview-corrections") {
    library.previewCorrections = event.target.checked;
    persist();
    return;
  }
  if (event.target.id === "presentation") {
    library.presentation = event.target.checked;
    applyPresentation();
    persist();
    return;
  }
  if (event.target.id !== "hide-edit") return;
  library.hideEdit = event.target.checked;
  root.classList.toggle("hide-edit", library.hideEdit);
  persist();
});
const maxShareLength = 8000;
const maxImportBytes = 5 * 1024 * 1024;
let incomingDive;

function diveFile({ name, timed, questions }) {
  return JSON.stringify({ format: "krillion-dive", version: 1, name, timed, questions });
}

function openShare(g, index) {
  const bytes = new TextEncoder().encode(diveFile(g));
  let link = "";
  if (bytes.length < maxShareLength) {
    const encoded = btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    const url = new URL(location.href);
    url.search = "";
    url.hash = "dive=" + encoded;
    if (url.href.length <= maxShareLength) link = url.href;
  }
  openDialog("Share dive", `<div class="panel-body"><h3>${escape(g.name)}</h3>
    ${link ? '<p>Send a snapshot of your questions and answers.</p><label class="field">Share link<input id="share-url" readonly></label><button class="quiet" data-action="copy-link">Copy link</button><span id="copy-status" role="status"></span>' : '<p>This dive is too long for a share link. Export the file and send it to your friend.</p>'}</div>`,
    `<footer><button class="quiet" data-action="library">Back</button><button class="primary" data-action="export" data-index="${index}">Export file</button></footer>`);
  if (link) $("#share-url").value = link;
}

function previewImport(raw) {
  const data = JSON.parse(raw);
  const validText = (s, max) => typeof s === "string" && s.trim() && s.length <= max;
  if (data?.format !== "krillion-dive" || data.version !== 1 ||
      !validText(data.name, 64) || typeof data.timed !== "boolean" ||
      !Array.isArray(data.questions) || !data.questions.length) throw Error();
  const questions = data.questions.map(q => {
    if (!validText(q?.prompt, 240) || !Array.isArray(q.answers) || !q.answers.length) throw Error();
    const seen = new Set();
    const answers = q.answers.map(a => {
      if (!validText(a?.text, 120) || typeof a.tier !== "string" ||
          !Object.hasOwn(tiers, a.tier) || seen.has(normalize(a.text))) throw Error();
      seen.add(normalize(a.text));
      return { text: a.text.trim(), tier: a.tier };
    });
    return { prompt: q.prompt.trim(), answers };
  });
  incomingDive = { id: crypto.randomUUID(), name: data.name.trim(), timed: data.timed, questions };
  openDialog("Import dive", `<div class="panel-body"><h3>${escape(incomingDive.name)}</h3>
    <p>${questions.length} prompt${questions.length === 1 ? "" : "s"} · ${data.timed ? "25s each" : "untimed"}</p><p>Save a new copy to My dives.</p></div>`,
    '<footer><button class="quiet" data-action="close">Cancel</button><button class="primary" data-action="accept-import">Save &amp; play</button></footer>');
}

function importError() {
  incomingDive = null;
  openDialog("Import failed", '<div class="panel-body">Use a complete Studio share link or an exported dive JSON file under 5 MB.</div>',
    '<footer><button class="quiet" data-action="library">My dives</button></footer>');
}
panel.addEventListener("change", async event => {
  if (event.target.id !== "import-file") return;
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > maxImportBytes) throw Error();
    previewImport(await file.text());
  } catch { importError(); }
});
function openSharedLink() {
  if (!location.hash.startsWith("#dive=")) return;
  try {
    if (location.hash.length > maxShareLength) throw Error();
    const binary = atob(location.hash.slice(6).replaceAll("-", "+").replaceAll("_", "/"));
    previewImport(new TextDecoder("utf-8", {fatal:true}).decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
  } catch { importError(); }
}
function openLibrary() {
  const rows = library.games
    .map(
      (
        g,
        i,
      ) => `<div class="library-row"><div><h3>${escape(g.name)}</h3><p class="muted">${g.questions.length} prompt${g.questions.length === 1 ? "" : "s"} · ${g.timed ? "25s each" : "untimed"}</p></div>
    <div class="library-actions"><button class="quiet" data-action="share" data-index="${i}">Share</button><button class="quiet" data-action="edit-saved" data-index="${i}">Edit</button><button class="small-action" data-action="play-saved" data-index="${i}">Play</button></div></div>`,
    )
    .join("");
  openDialog(
    "My dives",
    `<div class="panel-body">${rows}</div>`,
    '<footer><input id="import-file" type="file" accept=".json,application/json" hidden><button class="quiet" data-action="import">Import file</button><button class="primary" data-action="new">New dive +</button></footer>',
  );
}
const blankQuestion = () => ({
  prompt: "",
  answers: [{ text: "", tier: "krillion" }],
});
function editGame(g) {
  draft = g
    ? structuredClone(g)
    : {
        id: crypto.randomUUID(),
        name: "",
        timed: true,
        questions: [blankQuestion()],
      };
  renderEditor();
}
function renderEditor(focusSelector, scrollTop = 0) {
  const questions = draft.questions
    .map(
      (q, i) => `<fieldset data-q="${i}"><legend>Prompt ${i + 1}</legend>
    <label class="field">Question<textarea required maxlength="240" name="prompt" placeholder="Name something…">${escape(q.prompt)}</textarea></label>
    <div class="answer-grid captions" aria-hidden="true"><span>Accepted answer</span><span>Rarity · points</span></div>
    ${q.answers
      .map(
        (
          a,
          j,
        ) => `<div class="answer-grid" data-a="${j}"><input name="answer" aria-label="Prompt ${i + 1}, answer ${j + 1}" required maxlength="120" value="${escape(a.text)}" placeholder="Type an answer">
      <select name="tier" aria-label="Rarity of answer ${j + 1}">${Object.values(
        tiers,
      )
        .map(
          (t) =>
            `<option value="${t.id}" ${a.tier === t.id ? "selected" : ""}>${escape(t.name)} · ${t.score}</option>`,
        )
        .join("")}</select>
      ${q.answers.length > 1 ? `<button type="button" class="remove-answer" data-action="remove-answer" aria-label="Remove answer ${j + 1}">×</button>` : ""}</div>`,
      )
      .join("")}
    <div class="edit-actions"><button type="button" class="text-btn" data-action="add-answer">+ Add answer</button>${draft.questions.length > 1 ? '<button type="button" class="text-btn remove-q" data-action="remove-question">Remove prompt</button>' : ""}</div></fieldset>`,
    )
    .join("");
  openDialog(
    "Dive editor",
    `<form id="editor"><div class="panel-body"><label class="field">Dive title<input name="title" required maxlength="64" value="${escape(draft.name)}" placeholder="Give your dive a title"></label>
    <label><input name="timed" type="checkbox" ${draft.timed ? "checked" : ""}> 25-second timer</label>${questions}
    <button type="button" class="small-action" data-action="add-question">+ Add prompt</button></div>
    <footer><button type="submit" class="quiet" value="save">Save dive</button><button type="submit" class="primary" value="play">Save &amp; play</button></footer></form>`,
  );
  $(".panel-body", panel).scrollTop = scrollTop;
  if (focusSelector) $(focusSelector, panel)?.focus();
}
function readDraft() {
  const form = $("#editor");
  draft.name = form.elements.title.value;
  draft.timed = form.elements.timed.checked;
  draft.questions = [...form.querySelectorAll("fieldset")].map((el) => ({
    prompt: $("textarea", el).value,
    answers: [...el.querySelectorAll("[data-a]")].map((row) => ({
      text: $("input", row).value,
      tier: $("select", row).value,
    })),
  }));
}
function saveDraft(event) {
  event.preventDefault();
  readDraft();
  const form = event.target;
  for (const field of form.querySelectorAll("input[required],textarea")) {
    field.value = field.value.trim();
    if (!field.reportValidity()) return;
  }
  for (const group of form.querySelectorAll("fieldset")) {
    const seen = new Set();
    for (const field of group.querySelectorAll("[name=answer]")) {
      const text = normalize(field.value);
      if (seen.has(text)) {
        field.setCustomValidity("Use a different answer for each rarity.");
        field.reportValidity();
        return;
      }
      seen.add(text);
    }
  }
  readDraft();
  const i = library.games.findIndex((g) => g.id === draft.id);
  if (i === -1) library.games.push(draft);
  else library.games[i] = draft;
  game = draft;
  library.active = game.id;
  const saved = persist();
  panel.close();
  initSurface();
  if (event.submitter?.value === "play") startRound();
  else if (saved) notify("Dive saved.");
}
panel.addEventListener("submit", saveDraft);
panel.addEventListener("input", (e) => {
  if (e.target.setCustomValidity) e.target.setCustomValidity("");
});
panel.addEventListener("close", resumeClock);
$("#menu").addEventListener("click", () => {
  if (phase === "intro" || phase === "done") {
    if (library.presentation) openSettings();
    else openLibrary();
  }
  else
    openDialog(
      "Dive menu",
      '<div class="panel-body"><p>Return to the surface to leave this run.</p></div>',
      '<footer><button class="quiet" data-action="home">Leave dive</button><button class="primary" data-action="close">Resume</button></footer>',
    );
});
document.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const selected = library.games[Number(button.dataset.index)];
  switch (action) {
    case "close":
      panel.close();
      break;
    case "settings":
      openSettings();
      break;
    case "library":
      openLibrary();
      break;
    case "new":
      editGame(null);
      break;
    case "edit":
      editGame(game);
      break;
    case "edit-saved":
      editGame(selected);
      break;
    case "share":
      openShare(selected, Number(button.dataset.index));
      break;
    case "copy-link": {
      const input = $("#share-url");
      input.select();
      navigator.clipboard?.writeText(input.value).then(
        () => { if ($("#copy-status")) $("#copy-status").textContent = " Link copied."; },
        () => { if ($("#copy-status")) $("#copy-status").textContent = " Copy the selected link."; }
      );
      break;
    }
    case "export": {
      const url = URL.createObjectURL(new Blob([diveFile(selected)], {type:"application/json"}));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = (selected.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "krillion-dive") + ".json";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      break;
    }
    case "import":
      $("#import-file").click();
      break;
    case "accept-import":
      if (!incomingDive) break;
      game = incomingDive;
      incomingDive = null;
      library.games.push(game);
      library.active = game.id;
      persist();
      if (location.hash.startsWith("#dive=")) history.replaceState(null, "", location.pathname + location.search);
      panel.close();
      initSurface();
      startRound();
      break;
    case "play-saved":
      game = selected;
      library.active = game.id;
      persist();
      panel.close();
      initSurface();
      startRound();
      break;
    case "play":
    case "next":
      startRound();
      break;
    case "replay":
      initSurface();
      startRound();
      break;
    case "finish":
      finish();
      break;
    case "home":
      if (panel.open) panel.close();
      initSurface();
      break;
    default: {
      if (
        ![
          "add-question",
          "remove-question",
          "add-answer",
          "remove-answer",
        ].includes(action)
      )
        return;
      readDraft();
      const i = Number(button.closest("[data-q]")?.dataset.q);
      let focus;
      const scroll = $(".panel-body").scrollTop;
      if (action === "add-question") {
        draft.questions.push(blankQuestion());
        focus = "fieldset:last-of-type textarea";
      }
      if (action === "remove-question") draft.questions.splice(i, 1);
      if (action === "add-answer") {
        draft.questions[i].answers.push({ text: "", tier: "rare" });
        focus = `[data-q="${i}"] [data-a="${draft.questions[i].answers.length - 1}"] input`;
      }
      if (action === "remove-answer")
        draft.questions[i].answers.splice(
          Number(button.closest("[data-a]").dataset.a),
          1,
        );
      renderEditor(focus, scroll);
    }
  }
});
initSurface();
openSharedLink();
window.addEventListener("hashchange", openSharedLink);
