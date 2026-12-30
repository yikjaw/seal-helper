// Jutsu Dojo Seal Helper: shows how to do each seal, records short clips on the visitor's device, uploads them.
const SUPA = "https://hyzzjmsjgwbkobymjhvm.supabase.co";
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh5enpqbXNqZ3dia29ieW1qaHZtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgzNDM4OTIsImV4cCI6MjExMzkxOTg5Mn0.rlkLTWp-tyYi0_T5BriTzR0FlOAz5VIKtJPik24_l5A";
const FPS = 5, WIDTH = 640, SECONDS = 5;   // every clip: 5 s = 25 pictures

// model output order (index = class id)
const OUT = ["rat","ox","tiger","hare","dragon","snake","horse","ram","monkey","bird","dog","boar","claps","unknown","guard","spare"];
const SEALS = {
  dog:    ["Dog",    "dog",     "One hand flat on top of the other hand's fist, palms down."],
  ram:    ["Ram",    "ram",     "Like Tiger, but only ONE hand's two fingers point up. The other hand wraps around it, its fingers folded down."],
  snake:  ["Snake",  "snake",   "Fingers locked together, palms pressed tight."],
  tiger:  ["Tiger",  "tiger",   "Fingers locked, BOTH hands' index + middle fingers pointing straight up together (4 fingers up)."],
  monkey: ["Monkey", "monkey",  "Hands flat, one palm on top of the other, fingers pointing sideways."],
  rat:    ["Rat",    "rat",     "One hand makes a fist on top. The other hand's two fingers go up into it from below."],
  ox:     ["Ox",     "ox",      "Two fingers of one hand point sideways, two fingers of the other point up, crossing them."],
  hare:   ["Hare",   "hare",    "One hand points sideways, the other hand's finger points up on top of it."],
  dragon: ["Dragon", "dragon",  "Fingers wrapped around each other, thumbs and pinkies making loops."],
  horse:  ["Horse",  "horse",   "Index fingers and thumbs touch to make a triangle pointing up, other fingers bent."],
  bird:   ["Bird",   "bird",    "Fingertips touch to make a pointed roof, thumbs crossed below."],
  boar:   ["Boar",   "boar",    "Backs of the fingers touching, fingertips pointing down."],
  guard:  ["Guard",  "guard",   "Both hands up at chest height, open palms facing the camera, fingers spread."],
  // NEW: release signs (one hand, fire the jutsu) + Decoy. Keep the other hand down or out of the picture.
  rfire:  ["Fire release",      "rfire",  "ONE hand, palm to the camera, all fingers bent like claws. Other hand down."],
  rwater: ["Water release",     "rwater", "ONE hand: index + pinky up (horns), middle + ring folded, thumb out to the side, palm to the camera. Other hand down."],
  rwind:  ["Wind release",      "rwind",  "ONE hand: cross your fingers (middle finger over the index finger), ring + pinky folded, palm to the camera. Other hand down."],
  rearth: ["Earth release",     "rearth", "ONE hand: a tight fist, thumb folded over the fingers. Other hand down."],
  rsummon:["Summon release",    "rsummon","ONE hand: snap pose: thumb pressed on the middle fingertip like you're about to snap, the other three fingers up. Other hand down."],
  rpinky: ["Lightning release", "rpinky", "ONE hand: a fist with ONLY the pinky finger sticking straight up. Other hand down."],
  decoy:  ["Decoy",             "decoy",  "BOTH hands: each hand points only its index finger, and the two index fingers cross in a + (one upright, one sideways)."],
};
const NEW_SIGNS = new Set(["rfire", "rwater", "rwind", "rearth", "rsummon", "rpinky", "decoy"]);   // no video loops yet
const HASREAL = k => REAL && k !== "none";
const REAL = true;    // real hand photos: the owner's own hands only (cropped, no face)
const NEEDED = ["dog", "ram"];   // weakest seals right now: shown as "most needed"
const ALL = ["dog","ram","snake","tiger","monkey","rat","ox","hare","dragon","horse","bird","boar","guard","rfire","rwater","rwind","rearth","rsummon","rpinky","decoy"];
const WHERE = {
  close: "📏 Arm's length away, chest and hands in the picture.",
  far:   "🚶 Prop your phone up, step back 2–3 m, whole upper body in the picture.",
};

