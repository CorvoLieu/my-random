// Legacy app code, moved from the original single-file index.html.
// Pieces are being moved out into typed modules one at a time; see README.
import { defaultState } from "./state";
import { parseState, serializeState } from "./url";
import { parseMusicLink, youtubeLink } from "./music-link";
import { pickIndex, secureRandom, shuffle } from "./random";
import { initViewUI } from "./view-ui";
import { runStickRace } from "./sticks/run";
import { createStickSfx } from "./sticks/sfx";
import { pickFortune } from "./sticks/fortune";
import { doubleFallNote } from "./sticks/history";

const $ = (s) => document.querySelector(s);
const TAU = Math.PI * 2;
const cv = $("#wheel"),
  ctx = cv.getContext("2d");
const COLORS = [
  "#e2412b",
  "#1e88e5",
  "#43a047",
  "#fb8c00",
  "#8e24aa",
  "#00acc1",
  "#f4511e",
  "#3949ab",
  "#7cb342",
  "#d81b60",
];
let viewUI = null; // set once the view switch is wired up (see "view switch" below)
let cancelRace = null; // set while a stick race is running; calling it stops the race
let S = defaultState(),
  rot = 0,
  spinning = false,
  lastIdx = -1,
  results = [],
  winIdx = -1,
  stickWinIdx = -1;

/* ---------- link <-> state ---------- */
const readURL = () => parseState(location.search, location.hash);
const buildHash = () => serializeState(S);

function sync() {
  const hash = buildHash();
  try {
    history.replaceState(null, "", location.pathname + hash);
  } catch (e) {}
  $("#link").value = location.href.split("#")[0].split("?")[0] + hash;
  $("#ttl").textContent = S.title || "Spin the wheel";
  document.title = S.title || "Link Wheel";
  $("#count").textContent =
    S.items.length + (S.items.length === 1 ? " entry" : " entries");
  $("#volO").textContent = S.vol + "%";
  $("#spinO").textContent = S.spin + " s";
  if (master) master.gain.value = S.vol / 100;
  audio.volume = S.vol / 100;
  if (ytReady)
    try {
      yp.setVolume(S.vol);
    } catch (e) {}
  $("#music").disabled = !!(S.yt || S.ytlist || S.musicurl);
  $("#mbtn").hidden =
    S.music === "none" && !S.yt && !S.ytlist && !S.musicurl;
  draw();
  if (viewUI && !cancelRace) viewUI.redraw(); // a running race paints its own frames
}
function toForm() {
  $("#title").value = S.title;
  $("#items").value = S.items.join("\n");
  $("#music").value = S.music;
  $("#murl").value = ytLink() || S.musicurl;
  $("#vol").value = S.vol;
  $("#spin").value = S.spin;
  $("#bg").checked = S.bg;
  $("#ending").value = S.ending;
}
function fromForm() {
  const items = $("#items")
    .value.split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  // Only a change to the entries abandons a running race; the race already holds its own copy of
  // the time, and volume/title/background music don't affect it.
  if (items.join("\n") !== S.items.join("\n")) cancelShake();
  S.title = $("#title").value.trim();
  S.items = items;
  S.spin = +$("#spin").value;
  S.vol = +$("#vol").value;
  S.bg = $("#bg").checked;
  sync();
}

