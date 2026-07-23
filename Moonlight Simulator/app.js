const API_BASE = "";

const phaseMap = {
  new: { label: "New Moon", illumination: 0, progress: 0 },
  "waxing-crescent": { label: "Waxing Crescent", illumination: 25, progress: 12.5 },
  "first-quarter": { label: "First Quarter", illumination: 50, progress: 25 },
  full: { label: "Full Moon", illumination: 100, progress: 50 },
  "last-quarter": { label: "Last Quarter", illumination: 50, progress: 75 },
  "waning-crescent": { label: "Waning Crescent", illumination: 25, progress: 87.5 }
};

const defaultSettings = {
  dayLength: 24,
  normalDayLength: 24,
  testDayLength: 10,
  adminTesting: false,
  scheduleLength: 29.5,
  startingPhase: "full",
  startingTime: "18:00",
  maxBrightness: 100,
  transitionStyle: "smooth"
};

let adminTesting = false;
let normalDayLength = 24;
let testDayLength = 10;
let backendAvailable = true;
let localClock = {
  status: "ready",
  seconds: parseMilitaryTime(defaultSettings.startingTime),
  anchorSeconds: parseMilitaryTime(defaultSettings.startingTime),
  anchorRealMs: Date.now()
};

const els = {
  form: document.querySelector("#settingsForm"),
  dayLength: document.querySelector("#dayLength"),
  dayLengthValue: document.querySelector("#dayLengthValue"),
  dayLengthMinHint: document.querySelector("#dayLengthMinHint"),
  dayLengthMaxHint: document.querySelector("#dayLengthMaxHint"),
  adminTestButton: document.querySelector("#adminTestButton"),
  adminTestPanel: document.querySelector("#adminTestPanel"),
  scheduleLength: document.querySelector("#scheduleLength"),
  scheduleLengthValue: document.querySelector("#scheduleLengthValue"),
  startingPhase: document.querySelector("#startingPhase"),
  startingTime: document.querySelector("#startingTime"),
  startingTimeValue: document.querySelector("#startingTimeValue"),
  maxBrightness: document.querySelector("#maxBrightness"),
  transitionStyle: document.querySelector("#transitionStyle"),
  phaseTitle: document.querySelector("#phaseTitle"),
  phasePercent: document.querySelector("#phasePercent"),
  moonShadow: document.querySelector("#moonShadow"),
  cycleProgress: document.querySelector("#cycleProgress"),
  servoTarget: document.querySelector("#servoTarget"),
  lightOutput: document.querySelector("#lightOutput"),
  simulatedTime: document.querySelector("#simulatedTime"),
  summaryDay: document.querySelector("#summaryDay"),
  summarySchedule: document.querySelector("#summarySchedule"),
  summaryPhase: document.querySelector("#summaryPhase"),
  summaryBrightness: document.querySelector("#summaryBrightness"),
  summaryStartTime: document.querySelector("#summaryStartTime"),
  summarySimulatedTime: document.querySelector("#summarySimulatedTime"),
  chartStartLabel: document.querySelector("#chartStartLabel"),
  chartDurationLabel: document.querySelector("#chartDurationLabel"),
  canvas: document.querySelector("#scheduleChart"),
  toast: document.querySelector("#toast"),
  statusDot: document.querySelector("#statusDot"),
  systemStatus: document.querySelector("#systemStatus")
};

function parseMilitaryTime(value) {
  const [hours, minutes, seconds = "0"] = String(value || "00:00").split(":");
  return ((Number(hours) || 0) * 3600 + (Number(minutes) || 0) * 60 + (Number(seconds) || 0)) % 86400;
}

function formatMilitaryTime(totalSeconds, includeSeconds = true) {
  const normalized = ((Math.floor(totalSeconds) % 86400) + 86400) % 86400;
  const hours = Math.floor(normalized / 3600);
  const minutes = Math.floor((normalized % 3600) / 60);
  const seconds = normalized % 60;
  const base = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return includeSeconds ? `${base}:${String(seconds).padStart(2, "0")}` : base;
}

function servoAngleFromTime(totalSeconds) {
  return Math.max(0, Math.min(180, (totalSeconds / 86400) * 180));
}

function formatDayLength(value) {
  const parsed = Number(value);
  if (adminTesting) return `${parsed} ${parsed === 1 ? "minute" : "minutes"}`;
  return `${parsed} ${parsed === 1 ? "hour" : "hours"}`;
}

function formatDays(value) {
  const parsed = Number(value);
  return `${parsed % 1 === 0 ? parsed.toFixed(0) : parsed.toFixed(1)} ${parsed === 1 ? "day" : "days"}`;
}

