const connectBtn = document.getElementById("connect");
const statusEl = document.getElementById("status");
const phaseEl = document.getElementById("phase");
const timerEl = document.getElementById("timer");
const breakSelect = document.getElementById("breakSelect");
const breakAppliedEl = document.getElementById("breakApplied");
const themeSelect = document.getElementById("themeSelect");
const modeSelect = document.getElementById("modeSelect");
const ipInput = document.getElementById("ipInput");
const studySelect = document.getElementById("studySelect");
const studyAppliedEl = document.getElementById("studyApplied");
const startBtn = document.getElementById("startBtn");
const disconnectBtn = document.getElementById("disconnect");
const deviceIdInput = document.getElementById("deviceIdInput");
const linkDeviceBtn = document.getElementById("linkDeviceBtn");
const linkedDevicesEl = document.getElementById("linkedDevices");

// Points & Session Tracking
let sessionStarted = false;
let previousPhase = "";

async function updatePoints(points, reason) {
    const userJson = localStorage.getItem('currentUser') || sessionStorage.getItem('currentUser');
    if (!userJson) return; // No user logged in

    const user = JSON.parse(userJson);
    if (!user || !user.email) return;

    try {
        const res = await fetch('/api/update-points', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: user.email, points })
        });
        const data = await res.json();
        if (data.status === 'success') {
            console.log(`Points updated: +${points} (${reason})`);
            // Update UI
            updateUserStats();
        }
    } catch (e) {
        console.error("Failed to update points", e);
    }
}

function checkSessionStatus(newPhase) {
    if (previousPhase === "") {
        previousPhase = newPhase;
        return;
    }

    if (newPhase === previousPhase) return;

    // Transition Logic
    if (previousPhase !== "study" && newPhase === "study") {
        sessionStarted = true;
        console.log("Session Started");
    } else if (previousPhase === "study" && sessionStarted) {
        if (newPhase === "break") {
            // Session Finished Successfully
            updatePoints(5, "Session Finished");
            showMotivationalQuote();
        } else {
            // Session Interrupted (e.g. stopped or reset)
            updatePoints(2, "Session Incomplete");
            showMotivationalQuote();
        }
        sessionStarted = false;
    }
    previousPhase = newPhase;
}

async function linkDevice() {
    const userJson = localStorage.getItem('currentUser') || sessionStorage.getItem('currentUser');
    if (!userJson) return;
    const user = JSON.parse(userJson);
    const deviceId = (deviceIdInput?.value || '').trim();
    if (!deviceId) return;
    try {
        const res = await fetch('/api/link-device', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: user.email, deviceId })
        });
        const data = await res.json();
        if (data.status === 'success' && linkedDevicesEl) {
            linkedDevicesEl.textContent = `Linked: ${data.devices.join(', ')}`;
        }
    } catch (e) {}
}

if (linkDeviceBtn) {
    linkDeviceBtn.addEventListener('click', linkDevice);
}

let port;
let reader;
let writer;
let decoder = new TextDecoder();
let buffer = "";

let phase = "";
let lastRemainingMs = null;
let lastUpdateTs = null;
let breakMinutes = 5;
let studyMinutes = 25;
let theme = "student";
let mode = "ethernet";
let pollTimer = null;

function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return `${mm}:${ss}`;
}

function render() {
  const now = Date.now();
  let displayMs = lastRemainingMs;
  if (lastRemainingMs != null && lastUpdateTs != null) {
    const elapsed = now - lastUpdateTs;
    displayMs = Math.max(0, lastRemainingMs - elapsed);
  }
  phaseEl.textContent = phase ? (phase === "study" ? "Study Time" : "Break Time") : "–";
  timerEl.textContent = displayMs != null ? formatTime(displayMs) : "00:00";
  breakAppliedEl.textContent = `Applied: ${breakMinutes} min`;
  studyAppliedEl.textContent = `Applied: ${studyMinutes} min`;
  document.body.classList.toggle("theme-student", theme === "student");
}

async function connect() {
  if (mode === "serial") {
    if (!("serial" in navigator)) {
      statusEl.textContent = "Web Serial unsupported";
      return;
    }
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      reader = port.readable.getReader();
      writer = port.writable.getWriter();
      statusEl.textContent = "Connected";
      readLoop();
    } catch (e) {
      statusEl.textContent = "Connection failed";
    }
  } else {
    connectEthernet();
  }
}

async function readLoop() {
  buffer = "";
  while (port) {
    try {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line) continue;
          handleLine(line);
        }
      }
    } catch (e) {
      statusEl.textContent = "Read error";
      break;
    }
  }
}