/* ---------- wheel ---------- */
function draw() {
  const d = devicePixelRatio || 1,
    W = Math.round(cv.clientWidth * d);
  if (!W) return;
  if (cv.width !== W) {
    cv.width = W;
    cv.height = W;
  }
  const R = W / 2,
    n = S.items.length;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.translate(R, R);
  if (!n) {
    ctx.beginPath();
    ctx.arc(0, 0, R - 4 * d, 0, TAU);
    ctx.fillStyle = "#bdb39a";
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `600 ${18 * d}px Rubik,sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("Add some entries", 0, -R * 0.35);
    ctx.restore();
    return;
  }
  const seg = TAU / n;
  for (let i = 0; i < n; i++) {
    const a0 = rot + i * seg - Math.PI / 2;
    let c = COLORS[i % COLORS.length];
    if (n > 1 && i === n - 1 && n % COLORS.length === 1) c = COLORS[4];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R - 5 * d, a0, a0 + seg);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.75)";
    ctx.lineWidth = 2 * d;
    ctx.stroke();
    ctx.save();
    ctx.rotate(a0 + seg / 2);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    const fs =
      Math.max(
        10,
        Math.min(26, (R / d) * 0.1, ((seg * R) / d) * 0.42),
      ) * d;
    ctx.font = `600 ${fs}px Rubik,sans-serif`;
    let t = S.items[i];
    const max = R * 0.66;
    while (ctx.measureText(t).width > max && t.length > 2)
      t = t.slice(0, -2) + "…";
    ctx.shadowColor = "rgba(0,0,0,.35)";
    ctx.shadowBlur = 3 * d;
    ctx.fillText(t, R - 20 * d, 0);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, R - 4 * d, 0, TAU);
  ctx.lineWidth = 7 * d;
  ctx.strokeStyle = "#1d1a14";
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const a = rot + i * seg - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(
      Math.cos(a) * (R - 4 * d),
      Math.sin(a) * (R - 4 * d),
      3.5 * d,
      0,
      TAU,
    );
    ctx.fillStyle = "#ffcf3f";
    ctx.fill();
  }
  ctx.restore();
}
const idxAt = (r) => {
  const n = S.items.length,
    a = ((-r % TAU) + TAU) % TAU;
  return Math.floor(a / (TAU / n)) % n;
};
const rand = secureRandom;

/* How a spin moves. The winner is always picked fairly first; this only decides how the wheel gets there.
   Returns the winner, where the wheel stops, and its position t seconds into the spin. */
function planSpin(n, from, D, ending) {
  const seg = TAU / n,
    win = pickIndex(n, rand);
  if (ending !== "dramatic") {
    /* Natural: one smooth slow-down, like a real wheel losing speed. It never speeds up or pauses.
       Where it stops inside the winner's slice is random, and so is how long the slow tail lasts
       and how many turns it makes, so no two spins end the same way. */
    const local = (win + 0.03 + 0.94 * rand()) * seg;
    const turns = Math.max(3, Math.round(D * (1 + 0.35 * rand())));
    const k = Math.ceil((from + local) / TAU) + turns,
      target = TAU * k - local,
      T = target - from;
    const p = 2.3 + 1.4 * rand();
    return {
      win,
      target,
      pos: (t) => T * (1 - Math.pow(1 - Math.min(1, t / D), p)),
    };
  }
  /* Dramatic: one continuous slow-down, like Natural, but with a long, slow crawl at the end
     that lands close to a line. Half the time it creeps over the line into the winner at the
     last moment, half the time it stops just short of the next line.
     The motion is a fast spin and a slow crawl added together from the very start, so the speed
     only ever goes down: it never levels off and then picks up again.
     How long and how far it crawls is random, and grows with the spin time. */
  const edge = Math.min(seg * 0.1, 0.05) * (0.35 + 0.65 * rand());
  const creep = n > 1 && rand() < 0.5;
  const local = creep ? (win + 1) * seg - edge : win * seg + edge;
  const turns = Math.max(2, Math.round(D * (0.5 + 0.25 * rand())));
  const k = Math.ceil((from + local) / TAU) + turns,
    target = TAU * k - local,
    T = target - from;
  const Lc = Math.min(3, Math.max(0.3, D * (0.16 + 0.2 * rand()))); // how far the slow crawl carries it
  const P = 4.5 + 2.5 * rand(),
    q = 1.5 + 0.8 * rand(); // how quickly the fast part fades; how the crawl tapers
  return {
    win,
    target,
    pos: (t) => {
      const r = 1 - Math.min(1, t / D);
      return (
        (T - Lc) * (1 - Math.pow(r, P)) + Lc * (1 - Math.pow(r, q))
      );
    },
  };
}
let spinId = 0; // bumped to abandon a running spin (see cancelSpin)
function spin() {
  if (spinning || cancelRace || !S.items.length) return;
  ensureAC();
  spinning = true;
  const id = ++spinId;
  $("#spinBtn").disabled = true;
  if (!userPaused) startMusic();
  const D = S.spin,
    from = rot,
    plan = planSpin(S.items.length, from, D, S.ending);
  const t0 = performance.now();
  const step = (now) => {
    if (id !== spinId) return; // cancelled
    const t = Math.min(D, (now - t0) / 1000);
    rot = from + plan.pos(t);
    draw();
    const i = idxAt(rot);
    if (i !== lastIdx) {
      lastIdx = i;
      tick();
    }
    if (t < D) requestAnimationFrame(step);
    else {
      rot = plan.target;
      draw();
      done(plan.win);
    }
  };
  requestAnimationFrame(step);
}
/* Stops a spin that's still running without declaring a winner (switching away from the wheel). */
function cancelSpin() {
  if (!spinning) return;
  spinId++;
  spinning = false;
  $("#spinBtn").disabled = false;
  if (!S.bg && !previewing) stopMusic();
}
/** Adds a winner to the results list (newest first, last 30). */
function addResult(name) {
  pushResult({ text: name, note: false });
}
/** Adds a race note (not a winner, e.g. two sticks falling together) to the results list. */
function addResultNote(text) {
  pushResult({ text, note: true });
}
function pushResult(entry) {
  results.unshift(entry);
  results = results.slice(0, 30);
  const ol = $("#hist");
  ol.innerHTML = "";
  results.forEach((r) => {
    const li = document.createElement("li");
    li.textContent = r.text;
    if (r.note) li.className = "hist__note";
    ol.appendChild(li);
  });
}

function done(win) {
  spinning = false;
  $("#spinBtn").disabled = false;
  if (!S.bg && !previewing) stopMusic();
  fanfare();
  winIdx = win;
  const name = S.items[win];
  addResult(name);
  $("#who").textContent = name;
  $("#pop").hidden = false;
  $("#closeW").focus();
}

const PODIUM_RANK = ["1st", "2nd", "3rd"];
function renderPodium(order) {
  const podium = $("#stickPodium");
  podium.innerHTML = "";
  order.slice(0, 3).forEach((idx, i) => {
    const li = document.createElement("li");
    li.className = `podium__place podium__place--${i + 1}`;
    const rank = document.createElement("span");
    rank.className = "podium__rank";
    rank.textContent = PODIUM_RANK[i];
    const name = document.createElement("span");
    name.className = "podium__name";
    name.textContent = S.items[idx] ?? "";
    li.append(rank, name);
    podium.appendChild(li);
  });

  const orderList = $("#stickOrderList");
  orderList.innerHTML = "";
  order.forEach((idx) => {
    const li = document.createElement("li");
    li.textContent = S.items[idx] ?? "";
    orderList.appendChild(li);
  });
}

function doneSticks(win, order) {
  if (!S.bg && !previewing) stopMusic();
  fanfare();
  stickWinIdx = win;
  const name = S.items[win];
  addResult(name);

  const fortune = pickFortune(secureRandom);
  $("#stickPopHeader").textContent = `Quẻ số ${win + 1}`;
  $("#stickPopName").textContent = name;
  $("#stickPopTier").textContent = fortune.tier;
  const blessing = $("#stickPopBlessing");
  blessing.innerHTML = "";
  const phrase = document.createElement("span");
  phrase.textContent = fortune.blessing.phrase;
  const gloss = document.createElement("span");
  gloss.className = "gloss";
  gloss.textContent = `(${fortune.blessing.gloss})`;
  blessing.append(phrase, gloss);

  renderPodium(order);

  $("#stickPop").hidden = false;
  $("#stickKeep").focus();
}

/* ---------- audio ---------- */
let ac,
  master,
  bus,
  timer = null,
  step = 0,
  nextT = 0,
  cur = null,
  playing = false,
  previewing = false,
  nbuf;
const audio = new Audio();
audio.loop = true;
function ensureAC() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.connect(ac.destination);
    }
    master.gain.value = S.vol / 100;
    if (ac.state === "suspended") ac.resume();
  } catch (e) {}
}
const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
function tone(m, t, d, type, g, dest) {
  const o = ac.createOscillator(),
    e = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(mf(m), t);
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(g, t + 0.012);
  e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(e);
  e.connect(dest || bus);
  o.start(t);
  o.stop(t + d + 0.05);
}
function noise(t, d, g, f) {
  if (!nbuf) {
    nbuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const c = nbuf.getChannelData(0);
    for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1;
  }
  const s = ac.createBufferSource(),
    h = ac.createBiquadFilter(),
    e = ac.createGain();
  s.buffer = nbuf;
  h.type = "highpass";
  h.frequency.value = f || 6000;
  e.gain.setValueAtTime(g, t);
  e.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(h);
  h.connect(e);
  e.connect(bus);
  s.start(t);
  s.stop(t + d + 0.02);
}
function kick(t, g) {
  const o = ac.createOscillator(),
    e = ac.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
  e.gain.setValueAtTime(g || 0.7, t);
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  o.connect(e);
  e.connect(bus);
  o.start(t);
  o.stop(t + 0.3);
}
const TR = {
  upbeat: {
    bpm: 124,
    play(s, t, sp) {
      const ch = [
        [60, 64, 67],
        [67, 71, 74],
        [69, 72, 76],
        [65, 69, 72],
      ][Math.floor(s / 16) % 4];
      if (s % 4 === 0) {
        kick(t);
        tone(ch[0] - 24, t, sp * 3, "sawtooth", 0.07);
      }
      if (s % 4 === 2) noise(t, 0.05, 0.12);
      if (s % 2 === 0)
        tone(ch[(s / 2) % 3] + 12, t, sp * 1.8, "triangle", 0.11);
    },
  },
  suspense: {
    bpm: 96,
    play(s, t, sp) {
      const r = [45, 41, 43, 40][Math.floor(s / 16) % 4];
      if (s % 2 === 0) tone(r, t, sp * 1.5, "sawtooth", 0.07);
      if (s % 8 === 0) kick(t, 0.5);
      if (s % 16 === 0) {
        tone(r + 24, t, sp * 16, "sine", 0.05);
        tone(r + 27, t, sp * 16, "sine", 0.04);
      }
      if (s % 4 === 3) tone(r + 31, t, sp, "square", 0.025);
    },
  },
  chill: {
    bpm: 84,
    play(s, t, sp) {
      const ch = [
        [62, 65, 69, 72],
        [60, 64, 67, 71],
        [57, 60, 64, 67],
        [59, 62, 65, 69],
      ][Math.floor(s / 16) % 4];
      if (s % 16 === 0)
        ch.forEach((m) => tone(m, t, sp * 16, "sine", 0.04));
      if (s % 4 === 0)
        tone(
          ch[[0, 2, 3, 1, 2, 0, 3, 2][(s / 4) % 8]] + 12,
          t,
          sp * 3,
          "triangle",
          0.07,
        );
      if (s % 8 === 0) {
        kick(t, 0.4);
        tone(ch[0] - 24, t, sp * 6, "sine", 0.12);
      }
      if (s % 4 === 2) noise(t, 0.04, 0.05, 8000);
    },
  },
  arcade: {
    bpm: 150,
    play(s, t, sp) {
      const ch = [
        [72, 76, 79],
        [69, 72, 76],
        [65, 69, 72],
        [67, 71, 74],
      ][Math.floor(s / 16) % 4];
      tone(
        ch[[0, 1, 2, 1][s % 4]] + (s % 8 >= 4 ? 12 : 0),
        t,
        sp * 0.9,
        "square",
        0.045,
      );
      if (s % 2 === 0) tone(ch[0] - 24, t, sp * 1.5, "square", 0.05);
      if (s % 4 === 0) noise(t, 0.06, 0.1, 2000);
    },
  },
  drumroll: {
    bpm: 120,
    play(s, t) {
      noise(t, 0.07, 0.06 + 0.25 * ((s % 64) / 64), 1500);
      if (s % 64 === 0) {
        kick(t, 0.8);
        noise(t, 1.2, 0.25, 5000);
      }
    },
  },
  tet: {
    bpm: 108,
    play(s, t, sp) {
      const ch = [
        [60, 64, 67],
        [62, 67, 69],
        [57, 60, 64],
        [55, 60, 62],
      ][Math.floor(s / 16) % 4];
      if (s % 4 === 0) {
        kick(t, 0.75);
        tone(ch[0] - 24, t, sp * 3, "triangle", 0.09);
      }
      if (s % 8 === 4) noise(t, 0.08, 0.18, 2500);
      if (s % 2 === 0)
        tone(ch[(s / 2) % 3] + 12, t, sp * 1.6, "square", 0.08);
      if (s % 16 === 12) tone(ch[2] + 24, t, sp * 2, "triangle", 0.07);
    },
  },
};
function sch() {
  const sp = 60 / cur.bpm / 4;
  while (nextT < ac.currentTime + 0.15) {
    try {
      cur.play(step, nextT, sp);
    } catch (e) {}
    step++;
    nextT += sp;
  }
}
/* YouTube / YouTube Music */
let yp = null,
  ytReady = false,
  ytWant = false,
  ytApi = null;
const ytLink = () => youtubeLink(S);
function ytMsg(t) {
  const m = $("#ytmsg");
  m.textContent = t;
  m.hidden = !t;
}
function loadYTApi() {
  if (window.YT && YT.Player) return Promise.resolve();
  if (ytApi) return ytApi;
  ytApi = new Promise((res, rej) => {
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => {
      ytApi = null;
      rej();
    };
    document.head.appendChild(s);
  });
  return ytApi;
}
const YTERR = {
  2: "That YouTube link looks broken.",
  5: "This video can’t play in an embedded player.",
  100: "That video was removed or is private.",
  101: "The owner doesn’t allow this video on other sites. Try another upload of the same song.",
  150: "The owner doesn’t allow this video on other sites. Try another upload of the same song.",
  153: "YouTube refused to play here. Open the page from a web host instead of from a file.",
};
function setupYT() {
  const on = !!(S.yt || S.ytlist);
  if (yp) {
    try {
      yp.destroy();
    } catch (e) {}
    yp = null;
    ytReady = false;
  }
  $("#ytwrap").innerHTML = '<div id="ytbox"></div>';
  $("#ytwrap").hidden = !on;
  ytMsg("");
  if (!on) return;
  if (location.protocol === "file:")
    ytMsg(
      "YouTube usually won’t play when this page is opened as a file on your computer. Put it on a web host and it will.",
    );
  loadYTApi()
    .then(() => {
      const pv = { playsinline: 1, rel: 0 };
      if (location.origin && location.origin !== "null")
        pv.origin = location.origin;
      if (S.ytt && S.yt) pv.start = S.ytt;
      if (S.ytlist) {
        pv.listType = "playlist";
        pv.list = S.ytlist;
        pv.loop = 1;
      } else {
        pv.loop = 1;
        pv.playlist = S.yt;
      }
      const opt = {
        width: "100%",
        height: "100%",
        playerVars: pv,
        events: {
          onReady() {
            ytReady = true;
            if (location.protocol !== "file:") ytMsg("");
            try {
              yp.setVolume(S.vol);
              if (ytWant) (autoMode ? ytAuto : ytPlay)();
            } catch (e) {}
          },
          onStateChange(e) {
            if (e.data === 1) {
              ytMsg("");
              clearTimeout(ytDog);
              if (!ytWant) {
                ytWant = true;
                playing = true;
                previewing = true;
                userPaused = false;
                ui();
              }
            } // started from the video's own play button
            if (e.data === 2 && ytWant) {
              ytWant = false;
              playing = false;
              previewing = false;
              userPaused = true;
              ui();
            } // paused from the video's own controls
          },
          onError(e) {
            ytErr = true;
            soundBanner(false);
            ytMsg(YTERR[e.data] || "YouTube couldn’t play this video.");
          },
        },
      };
      if (S.yt) opt.videoId = S.yt;
      yp = new YT.Player("ytbox", opt);
    })
    .catch(() =>
      ytMsg(
        "Couldn’t load the YouTube player. Check your internet connection.",
      ),
    );
}
let ytDog = null;
function ytPlay() {
  try {
    yp.unMute();
    yp.setVolume(S.vol);
    yp.playVideo();
  } catch (e) {}
  clearTimeout(ytDog);
  ytDog = setTimeout(() => {
    if (!ytWant || !yp) return;
    let st = -1;
    try {
      st = yp.getPlayerState();
    } catch (e) {}
    if (st !== 1 && st !== 3)
      ytMsg(
        "Your browser blocked YouTube from starting by itself. Press play on the video once. After that, the wheel can start and stop the music.",
      );
  }, 2500);
}
function startMusic() {
  if (playing) return;
  if (S.yt || S.ytlist) {
    ytWant = true;
    playing = true;
    if (ytReady) ytPlay();
    else
      ytMsg(
        "The YouTube player is still loading. The music will start as soon as it’s ready.",
      );
    ui();
    return;
  }
  if (S.musicurl) {
    if (audio.dataset.u !== S.musicurl) {
      audio.src = S.musicurl;
      audio.dataset.u = S.musicurl;
    }
    audio.volume = S.vol / 100;
    audio.play().catch(() => {});
    playing = true;
    ui();
    return;
  }
  if (S.music === "none" || !ac) return;
  bus = ac.createGain();
  bus.connect(master);
  cur = TR[S.music];
  step = 0;
  nextT = ac.currentTime + 0.05;
  timer = setInterval(sch, 25);
  sch();
  playing = true;
  ui();
}
function stopMusic() {
  ytWant = false;
  if (ytReady)
    try {
      yp.pauseVideo();
    } catch (e) {}
  if (!playing) return;
  playing = false;
  audio.pause();
  if (timer) {
    clearInterval(timer);
    timer = null;
    const b = bus;
    b.gain.setTargetAtTime(0, ac.currentTime, 0.15);
    setTimeout(() => b.disconnect(), 1500);
  }
  ui();
}
/* One switch for the music, shared by the button under the wheel, the panel button and the M key.
   Pausing also stops spins from starting the music again until it is played. */
let userPaused = false;
function ui() {
  const on = playing;
  $("#mbtn").setAttribute("aria-pressed", on);
  $("#mtxt").textContent = on ? "Pause music" : "Play music";
  $("#preview").textContent = on ? "Pause" : "Play";
}
function setMusic(on) {
  previewing = on;
  userPaused = !on;
  if (on) {
    ensureAC();
    soundBanner(false);
    audio.muted = false;
    if (ytReady)
      try {
        yp.unMute();
      } catch (e) {}
    stopMusic();
    startMusic();
  } else stopMusic();
  ui();
}
const toggleMusic = () => setMusic(!playing);
function restartIfPlaying() {
  if (playing) {
    stopMusic();
    ensureAC();
    startMusic();
  }
}
function tick() {
  if (ac && master)
    tone(98, ac.currentTime, 0.03, "square", 0.05, master);
  const p = $(".ptr");
  p.classList.remove("f");
  void p.offsetWidth;
  p.classList.add("f");
}
function fanfare() {
  if (!ac) return;
  const t = ac.currentTime;
  [72, 76, 79, 84].forEach((m, i) =>
    tone(
      m,
      t + i * 0.09,
      i === 3 ? 0.7 : 0.18,
      "triangle",
      0.18,
      master,
    ),
  );
}
/* Auto-start when a share link carries its own music.
   Browsers often refuse sound before the visitor clicks, so if the first try is refused,
   the music starts muted and its sound comes on with the first click or key press. */
let autoMode = false,
  needUnlock = false,
  ytErr = false;
function soundBanner(on) {
  needUnlock = on;
  $("#sound").hidden = !on;
}
function autoStart() {
  if (!(S.yt || S.ytlist || S.musicurl)) return;
  autoMode = true;
  previewing = true;
  playing = true;
  ui();
  if (S.yt || S.ytlist) {
    ytWant = true;
    if (ytReady) ytAuto();
    return;
  }
  audio.src = S.musicurl;
  audio.dataset.u = S.musicurl;
  audio.volume = S.vol / 100;
  audio.muted = false;
  audio.play().catch(() => {
    audio.muted = true;
    audio.play().catch(() => {});
    soundBanner(true);
  });
}
function ytAuto() {
  autoMode = false;
  try {
    yp.unMute();
    yp.setVolume(S.vol);
    yp.playVideo();
  } catch (e) {}
  setTimeout(() => {
    if (!ytWant || !yp || ytErr) return;
    let st = -1;
    try {
      st = yp.getPlayerState();
    } catch (e) {}
    if (st === 1 && !yp.isMuted()) return;
    try {
      yp.mute();
      yp.playVideo();
    } catch (e) {}
    soundBanner(true);
  }, 1500);
}
function unlock(e) {
  if (!needUnlock) return;
  soundBanner(false);
  ensureAC();
  // A first click on a music button should only do what that button says, so it doesn't start the sound here.
  if (
    e &&
    e.target &&
    e.target.closest &&
    e.target.closest("#mbtn,#preview")
  ) {
    audio.muted = false;
    if (ytReady)
      try {
        yp.unMute();
      } catch (x) {}
    return;
  }
  if (S.yt || S.ytlist) {
    if (ytReady)
      try {
        yp.unMute();
        yp.setVolume(S.vol);
        if (ytWant) yp.playVideo();
      } catch (e) {}
  } else {
    audio.muted = false;
    if (playing) audio.play().catch(() => {});
  }
}
window.addEventListener("pointerdown", unlock, true);
window.addEventListener("keydown", unlock, true);

/* ---------- view switch (wheel <-> sticks) ---------- */
const MIN_RACE_S = 5; // a stick race needs at least this long; the stored spin time is untouched
let stickSfx = null; // one engine per AudioContext, created lazily on the first shake
function shake() {
  if (cancelRace || spinning || !S.items.length) return;
  ensureAC();
  // No AudioContext (unsupported or blocked): race silently rather than throw every frame.
  if (!stickSfx && ac && master) stickSfx = createStickSfx(ac, master);
  $("#shakeBtn").disabled = true;
  if (!userPaused) startMusic();
  cancelRace = runStickRace({
    canvas: $("#sticks"),
    names: [...S.items],
    duration: Math.max(MIN_RACE_S, S.spin),
    ending: S.ending,
    sfx: stickSfx,
    onEvent: (event) => {
      if (event.type === "doubleFall") addResultNote(doubleFallNote(S.items, event.sticks));
    },
    onDone: (win, order) => {
      cancelRace = null;
      $("#shakeBtn").disabled = false;
      doneSticks(win, order);
    },
  });
}
/* Stops a race that's still running without declaring a winner: view switch, editing entries
   and a hashchange all need to abandon the current race cleanly rather than let it finish. */
function cancelShake() {
  if (!cancelRace) return;
  cancelRace();
  cancelRace = null;
  $("#shakeBtn").disabled = false;
  if (!S.bg && !previewing) stopMusic();
  if (viewUI) viewUI.redraw();
}
viewUI = initViewUI({
  onShake: shake,
  getNames: () => S.items,
  onViewChange: () => {
    cancelShake();
    cancelSpin();
  },
  isRacing: () => !!cancelRace,
});

/* ---------- events ---------- */
$("#spinBtn").addEventListener("click", spin);
document.addEventListener("keydown", (e) => {
  const typing = /INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName);
  if (e.code === "Space" && !typing) {
    e.preventDefault();
    if (viewUI.getView() === "wheel") spin();
    else shake();
  }
  if (
    (e.key === "m" || e.key === "M") &&
    !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !$("#mbtn").hidden
  )
    toggleMusic();
  if (e.key === "Escape" && !$("#pop").hidden) $("#pop").hidden = true;
  if (e.key === "Escape" && !$("#stickPop").hidden) $("#stickPop").hidden = true;
});
["#title", "#items", "#vol", "#spin", "#bg"].forEach((id) =>
  $(id).addEventListener("input", fromForm),
);
$("#music").addEventListener("change", () => {
  S.music = $("#music").value;
  sync();
  restartIfPlaying();
});
function setMusicLink(v) {
  const was = playing;
  stopMusic();
  const r = parseMusicLink(v);
  if (r.error) {
    ytMsg(
      "That YouTube link has no video or playlist in it. Copy the link from the Share button on YouTube.",
    );
    return;
  }
  S.musicurl = r.musicurl;
  S.yt = r.yt;
  S.ytlist = r.ytlist;
  S.ytt = r.ytt;
  setupYT();
  sync();
  if (was) {
    ensureAC();
    startMusic();
  }
}
$("#murl").addEventListener("change", () =>
  setMusicLink($("#murl").value),
);
$("#clearM").addEventListener("click", () => {
  $("#murl").value = "";
  setMusicLink("");
});
$("#ending").addEventListener("change", () => {
  S.ending = $("#ending").value;
  sync();
});
$("#preview").addEventListener("click", toggleMusic);
$("#mbtn").addEventListener("click", toggleMusic);
$("#shuffle").addEventListener("click", () => {
  cancelShake();
  shuffle(S.items, rand);
  $("#items").value = S.items.join("\n");
  sync();
});
$("#copy").addEventListener("click", async () => {
  const v = $("#link").value;
  try {
    await navigator.clipboard.writeText(v);
    $("#copyMsg").textContent =
      "Copied. Paste it anywhere to share this exact wheel.";
  } catch (e) {
    $("#link").select();
    $("#copyMsg").textContent =
      "Press Ctrl+C (or Cmd+C) to copy the selected link.";
  }
});
$("#closeW").addEventListener("click", () => {
  $("#pop").hidden = true;
  $("#spinBtn").focus();
});
$("#removeW").addEventListener("click", () => {
  if (winIdx >= 0 && winIdx < S.items.length) {
    cancelShake();
    S.items.splice(winIdx, 1);
    $("#items").value = S.items.join("\n");
    sync();
  }
  $("#pop").hidden = true;
});
$("#pop").addEventListener("click", (e) => {
  if (e.target.id === "pop") $("#pop").hidden = true;
});
$("#stickKeep").addEventListener("click", () => {
  $("#stickPop").hidden = true;
  $("#shakeBtn").focus();
});
$("#stickRemove").addEventListener("click", () => {
  if (stickWinIdx >= 0 && stickWinIdx < S.items.length) {
    cancelShake();
    S.items.splice(stickWinIdx, 1);
    $("#items").value = S.items.join("\n");
    sync();
  }
  $("#stickPop").hidden = true;
});
$("#stickPop").addEventListener("click", (e) => {
  if (e.target.id === "stickPop") $("#stickPop").hidden = true;
});
window.addEventListener("hashchange", () => {
  if (location.hash !== buildHash()) {
    cancelShake();
    const o = S.yt + S.ytlist + S.ytt;
    S = readURL();
    toForm();
    sync();
    if (o !== S.yt + S.ytlist + S.ytt) {
      stopMusic();
      setupYT();
    }
  }
});
new ResizeObserver(draw).observe(cv);
if (document.fonts) document.fonts.ready.then(draw);

S = readURL();
toForm();
sync();
setupYT();
autoStart();