const $ = id => document.getElementById(id);
const sid = (crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2))).toLowerCase();
let curStep = null, busy = false, model = null, lastSees = null;
const video = $("video"), grab = document.createElement("canvas");

function show(id) { document.querySelectorAll(".screen").forEach(s => s.classList.toggle("on", s.id === id)); window.scrollTo(0, 0); }

// ---------- uploads (background queue, retries) ----------
const queue = []; let active = 0, done = 0, total = 0, failed = 0;
function upload(path, blob, type) { queue.push({ path, blob, type, tries: 0 }); total++; pump(); }
function pump() {
  while (active < 3 && queue.length) {
    const j = queue.shift(); active++;
    fetch(`${SUPA}/storage/v1/object/uploads/${sid}/${j.path}`, {
      method: "POST", body: j.blob,
      headers: { apikey: ANON, Authorization: "Bearer " + ANON, "Content-Type": j.type, "x-upsert": "false" },
    }).then(r => { if (!r.ok && r.status !== 409) throw new Error(r.status); done++; })
      .catch(() => { if (++j.tries < 4) setTimeout(() => { queue.push(j); pump(); }, 1500 * j.tries); else failed++; })
      .finally(() => { active--; status(); pump(); });
  }
  status();
}
function status() {
  const left = total - done - failed;
  $("up").textContent = total ? (left ? `Uploading… ${done}/${total}` : `✅ All ${done} pictures uploaded${failed ? ` (${failed} failed)` : ""}`) : "";
  if ($("s-done").classList.contains("on"))
    $("done-msg").textContent = left ? `Finishing uploads… ${done}/${total} (keep this page open)` : `All done! ${done} pictures sent${failed ? `, ${failed} failed (bad connection)` : ""}. You're helping a lot 🙏`;
}
window.addEventListener("beforeunload", e => { if (total - done - failed > 0) { e.preventDefault(); e.returnValue = ""; } });
const json = o => new Blob([JSON.stringify(o)], { type: "application/json" });

// ---------- on-device model (live "model sees" check) ----------
async function loadModel() {
  try {
    ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
    model = await ort.InferenceSession.create("model.onnx", { executionProviders: ["wasm"] });
    liveLoop();
  } catch (e) { console.warn("model failed", e); }
}
const inCanvas = Object.assign(document.createElement("canvas"), { width: 416, height: 416 });
async function predict() {
  if (!model || !video.videoWidth) return null;
  const c = inCanvas.getContext("2d", { willReadFrequently: true });
  const r = Math.min(416 / video.videoWidth, 416 / video.videoHeight);
  c.fillStyle = "rgb(114,114,114)"; c.fillRect(0, 0, 416, 416);
  c.drawImage(video, 0, 0, video.videoWidth * r, video.videoHeight * r);
  const px = c.getImageData(0, 0, 416, 416).data, N = 416 * 416, t = new Float32Array(3 * N);
  for (let i = 0; i < N; i++) { t[i] = px[i * 4 + 2]; t[N + i] = px[i * 4 + 1]; t[2 * N + i] = px[i * 4]; }   // BGR, 0..255
  const res = await model.run({ [model.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, 416, 416]) });
  const o = res[model.outputNames[0]].data, rows = o.length / 21;
  let best = 0, cls = -1;
  for (let a = 0; a < rows; a++) {
    const obj = o[a * 21 + 4]; if (obj < 0.05) continue;
    for (let k = 0; k < 16; k++) { if (k === 12 || k === 13 || k === 15) continue; const s = obj * o[a * 21 + 5 + k]; if (s > best) { best = s; cls = k; } }
  }
  return best >= 0.5 ? { seal: OUT[cls], score: best } : { seal: null, score: best };
}
async function liveLoop() {
  while (true) {
    if ($("s-rec").classList.contains("on") && curStep && !document.querySelector(".v3d.on")) {
      try { lastSees = await predict(); } catch (e) { lastSees = null; }
      const want = curStep.seal, el = $("sees");
      if (NEW_SIGNS.has(want)) { el.className = "sees"; el.textContent = "🆕 new sign: the AI is still learning it"; }
      else if (lastSees) {
        const ok = lastSees.seal === want;
        el.className = "sees" + (ok ? " ok" : "");
        el.textContent = want === "none" ? (lastSees.seal ? `game AI sees: ${lastSees.seal}` : "game AI sees: no seal ✅")
          : ok ? `✅ game AI sees ${SEALS[want][0]}!` : lastSees.seal ? `game AI sees: ${lastSees.seal}` : "game AI: not sure yet…";
      }
    }
    await new Promise(r => setTimeout(r, 350));
  }
}

