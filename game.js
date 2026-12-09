(() => {
  "use strict";

  const levels = window.KineticLevels;
  const physics = window.KineticPhysics;
  const storageKey = "kineticHeliostatProgress";
  const settingsKey = "kineticHeliostatSettings";
  const canvas = document.querySelector("#game-canvas");
  const context = canvas.getContext("2d");
  const screens = Array.from(document.querySelectorAll(".screen"));
  const levelGrid = document.querySelector("#level-grid");
  const overlay = document.querySelector("#victory-overlay");
  const pauseOverlay = document.querySelector("#pause-overlay");
  const slider = document.querySelector("#angle-slider");
  const rotateStep = document.querySelector("#rotation-step");
  const motionToggle = document.querySelector("#motion-toggle");
  const world = { width: 960, height: 540 };

  let state = null;
  let isPaused = false;
  let animationFrame = 0;
  let progress = loadProgress();
  let settings = loadSettings();

  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return { level2Unlocked: saved.level2Unlocked === true, completed: Array.isArray(saved.completed) ? saved.completed.filter(Number.isInteger) : [] };
    } catch (error) {
      console.warn("Could not read saved game progress.", error);
      return { level2Unlocked: false, completed: [] };
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress));
    } catch (error) {
      console.warn("Could not save game progress.", error);
    }
  }

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey) || "{}");
      return { rotationStep: [2, 5, 10, 15].includes(saved.rotationStep) ? saved.rotationStep : 5, motion: saved.motion !== false };
    } catch (error) {
      console.warn("Could not read saved settings.", error);
      return { rotationStep: 5, motion: true };
    }
  }

  function saveSettings() {
    settings.rotationStep = Number(rotateStep.value);
    settings.motion = motionToggle.checked;
    try {
      localStorage.setItem(settingsKey, JSON.stringify(settings));
    } catch (error) {
      console.warn("Could not save game settings.", error);
    }
    document.body.classList.toggle("no-motion", !settings.motion);
  }

  function showScreen(name) {
    const target = document.querySelector(`#${name}-screen`);
    if (!target) return;
    cancelAnimationFrame(animationFrame);
    overlay.hidden = true;
    pauseOverlay.hidden = true;
    isPaused = false;
    document.querySelector("#pause-button").setAttribute("aria-label", "Pause game");
    screens.forEach((screen) => {
      screen.hidden = screen !== target;
      screen.classList.toggle("is-active", screen === target);
    });
    if (name === "levels") renderLevelCards();
    if (name === "game" && state) startRendering();
  }

  function renderLevelCards() {
    levelGrid.replaceChildren();
    levels.forEach((level) => {
      const unlocked = level.id === 1 || progress.level2Unlocked;
      const completed = progress.completed.includes(level.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "level-card";
      card.disabled = !unlocked;
      card.setAttribute("aria-label", `Level ${level.id}: ${level.title}${unlocked ? "" : ", locked"}`);
      card.innerHTML = `
        <div class="level-card-top"><span>FIELD ${String(level.id).padStart(2, "0")}</span><span class="level-state ${unlocked ? "" : "locked"}">${unlocked ? (completed ? "COMPLETE" : "UNLOCKED") : "LOCKED"}</span></div>
        <div class="level-art" aria-hidden="true"><span class="mini-sun"></span><span class="mini-beam"></span><span class="mini-mirror"></span>${level.receivers.map(() => '<span class="mini-target"></span>').join("")}</div>
        <h3>${level.title}</h3>
        <p>${level.description}</p>
        <span class="level-launch" aria-hidden="true">${unlocked ? "↗" : "⌑"}</span>`;
      if (unlocked) card.addEventListener("click", () => startLevel(level.id));
      levelGrid.append(card);
    });
  }

  function startLevel(id) {
    const level = levels.find((item) => item.id === id);
    if (!level || (id === 2 && !progress.level2Unlocked)) return;
    state = {
      level,
      mirrors: level.mirrors.map((mirror) => ({ ...mirror })),
      selectedMirror: 0,
      solved: false,
      startedAt: performance.now()
    };
    isPaused = false;
    pauseOverlay.hidden = true;
    document.querySelector("#pause-button").textContent = "Ⅱ";
    document.querySelector("#pause-button").setAttribute("aria-label", "Pause game");
    document.querySelector("#hud-level").textContent = `LEVEL ${String(level.id).padStart(2, "0")}`;
    document.querySelector("#hud-name").textContent = level.title.toUpperCase();
    document.querySelector("#objective-copy").textContent = level.objective;
    document.querySelector("#array-count").textContent = `${String(level.mirrors.length).padStart(2, "0")} / ${String(level.receivers.length).padStart(2, "0")}`;
    document.querySelector("#control-description").textContent = level.mirrors.length === 1
      ? "Rotate the mirror to redirect sunlight into the receiver."
      : "Select each mirror and align both beams with their receivers.";
    document.querySelector("#target-progress").innerHTML = level.receivers
      .map((receiver, index) => `<span class="progress-chip" data-target="${index}">${receiver.label}</span>`).join("");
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
  }

  function selectMirror(index) {
    if (!state || index < 0 || index >= state.mirrors.length) return;
    state.selectedMirror = index;
    syncControls();
    drawScene(performance.now());
  }

  function syncControls() {
    if (!state) return;
    const mirror = state.mirrors[state.selectedMirror];
    const degrees = Math.round(mirror.angle * 180 / Math.PI);
    document.querySelector("#angle-value").textContent = `${degrees > 0 ? "+" : ""}${degrees}°`;
    slider.value = String(degrees);
    Array.from(document.querySelectorAll(".mirror-select")).forEach((button, index) => {
      button.classList.toggle("active", index === state.selectedMirror);
      button.setAttribute("aria-pressed", String(index === state.selectedMirror));
    });
  }

  function setSelectedAngle(degrees) {
    if (!state) return;
    state.mirrors[state.selectedMirror].angle = degrees * Math.PI / 180;
    syncControls();
    drawScene(performance.now());
    evaluateLevel();
  }

  function rotateSelected(amount) {
    if (!state) return;
    const current = state.mirrors[state.selectedMirror].angle * 180 / Math.PI;
    const next = Math.max(-180, Math.min(180, Math.round(current + amount)));
    setSelectedAngle(next);
  }

  function collectorPosition(receiver, index, time) {
    const travel = settings.motion ? Math.sin(time / 680 + index * 1.7) * 6 : 0;
    return { x: receiver.x, y: receiver.y + travel / world.height };
  }

  function beamStates(time = performance.now()) {
    return state.level.receivers.map((receiver, index) => {
      const mirror = state.mirrors[index];
      const source = state.level.sources[index];
      const collector = collectorPosition(receiver, index, time);
      const sourcePoint = toWorld(source);
      const origin = toWorld(mirror);
      const target = toWorld(collector);
      const direction = physics.reflect({ x: origin.x - sourcePoint.x, y: origin.y - sourcePoint.y }, mirror.angle);
      const hit = physics.rayHitsCircle(origin, direction, target, 23, 1000);
      return { mirror, source, receiver: collector, direction, hit };
    });
  }

  function evaluateLevel() {
    if (!state || state.solved) return;
    const results = beamStates();
    results.forEach((result, index) => {
      const chip = document.querySelector(`[data-target="${index}"]`);
      if (chip) chip.classList.toggle("lit", result.hit);
    });
    const litCount = results.filter((result) => result.hit).length;
    document.querySelector("#objective-copy").textContent = litCount === results.length
      ? "All receivers are active. Array synchronized."
      : `${litCount} of ${results.length} receiver${results.length === 1 ? "" : "s"} active. Keep adjusting the mirror${results.length === 1 ? "" : "s"}.`;
    if (litCount === results.length) completeLevel();
  }

  function completeLevel() {
    if (!state || state.solved) return;
    state.solved = true;
    if (!progress.completed.includes(state.level.id)) progress.completed.push(state.level.id);
    if (state.level.id === 1) progress.level2Unlocked = true;
    saveProgress();
    const isLast = state.level.id === levels.length;
    document.querySelector("#victory-title").innerHTML = isLast ? "Array <span>restored.</span>" : "Light <span>restored.</span>";
    document.querySelector("#victory-copy").textContent = isLast
      ? "Both receivers are active. The observatory is fully powered."
      : "The receiver is active. Level 2 is now unlocked.";
    const nextButton = document.querySelector("#victory-next");
    nextButton.textContent = isLast ? "Play again" : "Continue";
    nextButton.insertAdjacentHTML("beforeend", '<span class="button-arrow">↗</span>');
    nextButton.onclick = () => isLast ? startLevel(1) : startLevel(state.level.id + 1);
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
      drawCrank(mirror, index, time);
    });
    const results = beamStates(time);
    results.forEach((result, index) => drawBeam(result, index, time));
    results.forEach((result, index) => drawCollector(result.receiver, result.hit, index, time));
    state.mirrors.forEach((mirror, index) => drawMirror(mirror, index, time));
    state.level.sources.forEach((source, index) => drawSun(source, index, time));
    drawWindIndicator(time);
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

  function drawCrank(point, index, time) {
    const mirror = toWorld(point);
    const gearX = mirror.x + 34;
    const gearY = mirror.y + 62;
    const rotation = settings.motion ? time * .001 + index * .7 : 0;
    context.save();
    context.strokeStyle = "#87999b";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(mirror.x + 8, mirror.y + 27);
    context.lineTo(gearX, gearY);
    context.stroke();
    drawGear(gearX, gearY, 14, rotation, 8, .9);
    context.strokeStyle = "#d1d9d4";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(gearX, gearY);
    context.lineTo(gearX + Math.cos(rotation) * 19, gearY + Math.sin(rotation) * 19);
    context.stroke();
    context.fillStyle = "#d1d9d4";
    context.beginPath();
    context.arc(gearX + Math.cos(rotation) * 19, gearY + Math.sin(rotation) * 19, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawWindIndicator(time) {
    const x = 866;
    const y = 104;
    context.save();
    context.fillStyle = "rgba(18, 27, 29, .72)";
    context.strokeStyle = "rgba(143, 164, 161, .3)";
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(x - 43, y - 27, 86, 54, 4);
    context.fill();
    context.stroke();
    const rotation = settings.motion ? time * .00035 : 0;
    context.translate(x, y - 5);
    context.rotate(rotation);
    context.strokeStyle = "#d7c18e";
    context.lineWidth = 2;
    for (let blade = 0; blade < 3; blade += 1) {
      context.rotate(Math.PI * 2 / 3);
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(0, -13);
      context.stroke();
    }
    context.fillStyle = "#efc777";
    context.beginPath();
    context.arc(0, 0, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.fillStyle = "#aab7ac";
    context.font = "8px Segoe UI, sans-serif";
    context.textAlign = "center";
    context.fillText("WIND / STEADY", x, y + 20);
    context.textAlign = "start";
  }

  function drawBeam(result, index, time) {
    const source = toWorld(result.source);
    const mirror = toWorld(result.mirror);
    const length = 1050;
    const end = { x: mirror.x + result.direction.x * length, y: mirror.y + result.direction.y * length };
    context.save();
    context.lineCap = "round";
    context.shadowBlur = result.hit ? 19 : 10;
    context.shadowColor = result.hit ? "#ffe2a1" : "#e7ae54";
    context.strokeStyle = result.hit ? "rgba(255, 224, 159, .9)" : "rgba(238, 186, 98, .73)";
    context.lineWidth = 2.2;
    context.beginPath();
    context.moveTo(source.x + 21, source.y);
    context.lineTo(mirror.x, mirror.y);
    context.stroke();
    context.shadowBlur = result.hit ? 17 : 10;
    context.strokeStyle = result.hit ? "rgba(255, 231, 173, .9)" : "rgba(232, 199, 133, .73)";
    context.lineWidth = result.hit ? 2 : 1.6;
    context.beginPath();
    context.moveTo(mirror.x, mirror.y);
    context.lineTo(end.x, end.y);
    context.stroke();
    if (result.hit) {
      const pulse = 5 + Math.sin(time / 160 + index) * 1.5;
      context.fillStyle = "rgba(255, 230, 163, .8)";
      context.beginPath();
      context.arc(result.receiver.x * world.width, result.receiver.y * world.height, pulse, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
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
      context.strokeStyle = "rgba(255, 213, 139, .25)";
      context.setLineDash([4, 5]);
      context.beginPath();
      context.arc(0, 0, 40 + Math.sin(time / 220) * 2, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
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

  function drawCollector(point, lit, index, time) {
    const collector = toWorld(point);
    const railX = collector.x + 43;
    context.save();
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
    context.moveTo(collector.x + 27, collector.y);
    context.lineTo(railX, collector.y);
    context.stroke();
    context.translate(collector.x, collector.y);
    context.fillStyle = "#26363b";
    context.strokeStyle = lit ? "#f5d490" : "#809199";
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(-31, -27, 62, 54, 4);
    context.fill();
    context.stroke();
    context.fillStyle = "#364a52";
    context.fillRect(-25, -21, 50, 42);
    context.strokeStyle = "rgba(188, 205, 207, .45)";
    context.lineWidth = 1;
    context.strokeRect(-22, -18, 44, 36);
    context.strokeStyle = "rgba(191, 207, 204, .25)";
    context.beginPath();
    context.moveTo(-20, -8);
    context.lineTo(-8, -20);
    context.moveTo(20, 8);
    context.lineTo(8, 20);
    context.stroke();
    context.fillStyle = "#1c292d";
    for (const boltX of [-25, 25]) {
      for (const boltY of [-21, 21]) {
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
    context.fillText(`COLLECTOR ${String(index + 1).padStart(2, "0")}`, -34, 39);
    context.fillStyle = "#e0e5de";
    context.fillRect(-4, -34, 8, 4);
    context.fillStyle = "#324248";
    context.fillRect(-13, 30, 26, 3);
    context.restore();
  }

  function renderLoop(time) {
    if (!state || isPaused || document.querySelector("#game-screen").hidden || !overlay.hidden) return;
    drawScene(time);
    if (settings.motion) animationFrame = requestAnimationFrame(renderLoop);
  }

  function startRendering() {
    cancelAnimationFrame(animationFrame);
    animationFrame = requestAnimationFrame(renderLoop);
  }

  function togglePause() {
    if (!state || document.querySelector("#game-screen").hidden || !overlay.hidden) return;
    isPaused = !isPaused;
    pauseOverlay.hidden = !isPaused;
    const pauseButton = document.querySelector("#pause-button");
    pauseButton.textContent = isPaused ? "▶" : "Ⅱ";
    pauseButton.setAttribute("aria-label", isPaused ? "Resume game" : "Pause game");
    pauseButton.title = isPaused ? "Resume game" : "Pause game";
    if (isPaused) cancelAnimationFrame(animationFrame);
    else startRendering();
  }

  document.querySelectorAll("[data-screen]").forEach((button) => {
    button.addEventListener("click", () => showScreen(button.dataset.screen));
  });
  document.querySelector('[data-action="play"]').addEventListener("click", () => startLevel(1));
  document.querySelector('[data-action="levels"]').addEventListener("click", () => showScreen("levels"));
  document.querySelector("#restart-button").addEventListener("click", () => startLevel(state.level.id));
  document.querySelector("#pause-button").addEventListener("click", togglePause);
  document.querySelector("#resume-button").addEventListener("click", togglePause);
  document.querySelector("#pause-restart").addEventListener("click", () => startLevel(state.level.id));
  document.querySelector("#rotate-left").addEventListener("click", () => rotateSelected(-settings.rotationStep));
  document.querySelector("#rotate-right").addEventListener("click", () => rotateSelected(settings.rotationStep));
  slider.addEventListener("input", () => setSelectedAngle(Number(slider.value)));

  canvas.addEventListener("click", (event) => {
    if (!state || isPaused || state.mirrors.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    let nearest = -1;
    let distance = Infinity;
    state.mirrors.forEach((mirror, index) => {
      const candidate = Math.hypot(mirror.x - x, mirror.y - y);
      if (candidate < distance) {
        nearest = index;
        distance = candidate;
      }
    });
    if (distance < .075) selectMirror(nearest);
  });

  window.addEventListener("keydown", (event) => {
    if (!state || isPaused || document.querySelector("#game-screen").hidden || overlay.hidden === false) return;
    if (event.target instanceof HTMLElement && ["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(event.target.tagName)) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      rotateSelected(-settings.rotationStep);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      rotateSelected(settings.rotationStep);
    }
  });

  window.addEventListener("resize", () => {
    if (state && !isPaused && !document.querySelector("#game-screen").hidden) drawScene(performance.now());
  });
  rotateStep.value = String(settings.rotationStep);
  motionToggle.checked = settings.motion;
  document.body.classList.toggle("no-motion", !settings.motion);
  rotateStep.addEventListener("change", saveSettings);
  motionToggle.addEventListener("change", saveSettings);
  showScreen("menu");
})();