function handleLine(line) {
  try {
    const data = JSON.parse(line);
    if (data.phase) {
        phase = String(data.phase);
        checkSessionStatus(phase);
    }
    if (data.remaining_ms != null) {
      lastRemainingMs = Number(data.remaining_ms);
      lastUpdateTs = Date.now();
    }
    if (data.break_minutes != null) {
      breakMinutes = Number(data.break_minutes);
      if (!isNaN(breakMinutes)) breakSelect.value = String(breakMinutes);
    }
    if (data.study_minutes != null) {
      studyMinutes = Number(data.study_minutes);
      if (!isNaN(studyMinutes)) studySelect.value = String(studyMinutes);
    }
    render();
  } catch {}
}

connectBtn.addEventListener("click", () => {
  connect();
});

async function disconnectDevice() {
  if (mode === "serial") {
    const currentPort = port;
    port = null;
    try {
      if (reader) {
        await reader.cancel();
        reader.releaseLock();
      }
    } catch {}
    reader = null;
    try {
      if (writer) {
        writer.releaseLock();
      }
    } catch {}
    writer = null;
    try {
      if (currentPort) {
        await currentPort.close();
      }
    } catch {}
  } else if (mode === "ethernet") {
    const ip = ipInput.value.trim();
    if (ip) {
      try {
        await fetch(`http://${ip}/config`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command: "stop" })
        });
      } catch {}
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }
  statusEl.textContent = "Disconnected";
}

if (disconnectBtn) {
  disconnectBtn.addEventListener("click", () => {
    disconnectDevice();
  });
}

if (startBtn) {
  startBtn.addEventListener("click", async () => {
    sessionStarted = true;
    if (mode === "serial") {
      if (!writer) {
        statusEl.textContent = "Serial not connected";
        return;
      }
      const msg = JSON.stringify({ command: "start" }) + "\n";
      try {
        await writer.write(new TextEncoder().encode(msg));
      } catch {
        statusEl.textContent = "Start failed";
      }
    } else if (mode === "ethernet") {
      const ip = ipInput.value.trim();
      if (!ip) {
        statusEl.textContent = "Enter IP";
        return;
      }
      if (!pollTimer) {
        connectEthernet();
      }
      try {
        await fetch(`http://${ip}/config`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ command: "start" })
        });
        statusEl.textContent = "Started";
      } catch {
        statusEl.textContent = "Start failed";
      }
    }
  });
}

function initBreakSelect() {
  for (let m = 5; m <= 15; m++) {
    const opt = document.createElement("option");
    opt.value = String(m);
    opt.textContent = `${m} min`;
    breakSelect.appendChild(opt);
  }
  breakSelect.value = String(breakMinutes);
}

breakSelect.addEventListener("change", async () => {
  breakMinutes = Number(breakSelect.value);
  if (mode === "serial" && writer) {
    const msg = JSON.stringify({ break_minutes: breakMinutes }) + "\n";
    try {
      await writer.write(new TextEncoder().encode(msg));
    } catch {}
  } else if (mode === "ethernet") {
    const ip = ipInput.value.trim();
    if (ip) {
      try {
        await fetch(`http://${ip}/config`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ break_minutes: breakMinutes })
        });
      } catch {}
    }
  }
  render();
});