// ---------- flow ----------
const doneCount = {};   // "dog_close" -> clips kept
$("agree").onchange = e => $("b-start").disabled = !e.target.checked;
// ---------- camera: front/back flip, lens (wide) and zoom ----------
let facing = "user", lenses = [], lensI = 0, camLabel = "";
async function openCam(deviceId) {
  if (video.srcObject) video.srcObject.getTracks().forEach(t => t.stop());
  const v = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) v.deviceId = { exact: deviceId }; else v.facingMode = facing;
  const stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
  video.srcObject = stream; await video.play();
  const tr = stream.getVideoTracks()[0], set = tr.getSettings ? tr.getSettings() : {};
  if (set.facingMode) facing = set.facingMode === "environment" ? "environment" : "user";
  camLabel = tr.label || facing;
  video.classList.toggle("back", facing === "environment");   // only the selfie camera is shown mirrored
  // lenses of this side (e.g. "Back Ultra Wide Camera"): the 🔭 button cycles through them
  const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
  const isBack = d => /back|rear|environment|wide|tele|后|背面/i.test(d.label);
  lenses = all.filter(d => d.label ? isBack(d) === (facing === "environment") : true);
  lensI = Math.max(0, lenses.findIndex(d => d.deviceId === set.deviceId));
  $("b-lens").style.display = lenses.length > 1 ? "" : "none";
  // zoom (Android Chrome): slider, lowest value = widest
  const cap = tr.getCapabilities ? tr.getCapabilities() : {}, z = $("zoom");
  if (cap.zoom && cap.zoom.max > cap.zoom.min) {
    z.min = cap.zoom.min; z.max = cap.zoom.max; z.step = cap.zoom.step || 0.1; z.value = set.zoom || cap.zoom.min;
    z.parentElement.style.display = ""; z.oninput = () => tr.applyConstraints({ advanced: [{ zoom: +z.value }] }).catch(() => {});
    if (cap.zoom.min < (set.zoom || 1)) { z.value = cap.zoom.min; z.oninput(); }   // start as wide as it goes
  } else z.parentElement.style.display = "none";
}
$("b-flip").onclick = async () => { if (busy) return; facing = facing === "user" ? "environment" : "user";
  try { await openCam(); } catch (e) { facing = facing === "user" ? "environment" : "user"; alert("This phone has no other camera."); await openCam().catch(() => {}); } };
$("b-lens").onclick = async () => { if (busy || lenses.length < 2) return; lensI = (lensI + 1) % lenses.length;
  try { await openCam(lenses[lensI].deviceId); } catch (e) { await openCam().catch(() => {}); } };
