// ============================================
// SUBATHON TIMER - STREAMELEMENTS WIDGET
// ============================================

const CONFIG = {
  streamerOnly: true,
  allowModerators: true,
  debug: true
};

const STORAGE_KEY = 'zelabe_subathon_timer_state_v1';

let fieldData = {};
let channelName = null;

let endTime = null;
let timerInterval = null;
let currentSeconds = 0;
let infoScrollInterval = null;

let acceptLiveEvents = false;

// ==================== STORAGE ====================

async function saveTimerState() {
  const state = {
    endTime: endTime ? Number(endTime) : null,
    currentSeconds: Number(currentSeconds || 0),
    isRunning: timerInterval !== null,
    updatedAt: Date.now()
  };

  try {
    await SE_API.store.set(STORAGE_KEY, state);
    if (CONFIG.debug) console.log('[STORAGE] Sauvegardé', state);
  } catch (e) {
    if (CONFIG.debug) console.log('[STORAGE] Erreur sauvegarde', e);
  }
}

async function loadTimerState() {
  try {
    const saved = await SE_API.store.get(STORAGE_KEY);
    return normalizeState(saved);
  } catch (e) {
    if (CONFIG.debug) console.log('[STORAGE] Erreur lecture', e);
    return null;
  }
}

function normalizeState(state) {
  if (!state) return null;

  if (typeof state === 'string') {
    try {
      return JSON.parse(state);
    } catch {
      return null;
    }
  }

  return state;
}

function restoreState(savedState) {
  savedState = normalizeState(savedState);
  if (!savedState) return;

  clearTimerInterval();

  if (savedState.endTime) {
    endTime = Number(savedState.endTime);

    const remaining = Math.floor((endTime - Date.now()) / 1000);

    if (remaining > 0) {
      currentSeconds = remaining;

      if (savedState.isRunning) {
        timerInterval = setInterval(updateDisplay, 1000);
      }
    } else {
      endTime = null;
      currentSeconds = 0;
      saveTimerState();
    }
  } else {
    endTime = null;
    currentSeconds = Number(savedState.currentSeconds || 0);
  }

  updateDisplay();

  if (CONFIG.debug) {
    console.log('[STORAGE] Restauré', {
      endTime,
      currentSeconds,
      isRunning: timerInterval !== null
    });
  }
}

// ==================== GOOGLE FONTS ====================

function loadGoogleFont(fontName) {
  if (!fontName) return;

  const id = `google-font-${fontName.replace(/\s+/g, '-').toLowerCase()}`;
  if (document.getElementById(id)) return;

  const style = document.createElement('style');
  style.id = id;
  style.textContent = `
    @import url('https://fonts.googleapis.com/css2?family=${fontName.replace(/ /g, '+')}:wght@100;300;400;500;700;900&display=swap');
  `;

  document.head.appendChild(style);
}

// ==================== UTILS ====================

function clearTimerInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function secondsToTime(sec) {
  sec = Math.max(0, Number(sec || 0));

  const days = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;

  const time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  return days > 0 ? `${days}j ${time}` : time;
}

function formatSeconds(sec) {
  sec = Number(sec || 0);

  const isNegative = sec < 0;
  const absSec = Math.abs(sec);
  const sign = isNegative ? '-' : '+';

  if (absSec >= 3600) return `${sign}${Math.round(absSec / 3600)}h`;
  if (absSec >= 60) return `${sign}${Math.round(absSec / 60)}min`;

  return `${sign}${absSec}s`;
}

function hexToRgb(hex) {
  hex = String(hex || '#8FE320').replace('#', '');

  if (hex.length === 3) {
    hex = hex.split('').map(char => char + char).join('');
  }

  const bigint = parseInt(hex, 16);

  return {
    r: (bigint >> 16) & 255,
    g: (bigint >> 8) & 255,
    b: bigint & 255
  };
}

// ==================== PERMISSIONS ====================

function hasModeratorOrBroadcasterBadge(eventData) {
  if (!eventData || !eventData.badges) return false;

  return eventData.badges.some(badge =>
    badge.type === 'moderator' ||
    badge.type === 'broadcaster'
  );
}