async function updateLeaderboard() {
    try {
        const res = await fetch('/api/leaderboard');
        const data = await res.json();
        if (data.status === 'success') {
            const tbody = document.getElementById('leaderboardBody');
            if (tbody) {
                tbody.innerHTML = '';
                data.leaderboard.forEach((user, index) => {
                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td>#${index + 1}</td>
                        <td>${user.username}</td>
                        <td>${user.points}</td>
                    `;
                    tbody.appendChild(row);
                });
            }
        }
    } catch (e) {
        console.error("Failed to update leaderboard", e);
    }
}

async function updateUserStats() {
    const userJson = localStorage.getItem('currentUser') || sessionStorage.getItem('currentUser');
    if (!userJson) return;

    const user = JSON.parse(userJson);
    if (!user || !user.email) return;

    try {
        const res = await fetch('/api/rank', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: user.email })
        });
        const data = await res.json();
        
        if (data.status === 'success') {
            const pointsEl = document.getElementById('userPoints');
            const rankEl = document.getElementById('userRank');
            
            if (pointsEl) pointsEl.textContent = data.points;
            if (rankEl) rankEl.textContent = `#${data.rank}`;
        }
    } catch (e) {
        console.error("Failed to fetch user stats", e);
    }
}

// Modal Logic
const modal = document.getElementById("leaderboardModal");
const btn = document.getElementById("viewLeaderboardBtn");
const span = document.getElementById("closeModal");

if (btn) {
    btn.onclick = function() {
        modal.classList.remove("hidden");
        updateLeaderboard(); // Refresh data when opening
    }
}

if (span) {
    span.onclick = function() {
        modal.classList.add("hidden");
    }
}

window.onclick = function(event) {
    const lbModal = document.getElementById("leaderboardModal");
    const qModal = document.getElementById("quoteModal");
    if (lbModal && event.target == lbModal) {
        lbModal.classList.add("hidden");
    }
    if (qModal && event.target == qModal) {
        qModal.classList.add("hidden");
    }
    const logoutModal = document.getElementById("logoutModal");
    if (logoutModal && event.target == logoutModal) {
        logoutModal.classList.add("hidden");
    }
}

// Logout Logic
const logoutBtn = document.getElementById("logoutBtn");
const logoutModal = document.getElementById("logoutModal");
const confirmLogoutBtn = document.getElementById("confirmLogoutBtn");
const cancelLogoutBtn = document.getElementById("cancelLogoutBtn");

if (logoutBtn && logoutModal) {
    logoutBtn.addEventListener("click", () => {
        logoutModal.classList.remove("hidden");
    });
}

if (confirmLogoutBtn) {
    confirmLogoutBtn.addEventListener("click", () => {
        localStorage.removeItem("currentUser");
        sessionStorage.removeItem("currentUser");
        window.location.href = "login.html";
    });
}

if (cancelLogoutBtn) {
    cancelLogoutBtn.addEventListener("click", () => {
        if (logoutModal) logoutModal.classList.add("hidden");
    });
}

// Motivational Quotes Logic
const quotes = [
  { text: "The man who does not read books has no advantage over the one who cannot read them.", author: "Mark Twain" },
  { text: "Education is the passport to the future, for tomorrow belongs to those who prepare for it today.", author: "Malcolm X" },
  { text: "Teachers can open the door, but you must enter it yourself.", author: "Chinese proverb" },
  { text: "The beautiful thing about learning is that no one can take it away from you.", author: "B.B. King" },
  { text: "Education is the most powerful weapon you can use to change the world.", author: "B.B. King" },
  { text: "The mind is not a vessel to be filled but a fire to be ignited.", author: "Plutarch" },
  { text: "Don’t let what you cannot do interfere with what you can do.", author: "John Wooden" },
  { text: "A person who never made a mistake never tried anything new.", author: "Albert Einstein" },
  { text: "Never let the fear of striking out stop you from playing the game.", author: "Babe Ruth" },
  { text: "Procrastination makes easy things hard and hard things harder.", author: "Mason Cooley" },
  { text: "You don’t have to be great to start, but you have to start to be great.", author: "Zig Ziglar" },
  { text: "The expert in anything was once a beginner.", author: "Helen Hayes" },
  { text: "The way to get started is to quit talking and begin doing.", author: "Walt Disney" },
  { text: "There are no shortcuts to any place worth going.", author: "Beverly Stills" },
  { text: "I think it’s possible for ordinary people to choose to be extraordinary.", author: "Elon Musk" },
  { text: "I find that the harder I work, the more luck I seem to have.", author: "Thomas Jefferson" },
  { text: "Genius is 10% inspiration, 90% perspiration.", author: "Thomas Edison" },
  { text: "Motivation is what gets you started. Habit is what keeps you going.", author: "Jim Ryun" },
  { text: "Success is the sum of small efforts, repeated.", author: "R. Collier" },
  { text: "The best way to predict your future is to create it.", author: "Abraham Lincoln" },
  { text: "The future belongs to those who believe in the beauty of their dreams.", author: "Eleanor Roosevelt" },
  { text: "You are braver than you believe, stronger than you seem and smarter than you think.", author: "A.A. Milne" },
  { text: "Learn from yesterday. Live for today. Hope for tomorrow.", author: "Albert Einstein" },
  { text: "The more that you read, the more things you will know, the more that you learn, the more places you’ll go.", author: "Dr. Seuss" },
  { text: "Today a reader. Tomorrow a leader.", author: "Anonymous" },
  { text: "In a world where you can be anything, be kind.", author: "Jennifer Dukes Lee" },
  { text: "None of us is as smart as all of us.", author: "Ken Blanchard" },
  { text: "He who asks a question is a fool for five minutes; he who does not ask a question remains a fool forever.", author: "Chinese proverb" },
  { text: "You have to be odd to be No.1.", author: "Dr. Seuss" }
];

function showMotivationalQuote() {
    const randomIndex = Math.floor(Math.random() * quotes.length);
    const quote = quotes[randomIndex];
    
    const modal = document.getElementById("quoteModal");
    const textEl = document.getElementById("quoteText");
    const authorEl = document.getElementById("quoteAuthor");
    
    if (textEl) textEl.textContent = `"${quote.text}"`;
    if (authorEl) authorEl.textContent = `- ${quote.author}`;
    if (modal) modal.classList.remove("hidden");
}

const closeQuoteBtn = document.getElementById("closeQuoteModal");
if (closeQuoteBtn) {
    const modal = document.getElementById("quoteModal");
    closeQuoteBtn.onclick = function() {
        modal.classList.add("hidden");
    }
}

// Initialize
initMode();
initTheme();
initStudySelect();
initBreakSelect();
render();
updateUserStats(); // Fetch initial stats

function initStudySelect() {
  const opt = document.createElement("option");
  opt.value = "25";
  opt.textContent = "25 min";
  studySelect.appendChild(opt);
  studySelect.value = String(studyMinutes);
}

function initBreakSelect() {
  const options = [5, 15];
  options.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = String(m);
    opt.textContent = `${m} min`;
    breakSelect.appendChild(opt);
  });
  breakSelect.value = String(breakMinutes);
}

function initTheme() {
  const saved = localStorage.getItem("pomodoro_theme");
  theme = saved || "student";
  themeSelect.value = theme;
}

function initMode() {
  const saved = localStorage.getItem("pomodoro_mode");
  mode = saved || "ethernet";
  modeSelect.value = mode;
  if (mode === "serial") {
    autoConnectSerialIfGranted();
  }
}

themeSelect.addEventListener("change", () => {
  theme = themeSelect.value;
  localStorage.setItem("pomodoro_theme", theme);
  render();
});

modeSelect.addEventListener("change", () => {
  mode = modeSelect.value;
  localStorage.setItem("pomodoro_mode", mode);
  if (mode === "serial") {
    autoConnectSerialIfGranted();
  }
});

function connectEthernet() {
  const ip = ipInput.value.trim();
  if (!ip) {
    statusEl.textContent = "Enter IP";
    return;
  }
  statusEl.textContent = "Connected";
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    try {
      const res = await fetch(`http://${ip}/status`, { cache: "no-store" });
      const data = await res.json();
      if (data.phase) {
        phase = String(data.phase);
        checkSessionStatus(phase);
      }
      if (data.remaining_ms != null) {
        lastRemainingMs = Number(data.remaining_ms);
        lastUpdateTs = Date.now();
      }
      if (data.break_minutes != null) {
        breakMinutes = Number(data.break_minutes);
        if (!isNaN(breakMinutes)) breakSelect.value = String(breakMinutes);
      }
      if (data.study_minutes != null) {
        studyMinutes = Number(data.study_minutes);
        if (!isNaN(studyMinutes)) studySelect.value = String(studyMinutes);
      }
      render();
    } catch {}
  }, 1000);
}