let modelAsked = false;
history.replaceState(null, "");   // a refresh starts at the first screen again
$("b-start").onclick = async () => {
  history.pushState({ plan: 1 }, "");   // Back on the seal list returns to the first screen, not out of the page
  try { await openCam(); } catch (e) { history.back(); alert("Couldn't open the camera. Please allow camera access and try again."); return; }
  upload("session.json", json({ nick: $("nick").value.trim().slice(0, 30), agreed: true, at: new Date().toISOString(), ua: navigator.userAgent }), "application/json");
  if (!modelAsked) { modelAsked = true; loadModel(); }
  showPicker();
};
const GROUPS = [["🆕 New signs", ALL.filter(k => NEW_SIGNS.has(k))], ["⭐ Most needed", NEEDED], ["Classic seals", ALL.filter(k => !NEW_SIGNS.has(k) && !NEEDED.includes(k))]];
function showPicker() {
  const g = $("pick"); g.innerHTML = "";
  for (const [title, keys] of GROUPS) {
    const t = document.createElement("h3"); t.textContent = title; g.appendChild(t);
    const box = document.createElement("div"); box.className = "pick"; g.appendChild(box);
    keys.forEach(k => {
      const c = doneCount[k + "_close"], f = doneCount[k + "_far"], d = document.createElement("button"); d.className = "pk" + (c || f ? " done" : "");
      d.innerHTML = `<div class="pkimgs"><img src="img/${SEALS[k][1]}.jpg?v=25" alt="">${HASREAL(k) ? `<img class="pkreal" src="real/${k}.jpg?v=8" alt="">` : ""}</div><b>${SEALS[k][0]}</b>` +
        (c || f ? `<span class="cnt">${[c && "close ✓", f && "far ✓"].filter(Boolean).join(" · ")}</span>` : "");
      d.onclick = () => { guided = false; openSeal(k, c && !f ? "far" : "close"); };   // 3D / photo / video are on the next screen
      box.appendChild(d);
    });
  }
  const total = Object.values(doneCount).reduce((x, y) => x + y, 0);
  $("pick-n").textContent = total ? `You've done ${total} recording${total > 1 ? "s" : ""} so far. Thank you! 🙏` : "Tap one to see how it's done and record it. Do as many or as few as you want.";
  $("b-finish").style.display = total ? "block" : "none";
  show("s-plan");
}
// guided "train all": every seal close, then every seal far
let guided = false;
function guidedNext() {
  for (const dist of ["close", "far"]) for (const k of ALL) if (!doneCount[k + "_" + dist] && !skipped.has(k + "_" + dist)) return { seal: k, dist };
  return null;
}
const skipped = new Set();
function goGuided() {
  const n = guidedNext();
  if (!n) { guided = false; alert("You did every seal, close and far! 🎉 Thank you so much!"); toPicker(); return; }
  if (n.dist === "far" && (!curStep || curStep.dist !== "far")) alert("Now the FAR part! Prop your device up (against a wall, a book…) and step back 2–3 m so your whole upper body shows.");
  openSeal(n.seal, n.dist);
}
$("b-all").onclick = () => { guided = true; skipped.clear(); curStep = null; goGuided(); };
$("g-tip").onclick = () => $("g-tip").classList.toggle("full");
$("b-skip").onclick = () => { if (busy) return; skipped.add(curStep.seal + "_" + curStep.dist); goGuided(); };
function openSeal(seal, dist) { curStep = { seal, dist }; showStep(); show("s-rec"); pushRec(); }
function pushRec() { if (!(history.state && history.state.rec)) history.pushState({ rec: 1 }, ""); }
function showStep() {
  const st = curStep;
  if (st.seal === "none") {
    $("g-img").style.visibility = "hidden"; $("g-name").textContent = "No seal";
    $("g-tip").textContent = "Just move your hands naturally: wave, scratch your head, hold your phone, touch your face. Anything that is NOT a seal.";
  } else {
    const [name, img, tip] = SEALS[st.seal];
    $("g-img").style.visibility = "visible"; $("g-img").src = `img/${img}.jpg?v=25`; $("g-img").nextElementSibling.style.display = ""; $("g-real").src = HASREAL(st.seal) ? `real/${st.seal}.jpg?v=8` : ""; $("g-real").parentElement.style.display = HASREAL(st.seal) ? "" : "none";
    $("g-vidbox").style.display = VID(st.seal) ? "" : "none"; $("g-vid").src = VID(st.seal) ? `vid/${st.seal}.webp?v=13` : ""; $("g-name").textContent = name; $("g-tip").textContent = tip; $("g-tip").classList.remove("full");
  }
  $("g-where").textContent = WHERE[st.dist];
  $("d-close").classList.toggle("sel", st.dist === "close"); $("d-far").classList.toggle("sel", st.dist === "far");
  $("b-skip").style.display = guided ? "block" : "none";
  const left = guided ? ALL.length * 2 - Object.keys(doneCount).length - skipped.size : 0;
  $("b-back").textContent = guided ? `← ${left} left` : "←";
  $("b-rec").disabled = false; $("count").textContent = ""; $("count").className = "count";
}
$("g-img").onclick = () => { if (window.open3D && curStep) window.open3D(curStep.seal, SEALS[curStep.seal][0]); };
// big views (3D hands / real photo): the phone's Back button closes them instead of leaving the page
window.overlayOpened = () => { if (!(history.state && history.state.ov)) history.pushState({ ov: 1 }, ""); };
window.overlayClose = () => { if (history.state && history.state.ov) history.back(); else closeOverlays(); };
function closeOverlays() { document.querySelectorAll(".v3d.on").forEach(e => e.classList.remove("on")); if (window.stop3D) window.stop3D(); }
// Back button: closes a big view first, then goes from recording back to the seal list (never leaves the page mid-way)
addEventListener("popstate", () => {
  if (document.querySelector(".v3d.on")) { closeOverlays(); return; }
  if (busy) { history.pushState({ rec: 1 }, ""); return; }
  if ($("s-rec").classList.contains("on") || $("s-review").classList.contains("on") || $("s-done").classList.contains("on")) { clearShots(); guided = false; showPicker(); }
  else if ($("s-plan").classList.contains("on") && !history.state) {   // seal list -> first screen, camera off
    if (video.srcObject) { video.srcObject.getTracks().forEach(t => t.stop()); video.srcObject = null; }
    show("s-intro");
  }
});
const toPicker = () => { if (history.state && history.state.rec) history.back(); else { clearShots(); guided = false; showPicker(); } };
const REAL_N = k => k === "guard" || k === "decoy" ? 2 : 3;   // extra photos: real/<seal>_1..N.jpg (owner's own hands)
let realK = null, realI = 1;
const VID = k => k !== "guard" && k !== "none" && !NEW_SIGNS.has(k);   // looping clips: vid/<seal>.webp (owner's own hands, no face)
function showVid(k) { realK = null; $("vreal-name").textContent = SEALS[k][0] + " (video)"; $("vreal-img").src = `vid/${k}.webp?v=13`; $("vreal-n").textContent = "▶ loop";
  $("vreal-prev").style.visibility = $("vreal-next").style.visibility = "hidden"; $("vreal").classList.add("on"); overlayOpened(); }