function isUserAllowed(displayName, eventData) {
  if (!displayName) return false;

  const nameLower = String(displayName).toLowerCase();

  if (CONFIG.streamerOnly && channelName && nameLower === channelName.toLowerCase()) {
    return true;
  }

  if (CONFIG.allowModerators && hasModeratorOrBroadcasterBadge(eventData)) {
    return true;
  }

  return !CONFIG.streamerOnly;
}

// ==================== INFO BAR ====================

function buildInfoHTML() {
  const parts = [];

  if (fieldData.trackSubs) {
    parts.push(`
      <span>Abonnements</span>
      <span class="green">${formatSeconds(fieldData.subT1Seconds)} T1</span>
      <span>»</span>
      <span class="green">${formatSeconds(fieldData.subT2Seconds)} T2</span>
      <span>»</span>
      <span class="green">${formatSeconds(fieldData.subT3Seconds)} T3</span>
    `);
  }

  if (fieldData.trackBits) {
    parts.push(`
      <span>•</span>
      <span>100 bits</span>
      <span class="green">${formatSeconds(fieldData.advancedBits)}</span>
    `);
  }

  if (fieldData.trackDonos) {
    parts.push(`
      <span>•</span>
      <span>1€</span>
      <span class="green">${formatSeconds(fieldData.advancedDonos)}</span>
    `);
  }

  return parts.join('');
}

function refreshInfoBar() {
  const infoTrack = document.getElementById('infoTrack');
  if (!infoTrack) return;

  stopInfoScroll();

  infoTrack.style.transform = 'translateX(0)';
  infoTrack.innerHTML = buildInfoHTML();

  startInfoScroll();
}

function startInfoScroll() {
  const infoTrack = document.getElementById('infoTrack');
  if (!infoTrack) return;

  stopInfoScroll();

  const originalContent = infoTrack.innerHTML;
  if (!originalContent.trim()) return;

  infoTrack.innerHTML = originalContent + originalContent;

  let scrollPosition = 0;
  const trackWidth = infoTrack.scrollWidth / 2;
  const scrollSpeed = 30;
  const updateInterval = 30;

  infoScrollInterval = setInterval(() => {
    scrollPosition += (scrollSpeed * updateInterval) / 1000;

    if (scrollPosition >= trackWidth) {
      scrollPosition = 0;
    }

    infoTrack.style.transform = `translateX(-${scrollPosition}px)`;
  }, updateInterval);
}

function stopInfoScroll() {
  if (infoScrollInterval) {
    clearInterval(infoScrollInterval);
    infoScrollInterval = null;
  }
}

// ==================== TIMER CORE ====================

function updateDisplay() {
  const countdownElement = document.getElementById('countdown');
  if (!countdownElement) return;

  if (!endTime) {
    countdownElement.innerText = secondsToTime(currentSeconds);
    return;
  }

  const remaining = Math.floor((endTime - Date.now()) / 1000);
  currentSeconds = Math.max(0, remaining);

  countdownElement.innerText = secondsToTime(currentSeconds);

  if (currentSeconds <= 0) {
    stopTimer();
  }
}

function startTimer(seconds = currentSeconds) {
  seconds = Number(seconds || 0);

  if (seconds <= 0) return;

  clearTimerInterval();

  currentSeconds = seconds;
  endTime = Date.now() + currentSeconds * 1000;

  updateDisplay();
  timerInterval = setInterval(updateDisplay, 1000);

  saveTimerState();

  if (CONFIG.debug) {
    console.log(`[TIMER] Démarré pour ${currentSeconds}s`);
  }
}

function stopTimer() {
  clearTimerInterval();

  if (endTime) {
    currentSeconds = Math.max(0, Math.floor((endTime - Date.now()) / 1000));
  }

  endTime = null;

  updateDisplay();
  saveTimerState();

  if (CONFIG.debug) {
    console.log('[TIMER] Arrêté');
  }
}