studySelect.addEventListener("change", async () => {
  studyMinutes = Number(studySelect.value);
  if (mode === "serial" && writer) {
    const msg = JSON.stringify({ study_minutes: studyMinutes }) + "\n";
    try {
      await writer.write(new TextEncoder().encode(msg));
    } catch {}
  } else if (mode === "ethernet") {
    const ip = ipInput.value.trim();
    if (ip) {
      try {
        await fetch(`http://${ip}/config`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ study_minutes: studyMinutes })
        });
      } catch {}
    }
  }
  render();
});

async function autoConnectSerialIfGranted() {
  if (!("serial" in navigator)) return;
  try {
    const ports = await navigator.serial.getPorts();
    if (ports && ports.length && !port) {
      port = ports[0];
      await port.open({ baudRate: 115200 });
      reader = port.readable.getReader();
      writer = port.writable.getWriter();
      statusEl.textContent = "Connected";
      readLoop();
    }
  } catch {
    statusEl.textContent = "Connection failed";
  }
}

if ("serial" in navigator) {
  try {
    navigator.serial.addEventListener("connect", () => {
      if (mode === "serial") autoConnectSerialIfGranted();
    });
    navigator.serial.addEventListener("disconnect", () => {
      statusEl.textContent = "Disconnected";
      port = null;
      reader = null;
      writer = null;
    });
  } catch {}
}