function realShow() { $("vreal-prev").style.visibility = $("vreal-next").style.visibility = ""; $("vreal-img").src = `real/${realK}_${realI}.jpg?v=12`; $("vreal-n").textContent = `${realI} / ${REAL_N(realK)}`; }
function realStep(d) { if (!realK) return; const n = REAL_N(realK); realI = (realI - 1 + d + n) % n + 1; realShow(); }
function showReal(k) { realK = k; realI = 1; $("vreal-name").textContent = SEALS[k][0] + " (real hands)"; realShow(); $("vreal").classList.add("on"); overlayOpened(); }
$("vreal-prev").onclick = () => realStep(-1); $("vreal-next").onclick = () => realStep(1);
{ let x0 = null; const im = $("vreal-img");
  im.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  im.addEventListener("touchend", e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) realStep(dx < 0 ? 1 : -1); });
  im.onclick = () => realStep(1); }
$("g-real").onclick = () => showReal(curStep.seal);
$("g-vid").onclick = () => showVid(curStep.seal);
$("vreal-close").onclick = () => overlayClose();
$("d-close").onclick = () => { if (!busy) { curStep.dist = "close"; showStep(); } };
$("d-far").onclick = () => { if (!busy) { curStep.dist = "far"; showStep(); } };
$("b-back").onclick = () => { if (!busy) toPicker(); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
$("b-rec").onclick = async () => {
  if (busy) return; busy = true; $("b-rec").disabled = true;
  const st = { ...curStep }, far = st.dist === "far", cnt = $("count");
  for (let i = far ? 5 : 3; i > 0; i--) { cnt.textContent = i; await sleep(1000); }   // extra time to walk back when far
  clearShots(); cnt.className = "count rec"; const clip = `${st.seal}_${st.dist}_${Date.now().toString(36)}`;
  const vw = video.videoWidth, vh = video.videoHeight, s = WIDTH / Math.max(vw, vh);
  grab.width = Math.round(vw * s); grab.height = Math.round(vh * s);
  for (let f = 0; f < FPS * SECONDS; f++) {
    cnt.textContent = `● REC ${Math.ceil(SECONDS - f / FPS)}s`;
    grab.getContext("2d").drawImage(video, 0, 0, grab.width, grab.height);   // raw camera picture (not mirrored)
    const blob = await new Promise(r => grab.toBlob(r, "image/jpeg", 0.82));
    shots.push({ blob, url: URL.createObjectURL(blob), ai: lastSees ? lastSees.seal : null });
    upload(`${clip}/${String(f).padStart(3, "0")}.jpg`, blob, "image/jpeg");   // sent right away: nothing is lost if they leave
    await sleep(1000 / FPS);
  }
  upload(`${clip}/meta.json`, json({ seal: st.seal, dist: st.dist, fps: FPS, cam: facing, lens: camLabel.slice(0, 60), recorded: shots.length, kept: shots.map((_, i) => i), w: grab.width, h: grab.height, ai: shots.map(s => s.ai) }), "application/json");
  doneCount[st.seal + "_" + st.dist] = (doneCount[st.seal + "_" + st.dist] || 0) + 1;
  busy = false; review({ clip, st });
};

// ---------- review: the clip is already sent; look through it, then Next, or Redo (marks it thrown away) ----------
let shots = [], pending = null, cur = 0;
function review(p) {
  pending = p; cur = 0; const g = $("rv-grid"); g.innerHTML = "";
  shots.forEach((s, i) => {
    const d = document.createElement("div"); d.innerHTML = `<img src="${s.url}">`;
    d.onclick = () => setCur(i);
    g.appendChild(d);
  });
  $("rv-seek").max = shots.length - 1; setCur(0); show("s-review");
}
function setCur(i) {
  cur = i; $("rv-big").src = shots[i].url; $("rv-seek").value = i;
  [...$("rv-grid").children].forEach((d, k) => d.classList.toggle("cur", k === i));
  const t = $("rv-grid").children[i], g = $("rv-grid"); if (t) g.scrollLeft = t.offsetLeft - g.clientWidth / 2 + t.clientWidth / 2;
}
$("rv-seek").oninput = e => setCur(+e.target.value);
function clearShots() { shots.forEach(s => URL.revokeObjectURL(s.url)); shots = []; }
$("b-keep").onclick = () => {
  if (guided) { clearShots(); goGuided(); } else toPicker();
};
$("b-retake").onclick = () => {   // throw this clip away and record it again
  const { clip, st } = pending, k = st.seal + "_" + st.dist;
  upload(`${clip}/redo.json`, json({ redo: true, at: new Date().toISOString() }), "application/json");
  doneCount[k] = Math.max(0, (doneCount[k] || 1) - 1); if (!doneCount[k]) delete doneCount[k];
  clearShots(); show("s-rec"); showStep();
};
$("b-finish").onclick = () => { pushRec(); $("code").textContent = sid; show("s-done"); status(); };
$("b-more").onclick = () => toPicker();