async function resetTimer() {
  clearTimerInterval();
  stopInfoScroll();

  endTime = null;
  currentSeconds = Number(fieldData.startHours || 0) * 3600;

  refreshInfoBar();
  updateDisplay();

  await saveTimerState();

  if (CONFIG.debug) {
    console.log('[TIMER] Reset / Nouvel événement', {
      startHours: fieldData.startHours,
      currentSeconds
    });
  }
}

async function setTimer(seconds) {
  seconds = Number(seconds || 0);

  if (seconds <= 0) return;

  clearTimerInterval();

  endTime = null;
  currentSeconds = seconds;

  updateDisplay();
  await saveTimerState();

  if (CONFIG.debug) {
    console.log('[TIMER] Set timer', {
      seconds,
      display: secondsToTime(seconds)
    });
  }
}

function addTime(seconds) {
  seconds = Number(seconds || 0);

  if (seconds <= 0) return;

  currentSeconds += seconds;

  if (endTime) {
    endTime += seconds * 1000;
  }

  updateDisplay();
  saveTimerState();
  triggerTimeAnimation(seconds);

  if (CONFIG.debug) {
    console.log(`[TIMER] Ajouté ${seconds}s`);
  }
}

function removeTime(seconds) {
  seconds = Number(seconds || 0);

  if (seconds <= 0) return;

  currentSeconds = Math.max(0, currentSeconds - seconds);

  if (endTime) {
    endTime -= seconds * 1000;

    if (endTime <= Date.now()) {
      stopTimer();
      return;
    }
  }

  updateDisplay();
  saveTimerState();
  triggerTimeAnimation(-seconds);

  if (CONFIG.debug) {
    console.log(`[TIMER] Retiré ${seconds}s`);
  }
}

function triggerTimeAnimation(seconds) {
  const card = document.querySelector('.subathon-card');
  const gain = document.getElementById('timeGain');

  if (!card || !gain) return;

  gain.textContent = formatSeconds(seconds);

  gain.classList.remove('show');
  card.classList.remove('pulse');

  void gain.offsetWidth;

  gain.classList.add('show');
  card.classList.add('pulse');

  setTimeout(() => {
    gain.classList.remove('show');
    card.classList.remove('pulse');
  }, 1200);
}

// ==================== COMMANDS ====================

function handleCommand(command, args, displayName, eventData) {
  const cmd = String(command || '').toLowerCase();

  if (!isUserAllowed(displayName, eventData)) return;

  switch (cmd) {
    case '!starttimer':
      startTimer();
      break;

    case '!stoptimer':
      stopTimer();
      break;

    case '!addtime': {
      const secondsToAdd = parseInt(args[0], 10);
      if (!isNaN(secondsToAdd)) addTime(secondsToAdd);
      break;
    }

    case '!removetime': {
      const secondsToRemove = parseInt(args[0], 10);
      if (!isNaN(secondsToRemove)) removeTime(secondsToRemove);
      break;
    }

    case '!resettimer':
      resetTimer();
      break;

    case '!settimer': {
      const newTime = parseInt(args[0], 10);
      if (!isNaN(newTime)) setTimer(newTime);
      break;
    }
  }
}

// ==================== EVENTS ====================

window.addEventListener('onEventReceived', obj => {
  if (!obj || !obj.detail) return;

  const listener = obj.detail.listener;
  const evt = obj.detail.event || obj.detail || {};

  if (listener === 'kvstore:update') {
    const data = evt.data || evt;

    if (data && data.key === `customWidget.${STORAGE_KEY}`) {
      restoreState(data.value);
    }

    return;
  }

  if (listener === 'widget-button') {
    const buttonField = evt.field || evt.data?.field;

    if (buttonField === 'newEventButton') {
      resetTimer();
    }

    return;
  }

  if (listener === 'message') {
    const data = evt.data || evt;
    const text = String(data.text || '').trim();

    if (!text) return;

    const parts = text.split(/\s+/);

    handleCommand(parts[0], parts.slice(1), data.displayName, evt);
  }

  if (!acceptLiveEvents) {
    if (
      listener === 'subscriber-latest' ||
      listener === 'cheer-latest' ||
      listener === 'tip-latest'
    ) {
      if (CONFIG.debug) {
        console.log('[EVENT] Ancien event ignoré au chargement', listener);
      }

      return;
    }
  }

  if (listener === 'subscriber-latest' && fieldData.trackSubs) {
    let seconds = Number(fieldData.subT1Seconds || 0);

    if (evt.tier === '2000') seconds = Number(fieldData.subT2Seconds || 0);
    if (evt.tier === '3000') seconds = Number(fieldData.subT3Seconds || 0);

    addTime(seconds);
  }

  if (listener === 'cheer-latest' && fieldData.trackBits) {
    const amount = Number(evt.amount || 0);
    const seconds = Math.floor(amount / 100) * Number(fieldData.advancedBits || 0);

    addTime(seconds);
  }

  if (listener === 'tip-latest' && fieldData.trackDonos) {
    const amount = Number(evt.amount || 0);
    const seconds = Math.floor(amount) * Number(fieldData.advancedDonos || 0);

    addTime(seconds);
  }
});