function updateRangeFill(input) {
  const percentage = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.background = `linear-gradient(90deg, var(--primary) 0 ${percentage}%, rgba(255,255,255,.1) ${percentage}% 100%)`;
}

function getSettings() {
  return {
    dayLength: Number(els.dayLength.value),
    normalDayLength,
    testDayLength,
    adminTesting,
    scheduleLength: Number(els.scheduleLength.value),
    startingPhase: els.startingPhase.value,
    startingTime: els.startingTime.value || "00:00",
    maxBrightness: Math.max(0, Math.min(100, Number(els.maxBrightness.value))),
    transitionStyle: els.transitionStyle.value
  };
}

function configureDayLengthControl(enabled, requestedValue) {
  const wasAdminTesting = adminTesting;
  const currentValue = Number(els.dayLength.value);

  if (!wasAdminTesting && enabled && Number.isFinite(currentValue)) {
    normalDayLength = currentValue;
  } else if (wasAdminTesting && !enabled && Number.isFinite(currentValue)) {
    testDayLength = currentValue;
  }

  adminTesting = Boolean(enabled);
  els.adminTestButton.setAttribute("aria-pressed", String(adminTesting));
  els.adminTestPanel.hidden = !adminTesting;

  if (adminTesting) {
    els.dayLength.min = "1";
    els.dayLength.max = "60";
    els.dayLength.step = "1";
    els.dayLength.value = String(requestedValue ?? testDayLength);
    els.dayLengthMinHint.textContent = "1 min";
    els.dayLengthMaxHint.textContent = "60 min";
  } else {
    els.dayLength.min = "1";
    els.dayLength.max = "48";
    els.dayLength.step = "1";
    els.dayLength.value = String(requestedValue ?? normalDayLength);
    els.dayLengthMinHint.textContent = "1 hr";
    els.dayLengthMaxHint.textContent = "48 hrs";
  }
}

function setSettings(settings) {
  normalDayLength = Number(settings.normalDayLength ?? settings.dayLength ?? 24);
  testDayLength = Number(settings.testDayLength ?? 10);
  configureDayLengthControl(Boolean(settings.adminTesting), settings.dayLength);
  els.scheduleLength.value = settings.scheduleLength;
  els.startingPhase.value = settings.startingPhase;
  els.startingTime.value = settings.startingTime || "18:00";
  els.maxBrightness.value = settings.maxBrightness;
  els.transitionStyle.value = settings.transitionStyle;

  document.querySelectorAll(".phase-option").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.phase === settings.startingPhase));
  });

  localClock.seconds = parseMilitaryTime(els.startingTime.value);
  localClock.anchorSeconds = localClock.seconds;
  localClock.anchorRealMs = Date.now();
  updateUI();
}

function updateMoonVisual(phaseKey) {
  const phase = phaseMap[phaseKey];
  els.phaseTitle.textContent = phase.label;
  els.phasePercent.textContent = `${phase.illumination}% illuminated`;
  els.cycleProgress.textContent = `${phase.progress}%`;

  let transform = "translateX(100%)";
  let radius = "50%";
  if (phaseKey === "new") transform = "translateX(0%)";
  if (phaseKey === "waxing-crescent") transform = "translateX(-24%)";
  if (phaseKey === "first-quarter") { transform = "translateX(-50%)"; radius = "0"; }
  if (phaseKey === "full") transform = "translateX(105%)";
  if (phaseKey === "last-quarter") { transform = "translateX(50%)"; radius = "0"; }
  if (phaseKey === "waning-crescent") transform = "translateX(24%)";

  els.moonShadow.style.transform = transform;
  els.moonShadow.style.borderRadius = radius;
}

function displayLiveState(simulatedTime, servoAngle, status) {
  els.simulatedTime.textContent = simulatedTime;
  els.summarySimulatedTime.textContent = simulatedTime;
  els.servoTarget.textContent = `${Number(servoAngle).toFixed(1)}°`;
  if (status) setStatus(status);
}

