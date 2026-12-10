(() => {
  "use strict";

  const levels = window.KineticLevels;
  const physics = window.KineticPhysics;
  const storageKey = "kineticHeliostatProgress";
  const recordsKey = "kineticHeliostatRecords";
  const campaignStatsKey = "kineticHeliostatCampaignStats";
  const saveSlotsKey = "kineticHeliostatSaveSlots";
  const challengeStatsKey = "kineticHeliostatChallengeStats";
  const settingsKey = "kineticHeliostatSettings";
  const medalRanks = { BRONZE: 1, SILVER: 2, GOLD: 3 };
  const slotIds = ["slot1", "slot2", "slot3"];
  const challenges = window.KineticChallenges;
  const exportFormat = "kinetic-heliostat-campaign";
  const canvas = document.querySelector("#game-canvas");
  const context = canvas.getContext("2d");
  const screens = Array.from(document.querySelectorAll(".screen"));
  const levelGrid = document.querySelector("#level-grid");
  const resetRecordsButton = document.querySelector("#reset-records");
  const overlay = document.querySelector("#victory-overlay");
  const challengeResultOverlay = document.querySelector("#challenge-result-overlay");
  const pauseOverlay = document.querySelector("#pause-overlay");
  const tutorialOverlay = document.querySelector("#tutorial-overlay");
  const appShell = document.querySelector(".app-shell");
  const debugToggle = document.querySelector("#debug-toggle");
  const slider = document.querySelector("#angle-slider");
  const rotateStep = document.querySelector("#rotation-step");
  const motionToggle = document.querySelector("#motion-toggle");
  const soundToggle = document.querySelector("#sound-toggle");
  const soundVolume = document.querySelector("#sound-volume");
  const soundVolumeValue = document.querySelector("#sound-volume-value");
  const world = { width: 960, height: 540 };
  const mirrorHalfLength = 30;
  const maximumRayDistance = 1500;
  const maximumFrameDeltaMs = 100;
  const tutorialSteps = [
    {
      title: "Rotate the mirror",
      copy: "Select a mirror, then adjust its angle with the amber handle, slider, or rotate buttons. On a keyboard use Left / Right or A / D; on touch, tap to select and drag the handle."
    },
    {
      title: "Guide the sunlight",
      copy: "Aim the reflected beam at its receiver. Follow the beam and receiver status in the HUD. Later levels add moving targets, simultaneous beams, and wind-timed alignment."
    },
    {
      title: "Build momentum with the crank",
      copy: "Click, tap, or drag the crank to add torque. The mirror accelerates smoothly and coasts after release. Repeated turns build momentum; the crank does not snap the mirror to a new angle."
    },
    {
      title: "Watch the wind",
      copy: "CALM, NORMAL, GUST, and LULL change wind strength and direction. Read the text and arrow in the HUD, then compensate with mirror adjustments and crank input."
    }
  ];
  const soundCues = {
    mirror: { frequency: 360, endFrequency: 440, duration: 0.075, type: "triangle" },
    crank: { frequency: 125, endFrequency: 190, duration: 0.14, type: "square" },
    gust: { frequency: 180, endFrequency: 90, duration: 0.3, type: "sawtooth" },
    collector: { frequency: 660, endFrequency: 880, duration: 0.17, type: "sine" },
    complete: { frequency: 523, endFrequency: 784, duration: 0.42, type: "sine" }
  };

  function isMedalRating(rating) {
    return Object.prototype.hasOwnProperty.call(medalRanks, rating);
  }

  function blankCampaignData() {
    return {
      progress: { level2Unlocked: false, completed: [] },
      records: {},
      campaignStats: { totalPlayTimeSeconds: 0, completedLevelIds: [], medalsByLevel: {} }
    };
  }

  function normalizeCampaignData(source) {
    const data = source && typeof source === "object" ? source : {};
    const validLevelIds = new Set(levels.map((level) => level.id));
    const progress = data.progress && typeof data.progress === "object" ? data.progress : {};
    const campaign = data.campaignStats && typeof data.campaignStats === "object"
      ? data.campaignStats
      : {};
    const completed = new Set();
    [progress.completed, campaign.completedLevelIds].forEach((list) => {
      if (!Array.isArray(list)) return;
      list.forEach((id) => {
        if (validLevelIds.has(id)) completed.add(id);
      });
    });

    const records = {};
    if (data.records && typeof data.records === "object" && !Array.isArray(data.records)) {
      Object.entries(data.records).forEach(([id, record]) => {
        const levelId = Number(id);
        if (!validLevelIds.has(levelId) || !record ||
          !Number.isFinite(record.bestTimeSeconds) || record.bestTimeSeconds < 0 ||
          !Number.isInteger(record.bestMoves) || record.bestMoves < 0 ||
          !isMedalRating(record.bestRating)) return;
        records[levelId] = {
          bestTimeSeconds: record.bestTimeSeconds,
          bestMoves: record.bestMoves,
          bestRating: record.bestRating
        };
        completed.add(levelId);
      });
    }

    const medalsByLevel = {};
    if (campaign.medalsByLevel && typeof campaign.medalsByLevel === "object" &&
      !Array.isArray(campaign.medalsByLevel)) {
      Object.entries(campaign.medalsByLevel).forEach(([id, rating]) => {
        const levelId = Number(id);
        if (validLevelIds.has(levelId) && isMedalRating(rating)) {
          medalsByLevel[levelId] = rating;
          completed.add(levelId);
        }
      });
    }
    Object.entries(records).forEach(([id, record]) => {
      const current = medalsByLevel[id];
      if (!current || medalRanks[record.bestRating] > medalRanks[current]) {
        medalsByLevel[id] = record.bestRating;
      }
    });
    const completedIds = Array.from(completed);
    const totalPlayTimeSeconds = Number.isFinite(campaign.totalPlayTimeSeconds)
      ? Math.max(0, Math.min(100000000, campaign.totalPlayTimeSeconds))
      : 0;
    return {
      progress: {
        level2Unlocked: progress.level2Unlocked === true || completed.has(1),
        completed: completedIds
      },
      records,
      campaignStats: { totalPlayTimeSeconds, completedLevelIds: completedIds, medalsByLevel }
    };
  }

  function readStoredJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      console.warn(`Could not read saved data from ${key}.`, error);
      return fallback;
    }
  }

  function loadSaveSlotState() {
    const stored = readStoredJson(saveSlotsKey, null);
    const slots = { slot1: null, slot2: null, slot3: null };
    let activeSlotId = "slot1";
    const hasSlotContainer = stored && stored.version === 1 &&
      stored.slots && typeof stored.slots === "object" && !Array.isArray(stored.slots);

    if (hasSlotContainer) {
      slotIds.forEach((id) => {
        const savedSlot = stored.slots[id];
        if (savedSlot && typeof savedSlot === "object") {
          slots[id] = {
            ...normalizeCampaignData(savedSlot),
            updatedAt: Number.isFinite(savedSlot.updatedAt) ? savedSlot.updatedAt : 0
          };
        }
      });
      if (slotIds.includes(stored.activeSlotId) && slots[stored.activeSlotId]) {
        activeSlotId = stored.activeSlotId;
      } else {
        activeSlotId = slotIds.find((id) => slots[id]) || "slot1";
      }
    } else {
      slots.slot1 = normalizeCampaignData({
        progress: readStoredJson(storageKey, {}),
        records: readStoredJson(recordsKey, {}),
        campaignStats: readStoredJson(campaignStatsKey, {})
      });
      slots.slot1.updatedAt = slots.slot1.progress.completed.length ||
        Object.keys(slots.slot1.records).length ? Date.now() : 0;
    }

    if (!slots[activeSlotId]) slots[activeSlotId] = blankCampaignData();
    return { version: 1, activeSlotId, slots, campaign: slots[activeSlotId] };
  }

  const initialSlotState = loadSaveSlotState();

  let state = null;
  let isPaused = false;
  let debugMode = false;
  let activePointer = null;
  const pressedKeys = new Set();
  let animationFrame = 0;
  let lastFrameTime = 0;
  let saveSlots = initialSlotState.slots;
  let activeSlotId = initialSlotState.activeSlotId;
  let saveSlotsSaveFailed = false;
  let progress = initialSlotState.campaign.progress;
  let records = initialSlotState.campaign.records;
  let campaignStatsSaveFailed = false;
  let campaignStats = initialSlotState.campaign.campaignStats;
  let challengeStats = loadChallengeStats();
  let activeChallenge = null;
  let settings = loadSettings();
  let audioContext = null;
  let masterGain = null;
  let lastMirrorSoundTime = 0;
  let tutorialStep = 0;
  let tutorialReturnTo = "menu";
  let tutorialPreviousFocus = null;
  let sliderActionStart = null;

  function persistSaveSlotStore() {
    try {
      localStorage.setItem(saveSlotsKey, JSON.stringify({
        version: 1,
        activeSlotId,
        slots: saveSlots
      }));
      saveSlotsSaveFailed = false;
      return true;
    } catch (error) {
      console.warn("Could not save campaign slots.", error);
      saveSlotsSaveFailed = true;
      return false;
    }
  }

  function persistActiveSlotSnapshot() {
    if (!slotIds.includes(activeSlotId)) return false;
    const snapshot = normalizeCampaignData({ progress, records, campaignStats });
    snapshot.updatedAt = Date.now();
    saveSlots[activeSlotId] = snapshot;
    return persistSaveSlotStore();
  }

  function writeCampaignMirrors() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress));
      localStorage.setItem(recordsKey, JSON.stringify(records));
      localStorage.setItem(campaignStatsKey, JSON.stringify(campaignStats));
      return true;
    } catch (error) {
      console.warn("Could not update active campaign compatibility data.", error);
      return false;
    }
  }

  function saveProgress() {
    const saved = persistActiveSlotSnapshot();
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress));
    } catch (error) {
      console.warn("Could not save game progress.", error);
    }
    return saved;
  }

  function saveRecords() {
    const saved = persistActiveSlotSnapshot();
    try {
      localStorage.setItem(recordsKey, JSON.stringify(records));
    } catch (error) {
      console.warn("Could not save level records.", error);
    }
    return saved;
  }

  function loadChallengeStats() {
    const saved = readStoredJson(challengeStatsKey, {});
    const validChallengeIds = new Set(challenges.map((challenge) => challenge.id));
    const completedChallengeIds = new Set(
      saved && Array.isArray(saved.completedChallengeIds)
        ? saved.completedChallengeIds.filter((id) => validChallengeIds.has(id))
        : []
    );
    const result = { completedChallengeIds: Array.from(completedChallengeIds) };
    challenges.forEach((challenge) => {
      const record = saved && saved[challenge.id];
      const completions = record && Number.isInteger(record.completions) && record.completions >= 0
        ? record.completions
        : 0;
      if (completions > 0) completedChallengeIds.add(challenge.id);
      result[challenge.id] = {
        attempts: record && Number.isInteger(record.attempts) && record.attempts >= 0 ? record.attempts : 0,
        completions,
        failures: record && Number.isInteger(record.failures) && record.failures >= 0 ? record.failures : 0,
        bestTimeSeconds: record && Number.isFinite(record.bestTimeSeconds) && record.bestTimeSeconds >= 0
          ? record.bestTimeSeconds
          : null,
        bestMoves: record && Number.isInteger(record.bestMoves) && record.bestMoves >= 0
          ? record.bestMoves
          : null,
        bestScore: record && Number.isFinite(record.bestScore) && record.bestScore >= 0
          ? record.bestScore
          : null,
        bestMedal: record && isMedalRating(record.bestMedal) ? record.bestMedal : null
      };
    });
    result.completedChallengeIds = Array.from(completedChallengeIds);
    return result;
  }

  function saveChallengeStats() {
    try {
      localStorage.setItem(challengeStatsKey, JSON.stringify(challengeStats));
      return true;
    } catch (error) {
      console.warn("Could not save challenge results.", error);
      return false;
    }
  }

  function saveCampaignStats() {
    const saved = persistActiveSlotSnapshot();
    try {
      localStorage.setItem(campaignStatsKey, JSON.stringify(campaignStats));
    } catch (error) {
      console.warn("Could not save campaign statistics.", error);
    }
    campaignStatsSaveFailed = !saved;
    return saved;
  }

  function getCampaignSummary() {
    const validLevelIds = new Set(levels.map((level) => level.id));
    const completedLevelIds = new Set(
      campaignStats.completedLevelIds.concat(progress.completed).filter((id) => validLevelIds.has(id))
    );
    const medalsByLevel = { ...campaignStats.medalsByLevel };
    Object.entries(records).forEach(([id, record]) => {
      const levelId = Number(id);
      if (completedLevelIds.has(levelId) &&
        medalRanks[record.bestRating] > (medalRanks[medalsByLevel[levelId]] || 0)) {
        medalsByLevel[levelId] = record.bestRating;
      }
    });
    const medalCounts = { BRONZE: 0, SILVER: 0, GOLD: 0 };
    Object.entries(medalsByLevel).forEach(([id, rating]) => {
      if (completedLevelIds.has(Number(id)) && medalCounts[rating] !== undefined) medalCounts[rating] += 1;
    });
    return {
      completedCount: completedLevelIds.size,
      completionPercent: Math.round(completedLevelIds.size / levels.length * 100),
      medalCounts,
      completedAll: completedLevelIds.size === levels.length
    };
  }

  function registerCampaignCompletion(levelId, rating) {
    if (!campaignStats.completedLevelIds.includes(levelId)) {
      campaignStats.completedLevelIds.push(levelId);
    }
    const recordedRating = records[levelId] ? records[levelId].bestRating : null;
    const recordRating = (medalRanks[rating] || 0) > (medalRanks[recordedRating] || 0)
      ? rating
      : recordedRating || rating;
    const currentRating = campaignStats.medalsByLevel[levelId];
    if (medalRanks[recordRating] > (medalRanks[currentRating] || 0)) {
      campaignStats.medalsByLevel[levelId] = recordRating;
    }
    saveCampaignStats();
  }

  function persistCampaignPlayTime() {
    if (!state || activeChallenge) return true;
    const savedSeconds = state.campaignTimeSavedSeconds || 0;
    const elapsedSinceSave = Math.max(0, state.elapsedSeconds - savedSeconds);
    if (elapsedSinceSave < 0.001) return true;
    state.campaignTimeLastAttemptSeconds = state.elapsedSeconds;
    const previousTotal = campaignStats.totalPlayTimeSeconds;
    campaignStats.totalPlayTimeSeconds += elapsedSinceSave;
    if (!saveCampaignStats()) {
      campaignStats.totalPlayTimeSeconds = previousTotal;
      return false;
    }
    state.campaignTimeSavedSeconds = state.elapsedSeconds;
    return true;
  }

  function formatCampaignTime(totalSeconds) {
    const elapsed = Math.floor(totalSeconds);
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor(elapsed % 3600 / 60);
    const seconds = elapsed % 60;
    if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  }

  function renderCampaignSummary() {
    const summary = getCampaignSummary();
    document.querySelector("#campaign-total-time").textContent =
      formatCampaignTime(campaignStats.totalPlayTimeSeconds);
    document.querySelector("#campaign-completed-total").textContent =
      `${summary.completedCount} / ${levels.length}`;
    document.querySelector("#campaign-completion-percent").textContent =
      `${summary.completionPercent}%`;
    document.querySelector("#campaign-bronze-count").textContent = String(summary.medalCounts.BRONZE);
    document.querySelector("#campaign-silver-count").textContent = String(summary.medalCounts.SILVER);
    document.querySelector("#campaign-gold-count").textContent = String(summary.medalCounts.GOLD);
    document.querySelector("#campaign-storage-notice").hidden = !campaignStatsSaveFailed;

    const achievements = [
      {
        title: "Campaign finisher",
        detail: `${summary.completedCount} of ${levels.length} expeditions restored`,
        earned: summary.completedAll
      },
      {
        title: "Gold standard",
        detail: `${summary.medalCounts.GOLD} Gold ${summary.medalCounts.GOLD === 1 ? "medal" : "medals"} earned`,
        earned: summary.medalCounts.GOLD > 0
      },
      {
        title: "Full medal spectrum",
        detail: "Earn at least one Bronze, Silver, and Gold medal",
        earned: Object.values(summary.medalCounts).every((count) => count > 0)
      }
    ];
    const list = document.querySelector("#campaign-achievements");
    list.replaceChildren();
    achievements.forEach((achievement) => {
      const item = document.createElement("li");
      item.className = achievement.earned ? "earned" : "";
      const title = document.createElement("span");
      title.textContent = `${achievement.title} — ${achievement.detail}`;
      const status = document.createElement("span");
      status.className = "achievement-status";
      status.textContent = achievement.earned ? "ACHIEVED" : "IN PROGRESS";
      item.append(title, status);
      list.append(item);
    });
  }

  function showCampaignResults() {
    if (!getCampaignSummary().completedAll) return;
    renderCampaignSummary();
    document.querySelector("#campaign-results-view").hidden = false;
    document.querySelector("#campaign-ending-view").hidden = true;
    document.querySelector("#victory-overlay .victory-panel")
      .setAttribute("aria-labelledby", "victory-title");
    overlay.hidden = false;
    document.querySelector("#campaign-ending").focus();
  }

  function playCampaignEnding() {
    if (!getCampaignSummary().completedAll) return;
    document.querySelector("#campaign-results-view").hidden = true;
    document.querySelector("#campaign-ending-view").hidden = false;
    document.querySelector("#victory-overlay .victory-panel")
      .setAttribute("aria-labelledby", "campaign-ending-title");
    overlay.hidden = false;
    const scene = document.querySelector(".ending-scene");
    scene.classList.remove("is-playing");
    void scene.offsetWidth;
    scene.classList.add("is-playing");
    document.querySelector("#campaign-ending-title").focus();
  }

  function formatElapsedTime(seconds) {
    const tenths = Math.round(seconds * 10);
    const minutes = Math.floor(tenths / 600);
    const wholeSeconds = Math.floor(tenths / 10) % 60;
    const remainingTenths = tenths % 10;
    return `${minutes}:${String(wholeSeconds).padStart(2, "0")}.${remainingTenths}`;
  }

  function calculateRating(level, elapsedSeconds, moves) {
    const targets = level.ratingTargets;
    if (elapsedSeconds <= targets.gold.timeSeconds && moves <= targets.gold.moves) return "GOLD";
    if (elapsedSeconds <= targets.silver.timeSeconds && moves <= targets.silver.moves) return "SILVER";
    return "BRONZE";
  }

  function saveLevelRecord(levelId, elapsedSeconds, moves, rating) {
    const previous = records[levelId];
    const ratingRank = { BRONZE: 1, SILVER: 2, GOLD: 3 };
    const newBestTime = !previous || elapsedSeconds < previous.bestTimeSeconds;
    const newBestRating = !previous || ratingRank[rating] > ratingRank[previous.bestRating];
    records[levelId] = {
      bestTimeSeconds: newBestTime ? elapsedSeconds : previous.bestTimeSeconds,
      bestMoves: newBestTime ? moves : previous.bestMoves,
      bestRating: newBestRating ? rating : previous.bestRating
    };
    if (!saveRecords()) {
      if (previous) records[levelId] = previous;
      else delete records[levelId];
      saveRecords();
      return { newBestTime: false, newBestRating: false, saved: false };
    }
    return { newBestTime, newBestRating, saved: true };
  }

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey) || "{}");
      const prefersReducedMotion = window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      return {
        rotationStep: [2, 5, 10, 15].includes(saved.rotationStep) ? saved.rotationStep : 5,
        motion: typeof saved.motion === "boolean" ? saved.motion : !prefersReducedMotion,
        soundEnabled: saved.soundEnabled === true,
        soundVolume: Number.isFinite(saved.soundVolume)
          ? Math.max(0, Math.min(1, saved.soundVolume))
          : 0.45,
        tutorialSeen: saved.tutorialSeen === true
      };
    } catch (error) {
      console.warn("Could not read saved settings.", error);
      return { rotationStep: 5, motion: true, soundEnabled: false, soundVolume: 0.45, tutorialSeen: false };
    }
  }

  function saveSettings() {
    settings.rotationStep = Number(rotateStep.value);
    settings.motion = motionToggle.checked;
    settings.soundEnabled = soundToggle.checked;
    settings.soundVolume = Number(soundVolume.value) / 100;
    try {
      localStorage.setItem(settingsKey, JSON.stringify(settings));
    } catch (error) {
      console.warn("Could not save game settings.", error);
    }
    document.body.classList.toggle("no-motion", !settings.motion);
    updateMasterGain();
  }

  function getAudioContext() {
    if (!settings.soundEnabled) return null;
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return null;
    if (!audioContext) {
      audioContext = new AudioContextConstructor();
      masterGain = audioContext.createGain();
      masterGain.gain.value = settings.soundVolume;
      masterGain.connect(audioContext.destination);
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().catch((error) => console.warn("Could not resume sound playback.", error));
    }
    return audioContext;
  }

  function updateMasterGain() {
    if (!audioContext || !masterGain) return;
    masterGain.gain.setTargetAtTime(
      settings.soundEnabled ? settings.soundVolume : 0,
      audioContext.currentTime,
      0.02
    );
  }

  function playSound(name) {
    if (!settings.soundEnabled || settings.soundVolume <= 0) return;
    const cue = soundCues[name];
    if (!cue) return;
    const now = performance.now();
    if (name === "mirror" && now - lastMirrorSoundTime < 130) return;
    if (name === "mirror") lastMirrorSoundTime = now;
    const audio = getAudioContext();
    if (!audio || !masterGain) return;

    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    const start = audio.currentTime;
    oscillator.type = cue.type;
    oscillator.frequency.setValueAtTime(cue.frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(cue.endFrequency, start + cue.duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(0.18, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + cue.duration);
    oscillator.connect(envelope);
    envelope.connect(masterGain);
    oscillator.start(start);
    oscillator.stop(start + cue.duration + 0.01);
  }

  function renderTutorialStep() {
    const step = tutorialSteps[tutorialStep];
    document.querySelector("#tutorial-step-count").textContent =
      `STEP ${tutorialStep + 1} OF ${tutorialSteps.length}`;
    document.querySelector("#tutorial-title").textContent = step.title;
    document.querySelector("#tutorial-copy").textContent = step.copy;
    document.querySelector("#tutorial-previous").disabled = tutorialStep === 0;
    document.querySelector("#tutorial-next").textContent =
      tutorialStep === tutorialSteps.length - 1
        ? tutorialReturnTo === "game" ? "Start playing" : "Finish"
        : "Next step";
  }

  function openTutorial(returnTo) {
    tutorialReturnTo = returnTo;
    tutorialPreviousFocus = document.activeElement;
    tutorialStep = 0;
    renderTutorialStep();
    tutorialOverlay.hidden = false;
    appShell.inert = true;
    if (returnTo === "game" && state) {
      clearActiveInput();
      isPaused = true;
      lastFrameTime = 0;
      cancelAnimationFrame(animationFrame);
      renderObjectiveStatus();
    }
    document.querySelector("#tutorial-next").focus();
  }

  function finishTutorial() {
    const returnTo = tutorialReturnTo;
    tutorialOverlay.hidden = true;
    appShell.inert = false;
    settings.tutorialSeen = true;
    saveSettings();
    if (returnTo === "game" && state && !state.solved) {
      isPaused = false;
      renderObjectiveStatus();
      canvas.focus({ preventScroll: true });
      startRendering();
    } else {
      showScreen(returnTo);
      if (tutorialPreviousFocus && tutorialPreviousFocus.isConnected) tutorialPreviousFocus.focus();
    }
    tutorialReturnTo = "menu";
  }

  function showScreen(name) {
    const target = document.querySelector(`#${name}-screen`);
    if (!target) return;
    persistCampaignPlayTime();
    cancelAnimationFrame(animationFrame);
    clearActiveInput();
    lastFrameTime = 0;
    overlay.hidden = true;
    challengeResultOverlay.hidden = true;
    pauseOverlay.hidden = true;
    isPaused = false;
    document.querySelector("#pause-button").setAttribute("aria-label", "Pause game");
    screens.forEach((screen) => {
      screen.hidden = screen !== target;
      screen.classList.toggle("is-active", screen === target);
    });
    if (name === "levels") renderLevelCards();
    if (name === "saves") renderSaveSlots();
    if (name === "challenge") renderChallengeCards();
    if (name === "game" && state) startRendering();
  }

  function renderLevelCards() {
    levelGrid.replaceChildren();
    document.querySelector("#replay-ending-levels").disabled = !getCampaignSummary().completedAll;
    document.querySelector("#campaign-count").textContent = String(levels.length);
    document.querySelector("#campaign-total").textContent =
      `01 / ${String(levels.length).padStart(2, "0")}`;
    resetRecordsButton.disabled = Object.keys(records).length === 0;
    levels.forEach((level) => {
      const unlocked = isLevelUnlocked(level);
      const completed = progress.completed.includes(level.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      card.disabled = !unlocked;
      card.setAttribute("aria-label", unlocked
        ? `${completed ? "Replay" : "Start"} level ${level.id}: ${level.title}${completed ? ", complete" : ""}`
        : `Level ${level.id}: ${level.title}, locked`);
      card.innerHTML = `
        <div class="level-card-top"><span>FIELD ${String(level.id).padStart(2, "0")}</span><span class="level-state ${unlocked ? "" : "locked"}">${unlocked ? (completed ? "COMPLETE · REPLAY" : "UNLOCKED") : "LOCKED"}</span></div>
        <div class="level-art" aria-hidden="true"><span class="mini-sun"></span><span class="mini-beam"></span><span class="mini-mirror"></span>${level.receivers.map(() => '<span class="mini-target"></span>').join("")}</div>
        <h3>${level.title}</h3>
        <p>${level.description}</p>
        <p class="level-objective"><b>OBJECTIVE</b> ${level.objective}</p>
        <p class="level-rating-target"><b>MEDAL TARGETS</b><span></span></p>
        <p class="level-best"><b>BEST TIME</b><span class="best-time"></span><b>BEST MEDAL</b><span class="best-medal"></span></p>
        <span class="level-launch" aria-hidden="true">${unlocked ? (completed ? "↻ REPLAY" : "↗ PLAY") : "LOCKED"}</span>`;
      const record = records[level.id];
      const targets = level.ratingTargets;
      card.querySelector(".level-rating-target span").textContent =
        `Gold ≤ ${formatElapsedTime(targets.gold.timeSeconds)} / ${targets.gold.moves} moves · Silver ≤ ${formatElapsedTime(targets.silver.timeSeconds)} / ${targets.silver.moves} moves`;
      card.querySelector(".best-time").textContent = record
        ? `${formatElapsedTime(record.bestTimeSeconds)} · ${record.bestMoves} moves`
        : "No record yet";
      card.querySelector(".best-medal").textContent = record ? record.bestRating : "—";
      if (unlocked) card.addEventListener("click", () => startLevel(level.id, true));
      levelGrid.append(card);
    });
  }

  function resetPersonalRecords() {
    if (Object.keys(records).length === 0 ||
      !window.confirm("Reset all saved best times, move counts, and medals? Level unlocks will be kept.")) return;
    const previous = records;
    records = {};
    if (!saveRecords()) {
      records = previous;
      window.alert("Personal records could not be reset. Check browser storage permissions and try again.");
      return;
    }
    renderLevelCards();
  }

  function setSaveMessage(message, isError = false) {
    const status = document.querySelector("#save-message");
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function runtimeCampaignSnapshot() {
    return normalizeCampaignData({ progress, records, campaignStats });
  }

  function stopGameplayForSlotChange() {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    clearActiveInput();
    state = null;
    activeChallenge = null;
    isPaused = false;
    overlay.hidden = true;
    challengeResultOverlay.hidden = true;
    pauseOverlay.hidden = true;
  }

  function applyCampaignData(data) {
    const normalized = normalizeCampaignData(data);
    progress = normalized.progress;
    records = normalized.records;
    campaignStats = normalized.campaignStats;
  }

  function loadSaveSlot(slotId) {
    if (!saveSlots[slotId] || slotId === activeSlotId) return;
    if (!window.confirm(`Load Save Slot ${slotIds.indexOf(slotId) + 1}? Your current active slot will be saved first.`)) return;
    if (!persistActiveSlotSnapshot()) {
      setSaveMessage("The active save could not be stored. No slot was switched.", true);
      return;
    }

    const previousSlotId = activeSlotId;
    const previousData = runtimeCampaignSnapshot();
    stopGameplayForSlotChange();
    activeSlotId = slotId;
    applyCampaignData(saveSlots[slotId]);
    if (!persistSaveSlotStore()) {
      activeSlotId = previousSlotId;
      applyCampaignData(previousData);
      persistSaveSlotStore();
      writeCampaignMirrors();
      setSaveMessage("The slot switch could not be saved. Your previous campaign remains active.", true);
      return;
    }
    writeCampaignMirrors();
    renderSaveSlots();
    renderLevelCards();
    setSaveMessage(`Save Slot ${slotIds.indexOf(slotId) + 1} is now active.`);
  }

  function createSaveSlot(slotId) {
    if (saveSlots[slotId]) return;
    if (!persistActiveSlotSnapshot()) {
      setSaveMessage("The current campaign could not be saved. No new slot was created.", true);
      return;
    }
    const previousSlotId = activeSlotId;
    const previousData = runtimeCampaignSnapshot();
    const previousSlot = saveSlots[slotId];
    stopGameplayForSlotChange();
    saveSlots[slotId] = { ...blankCampaignData(), updatedAt: Date.now() };
    activeSlotId = slotId;
    applyCampaignData(saveSlots[slotId]);
    if (!persistSaveSlotStore()) {
      saveSlots[slotId] = previousSlot;
      activeSlotId = previousSlotId;
      applyCampaignData(previousData);
      persistSaveSlotStore();
      writeCampaignMirrors();
      setSaveMessage("The new slot could not be saved.", true);
      return;
    }
    writeCampaignMirrors();
    renderSaveSlots();
    renderLevelCards();
    setSaveMessage(`A fresh campaign is active in Save Slot ${slotIds.indexOf(slotId) + 1}.`);
  }

  function deleteSaveSlot(slotId) {
    if (!saveSlots[slotId]) return;
    const slotNumber = slotIds.indexOf(slotId) + 1;
    if (!window.confirm(`Delete Save Slot ${slotNumber}? This cannot be undone.`)) return;
    if (slotId === activeSlotId && !persistActiveSlotSnapshot()) {
      setSaveMessage("The active save could not be secured before deletion.", true);
      return;
    }

    const previousSlots = { ...saveSlots };
    const previousSlotId = activeSlotId;
    const previousData = runtimeCampaignSnapshot();
    saveSlots[slotId] = null;
    if (slotId === activeSlotId) {
      let nextSlotId = slotIds.find((id) => saveSlots[id]);
      if (!nextSlotId) {
        nextSlotId = slotIds.find((id) => id !== slotId && !saveSlots[id]);
        saveSlots[nextSlotId] = { ...blankCampaignData(), updatedAt: Date.now() };
      }
      activeSlotId = nextSlotId;
      stopGameplayForSlotChange();
      applyCampaignData(saveSlots[activeSlotId]);
    }
    if (!persistSaveSlotStore()) {
      saveSlots = previousSlots;
      activeSlotId = previousSlotId;
      applyCampaignData(previousData);
      persistSaveSlotStore();
      writeCampaignMirrors();
      setSaveMessage("The save could not be deleted because storage failed.", true);
      return;
    }
    if (slotId === previousSlotId) writeCampaignMirrors();
    renderSaveSlots();
    renderLevelCards();
    setSaveMessage(slotId === previousSlotId
      ? `Save Slot ${slotNumber} deleted. A fresh campaign is active in Save Slot ${slotIds.indexOf(activeSlotId) + 1}.`
      : `Save Slot ${slotNumber} deleted.`);
  }

  function renderSaveSlots() {
    const saved = persistActiveSlotSnapshot();
    if (!saved) setSaveMessage("Changes to the active campaign could not be stored.", true);
    const list = document.querySelector("#save-slot-grid");
    list.replaceChildren();
    document.querySelector("#import-slot").value = activeSlotId;
    slotIds.forEach((slotId, index) => {
      const snapshot = saveSlots[slotId];
      const isActive = slotId === activeSlotId;
      const card = document.createElement("article");
      card.className = "save-slot-card";
      const heading = document.createElement("div");
      heading.className = "save-slot-heading";
      const title = document.createElement("h3");
      title.textContent = `Save Slot ${index + 1}`;
      const badge = document.createElement("span");
      badge.className = `save-slot-state${isActive ? " active" : ""}`;
      badge.textContent = isActive ? "ACTIVE SLOT" : snapshot ? "SAVED" : "EMPTY";
      heading.append(title, badge);
      card.append(heading);

      const actions = document.createElement("div");
      actions.className = "save-slot-actions";
      if (snapshot) {
        const summary = normalizeCampaignData(snapshot);
        const completed = summary.progress.completed.length;
        const medals = Object.keys(summary.campaignStats.medalsByLevel).length;
        const details = document.createElement("div");
        details.className = "save-slot-meta";
        details.textContent =
          `${completed} / ${levels.length} levels · ${Math.round(completed / levels.length * 100)}% complete`;
        const time = document.createElement("span");
        time.textContent = `Active time ${formatCampaignTime(summary.campaignStats.totalPlayTimeSeconds)} · ${medals} medals`;
        details.append(time);
        card.append(details);
        if (snapshot.updatedAt) {
          const updated = document.createElement("p");
          updated.textContent = `Saved ${new Date(snapshot.updatedAt).toLocaleString()}`;
          card.append(updated);
        }

        const loadButton = document.createElement("button");
        loadButton.className = "menu-button";
        loadButton.type = "button";
        loadButton.textContent = isActive ? "Currently active" : "Load save";
        loadButton.disabled = isActive;
        loadButton.addEventListener("click", () => loadSaveSlot(slotId));
        actions.append(loadButton);
        const deleteButton = document.createElement("button");
        deleteButton.className = "text-button";
        deleteButton.type = "button";
        deleteButton.textContent = "Delete save";
        deleteButton.addEventListener("click", () => deleteSaveSlot(slotId));
        actions.append(deleteButton);
      } else {
        const description = document.createElement("p");
        description.textContent = "No campaign is stored in this slot.";
        card.append(description);
        const createButton = document.createElement("button");
        createButton.className = "menu-button primary-button";
        createButton.type = "button";
        createButton.textContent = "Create new campaign";
        createButton.addEventListener("click", () => createSaveSlot(slotId));
        actions.append(createButton);
      }
      card.append(actions);
      list.append(card);
    });
  }

  function validateCampaignImport(payload) {
    const invalid = (message) => ({ data: null, error: message });
    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      payload.format !== exportFormat || payload.version !== 1) {
      return invalid("This is not a supported Kinetic Heliostat save file.");
    }
    const data = payload.campaign;
    if (!data || typeof data !== "object" || Array.isArray(data) ||
      !data.progress || typeof data.progress !== "object" ||
      typeof data.progress.level2Unlocked !== "boolean" ||
      !Array.isArray(data.progress.completed) ||
      !data.records || typeof data.records !== "object" || Array.isArray(data.records) ||
      !data.campaignStats || typeof data.campaignStats !== "object" ||
      !Number.isFinite(data.campaignStats.totalPlayTimeSeconds) ||
      data.campaignStats.totalPlayTimeSeconds < 0 ||
      data.campaignStats.totalPlayTimeSeconds > 100000000 ||
      !Array.isArray(data.campaignStats.completedLevelIds) ||
      !data.campaignStats.medalsByLevel ||
      typeof data.campaignStats.medalsByLevel !== "object" ||
      Array.isArray(data.campaignStats.medalsByLevel)) {
      return invalid("The save is missing required campaign fields or contains invalid values.");
    }

    const validIds = new Set(levels.map((level) => level.id));
    const validIdList = (ids) =>
      ids.length <= levels.length && ids.every((id) => Number.isInteger(id) && validIds.has(id));
    if (!validIdList(data.progress.completed) ||
      !validIdList(data.campaignStats.completedLevelIds)) {
      return invalid("The save contains an unknown or invalid level ID.");
    }
    for (const [id, record] of Object.entries(data.records)) {
      if (!validIds.has(Number(id)) || !record ||
        !Number.isFinite(record.bestTimeSeconds) || record.bestTimeSeconds < 0 ||
        record.bestTimeSeconds > 10000000 ||
        !Number.isInteger(record.bestMoves) || record.bestMoves < 0 || record.bestMoves > 1000000 ||
        !isMedalRating(record.bestRating)) {
        return invalid("The save contains an invalid level record.");
      }
    }
    for (const [id, rating] of Object.entries(data.campaignStats.medalsByLevel)) {
      if (!validIds.has(Number(id)) || !isMedalRating(rating)) {
        return invalid("The save contains invalid campaign medal data.");
      }
    }
    return { data: normalizeCampaignData(data), error: "" };
  }

  function exportActiveSave() {
    if (!persistActiveSlotSnapshot()) {
      setSaveMessage("Could not save the active slot before export.", true);
      return;
    }
    try {
      const payload = {
        format: exportFormat,
        version: 1,
        exportedAt: new Date().toISOString(),
        campaign: runtimeCampaignSnapshot()
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `kinetic-heliostat-${activeSlotId}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSaveMessage(`Exported Save Slot ${slotIds.indexOf(activeSlotId) + 1}.`);
    } catch (error) {
      console.warn("Could not export campaign save.", error);
      setSaveMessage("The campaign save could not be exported.", true);
    }
  }

  function importCampaignFile(event) {
    const input = event.currentTarget;
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 1048576) {
      setSaveMessage("The selected file is too large to import (maximum 1 MB).", true);
      input.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setSaveMessage("The selected file could not be read.", true);
      input.value = "";
    };
    reader.onload = () => {
      try {
        const validation = validateCampaignImport(JSON.parse(String(reader.result || "")));
        if (!validation.data) {
          setSaveMessage(validation.error, true);
          input.value = "";
          return;
        }
        const targetId = document.querySelector("#import-slot").value;
        if (!slotIds.includes(targetId)) {
          setSaveMessage("Choose a valid destination slot.", true);
          input.value = "";
          return;
        }
        if (!persistActiveSlotSnapshot()) {
          setSaveMessage("The active save could not be secured before import.", true);
          input.value = "";
          return;
        }
        if (saveSlots[targetId] &&
          !window.confirm(`Replace Save Slot ${slotIds.indexOf(targetId) + 1} with this imported campaign?`)) {
          setSaveMessage("Import cancelled; no slot was changed.");
          input.value = "";
          return;
        }

        const previousSlots = { ...saveSlots };
        const previousSlotId = activeSlotId;
        const previousData = runtimeCampaignSnapshot();
        saveSlots[targetId] = { ...validation.data, updatedAt: Date.now() };
        if (targetId === activeSlotId) {
          stopGameplayForSlotChange();
          applyCampaignData(saveSlots[targetId]);
        }
        if (!persistSaveSlotStore()) {
          saveSlots = previousSlots;
          activeSlotId = previousSlotId;
          applyCampaignData(previousData);
          persistSaveSlotStore();
          writeCampaignMirrors();
          setSaveMessage("The import could not be saved. Existing campaign data was restored.", true);
          input.value = "";
          return;
        }
        if (targetId === activeSlotId) writeCampaignMirrors();
        renderSaveSlots();
        renderLevelCards();
        setSaveMessage(`Imported campaign into Save Slot ${slotIds.indexOf(targetId) + 1}.`);
      } catch (error) {
        console.warn("Could not import campaign save.", error);
        setSaveMessage("The selected file is not valid JSON or is corrupted.", true);
      }
      input.value = "";
    };
    reader.readAsText(file);
  }

  function renderChallengeCards() {
    const grid = document.querySelector("#challenge-grid");
    const note = document.querySelector("#challenge-lock-note");
    const unlocked = getCampaignSummary().completedAll;
    note.textContent = unlocked
      ? `Campaign complete. ${challengeStats.completedChallengeIds.length} / ${challenges.length} challenges completed; results stay separate from campaign saves.`
      : `Complete all ${levels.length} campaign levels in the active save slot to unlock these trials.`;
    grid.replaceChildren();
    challenges.forEach((challenge) => {
      const record = challengeStats[challenge.id];
      const completed = challengeStats.completedChallengeIds.includes(challenge.id);
      const card = document.createElement("article");
      card.className = "challenge-card";
      const type = document.createElement("span");
      type.className = "challenge-type";
      type.textContent = {
        time: "TIME TRIAL",
        moves: "LIMITED-MOVE TRIAL",
        wind: "WIND CONTROL",
        precision: "PRECISION ALIGNMENT"
      }[challenge.type];
      const difficulty = document.createElement("span");
      difficulty.className = `challenge-tier challenge-tier--${challenge.difficulty.toLowerCase()}`;
      difficulty.textContent = challenge.difficulty;
      const title = document.createElement("h3");
      title.textContent = challenge.title;
      const description = document.createElement("p");
      description.textContent = challenge.description;
      const rule = document.createElement("p");
      rule.className = "challenge-rule";
      if (challenge.type === "time") {
        rule.textContent = `TIME LIMIT · ${challenge.timeLimitSeconds} seconds`;
      } else if (challenge.type === "moves") {
        rule.textContent = `MOVE LIMIT · ${challenge.moveLimit} adjustments`;
      } else if (challenge.type === "wind") {
        rule.textContent = `WIND STATE · ${challenge.windCondition} · HOLD ${challenge.holdSeconds.toFixed(1)} seconds`;
      } else {
        rule.textContent =
          `ALIGNMENT · WITHIN ${challenge.alignmentToleranceDegrees}° · HOLD ${challenge.holdSeconds.toFixed(1)} seconds`;
      }
      const recordLine = document.createElement("div");
      recordLine.className = "challenge-record";
      const status = document.createElement("span");
      status.textContent = completed
        ? `COMPLETED · ${record.bestMedal || "BRONZE"} MEDAL`
        : "NOT COMPLETED";
      const bestTime = document.createElement("span");
      bestTime.textContent = record.bestTimeSeconds === null
        ? "Best time · —"
        : `Best time · ${formatElapsedTime(record.bestTimeSeconds)}`;
      const bestResult = document.createElement("span");
      bestResult.textContent = record.bestScore === null
        ? "Best score · —"
        : `Best score · ${record.bestScore.toLocaleString()}`;
      const attempts = document.createElement("span");
      attempts.textContent =
        `${record.completions} ${record.completions === 1 ? "completion" : "completions"} · ${record.attempts} attempts`;
      recordLine.append(status, bestTime, bestResult, attempts);
      const launch = document.createElement("button");
      launch.className = "menu-button primary-button";
      launch.type = "button";
      launch.disabled = !unlocked;
      launch.textContent = unlocked ? "Start challenge" : "Complete campaign to unlock";
      launch.addEventListener("click", () => startChallenge(challenge.id));
      card.append(type, difficulty, title, description, rule, recordLine, launch);
      grid.append(card);
    });
  }

  function updateChallengeHud() {
    if (!activeChallenge || !state) return;
    const copy = activeChallenge.holdSeconds
      ? `${state.challengeProgress.toFixed(1)} / ${activeChallenge.holdSeconds.toFixed(1)} s held · ${state.moves} moves`
      : activeChallenge.type === "time"
        ? `Elapsed ${formatElapsedTime(state.elapsedSeconds)} · ${state.moves} ${state.moves === 1 ? "move" : "moves"}`
        : `${state.moves} / ${activeChallenge.moveLimit} moves · ${formatElapsedTime(state.elapsedSeconds)} elapsed`;
    document.querySelector("#challenge-hud-copy").textContent = copy;
    const limit = document.querySelector("#challenge-hud-limit");
    if (activeChallenge.timeLimitSeconds !== null) {
      limit.textContent = `${Math.max(0, activeChallenge.timeLimitSeconds - state.elapsedSeconds).toFixed(1)} s remaining`;
    } else {
      const movesRemaining = activeChallenge.moveLimit - state.moves;
      limit.textContent = `${movesRemaining} ${movesRemaining === 1 ? "move" : "moves"} remaining`;
    }
    const progress = document.querySelector("#challenge-progress");
    const hasHoldObjective = activeChallenge.holdSeconds > 0;
    progress.hidden = !hasHoldObjective;
    if (hasHoldObjective) {
      const value = Math.min(state.challengeProgress, activeChallenge.holdSeconds);
      const percentage = value / activeChallenge.holdSeconds * 100;
      document.querySelector("#challenge-progress-fill").style.width = `${percentage}%`;
      progress.setAttribute("aria-valuemax", activeChallenge.holdSeconds.toFixed(1));
      progress.setAttribute("aria-valuenow", value.toFixed(1));
      progress.setAttribute("aria-label", activeChallenge.type === "wind"
        ? `${activeChallenge.windCondition} hold progress`
        : "Precision alignment hold progress");
    }
  }

  function calculateChallengeMedal(challenge, elapsedSeconds, moves) {
    const targets = challenge.medalTargets;
    if (elapsedSeconds <= targets.gold.timeSeconds && moves <= targets.gold.moves) return "GOLD";
    if (elapsedSeconds <= targets.silver.timeSeconds && moves <= targets.silver.moves) return "SILVER";
    return "BRONZE";
  }

  function calculateChallengeScore(elapsedSeconds, moves) {
    return Math.max(0, 10000 - Math.round(elapsedSeconds * 100) - moves * 100);
  }

  function finishChallenge(success, reason) {
    if (!state || !activeChallenge || state.solved) return;
    state.solved = true;
    state.objectiveStatus = success ? "CHALLENGE COMPLETE" : "CHALLENGE FAILED";
    renderObjectiveStatus();
    const record = challengeStats[activeChallenge.id];
    let statsSaved = true;
    const elapsedSeconds = state.elapsedSeconds;
    const moves = state.moves;
    const medal = success ? calculateChallengeMedal(activeChallenge, elapsedSeconds, moves) : null;
    const score = success ? calculateChallengeScore(elapsedSeconds, moves) : 0;
    let newBestScore = false;
    if (success) {
      record.completions += 1;
      record.bestTimeSeconds = record.bestTimeSeconds === null
        ? elapsedSeconds
        : Math.min(record.bestTimeSeconds, elapsedSeconds);
      record.bestMoves = record.bestMoves === null
        ? moves
        : Math.min(record.bestMoves, moves);
      newBestScore = record.bestScore === null || score > record.bestScore;
      record.bestScore = newBestScore ? score : record.bestScore;
      if (!record.bestMedal || medalRanks[medal] > medalRanks[record.bestMedal]) {
        record.bestMedal = medal;
      }
      if (!challengeStats.completedChallengeIds.includes(activeChallenge.id)) {
        challengeStats.completedChallengeIds.push(activeChallenge.id);
      }
      playSound("complete");
    } else {
      record.failures += 1;
    }
    statsSaved = saveChallengeStats();
    document.querySelector("#challenge-result-kicker").textContent =
      success ? "TRIAL COMPLETE" : "TRIAL ENDED";
    document.querySelector("#challenge-result-title").innerHTML = success
      ? `${activeChallenge.title} <span>complete.</span>`
      : `${activeChallenge.title} <span>failed.</span>`;
    document.querySelector("#challenge-result-copy").textContent =
      `${reason}${statsSaved ? "" : " This result could not be saved to browser storage."}`;
    document.querySelector("#challenge-result-stats").textContent =
      `${formatElapsedTime(elapsedSeconds)} · ${moves} ${moves === 1 ? "move" : "moves"} · ${score.toLocaleString()} points`;
    const medalDisplay = document.querySelector("#challenge-result-medal");
    medalDisplay.hidden = !success;
    if (success) {
      document.querySelector("#challenge-result-medal-name").textContent = `${medal} MEDAL`;
      document.querySelector("#challenge-result-medal-name").className =
        `challenge-medal-name challenge-medal-name--${medal.toLowerCase()}`;
      document.querySelector("#challenge-result-achievement").textContent =
        `${newBestScore ? "New personal high score. " : ""}` +
        `${challengeStats.completedChallengeIds.length} / ${challenges.length} challenges completed.`;
    } else {
      document.querySelector("#challenge-result-achievement").textContent =
        "No medal this attempt. Adjust your approach and try again.";
    }
    document.querySelector("#challenge-retry").textContent = "Retry challenge";
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    challengeResultOverlay.hidden = false;
    renderChallengeCards();
  }

  function startChallenge(challengeId) {
    const challenge = challenges.find((item) => item.id === challengeId);
    if (!challenge || !getCampaignSummary().completedAll) return;
    startLevel(challenge.levelId, false, challenge.id);
  }

  function restartCurrentRun() {
    if (!state) return;
    if (activeChallenge) startChallenge(activeChallenge.id);
    else startLevel(state.level.id);
  }

  function isLevelUnlocked(level) {
    return level.id === 1 ||
      progress.completed.includes(level.id - 1) ||
      (level.id === 2 && progress.level2Unlocked);
  }

  function startLevel(id, offerTutorial = false, challengeId = null) {
    const level = levels.find((item) => item.id === id);
    const challenge = challengeId ? challenges.find((item) => item.id === challengeId) : null;
    if (!level || (challengeId && (!challenge || !getCampaignSummary().completedAll)) ||
      (!challengeId && !isLevelUnlocked(level))) return;
    if (settings.soundEnabled) getAudioContext();
    persistCampaignPlayTime();
    clearActiveInput();
    activeChallenge = challenge;
    const windConfiguration = activeChallenge && activeChallenge.windConfiguration
      ? activeChallenge.windConfiguration
      : level.mechanics.wind;
    state = {
      level,
      windConfiguration,
      mirrors: level.mirrors.map((mirror) => ({
        ...mirror,
        angle: mirror.angle,
        targetAngle: mirror.angle,
        manualControl: false,
        angularVelocity: 0,
        minimumAngle: physics.degreesToRadians(level.mechanics.angleMin),
        maximumAngle: physics.degreesToRadians(level.mechanics.angleMax)
      })),
      collectors: level.receivers.map((receiver) => ({
        position: { x: receiver.x, y: receiver.y },
        direction: receiver.movement ? receiver.movement.direction : 0
      })),
      cranks: level.mirrors.map(() => ({
        angle: -Math.PI / 3,
        angularVelocity: 0,
        inputDirection: 1,
        activity: 0,
        held: false
      })),
      wind: physics.createWindState(windConfiguration),
      lastWindCondition: "NORMAL",
      receiverHits: level.receivers.map(() => false),
      selectedMirror: 0,
      solved: false,
      illuminationProgress: 0,
      objectiveStatus: "ALIGN BEAM",
      hintElapsed: 0,
      hintIndex: 0,
      elapsedSeconds: 0,
      campaignTimeSavedSeconds: 0,
      campaignTimeLastAttemptSeconds: 0,
      challengeProgress: 0,
      moves: 0
    };
    if (activeChallenge && activeChallenge.windCondition) {
      physics.setWindCondition(state.wind, windConfiguration, activeChallenge.windCondition);
    }
    if (activeChallenge) {
      challengeStats[activeChallenge.id].attempts += 1;
      saveChallengeStats();
    }
    sliderActionStart = null;
    isPaused = false;
    debugMode = false;
    debugToggle.textContent = "DEBUG: OFF";
    debugToggle.setAttribute("aria-pressed", "false");
    lastFrameTime = 0;
    pauseOverlay.hidden = true;
    challengeResultOverlay.hidden = true;
    document.querySelector("#challenge-hud").hidden = !activeChallenge;
    document.querySelector("#challenge-hud-title").textContent =
      activeChallenge ? activeChallenge.title.toUpperCase() : "CHALLENGE";
    document.querySelector("#performance-result").hidden = true;
    document.querySelector("#campaign-summary").hidden = true;
    document.querySelector("#campaign-results-view").hidden = false;
    document.querySelector("#campaign-ending-view").hidden = true;
    document.querySelector("#campaign-replay").hidden = true;
    document.querySelector("#campaign-ending").hidden = true;
    document.querySelector("#campaign-menu").hidden = true;
    document.querySelector("#victory-next").hidden = false;
    document.querySelector("#victory-overlay [data-screen='levels']").hidden = false;
    document.querySelector("#victory-overlay .victory-panel")
      .setAttribute("aria-labelledby", "victory-title");
    document.querySelector("#pause-button").textContent = "Ⅱ";
    document.querySelector("#pause-button").setAttribute("aria-label", "Pause game");
    document.querySelector("#hud-level").textContent = `LEVEL ${String(level.id).padStart(2, "0")}`;
    document.querySelector("#hud-name").textContent = level.title.toUpperCase();
    document.querySelector("#objective-copy").textContent = level.objective;
    if (activeChallenge) {
      document.querySelector("#objective-copy").textContent = activeChallenge.description;
    }
    renderObjectiveStatus();
    document.querySelector("#player-hint").hidden = true;
    document.querySelector("#player-hint-copy").textContent = "";
    const illuminationMeter = document.querySelector("#illumination-meter");
    const illuminationDuration = level.requiredIllumination || 0;
    illuminationMeter.hidden = illuminationDuration <= 0;
    document.querySelector("#illumination-track").setAttribute("aria-valuemax", String(illuminationDuration));
    document.querySelector("#illumination-track").setAttribute("aria-valuenow", "0");
    document.querySelector("#illumination-fill").style.width = "0%";
    document.querySelector("#illumination-time").textContent = `0.0 / ${illuminationDuration.toFixed(1)} s`;
    document.querySelector("#array-count").textContent = `${String(level.mirrors.length).padStart(2, "0")} / ${String(level.receivers.length).padStart(2, "0")}`;
    document.querySelector("#control-description").textContent = level.mirrors.length === 1
      ? "Adjust the mirror, then crank to build momentum against the wind."
      : "Align both mirrors. Crank to add momentum and compensate for the wind.";
    document.querySelector("#interaction-hint").textContent = level.mirrors.length === 1
      ? "Drag mirror handle · ← / → or A / D · tap or drag crank for torque"
      : "Select and drag mirror handles · ← / → or A / D · tap or drag crank";
    document.querySelector("#crank-state").textContent = "READY";
    document.querySelector("#crank-indicator").closest(".crank-status").classList.remove("active");
    const minimumDegrees = level.mechanics.angleMin;
    const maximumDegrees = level.mechanics.angleMax;
    slider.min = String(minimumDegrees);
    slider.max = String(maximumDegrees);
    document.querySelector(".range-labels").innerHTML =
      `<span>${minimumDegrees}°</span><span>0°</span><span>+${maximumDegrees}°</span>`;
    updateWindHud(state.wind);
    updateChallengeHud();
    document.querySelector("#crank-output").textContent = "0%";
    document.querySelector("#angular-velocity").textContent = "0.0°/s";
    document.querySelector("#target-progress").innerHTML = level.receivers
      .map((receiver, index) => `<span class="progress-chip" data-target="${index}">${receiver.label}</span>`).join("");
    updateCollectorHud(level.receivers.map(() => ({ hit: false })));
    const selector = document.querySelector("#mirror-selector");
    selector.replaceChildren();
    state.mirrors.forEach((mirror, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mirror-select";
      button.textContent = `MIRROR ${String(index + 1).padStart(2, "0")}`;
      button.setAttribute("aria-label", `Select mirror ${index + 1}`);
      button.addEventListener("click", () => selectMirror(index));
      selector.append(button);
    });
    document.querySelector("#mirror-selector").hidden = state.mirrors.length === 1;
    syncControls();
    showScreen("game");
    canvas.focus({ preventScroll: true });
    if (offerTutorial && !settings.tutorialSeen) openTutorial("game");
  }

  function selectMirror(index) {
    if (!canInteract() || index < 0 || index >= state.mirrors.length) return;
    state.selectedMirror = index;
    syncControls();
    drawScene(performance.now());
  }

  function syncControls() {
    if (!state) return;
    const mirror = state.mirrors[state.selectedMirror];
    const degrees = Math.round(mirror.angle * 180 / Math.PI);
    document.querySelector("#angle-value").textContent = `${degrees > 0 ? "+" : ""}${degrees}°`;
    slider.value = String(Math.round(mirror.targetAngle * 180 / Math.PI));
    Array.from(document.querySelectorAll(".mirror-select")).forEach((button, index) => {
      button.classList.toggle("active", index === state.selectedMirror);
      button.setAttribute("aria-pressed", String(index === state.selectedMirror));
    });
  }

  function canInteract() {
    return Boolean(state) && !isPaused && !document.querySelector("#game-screen").hidden && overlay.hidden;
  }

  function recordMove() {
    if (!state || state.solved) return;
    state.moves += 1;
    if (activeChallenge) {
      updateChallengeHud();
      if (activeChallenge.moveLimit !== null && state.moves > activeChallenge.moveLimit) {
        finishChallenge(false, `The ${activeChallenge.moveLimit}-move limit was exceeded.`);
      }
    }
  }

  function beginSliderAction(source) {
    if (!canInteract() || sliderActionStart) return;
    sliderActionStart = {
      source,
      mirrorIndex: state.selectedMirror,
      angle: state.mirrors[state.selectedMirror].targetAngle,
      counted: false
    };
  }

  function finishSliderAction(source) {
    if (!sliderActionStart || sliderActionStart.source !== source) return;
    const action = sliderActionStart;
    sliderActionStart = null;
    const mirror = state && state.mirrors[action.mirrorIndex];
    if (!action.counted && mirror &&
      Math.abs(physics.radiansToDegrees(mirror.targetAngle - action.angle)) > 0.1) {
      recordMove();
    }
  }

  function handleSliderInput() {
    if (!sliderActionStart) beginSliderAction("input");
    const action = sliderActionStart;
    setMirrorTargetAngle(Number(slider.value), false);
    const mirror = state && action && state.mirrors[action.mirrorIndex];
    if (!action || action.counted || !mirror ||
      Math.abs(physics.radiansToDegrees(mirror.targetAngle - action.angle)) <= 0.1) return;
    recordMove();
    action.counted = true;
  }

  function setMirrorTargetAngle(degrees, countMove = true) {
    if (!canInteract()) return;
    const minimumDegrees = physics.radiansToDegrees(state.mirrors[state.selectedMirror].minimumAngle);
    const maximumDegrees = physics.radiansToDegrees(state.mirrors[state.selectedMirror].maximumAngle);
    const bounded = Math.max(minimumDegrees, Math.min(maximumDegrees, degrees));
    const mirror = state.mirrors[state.selectedMirror];
    const changed = Math.abs(bounded - physics.radiansToDegrees(mirror.targetAngle)) > 0.1;
    if (changed) {
      playSound("mirror");
      if (countMove) recordMove();
    }
    mirror.targetAngle = bounded * Math.PI / 180;
    mirror.manualControl = true;
    slider.value = String(Math.round(bounded));
    if (!settings.motion) startRendering();
  }

  function rotateMirror(amount) {
    if (!canInteract()) return;
    const current = state.mirrors[state.selectedMirror].targetAngle * 180 / Math.PI;
    setMirrorTargetAngle(current + amount);
  }

  function updateCollectorPositions(deltaSeconds) {
    state.level.receivers.forEach((receiver, index) => {
      const movement = receiver.movement;
      if (!movement || movement.speed <= 0) return;

      const collector = state.collectors[index];
      const axisSize = movement.axis === "y" ? world.height : world.width;
      const next = physics.advanceWithinBounds(
        collector.position[movement.axis] * axisSize,
        collector.direction,
        movement.speed * deltaSeconds,
        movement.min * axisSize,
        movement.max * axisSize
      );
      collector.position[movement.axis] = next.position / axisSize;
      collector.direction = next.direction;
    });
  }

  function advanceCollectorsAndObjective(deltaSeconds) {
    const steps = Math.max(1, Math.ceil(deltaSeconds / .05));
    const stepSeconds = deltaSeconds / steps;
    for (let step = 0; step < steps && !state.solved; step += 1) {
      updateCollectorPositions(stepSeconds);
      evaluateLevel(stepSeconds);
    }
  }

  function collectorPosition(index) {
    return state.collectors[index].position;
  }

  function beamStates() {
    return state.level.receivers.map((receiver, index) => {
      const mirror = state.mirrors[index];
      const source = state.level.sources[index];
      const collector = collectorPosition(index);
      const sourcePoint = toWorld(source);
      const mirrorPoint = toWorld(mirror);
      const target = toWorld(collector);
      const incomingDirection = physics.normalize(physics.subtract(mirrorPoint, sourcePoint));
      const mirrorHit = physics.rayMirrorIntersection(
        sourcePoint,
        incomingDirection,
        mirrorPoint,
        mirror.angle,
        mirrorHalfLength
      );
      const mirrorNormal = physics.mirrorNormalFromAngle(mirror.angle);
      const reflectedDirection = mirrorHit
        ? physics.reflect(incomingDirection, mirrorNormal)
        : { x: 0, y: 0 };
      const collectorRectangle = {
        x: target.x - receiver.width / 2,
        y: target.y - receiver.height / 2,
        width: receiver.width,
        height: receiver.height
      };
      const collectorHit = mirrorHit
        ? physics.rayRectangleIntersection(mirrorHit.point, reflectedDirection, collectorRectangle, maximumRayDistance)
        : null;
      return {
        mirror,
        source,
        receiver: collector,
        receiverConfig: receiver,
        sourcePoint,
        mirrorPoint,
        incomingDirection,
        mirrorNormal,
        mirrorHit,
        reflectedDirection,
        collectorHit,
        hit: Boolean(mirrorHit && collectorHit)
      };
    });
  }

  function getAlignmentErrorDegrees(result) {
    if (!result.mirrorHit) return Infinity;
    const targetDirection = physics.normalize(
      physics.subtract(toWorld(result.receiver), result.mirrorHit.point)
    );
    if (physics.magnitude(targetDirection) === 0) return Infinity;
    const cosine = Math.max(-1, Math.min(1, physics.dot(result.reflectedDirection, targetDirection)));
    return physics.radiansToDegrees(Math.acos(cosine));
  }

  function evaluateLevel(deltaSeconds = 0) {
    if (!state || state.solved) return;
    const results = beamStates();
    results.forEach((result, index) => {
      const chip = document.querySelector(`[data-target="${index}"]`);
      if (chip) chip.classList.toggle("lit", result.hit);
      if (result.hit && !state.receiverHits[index]) playSound("collector");
      state.receiverHits[index] = result.hit;
    });
    updateCollectorHud(results);

    if (activeChallenge && activeChallenge.holdSeconds > 0) {
      const allReceiversLit = results.length > 0 && results.every((result) => result.hit);
      let objectiveReached = allReceiversLit;
      if (activeChallenge.type === "wind") {
        objectiveReached = allReceiversLit && state.wind.condition === activeChallenge.windCondition;
        state.objectiveStatus = objectiveReached
          ? `HOLDING ${activeChallenge.windCondition}`
          : allReceiversLit
            ? `WAIT FOR ${activeChallenge.windCondition}`
            : "ALIGN BOTH BEAMS";
      } else {
        const aligned = allReceiversLit && results.every(
          (result) => getAlignmentErrorDegrees(result) <= activeChallenge.alignmentToleranceDegrees
        );
        objectiveReached = aligned;
        state.objectiveStatus = aligned ? "PRECISION HOLD" : "REFINE ALIGNMENT";
      }

      state.challengeProgress = objectiveReached
        ? Math.min(activeChallenge.holdSeconds, state.challengeProgress + deltaSeconds)
        : 0;
      renderObjectiveStatus();
      const objectiveElement = document.querySelector("#objective-copy");
      const objective = activeChallenge.type === "wind"
        ? objectiveReached
          ? `Both receivers are lit. Hold through the ${activeChallenge.windCondition.toLowerCase()} for ${activeChallenge.holdSeconds} seconds.`
          : allReceiversLit
            ? `Both receivers are aligned. Hold until the wind reaches ${activeChallenge.windCondition}.`
            : `Align both receivers, then hold during the ${activeChallenge.windCondition.toLowerCase()}.`
        : objectiveReached
          ? `Both reflections are within ${activeChallenge.alignmentToleranceDegrees}°. Hold steady for ${activeChallenge.holdSeconds} seconds.`
          : `Align both reflected beams within ${activeChallenge.alignmentToleranceDegrees}° of their receivers.`;
      if (objectiveElement.textContent !== objective) objectiveElement.textContent = objective;
      updateChallengeHud();
      if (state.challengeProgress >= activeChallenge.holdSeconds) completeLevel();
      return;
    }

    const requiredIllumination = state.level.requiredIllumination || 0;
    if (requiredIllumination > 0) {
      const litCount = results.filter((result) => result.hit).length;
      const targetIlluminated = state.level.objectiveMode === "simultaneousHold"
        ? litCount === results.length
        : Boolean(results[0] && results[0].hit);
      const conditionMet = !state.level.objectiveCondition ||
        state.wind.condition === state.level.objectiveCondition;
      if (targetIlluminated && conditionMet) {
        state.illuminationProgress = Math.min(
          requiredIllumination,
          state.illuminationProgress + deltaSeconds
        );
      } else if (!targetIlluminated) {
        state.illuminationProgress = 0;
      }
      updateIlluminationHud(requiredIllumination);
      if (!targetIlluminated) {
        state.objectiveStatus = litCount > 0
          ? `${litCount} / ${results.length} ACTIVE`
          : "ALIGN BEAM";
      } else if (!conditionMet) {
        state.objectiveStatus = `WAIT FOR ${state.level.objectiveCondition}`;
      } else {
        state.objectiveStatus = "HOLDING";
      }
      const objective = !targetIlluminated
        ? state.level.objective
        : !conditionMet
          ? `Collector aligned. Hold steady; progress advances during ${state.level.objectiveCondition}.`
          : state.level.objectiveMode === "simultaneousHold"
            ? "Both receivers are lit. Keep both beams on target until the hold timer is full."
            : "Collector illuminated. Keep the beam on target until the hold timer is full.";
      renderObjectiveStatus();
      const objectiveElement = document.querySelector("#objective-copy");
      if (objectiveElement.textContent !== objective) objectiveElement.textContent = objective;
      if (state.illuminationProgress >= requiredIllumination) completeLevel();
      return;
    }

    const litCount = results.filter((result) => result.hit).length;
    state.objectiveStatus = litCount === results.length
      ? "SYNCHRONIZED"
      : `${litCount} / ${results.length} ACTIVE`;
    renderObjectiveStatus();
    const objective = litCount === results.length
      ? "All receivers are active. Array synchronized."
      : `${litCount} of ${results.length} receiver${results.length === 1 ? "" : "s"} active. Keep adjusting the mirror${results.length === 1 ? "" : "s"}.`;
    const objectiveElement = document.querySelector("#objective-copy");
    if (objectiveElement.textContent !== objective) objectiveElement.textContent = objective;
    if (litCount === results.length) completeLevel();
  }

  function renderObjectiveStatus() {
    if (!state) return;
    const status = isPaused && !state.solved ? "PAUSED" : state.objectiveStatus;
    const badge = document.querySelector("#objective-status");
    badge.textContent = status;
    badge.dataset.state = status === "COMPLETE"
      ? "complete"
      : status === "PAUSED" ? "paused"
        : status === "HOLDING" || status === "SYNCHRONIZED" ? "active"
          : "waiting";
  }

  function updateCollectorHud(results) {
    const litCount = results.filter((result) => result.hit).length;
    const signal = document.querySelector("#collector-state");
    signal.textContent = litCount === 0
      ? "NO LIGHT"
      : results.length === 1 ? "ILLUMINATED" : `${litCount} / ${results.length} LIT`;
    signal.classList.toggle("is-lit", litCount > 0);

    const movingIndex = state.level.receivers.findIndex((receiver) => receiver.movement && receiver.movement.speed > 0);
    const motionLabel = document.querySelector("#collector-motion");
    if (movingIndex < 0) {
      motionLabel.textContent = "STATIC";
      return;
    }

    const movement = state.level.receivers[movingIndex].movement;
    const direction = state.collectors[movingIndex].direction;
    const arrow = movement.axis === "y"
      ? direction > 0 ? "↓" : "↑"
      : direction > 0 ? "→" : "←";
    motionLabel.textContent = `${arrow} MOVING`;
  }

  function updatePlayerHint(deltaSeconds) {
    if (!state || state.solved) return;
    const hint = document.querySelector("#player-hint");
    const hintGoalReached = areObjectiveTargetsReached();
    if (hintGoalReached) {
      state.hintElapsed = 0;
      state.hintIndex = 0;
      hint.hidden = true;
      return;
    }

    state.hintElapsed += deltaSeconds;
    if (state.hintElapsed < 12) return;
    state.hintElapsed = 0;
    const hints = state.level.mirrors.length > 1
      ? [
          "Select one mirror at a time; each beam needs to reach its matching receiver.",
          "Check the wind direction and use the crank to counter its torque."
        ]
      : [
          "Select the mirror, then rotate it until the reflected beam reaches the receiver.",
          "Try a small angle change and watch the beam and receiver indicator.",
          "The collector moves along its track, so aim for where it is going."
        ];
    document.querySelector("#player-hint-copy").textContent =
      hints[state.hintIndex % hints.length];
    state.hintIndex += 1;
    hint.hidden = false;
  }

  function updateIlluminationHud(requiredIllumination) {
    const elapsed = Math.min(state.illuminationProgress, requiredIllumination);
    document.querySelector("#illumination-time").textContent =
      `${elapsed.toFixed(1)} / ${requiredIllumination.toFixed(1)} s`;
    document.querySelector("#illumination-fill").style.width =
      `${elapsed / requiredIllumination * 100}%`;
    document.querySelector("#illumination-track").setAttribute("aria-valuenow", elapsed.toFixed(1));
  }

  function completeLevel() {
    if (!state || state.solved) return;
    if (activeChallenge) {
      const completionMessage = activeChallenge.type === "wind"
        ? `Both receivers stayed lit during the ${activeChallenge.windCondition.toLowerCase()}.`
        : activeChallenge.type === "precision"
          ? `Both reflections held within ${activeChallenge.alignmentToleranceDegrees}° alignment.`
          : "Both receivers were illuminated.";
      finishChallenge(true, completionMessage);
      return;
    }
    state.solved = true;
    persistCampaignPlayTime();
    playSound("complete");
    state.objectiveStatus = "COMPLETE";
    renderObjectiveStatus();
    const elapsedSeconds = state.elapsedSeconds;
    const moves = state.moves;
    const rating = calculateRating(state.level, elapsedSeconds, moves);
    const recordResult = saveLevelRecord(state.level.id, elapsedSeconds, moves, rating);
    if (!progress.completed.includes(state.level.id)) progress.completed.push(state.level.id);
    if (state.level.id === 1) progress.level2Unlocked = true;
    saveProgress();
    registerCampaignCompletion(state.level.id, rating);
    persistCampaignPlayTime();
    const isLast = state.level.id === levels.length;
    document.querySelector("#victory-eyebrow").textContent =
      isLast ? "CAMPAIGN COMPLETE" : "ARRAY SYNCHRONIZED";
    document.querySelector("#victory-title").innerHTML = isLast
      ? "Campaign <span>complete.</span>"
      : "Light <span>restored.</span>";
    const completionSummary = state.level.objectiveMode === "simultaneousHold"
      ? `Both receivers stayed lit for ${state.level.requiredIllumination} seconds.`
      : state.level.objectiveCondition
        ? `The collector stayed illuminated during ${state.level.objectiveCondition} for ${state.level.requiredIllumination} seconds.`
        : state.level.requiredIllumination
          ? `The collector stayed illuminated for ${state.level.requiredIllumination} seconds.`
          : "Both receivers are active.";
    document.querySelector("#victory-copy").textContent = isLast
      ? "Every expedition is complete. The observatory is fully powered."
      : `${completionSummary} Level ${state.level.id + 1} is now unlocked.`;
    const performanceResult = document.querySelector("#performance-result");
    const ratingBadge = document.querySelector("#performance-rating");
    performanceResult.hidden = false;
    ratingBadge.textContent = rating;
    ratingBadge.className = rating.toLowerCase();
    document.querySelector("#performance-stats").textContent =
      `${formatElapsedTime(elapsedSeconds)} · ${moves} ${moves === 1 ? "move" : "moves"}`;
    const recordNotices = [];
    if (!recordResult.saved) {
      document.querySelector("#performance-record").textContent =
        "This result could not be saved to browser storage.";
    } else {
      if (recordResult.newBestTime) recordNotices.push("New personal best time");
      if (recordResult.newBestRating) recordNotices.push("New highest medal");
      document.querySelector("#performance-record").textContent = recordNotices.length
        ? `${recordNotices.join(" · ")}.`
        : `Personal best: ${formatElapsedTime(records[state.level.id].bestTimeSeconds)}.`;
    }
    const campaignSummary = document.querySelector("#campaign-summary");
    campaignSummary.hidden = !isLast;
    if (isLast) renderCampaignSummary();
    document.querySelector("#campaign-results-view").hidden = false;
    document.querySelector("#campaign-ending-view").hidden = true;
    document.querySelector("#victory-overlay .victory-panel")
      .setAttribute("aria-labelledby", "victory-title");
    const nextButton = document.querySelector("#victory-next");
    nextButton.hidden = isLast;
    nextButton.innerHTML = 'Continue <span class="button-arrow">↗</span>';
    nextButton.onclick = () => startLevel(state.level.id + 1);
    document.querySelector("#victory-overlay [data-screen='levels']").hidden = isLast;
    document.querySelector("#campaign-replay").hidden = !isLast;
    document.querySelector("#campaign-ending").hidden = !isLast;
    document.querySelector("#campaign-menu").hidden = !isLast;
    cancelAnimationFrame(animationFrame);
    overlay.hidden = false;
    renderLevelCards();
  }

  function toWorld(point) {
    return { x: point.x * world.width, y: point.y * world.height };
  }

  function drawScene(time) {
    if (!state) return;
    time = settings.motion ? time : 0;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const desiredWidth = Math.round(rect.width * dpr);
    const desiredHeight = Math.round(rect.height * dpr);
    if (canvas.width !== desiredWidth || canvas.height !== desiredHeight) {
      canvas.width = desiredWidth;
      canvas.height = desiredHeight;
    }
    context.setTransform(canvas.width / world.width, 0, 0, canvas.height / world.height, 0, 0);

    const background = context.createLinearGradient(0, 0, world.width, world.height);
    background.addColorStop(0, "#1a2525");
    background.addColorStop(.52, "#111a1b");
    background.addColorStop(1, "#171d1c");
    context.fillStyle = background;
    context.fillRect(0, 0, world.width, world.height);
    drawBackdrop(time);
    drawIndustrialEnvironment();
    drawGround();
    drawWindParticles(time);
    state.mirrors.forEach((mirror, index) => {
      drawMirrorSupport(mirror);
      drawCrank(mirror, index);
    });
    const results = beamStates();
    results.forEach((result, index) => drawBeam(result, index, time));
    results.forEach((result, index) => drawCollector(result.receiver, result.hit, index, time, result.receiverConfig));
    state.mirrors.forEach((mirror, index) => drawMirror(mirror, index, time));
    state.level.sources.forEach((source, index) => drawSun(source, index, time));
    drawWindIndicator(time);
    if (debugMode) results.forEach(drawDebugVisuals);
  }

  function drawBackdrop(time) {
    context.save();
    context.strokeStyle = "rgba(197, 200, 172, .075)";
    context.lineWidth = 1;
    for (let x = 30; x < world.width; x += 48) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, world.height);
      context.stroke();
    }
    for (let y = 24; y < world.height; y += 48) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(world.width, y);
      context.stroke();
    }
    const glow = context.createRadialGradient(world.width * .32, world.height * .48, 10, world.width * .32, world.height * .48, 420);
    glow.addColorStop(0, "rgba(198, 139, 57, .09)");
    glow.addColorStop(1, "rgba(198, 139, 57, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, world.width, world.height);
    context.fillStyle = "rgba(229, 222, 194, .28)";
    for (let i = 0; i < 38; i += 1) {
      const x = (i * 173 + 47) % world.width;
      const y = (i * 89 + 29) % world.height;
      context.globalAlpha = .25 + ((Math.sin(time / 1600 + i) + 1) * .17);
      context.fillRect(x, y, 1.5, 1.5);
    }
    context.globalAlpha = 1;
    context.strokeStyle = "rgba(213, 201, 168, .17)";
    context.beginPath();
    context.moveTo(0, world.height - 25);
    context.lineTo(world.width, world.height - 25);
    context.stroke();
    context.restore();
    drawGear(886, 125, 31, time * .00012, 12, .13);
    drawGear(100, 430, 25, -time * .00016, 10, .12);
  }

  function drawGear(x, y, radius, rotation, teeth, opacity = .72) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.globalAlpha = opacity;
    context.fillStyle = "#526169";
    context.strokeStyle = "#87969a";
    context.lineWidth = 1;
    context.beginPath();
    for (let tooth = 0; tooth < teeth * 2; tooth += 1) {
      const angle = tooth * Math.PI / teeth;
      const outerRadius = tooth % 2 === 0 ? radius : radius * .84;
      const px = Math.cos(angle) * outerRadius;
      const py = Math.sin(angle) * outerRadius;
      if (tooth === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#1c282c";
    context.beginPath();
    context.arc(0, 0, radius * .42, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "#9ca9aa";
    context.beginPath();
    context.arc(0, 0, radius * .2, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  function drawPipe(points, thickness = 10) {
    const drawPath = () => {
      context.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
    };
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    drawPath();
    context.strokeStyle = "#263237";
    context.lineWidth = thickness + 5;
    context.stroke();
    drawPath();
    context.strokeStyle = "#62747b";
    context.lineWidth = thickness;
    context.stroke();
    drawPath();
    context.strokeStyle = "rgba(197, 213, 211, .34)";
    context.lineWidth = 1.5;
    context.stroke();
    points.slice(1).forEach(([x, y]) => {
      context.fillStyle = "#b0b9b3";
      context.beginPath();
      context.arc(x, y, thickness * .66, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#344349";
      context.beginPath();
      context.arc(x, y, thickness * .36, 0, Math.PI * 2);
      context.fill();
    });
    context.restore();
  }

  function drawIndustrialEnvironment() {
    drawPipe([[0, 62], [960, 62]], 7);
    drawPipe([[28, 62], [28, 448], [68, 448]], 8);
    drawPipe([[932, 62], [932, 452], [890, 452]], 8);

    context.save();
    context.strokeStyle = "rgba(133, 153, 154, .22)";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, 105);
    context.lineTo(24, 105);
    context.lineTo(24, 132);
    context.moveTo(960, 150);
    context.lineTo(938, 150);
    context.lineTo(938, 177);
    context.stroke();
    context.fillStyle = "rgba(123, 143, 143, .23)";
    for (let x = 56; x <= 904; x += 56) {
      context.fillRect(x, 68, 2, 6);
      context.fillRect(x, 457, 2, 13);
    }
    context.restore();
  }

  function drawGround() {
    const ground = context.createLinearGradient(0, 478, 0, world.height);
    ground.addColorStop(0, "#39474a");
    ground.addColorStop(.12, "#202b2e");
    ground.addColorStop(1, "#151d1f");
    context.fillStyle = ground;
    context.fillRect(0, 478, world.width, 62);

    context.fillStyle = "#819094";
    context.fillRect(0, 477, world.width, 3);
    context.fillStyle = "rgba(205, 215, 205, .18)";
    context.fillRect(0, 483, world.width, 1);
    context.strokeStyle = "rgba(161, 175, 172, .13)";
    context.lineWidth = 1;
    for (let x = 18; x < world.width; x += 48) {
      context.beginPath();
      context.moveTo(x, 491);
      context.lineTo(x + 24, 491);
      context.stroke();
      context.fillStyle = "#9aa7a1";
      context.beginPath();
      context.arc(x + 4, 478, 2, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = "rgba(211, 163, 83, .25)";
    for (let x = 680; x < 955; x += 36) {
      context.beginPath();
      context.moveTo(x, 522);
      context.lineTo(x + 17, 522);
      context.lineTo(x + 28, 540);
      context.lineTo(x + 11, 540);
      context.closePath();
      context.fill();
    }
  }

  function areObjectiveTargetsReached() {
    return state.level.objectiveMode === "simultaneousHold" || !state.level.requiredIllumination
      ? state.receiverHits.every(Boolean)
      : Boolean(state.receiverHits[0]);
  }

  function drawWindParticles(time) {
    context.save();
    for (let i = 0; i < 13; i += 1) {
      const x = (i * 181 + time * .014) % world.width;
      const y = 110 + (i * 67) % 310 + Math.sin(time / 650 + i) * 5;
      context.globalAlpha = .17 + (i % 3) * .06;
      context.strokeStyle = i % 4 === 0 ? "#f0ca82" : "#b9d1c9";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 11 + i % 4 * 3, y - 1);
      context.stroke();
    }
    context.restore();
  }

  function drawMirrorSupport(point) {
    const mirror = toWorld(point);
    const baseY = 477;
    context.save();
    context.lineCap = "square";
    context.strokeStyle = "#26353a";
    context.lineWidth = 13;
    context.beginPath();
    context.moveTo(mirror.x, mirror.y + 31);
    context.lineTo(mirror.x, baseY - 5);
    context.moveTo(mirror.x - 3, mirror.y + 87);
    context.lineTo(mirror.x - 31, mirror.y + 119);
    context.lineTo(mirror.x - 31, baseY - 5);
    context.stroke();
    context.strokeStyle = "#75868b";
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(mirror.x, mirror.y + 32);
    context.lineTo(mirror.x, baseY - 5);
    context.moveTo(mirror.x - 3, mirror.y + 88);
    context.lineTo(mirror.x - 29, mirror.y + 118);
    context.lineTo(mirror.x - 29, baseY - 5);
    context.stroke();
    context.fillStyle = "#8c9998";
    context.fillRect(mirror.x - 29, baseY - 6, 58, 8);
    context.fillStyle = "#202c30";
    [-20, 20].forEach((offset) => {
      context.beginPath();
      context.arc(mirror.x + offset, baseY - 2, 2, 0, Math.PI * 2);
      context.fill();
    });
    context.restore();
  }

  function crankGeometry(point, index) {
    const mirror = toWorld(point);
    const gear = { x: mirror.x + 34, y: mirror.y + 62 };
    const angle = state.cranks[index].angle;
    return {
      gear,
      handle: { x: gear.x + Math.cos(angle) * 19, y: gear.y + Math.sin(angle) * 19 },
      angle
    };
  }

  function getWindDescription(wind) {
    const direction = Math.abs(wind.direction) < .15
      ? "SHIFTING"
      : wind.direction > 0 ? "↻ CW" : "↺ CCW";
    return `${direction} · ${wind.strength.toFixed(2)} N·m`;
  }

  function updateWindHud(wind) {
    const stateLabel = document.querySelector("#wind-state");
    const condition = wind.condition.toLowerCase();
    stateLabel.textContent = wind.condition === "GUST"
      ? "GUST · ACTIVE"
      : wind.condition === "LULL" ? "LULL · ACTIVE" : wind.condition;
    stateLabel.className = `wind-state wind-state--${condition}`;
    document.querySelector("#wind-readout").textContent = getWindDescription(wind);
    document.querySelector("#wind-bottom").textContent = `${wind.condition} · ${getWindDescription(wind)}`;
  }

  function activateCrank(index, pointerAngle) {
    if (!canInteract() || index < 0 || index >= state.cranks.length) return;
    playSound("crank");
    recordMove();
    const crank = state.cranks[index];
    const angleDelta = Number.isFinite(pointerAngle)
      ? physics.wrappedAngleDifference(crank.angle, pointerAngle)
      : .55;
    if (Math.abs(angleDelta) > .04) crank.inputDirection = Math.sign(angleDelta);
    else crank.inputDirection = crank.angularVelocity < 0 ? -1 : 1;
    crank.angularVelocity = Math.max(
      -state.level.mechanics.crankMaxSpeed,
      Math.min(
        state.level.mechanics.crankMaxSpeed,
        crank.angularVelocity + crank.inputDirection * state.level.mechanics.crankImpulse
      )
    );
    crank.activity = 1;
    crank.held = activePointer?.type === "crank" && activePointer.mirrorIndex === index;
    state.mirrors[index].targetAngle = state.mirrors[index].angle;
    state.mirrors[index].manualControl = false;
    updateCrankIndicator();
    startRendering();
  }

  function updateCrankIndicator() {
    const active = Boolean(state && state.cranks.some((crank) => crank.activity > .05));
    const indicator = document.querySelector("#crank-indicator").closest(".crank-status");
    indicator.classList.toggle("active", active);
    const held = Boolean(state && state.cranks.some((crank) => crank.held));
    const label = held ? "CRANKING" : active ? "COASTING" : "READY";
    const status = document.querySelector("#crank-state");
    if (status.textContent !== label) status.textContent = label;
  }

  function drawCrank(point, index) {
    const { gear, handle, angle } = crankGeometry(point, index);
    const activity = state.cranks[index].activity;
    context.save();
    context.strokeStyle = "#87999b";
    context.lineWidth = 3;
    context.beginPath();
    const mirror = toWorld(point);
    context.moveTo(mirror.x + 8, mirror.y + 27);
    context.lineTo(gear.x, gear.y);
    context.stroke();
    if (activity > 0) {
      context.shadowBlur = 12 * activity;
      context.shadowColor = "#e8b960";
    }
    drawGear(gear.x, gear.y, 14, angle, 8, .9);
    context.shadowBlur = 0;
    context.strokeStyle = "#d1d9d4";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(gear.x, gear.y);
    context.lineTo(handle.x, handle.y);
    context.stroke();
    context.fillStyle = "#d1d9d4";
    context.beginPath();
    context.arc(handle.x, handle.y, 4 + activity * 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawWindIndicator(time) {
    const x = 866;
    const y = 104;
    const wind = state.wind;
    const windColor = wind.condition === "GUST"
      ? "#f0a85e"
      : wind.condition === "LULL" || wind.condition === "CALM" ? "#8bc9c3" : "#d7c18e";
    context.save();
    context.fillStyle = "rgba(18, 27, 29, .72)";
    context.strokeStyle = "rgba(143, 164, 161, .3)";
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(x - 56, y - 27, 112, 54, 4);
    context.fill();
    context.stroke();
    const rotation = settings.motion
      ? time * .00055 * wind.direction * wind.strength
      : 0;
    context.translate(x, y - 5);
    context.rotate(rotation);
    context.strokeStyle = windColor;
    context.lineWidth = 2;
    for (let blade = 0; blade < 3; blade += 1) {
      context.rotate(Math.PI * 2 / 3);
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(0, -13);
      context.stroke();
    }
    context.fillStyle = windColor;
    context.beginPath();
    context.arc(0, 0, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.fillStyle = "#aab7ac";
    context.font = "8px Segoe UI, sans-serif";
    context.textAlign = "center";
    const windDirection = Math.abs(wind.direction) < .15 ? "SHIFT" : wind.direction > 0 ? "CW" : "CCW";
    context.fillStyle = windColor;
    context.fillText(`${wind.condition} · ${windDirection} · ${wind.strength.toFixed(2)}`, x, y + 20);
    context.textAlign = "start";
  }

  function drawBeam(result, index, time) {
    const source = result.sourcePoint;
    context.save();
    context.lineCap = "round";
    if (result.mirrorHit) {
      drawLightRay(source, result.mirrorHit.point, result.hit);
      const end = result.collectorHit
        ? result.collectorHit.point
        : rayCanvasExit(result.mirrorHit.point, result.reflectedDirection);
      drawLightRay(result.mirrorHit.point, end, result.hit);
    } else {
      drawLightRay(source, rayCanvasExit(source, result.incomingDirection), false);
    }

    if (result.hit) {
      const pulse = 5 + Math.sin(time / 160 + index) * 1.5;
      context.fillStyle = "rgba(255, 230, 163, .95)";
      context.beginPath();
      context.arc(result.collectorHit.point.x, result.collectorHit.point.y, pulse, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawLightRay(start, end, illuminated) {
    context.save();
    context.lineCap = "round";
    context.shadowBlur = illuminated ? 18 : 4;
    context.shadowColor = illuminated ? "#ffe2a1" : "#d59e52";
    context.strokeStyle = illuminated ? "rgba(255, 231, 173, .96)" : "rgba(222, 181, 111, .36)";
    context.lineWidth = illuminated ? 2.4 : 1.2;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
    context.restore();
  }

  function rayCanvasExit(origin, direction) {
    const ray = physics.normalize(direction);
    const distances = [];
    if (ray.x > 0) distances.push((world.width - origin.x) / ray.x);
    else if (ray.x < 0) distances.push((0 - origin.x) / ray.x);
    if (ray.y > 0) distances.push((world.height - origin.y) / ray.y);
    else if (ray.y < 0) distances.push((0 - origin.y) / ray.y);
    const forwardDistances = distances.filter((distance) => distance >= 0);
    if (forwardDistances.length === 0) return origin;
    return physics.add(origin, physics.scale(ray, Math.min(...forwardDistances)));
  }

  function drawDebugVector(origin, direction, length, color, label) {
    const vector = physics.normalize(direction);
    if (physics.magnitude(vector) === 0) return;
    const end = physics.add(origin, physics.scale(vector, length));
    context.save();
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = 1.5;
    context.setLineDash([5, 4]);
    context.beginPath();
    context.moveTo(origin.x, origin.y);
    context.lineTo(end.x, end.y);
    context.stroke();
    context.setLineDash([]);
    const headAngle = Math.atan2(vector.y, vector.x);
    context.beginPath();
    context.moveTo(end.x, end.y);
    context.lineTo(end.x - Math.cos(headAngle - .45) * 9, end.y - Math.sin(headAngle - .45) * 9);
    context.lineTo(end.x - Math.cos(headAngle + .45) * 9, end.y - Math.sin(headAngle + .45) * 9);
    context.closePath();
    context.fill();
    context.font = "9px Segoe UI, sans-serif";
    context.fillText(label, end.x + 4, end.y - 4);
    context.restore();
  }

  function drawDebugVisuals(result, index) {
    const endpoints = physics.mirrorEndpoints(result.mirrorPoint, result.mirror.angle, mirrorHalfLength);
    context.save();
    context.fillStyle = "#75e3e1";
    [endpoints.start, endpoints.end].forEach((endpoint) => {
      context.beginPath();
      context.arc(endpoint.x, endpoint.y, 3.5, 0, Math.PI * 2);
      context.fill();
    });
    if (result.mirrorHit) {
      context.fillStyle = "#fff1a7";
      context.beginPath();
      context.arc(result.mirrorHit.point.x, result.mirrorHit.point.y, 4, 0, Math.PI * 2);
      context.fill();
      if (result.collectorHit) {
        context.fillStyle = "#75f0b0";
        context.beginPath();
        context.arc(result.collectorHit.point.x, result.collectorHit.point.y, 4, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.restore();
    drawDebugVector(result.sourcePoint, result.incomingDirection, 54, "#79d7ff", `IN ${index + 1}`);
    drawDebugVector(result.mirrorPoint, result.mirrorNormal, 42, "#e07aff", "N");
    if (result.mirrorHit) {
      drawDebugVector(result.mirrorHit.point, result.reflectedDirection, 66, "#9dff9d", `OUT ${index + 1}`);
    }
  }

  function drawSun(point, index, time) {
    const sun = toWorld(point);
    const pulse = 1 + Math.sin(time / 750 + index) * .035;
    context.save();
    context.translate(sun.x, sun.y);
    context.scale(pulse, pulse);
    const glow = context.createRadialGradient(0, 0, 3, 0, 0, 46);
    glow.addColorStop(0, "rgba(255, 225, 160, .95)");
    glow.addColorStop(.14, "rgba(244, 181, 91, .75)");
    glow.addColorStop(1, "rgba(244, 181, 91, 0)");
    context.fillStyle = glow;
    context.beginPath();
    context.arc(0, 0, 46, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "rgba(255, 216, 144, .8)";
    context.lineWidth = 1;
    context.beginPath();
    context.arc(0, 0, 18, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = "#ffdc9b";
    context.beginPath();
    context.arc(0, 0, 10, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(236, 218, 183, .8)";
    context.font = "9px Segoe UI, sans-serif";
    context.fillText(`SUN ${String(index + 1).padStart(2, "0")}`, 27, -16);
    context.restore();
  }

  function drawMirror(point, index, time) {
    const mirror = toWorld(point);
    const isSelected = index === state.selectedMirror;
    const half = 30;
    context.save();
    context.translate(mirror.x, mirror.y);
    context.rotate(point.angle);
    if (isSelected) {
      context.strokeStyle = "rgba(255, 213, 139, .42)";
      context.setLineDash([4, 5]);
      context.beginPath();
      context.arc(0, 0, 50 + Math.sin(time / 220) * 2, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      context.strokeStyle = "rgba(255, 215, 139, .64)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(50, 0);
      context.stroke();
      context.fillStyle = "#182124";
      context.strokeStyle = "#ffd78b";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(50, 0, 11, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.fillStyle = "#ffd78b";
      context.beginPath();
      context.arc(50, 0, 4, 0, Math.PI * 2);
      context.fill();
    }
    context.shadowBlur = isSelected ? 15 : 7;
    context.shadowColor = "#e9dcb6";
    const surface = context.createLinearGradient(0, -5, 0, 5);
    surface.addColorStop(0, "#e5f2fa");
    surface.addColorStop(.38, "#9cb8c6");
    surface.addColorStop(.55, "#435a68");
    surface.addColorStop(1, "#d3e2e8");
    context.fillStyle = surface;
    context.strokeStyle = isSelected ? "#ffe0a2" : "#a8b2a7";
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(-half, -4, half * 2, 8, 2);
    context.fill();
    context.stroke();
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(177, 190, 178, .75)";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, 5);
    context.lineTo(0, 29);
    context.stroke();
    context.fillStyle = "#697770";
    context.beginPath();
    context.moveTo(-14, 31);
    context.lineTo(14, 31);
    context.lineTo(19, 36);
    context.lineTo(-19, 36);
    context.closePath();
    context.fill();
    context.fillStyle = isSelected ? "#ffd78b" : "#b2baa9";
    context.font = "9px Segoe UI, sans-serif";
    context.fillText(`M${String(index + 1).padStart(2, "0")}`, -10, 53);
    context.fillStyle = "#dce5e4";
    context.strokeStyle = "#30424b";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, 6, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#e4bd70";
    context.beginPath();
    context.arc(0, 0, 2, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawCollector(point, lit, index, time, receiverConfig) {
    const collector = toWorld(point);
    const width = receiverConfig.width;
    const height = receiverConfig.height;
    context.save();
    if (receiverConfig.movement && receiverConfig.movement.axis === "x") {
      const railY = collector.y + height / 2 + 16;
      const railStart = receiverConfig.movement.min * world.width;
      const railEnd = receiverConfig.movement.max * world.width;
      context.strokeStyle = "#4b5c62";
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(railStart, railY);
      context.lineTo(railEnd, railY);
      context.stroke();
      context.strokeStyle = "rgba(204, 218, 215, .42)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(railStart, railY - 2);
      context.lineTo(railEnd, railY - 2);
      context.stroke();
      context.fillStyle = "#8c9b9e";
      [railStart, railEnd].forEach((railX) => context.fillRect(railX - 3, railY - 6, 6, 12));
      context.strokeStyle = "#829398";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(collector.x, collector.y + height / 2);
      context.lineTo(collector.x, railY);
      context.stroke();
    } else {
      const railX = collector.x + 43;
      context.strokeStyle = "#4b5c62";
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(railX, collector.y - 43);
      context.lineTo(railX, collector.y + 43);
      context.stroke();
      context.strokeStyle = "rgba(204, 218, 215, .42)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(railX - 2, collector.y - 43);
      context.lineTo(railX - 2, collector.y + 43);
      context.stroke();
      context.fillStyle = "#8c9b9e";
      context.fillRect(railX - 7, collector.y - 39, 15, 5);
      context.fillRect(railX - 7, collector.y + 34, 15, 5);
      context.strokeStyle = "#829398";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(collector.x + width / 2 - 4, collector.y);
      context.lineTo(railX, collector.y);
      context.stroke();
    }

    context.translate(collector.x, collector.y);
    context.fillStyle = "#26363b";
    context.strokeStyle = lit ? "#f5d490" : "#809199";
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(-width / 2, -height / 2, width, height, 4);
    context.fill();
    context.stroke();
    context.fillStyle = "#364a52";
    context.fillRect(-width / 2 + 6, -height / 2 + 6, width - 12, height - 12);
    context.strokeStyle = "rgba(188, 205, 207, .45)";
    context.lineWidth = 1;
    context.strokeRect(-width / 2 + 9, -height / 2 + 9, width - 18, height - 18);
    context.strokeStyle = "rgba(191, 207, 204, .25)";
    context.beginPath();
    context.moveTo(-width / 2 + 11, -height / 2 + 18);
    context.lineTo(-width / 2 + 23, -height / 2 + 6);
    context.moveTo(width / 2 - 11, height / 2 - 18);
    context.lineTo(width / 2 - 23, height / 2 - 6);
    context.stroke();
    context.fillStyle = "#1c292d";
    for (const boltX of [-width / 2 + 6, width / 2 - 6]) {
      for (const boltY of [-height / 2 + 6, height / 2 - 6]) {
        context.beginPath();
        context.arc(boltX, boltY, 2.2, 0, Math.PI * 2);
        context.fill();
      }
    }
    if (lit) {
      const glow = context.createRadialGradient(0, 0, 5, 0, 0, 48);
      glow.addColorStop(0, "rgba(255, 221, 143, .46)");
      glow.addColorStop(1, "rgba(255, 221, 143, 0)");
      context.fillStyle = glow;
      context.beginPath();
      context.arc(0, 0, 48, 0, Math.PI * 2);
      context.fill();
    }
    context.strokeStyle = lit ? "#ffe1a0" : "rgba(203, 217, 220, .7)";
    context.lineWidth = lit ? 2 : 1.3;
    context.beginPath();
    context.arc(0, 0, 17, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, 8 + (lit ? Math.sin(time / 220) : 0), 0, Math.PI * 2);
    context.strokeStyle = lit ? "rgba(255, 228, 166, .8)" : "rgba(203, 198, 166, .32)";
    context.stroke();
    context.fillStyle = lit ? "#ffe7ad" : "#7f8a7f";
    context.beginPath();
    context.arc(0, 0, lit ? 4 : 2, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "rgba(222, 222, 202, .75)";
    context.font = "8px Segoe UI, sans-serif";
    context.fillText(`COLLECTOR ${String(index + 1).padStart(2, "0")}`, -width / 2, height / 2 + 12);
    context.fillStyle = "#e0e5de";
    context.fillRect(-4, -height / 2 - 7, 8, 4);
    context.fillStyle = "#324248";
    context.fillRect(-13, height / 2 + 3, 26, 3);
    context.restore();
  }

  function updateGame(time) {
    if (!state) return;
    const elapsed = lastFrameTime
      ? Math.min(maximumFrameDeltaMs, Math.max(0, time - lastFrameTime))
      : 16;
    const elapsedSeconds = elapsed / 1000;
    const controlDeltaSeconds = Math.min(elapsedSeconds, .05);
    lastFrameTime = time;
    state.elapsedSeconds += elapsedSeconds;
    if (activeChallenge) {
      updateChallengeHud();
      if (activeChallenge.timeLimitSeconds !== null &&
        state.elapsedSeconds >= activeChallenge.timeLimitSeconds) {
        finishChallenge(false, `The ${activeChallenge.timeLimitSeconds}-second time limit expired.`);
        return false;
      }
    } else if (state.elapsedSeconds - state.campaignTimeLastAttemptSeconds >= 5) {
      state.campaignTimeLastAttemptSeconds = state.elapsedSeconds;
      persistCampaignPlayTime();
    }

    const direction = Number(pressedKeys.has("arrowright") || pressedKeys.has("d")) -
      Number(pressedKeys.has("arrowleft") || pressedKeys.has("a"));
    if (direction !== 0 && canInteract()) {
      const selected = state.mirrors[state.selectedMirror];
      const target = physics.radiansToDegrees(selected.targetAngle) +
        direction * settings.rotationStep * 8 * controlDeltaSeconds;
      selected.targetAngle = physics.degreesToRadians(Math.max(
        physics.radiansToDegrees(selected.minimumAngle),
        Math.min(physics.radiansToDegrees(selected.maximumAngle), target)
      ));
      selected.manualControl = true;
      slider.value = String(Math.round(selected.targetAngle * 180 / Math.PI));
    }

    let activeRotation = false;
    updateMechanicalSystem(elapsedSeconds);
    state.mirrors.forEach((mirror, index) => {
      if (Math.abs(mirror.angularVelocity) > .002) activeRotation = true;
      if (index === state.selectedMirror) {
        const degrees = Math.round(mirror.angle * 180 / Math.PI);
        const angleLabel = `${degrees > 0 ? "+" : ""}${degrees}°`;
        const readout = document.querySelector("#angle-value");
        if (readout.textContent !== angleLabel) readout.textContent = angleLabel;
        const velocity = physics.radiansToDegrees(mirror.angularVelocity);
        document.querySelector("#angular-velocity").textContent = `${velocity >= 0 ? "+" : ""}${velocity.toFixed(1)}°/s`;
      }
    });
    updateCrankIndicator();
    advanceCollectorsAndObjective(elapsedSeconds);
    updatePlayerHint(elapsedSeconds);
    return activeRotation;
  }

  function updateMechanicalSystem(deltaSeconds) {
    const mechanics = state.level.mechanics;
    const steps = Math.max(1, Math.ceil(deltaSeconds / .02));
    const stepSeconds = deltaSeconds / steps;
    const maximumControlTorque = mechanics.maxControlTorque || 7;

    for (let step = 0; step < steps; step += 1) {
      physics.updateWindState(state.wind, state.windConfiguration, stepSeconds);
      if (state.wind.condition !== state.lastWindCondition) {
        if (state.wind.condition === "GUST") playSound("gust");
        state.lastWindCondition = state.wind.condition;
      }
      state.cranks.forEach((crank, index) => {
        const mirror = state.mirrors[index];
        if (crank.held) {
          crank.angularVelocity = physics.updateAngularVelocity(
            crank.angularVelocity,
            crank.inputDirection * mechanics.crankAcceleration,
            1,
            stepSeconds,
            mechanics.crankMaxSpeed
          );
        }
        crank.angularVelocity = physics.applyAngularDamping(
          crank.angularVelocity,
          mechanics.crankDamping,
          stepSeconds
        );
        crank.angle = physics.wrappedAngleDifference(0, crank.angle + crank.angularVelocity * stepSeconds);
        crank.activity = Math.max(
          crank.held ? .3 : 0,
          Math.min(1, Math.abs(crank.angularVelocity) / mechanics.crankMaxSpeed)
        );

        if (!mirror.manualControl && (crank.held || Math.abs(crank.angularVelocity) > .08)) {
          mirror.targetAngle = mirror.angle;
        }
        const controlDifference = mirror.targetAngle - mirror.angle;
        const controlTorque = Math.max(
          -maximumControlTorque,
          Math.min(
            maximumControlTorque,
            controlDifference * mechanics.controlStiffness -
              mirror.angularVelocity * (mechanics.controlDamping || 0)
          )
        );
        const crankTorque = physics.calculateCrankTorque(
          crank.angularVelocity,
          mechanics.crankCoupling,
          mechanics.maxCrankTorque
        );
        const windTorque = physics.calculateWindTorque(
          state.wind.direction,
          state.wind.strength
        );
        const totalTorque = controlTorque + crankTorque + windTorque;
        let velocity = physics.updateAngularVelocity(
          mirror.angularVelocity,
          totalTorque,
          mechanics.inertia,
          stepSeconds,
          mechanics.maxAngularSpeed
        );
        velocity = physics.applyAngularDamping(velocity, mechanics.damping, stepSeconds);
        const updated = physics.updateAngularPosition(
          mirror.angle,
          velocity,
          stepSeconds,
          mirror.minimumAngle,
          mirror.maximumAngle
        );
        mirror.angle = updated.angle;
        mirror.angularVelocity = updated.velocity;
      });
    }

    const crankActivity = state.cranks.reduce((total, crank) => total + crank.activity, 0) / state.cranks.length;
    document.querySelector("#crank-output").textContent = `${Math.round(crankActivity * 100)}%`;
    document.querySelector("#crank-state").title = `Crank activity ${Math.round(crankActivity * 100)}%`;
    updateWindHud(state.wind);
  }

  function needsAnimation(activeRotation) {
    const movingCollector = state.level.receivers.some((receiver) => receiver.movement && receiver.movement.speed > 0);
    const hintGoalReached = areObjectiveTargetsReached();
    const timedObjectiveActive = Boolean(state.level.requiredIllumination) && !state.solved;
    return settings.motion || timedObjectiveActive || Boolean(activeChallenge && !state.solved) ||
      activeRotation || pressedKeys.size > 0 ||
      Boolean(activePointer && activePointer.type === "crank") ||
      state.cranks.some((crank) => crank.activity > .01 || Math.abs(crank.angularVelocity) > .01) ||
      state.mirrors.some((mirror) => Math.abs(mirror.angularVelocity) > .002) ||
      movingCollector || (!state.solved && !hintGoalReached);
  }

  function renderLoop(time) {
    if (!state || isPaused || document.querySelector("#game-screen").hidden ||
      !overlay.hidden || !challengeResultOverlay.hidden) return;
    const activeRotation = updateGame(time);
    if (!overlay.hidden || !challengeResultOverlay.hidden) {
      animationFrame = 0;
      return;
    }
    drawScene(time);
    if (needsAnimation(activeRotation)) animationFrame = requestAnimationFrame(renderLoop);
    else animationFrame = 0;
  }

  function startRendering() {
    cancelAnimationFrame(animationFrame);
    lastFrameTime = 0;
    animationFrame = requestAnimationFrame(renderLoop);
  }

  function togglePause() {
    if (!state || document.querySelector("#game-screen").hidden || !overlay.hidden) return;
    persistCampaignPlayTime();
    isPaused = !isPaused;
    if (isPaused) clearActiveInput();
    pauseOverlay.hidden = !isPaused;
    const pauseButton = document.querySelector("#pause-button");
    pauseButton.textContent = isPaused ? "▶" : "Ⅱ";
    pauseButton.setAttribute("aria-label", isPaused ? "Resume game" : "Pause game");
    pauseButton.title = isPaused ? "Resume game" : "Pause game";
    renderObjectiveStatus();
    if (isPaused) cancelAnimationFrame(animationFrame);
    else startRendering();
  }

  function getCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * world.width / rect.width,
      y: (event.clientY - rect.top) * world.height / rect.height
    };
  }

  function getMirrorHandlePoint(mirror) {
    const center = toWorld(mirror);
    return {
      x: center.x + Math.cos(mirror.angle) * 50,
      y: center.y + Math.sin(mirror.angle) * 50
    };
  }

  function getMirrorSurfaceDistance(mirror, point) {
    const center = toWorld(mirror);
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const localX = dx * Math.cos(mirror.angle) + dy * Math.sin(mirror.angle);
    const localY = -dx * Math.sin(mirror.angle) + dy * Math.cos(mirror.angle);
    return Math.hypot(Math.max(0, Math.abs(localX) - 34), Math.max(0, Math.abs(localY) - 14));
  }

  function findPointerTarget(point, event) {
    const rect = canvas.getBoundingClientRect();
    const cssRadius = event.pointerType === "touch" ? 23 : 17;
    const hitRadius = cssRadius * world.width / rect.width;
    const candidates = [];

    state.mirrors.forEach((mirror, index) => {
      const handle = getMirrorHandlePoint(mirror);
      const crank = crankGeometry(mirror, index);
      const mirrorDistance = getMirrorSurfaceDistance(mirror, point);
      const handleDistance = Math.hypot(point.x - handle.x, point.y - handle.y);
      const crankDistance = Math.min(
        Math.hypot(point.x - crank.gear.x, point.y - crank.gear.y),
        Math.hypot(point.x - crank.handle.x, point.y - crank.handle.y)
      );
      if (mirrorDistance <= hitRadius) candidates.push({ type: "select", index, distance: mirrorDistance, hitRadius });
      if (handleDistance <= hitRadius) candidates.push({ type: "mirror", index, distance: handleDistance, hitRadius });
      if (crankDistance <= hitRadius + 10) candidates.push({ type: "crank", index, distance: crankDistance, hitRadius: hitRadius + 10 });
    });

    candidates.sort((a, b) => a.distance / a.hitRadius - b.distance / b.hitRadius);
    return candidates[0] || null;
  }

  function handlePointerDown(event) {
    if (!canInteract() || (event.pointerType === "mouse" && event.button !== 0)) return;
    const target = findPointerTarget(getCanvasPoint(event), event);
    if (!target) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    selectMirror(target.index);
    activePointer = {
      pointerId: event.pointerId,
      type: target.type,
      mirrorIndex: target.index,
      startAngle: state.mirrors[target.index].targetAngle
    };
    canvas.setPointerCapture(event.pointerId);

    if (target.type === "crank") {
      const point = getCanvasPoint(event);
      const { gear } = crankGeometry(state.mirrors[target.index], target.index);
      const pointerAngle = Math.atan2(point.y - gear.y, point.x - gear.x);
      activePointer.lastPointerAngle = pointerAngle;
      activateCrank(target.index, Math.atan2(point.y - gear.y, point.x - gear.x));
    }
  }

  function handlePointerMove(event) {
    if (!activePointer || event.pointerId !== activePointer.pointerId || !canInteract()) return;
    event.preventDefault();
    const point = getCanvasPoint(event);

    if (activePointer.type === "mirror") {
      const mirror = toWorld(state.mirrors[activePointer.mirrorIndex]);
      const degrees = Math.atan2(point.y - mirror.y, point.x - mirror.x) * 180 / Math.PI;
      setMirrorTargetAngle(degrees, false);
      recordPointerMove(activePointer);
    } else if (activePointer.type === "crank") {
      const { gear } = crankGeometry(state.mirrors[activePointer.mirrorIndex], activePointer.mirrorIndex);
      const crank = state.cranks[activePointer.mirrorIndex];
      const pointerAngle = Math.atan2(point.y - gear.y, point.x - gear.x);
      const angleDelta = physics.wrappedAngleDifference(activePointer.lastPointerAngle, pointerAngle);
      if (Math.abs(angleDelta) > .01) crank.inputDirection = Math.sign(angleDelta);
      activePointer.lastPointerAngle = pointerAngle;
      updateCrankIndicator();
      if (!animationFrame) startRendering();
    }
  }

  function handlePointerUp(event) {
    if (!activePointer || event.pointerId !== activePointer.pointerId) return;
    const pointerId = activePointer.pointerId;
    recordPointerMove(activePointer);
    if (activePointer.type === "crank" && state) state.cranks[activePointer.mirrorIndex].held = false;
    activePointer = null;
    updateCrankIndicator();
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    if (!isPaused && !document.querySelector("#game-screen").hidden) startRendering();
  }

  function recordPointerMove(pointer) {
    if (!state || pointer.type !== "mirror") return;
    const mirror = state.mirrors[pointer.mirrorIndex];
    if (!pointer.moveCounted && mirror &&
      Math.abs(physics.radiansToDegrees(mirror.targetAngle - pointer.startAngle)) > 0.1) {
      recordMove();
      pointer.moveCounted = true;
    }
  }

  function handleKeyDown(event) {
    if (!tutorialOverlay.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        finishTutorial();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        tutorialStep = Math.max(
          0,
          Math.min(tutorialSteps.length - 1, tutorialStep + (event.key === "ArrowRight" ? 1 : -1))
        );
        renderTutorialStep();
      }
      return;
    }
    if (!canInteract()) return;
    if (event.key === "F3") {
      event.preventDefault();
      toggleDebugMode();
      return;
    }
    if (event.target instanceof HTMLElement &&
      (event.target.matches("input, select, textarea") || event.target.isContentEditable)) return;

    const key = event.key.toLowerCase();
    if (!["arrowleft", "arrowright", "a", "d"].includes(key)) return;
    event.preventDefault();
    if (!pressedKeys.has(key)) {
      playSound("mirror");
      const direction = key === "arrowright" || key === "d" ? 1 : -1;
      const mirror = state.mirrors[state.selectedMirror];
      const current = physics.radiansToDegrees(mirror.targetAngle);
      const next = Math.max(
        physics.radiansToDegrees(mirror.minimumAngle),
        Math.min(
          physics.radiansToDegrees(mirror.maximumAngle),
          current + direction * settings.rotationStep
        )
      );
      if (Math.abs(next - current) > 0.1) recordMove();
    }
    pressedKeys.add(key);
    if (!animationFrame) startRendering();
  }

  function toggleDebugMode() {
    if (!canInteract()) return;
    debugMode = !debugMode;
    debugToggle.textContent = debugMode ? "DEBUG: ON" : "DEBUG: OFF";
    debugToggle.setAttribute("aria-pressed", String(debugMode));
    drawScene(performance.now());
  }

  function handleKeyUp(event) {
    pressedKeys.delete(event.key.toLowerCase());
  }

  function clearActiveInput() {
    pressedKeys.clear();
    if (sliderActionStart) finishSliderAction(sliderActionStart.source);
    if (activePointer) recordPointerMove(activePointer);
    if (activePointer && activePointer.type === "crank" && state) {
      state.cranks[activePointer.mirrorIndex].held = false;
    }
    activePointer = null;
    updateCrankIndicator();
  }

  document.querySelectorAll("[data-screen]").forEach((button) => {
    button.addEventListener("click", () => showScreen(button.dataset.screen));
  });
  document.querySelector('[data-action="play"]').addEventListener("click", () => startLevel(1, true));
  document.querySelector('[data-action="levels"]').addEventListener("click", () => showScreen("levels"));
  document.querySelector("#export-save").addEventListener("click", exportActiveSave);
  document.querySelector("#choose-import").addEventListener("click", () => {
    document.querySelector("#import-file").click();
  });
  document.querySelector("#import-file").addEventListener("change", importCampaignFile);
  document.querySelector("#challenge-retry").addEventListener("click", () => {
    if (activeChallenge) startChallenge(activeChallenge.id);
  });
  resetRecordsButton.addEventListener("click", resetPersonalRecords);
  document.querySelector("#campaign-replay").addEventListener("click", () => startLevel(1));
  document.querySelector("#campaign-ending").addEventListener("click", playCampaignEnding);
  document.querySelector("#replay-ending-levels").addEventListener("click", playCampaignEnding);
  document.querySelector("#ending-replay").addEventListener("click", playCampaignEnding);
  document.querySelector("#ending-results").addEventListener("click", showCampaignResults);
  document.querySelector("#ending-menu").addEventListener("click", () => showScreen("menu"));
  document.querySelector("#ending-campaign-replay").addEventListener("click", () => startLevel(1));
  document.querySelector("#guided-tutorial").addEventListener("click", () => openTutorial("how-to"));
  document.querySelector("#tutorial-previous").addEventListener("click", () => {
    tutorialStep = Math.max(0, tutorialStep - 1);
    renderTutorialStep();
  });
  document.querySelector("#tutorial-next").addEventListener("click", () => {
    if (tutorialStep === tutorialSteps.length - 1) {
      finishTutorial();
      return;
    }
    tutorialStep += 1;
    renderTutorialStep();
  });
  document.querySelector("#tutorial-skip").addEventListener("click", finishTutorial);
  document.querySelector("#restart-button").addEventListener("click", restartCurrentRun);
  document.querySelector("#pause-button").addEventListener("click", togglePause);
  document.querySelector("#resume-button").addEventListener("click", togglePause);
  document.querySelector("#pause-restart").addEventListener("click", restartCurrentRun);
  document.querySelector("#rotate-left").addEventListener("click", () => rotateMirror(-settings.rotationStep));
  document.querySelector("#rotate-right").addEventListener("click", () => rotateMirror(settings.rotationStep));
  debugToggle.addEventListener("click", toggleDebugMode);
  slider.addEventListener("pointerdown", () => beginSliderAction("pointer"));
  slider.addEventListener("pointerup", () => finishSliderAction("pointer"));
  slider.addEventListener("pointercancel", () => finishSliderAction("pointer"));
  slider.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      beginSliderAction("keyboard");
    }
  });
  slider.addEventListener("keyup", () => finishSliderAction("keyboard"));
  slider.addEventListener("input", handleSliderInput);
  slider.addEventListener("change", () => finishSliderAction("input"));
  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", handlePointerUp);
  canvas.addEventListener("lostpointercapture", handlePointerUp);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", clearActiveInput);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      persistCampaignPlayTime();
      clearActiveInput();
      lastFrameTime = 0;
    }
  });
  window.addEventListener("pagehide", persistCampaignPlayTime);

  window.addEventListener("resize", () => {
    if (state && !isPaused && !document.querySelector("#game-screen").hidden) drawScene(performance.now());
  });
  rotateStep.value = String(settings.rotationStep);
  motionToggle.checked = settings.motion;
  soundToggle.checked = settings.soundEnabled;
  soundVolume.value = String(Math.round(settings.soundVolume * 100));
  soundVolumeValue.textContent = `${soundVolume.value}%`;
  document.body.classList.toggle("no-motion", !settings.motion);
  rotateStep.addEventListener("change", saveSettings);
  motionToggle.addEventListener("change", saveSettings);
  soundToggle.addEventListener("change", saveSettings);
  soundVolume.addEventListener("input", () => {
    soundVolumeValue.textContent = `${soundVolume.value}%`;
    settings.soundVolume = Number(soundVolume.value) / 100;
    updateMasterGain();
  });
  soundVolume.addEventListener("change", saveSettings);
  saveCampaignStats();
  showScreen("menu");
})();