// ==================== WIDGET LOAD ====================

window.addEventListener('onWidgetLoad', async obj => {
  fieldData = obj.detail.fieldData || {};
  acceptLiveEvents = false;

  const channel = obj.detail.channel;

  if (channel) {
    channelName = channel.username || channel.displayName || channel.providerId;
  }

  applyStyles();
  refreshInfoBar();

  const savedState = await loadTimerState();

  if (savedState) {
    restoreState(savedState);
  } else {
    currentSeconds = Number(fieldData.startHours || 0) * 3600;
    updateDisplay();
    await saveTimerState();
  }

  setTimeout(() => {
    acceptLiveEvents = true;

    if (CONFIG.debug) {
      console.log('[WIDGET] Events live activés');
    }
  }, 2000);

  if (CONFIG.debug) {
    console.log('[WIDGET] Chargé', fieldData);
  }
});

// ==================== WIDGET UPDATE ====================

window.addEventListener('onWidgetUpdate', obj => {
  fieldData = obj.detail.fieldData || {};

  applyStyles();
  refreshInfoBar();
  updateDisplay();

  if (CONFIG.debug) {
    console.log('[WIDGET] Mis à jour', fieldData);
  }
});

// ==================== STYLES ====================

function applyStyles() {
  loadGoogleFont(fieldData.fontFamily);
  loadGoogleFont(fieldData.timerFont);

  const root = document.documentElement;

  root.style.setProperty('--font-family', fieldData.fontFamily || 'Poppins');
  root.style.setProperty('--timer-font-family', fieldData.timerFont || 'Poppins');

  root.style.setProperty('--title-bg', fieldData.titleBg || '#8FE320');
  root.style.setProperty('--title-color', fieldData.titleColor || '#ffffff');
  root.style.setProperty('--title-transform', fieldData.titleTransform || 'uppercase');
  root.style.setProperty('--title-rotation-deg', `${fieldData.titleRotation || 0}deg`);

  root.style.setProperty('--timer-bg', fieldData.timerBg || '#ffffff');
  root.style.setProperty('--timer-color', fieldData.timerColor || '#000000');
  root.style.setProperty(
    '--timer-stroke',
    `${fieldData.timerStroke || 0}px solid ${fieldData.timerStrokeColor || '#C9F0A3'}`
  );

  root.style.setProperty('--infos-bg', fieldData.infosBg || '#ffffff');
  root.style.setProperty(
    '--infos-stroke',
    `${fieldData.infosStroke || 0}px solid ${fieldData.infosStrokeColor || '#C9F0A3'}`
  );
  root.style.setProperty('--infos-accent-color', fieldData.infosAccentColor || '#8FE320');
  root.style.setProperty('--infos-text-color', fieldData.infosTextColor || '#000000');

  const glow = hexToRgb(fieldData.pulseGlowColor || '#8FE320');

  root.style.setProperty('--pulse-glow-rgb', `${glow.r}, ${glow.g}, ${glow.b}`);
  root.style.setProperty('--pulse-glow-opacity', fieldData.pulseGlowOpacity ?? 0.5);
  root.style.setProperty('--pulse-glow-size', `${fieldData.pulseGlowSize || 25}px`);
}