function updateUI() {
  const settings = getSettings();
  const phase = phaseMap[settings.startingPhase];
  const startSeconds = parseMilitaryTime(settings.startingTime);

  els.dayLengthValue.textContent = formatDayLength(settings.dayLength);
  els.scheduleLengthValue.textContent = formatDays(settings.scheduleLength);
  els.startingTimeValue.textContent = formatMilitaryTime(startSeconds, false);
  els.summaryDay.textContent = formatDayLength(settings.dayLength);
  els.summarySchedule.textContent = formatDays(settings.scheduleLength);
  els.summaryPhase.textContent = phase.label;
  els.summaryBrightness.textContent = `${settings.maxBrightness}%`;
  els.summaryStartTime.textContent = formatMilitaryTime(startSeconds, false);
  els.chartStartLabel.textContent = `Start: ${phase.label} at ${formatMilitaryTime(startSeconds, false)}`;
  els.chartDurationLabel.textContent = `Duration: ${formatDays(settings.scheduleLength)}`;
  els.lightOutput.textContent = `${Math.round((phase.illumination / 100) * settings.maxBrightness)}%`;

  if (localClock.status !== "running" || !backendAvailable) {
    displayLiveState(formatMilitaryTime(startSeconds), servoAngleFromTime(startSeconds));
  }

  updateRangeFill(els.dayLength);
  updateRangeFill(els.scheduleLength);
  updateMoonVisual(settings.startingPhase);
  drawChart(settings);
}

function drawChart(settings) {
  const canvas = els.canvas;
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const width = rect.width;
  const height = rect.height;
  const padding = { top: 20, right: 18, bottom: 26, left: 40 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  ctx.clearRect(0, 0, width, height);
  ctx.font = "11px Inter, sans-serif";
  ctx.fillStyle = "rgba(173,184,218,.66)";
  ctx.strokeStyle = "rgba(165,181,240,.09)";
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (chartHeight / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
    ctx.fillText(`${100 - i * 25}%`, 4, y + 4);
  }

  const startProgress = phaseMap[settings.startingPhase].progress / 100;
  const points = [];
  for (let i = 0; i <= 120; i += 1) {
    const t = i / 120;
    const cyclePosition = (startProgress + t) % 1;
    let intensity = (1 - Math.cos(cyclePosition * Math.PI * 2)) / 2;
    if (settings.transitionStyle === "stepped") intensity = Math.round(intensity * 8) / 8;
    if (settings.transitionStyle === "instant") intensity = intensity >= 0.5 ? 1 : 0;
    intensity *= settings.maxBrightness / 100;
    points.push({
      x: padding.left + t * chartWidth,
      y: padding.top + chartHeight - intensity * chartHeight
    });
  }

  const gradient = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
  gradient.addColorStop(0, "rgba(142,167,255,.45)");
  gradient.addColorStop(1, "rgba(142,167,255,0)");
  ctx.beginPath();
  ctx.moveTo(points[0].x, height - padding.bottom);
  points.forEach((point) => ctx.lineTo(point.x, point.y));
  ctx.lineTo(points[points.length - 1].x, height - padding.bottom);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();
  points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
  ctx.strokeStyle = "rgba(156,177,255,.95)";
  ctx.lineWidth = 2.5;
  ctx.shadowColor = "rgba(142,167,255,.45)";
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "rgba(173,184,218,.66)";
  ctx.textAlign = "center";
  ctx.fillText("Start", padding.left, height - 6);
  ctx.fillText("Midpoint", padding.left + chartWidth / 2, height - 6);
  ctx.fillText("End", width - padding.right, height - 6);
  ctx.textAlign = "start";
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => els.toast.classList.remove("show"), 2800);
}

function setStatus(state) {
  els.statusDot.classList.remove("paused", "stopped");
  if (state === "running") {
    els.systemStatus.textContent = "Simulation running";
  } else if (state === "paused") {
    els.statusDot.classList.add("paused");
    els.systemStatus.textContent = "Simulation paused";
  } else if (state === "ready") {
    els.systemStatus.textContent = "Simulation ready";
  } else {
    els.statusDot.classList.add("stopped");
    els.systemStatus.textContent = "Simulation stopped safely";
  }
}

async function sendCommand(endpoint, body) {
  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      backendAvailable = true;
      return { ...data, error: data.error || `Request failed: ${response.status}`, serverError: true };
    }
    backendAvailable = true;
    return data;
  } catch (error) {
    backendAvailable = false;
    console.info("Backend unavailable; using frontend preview mode.", error.message);
    return { previewMode: true, error: error.message };
  }
}

function realDayDurationSeconds(settings) {
  return settings.adminTesting ? settings.dayLength * 60 : settings.dayLength * 3600;
}

function updateLocalClock() {
  if (localClock.status === "running") {
    const elapsedRealSeconds = (Date.now() - localClock.anchorRealMs) / 1000;
    const rate = 86400 / Math.max(1, realDayDurationSeconds(getSettings()));
    localClock.seconds = (localClock.anchorSeconds + elapsedRealSeconds * rate) % 86400;
  }
  displayLiveState(
    formatMilitaryTime(localClock.seconds),
    localClock.status === "stopped" ? 90 : servoAngleFromTime(localClock.seconds),
    localClock.status
  );
}

async function refreshBackendState() {
  try {
    const response = await fetch(`${API_BASE}/api/state`, { cache: "no-store" });
    if (!response.ok) throw new Error(`State request failed: ${response.status}`);
    const state = await response.json();
    backendAvailable = true;
    displayLiveState(state.simulated_time, state.servo_target_degrees, state.status);
  } catch {
    backendAvailable = false;
    updateLocalClock();
  }
}

els.dayLength.addEventListener("input", () => {
  if (adminTesting) testDayLength = Number(els.dayLength.value);
  else normalDayLength = Number(els.dayLength.value);
  updateUI();
});
els.scheduleLength.addEventListener("input", updateUI);
els.startingTime.addEventListener("input", () => {
  localClock.seconds = parseMilitaryTime(els.startingTime.value);
  localClock.anchorSeconds = localClock.seconds;
  localClock.anchorRealMs = Date.now();
  updateUI();
});
els.maxBrightness.addEventListener("input", updateUI);
els.transitionStyle.addEventListener("change", updateUI);

els.adminTestButton.addEventListener("click", () => {
  configureDayLengthControl(!adminTesting);
  updateUI();
  showToast(adminTesting ? "Admin testing enabled: day length is now measured in minutes." : "Admin testing disabled: day length is measured in hours.");
});

window.addEventListener("resize", () => drawChart(getSettings()));

for (const button of document.querySelectorAll(".phase-option")) {
  button.addEventListener("click", () => {
    document.querySelectorAll(".phase-option").forEach((item) => item.setAttribute("aria-pressed", "false"));
    button.setAttribute("aria-pressed", "true");
    els.startingPhase.value = button.dataset.phase;
    updateUI();
  });
}

document.querySelector("#resetButton").addEventListener("click", async () => {
  setSettings(defaultSettings);
  localClock.status = "ready";
  await sendCommand("/api/experiment/reset");
  showToast("Settings and simulated time reset.");
});

document.querySelector("#previewButton").addEventListener("click", () => {
  updateUI();
  showToast("Preview updated using the current schedule and start time.");
});

els.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const settings = getSettings();
  const payload = {
    simulated_day_length_hours: normalDayLength,
    simulated_day_length_minutes: testDayLength,
    admin_testing_enabled: settings.adminTesting,
    lunar_schedule_length_days: settings.scheduleLength,
    starting_phase: settings.startingPhase,
    simulated_start_time: settings.startingTime,
    maximum_brightness_percent: settings.maxBrightness,
    transition_style: settings.transitionStyle
  };

  const result = await sendCommand("/api/config", payload);
  if (result.serverError) {
    showToast(result.error);
    return;
  }
  localClock.seconds = parseMilitaryTime(settings.startingTime);
  localClock.anchorSeconds = localClock.seconds;
  localClock.anchorRealMs = Date.now();
  localStorage.setItem("moonlightSimulatorSettings", JSON.stringify(settings));
  showToast("Schedule and simulated start time applied.");
});

document.querySelector("#startButton").addEventListener("click", async () => {
  await sendCommand("/api/experiment/start");
  localClock.anchorSeconds = localClock.seconds;
  localClock.anchorRealMs = Date.now();
  localClock.status = "running";
  setStatus("running");
  showToast("Simulation clock started.");
});

document.querySelector("#pauseButton").addEventListener("click", async () => {
  updateLocalClock();
  await sendCommand("/api/experiment/pause");
  localClock.status = "paused";
  localClock.anchorSeconds = localClock.seconds;
  setStatus("paused");
  showToast("Simulation clock paused.");
});

document.querySelector("#stopButton").addEventListener("click", async () => {
  updateLocalClock();
  await sendCommand("/api/experiment/stop");
  localClock.status = "stopped";
  setStatus("stopped");
  displayLiveState(formatMilitaryTime(localClock.seconds), 90, "stopped");
  showToast("Simulation stopped; arm target returned to 90° safe position.");
});

const storedSettings = localStorage.getItem("moonlightSimulatorSettings");
if (storedSettings) {
  try {
    setSettings({ ...defaultSettings, ...JSON.parse(storedSettings) });
  } catch {
    setSettings(defaultSettings);
  }
} else {
  setSettings(defaultSettings);
}

refreshBackendState();
setInterval(refreshBackendState, 1000);
