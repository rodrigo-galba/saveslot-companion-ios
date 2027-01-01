(() => {
  // Capacitor native plugins (graceful fallback to browser APIs for local preview)
  const Cap = window.Capacitor || null;
  const Plugins = Cap?.Plugins || {};
  const Preferences = Plugins.Preferences || null;
  const KeepAwake = Plugins.KeepAwake || null;
  const Haptics = Plugins.Haptics || null;
  const VoiceRecorder = Plugins.VoiceRecorder || null;
  const CapApp = Plugins.App || null;

  // Storage helper (Preferences on iOS, localStorage in browser)
  const store = {
    async get(key, fallback = "") {
      try {
        if (Preferences) {
          const res = await Preferences.get({ key });
          return res?.value ?? fallback;
        }
      } catch { /* fallback */ }
      return localStorage.getItem(key) ?? fallback;
    },
    async set(key, value) {
      const val = String(value ?? "");
      try {
        if (Preferences) {
          await Preferences.set({ key, value: val });
          return;
        }
      } catch { /* fallback */ }
      localStorage.setItem(key, val);
    },
    async remove(key) {
      try {
        if (Preferences) {
          await Preferences.remove({ key });
          return;
        }
      } catch { /* fallback */ }
      localStorage.removeItem(key);
    },
  };

  async function hapticTap(style = "MEDIUM") {
    try {
      if (Haptics?.impact) {
        await Haptics.impact({ style });
      }
    } catch { /* ignore */ }
  }

  let wakeLockSentinel = null;
  const awakeDot = document.getElementById("awake-dot");

  async function setScreenAwake(enabled) {
    try {
      if (KeepAwake) {
        if (enabled) await KeepAwake.keepAwake();
        else await KeepAwake.allowSleep();
        awakeDot?.classList.toggle("is-awake", enabled);
        return;
      }
      if ("wakeLock" in navigator) {
        if (enabled && !wakeLockSentinel) {
          wakeLockSentinel = await navigator.wakeLock.request("screen");
        } else if (!enabled && wakeLockSentinel) {
          await wakeLockSentinel.release();
          wakeLockSentinel = null;
        }
        awakeDot?.classList.toggle("is-awake", Boolean(wakeLockSentinel));
      }
    } catch {
      awakeDot?.classList.toggle("is-awake", false);
    }
  }

  // DOM refs
  const viewLogin = document.getElementById("view-login");
  const viewPick = document.getElementById("view-pick");
  const viewSession = document.getElementById("view-session");

  const cfgBtn = document.getElementById("cfg-btn");
  const logoutBtn = document.getElementById("logout-btn");
  const cfgDrawer = document.getElementById("cfg-drawer");
  const cfgCloseBtn = document.getElementById("cfg-close-btn");
  const cfgVoice = document.getElementById("cfg-voice");
  const cfgSpeed = document.getElementById("cfg-speed");
  const cfgAutoread = document.getElementById("cfg-autoread");
  const cfgKeepawake = document.getElementById("cfg-keepawake");

  const loginForm = document.getElementById("login-form");
  const serverUrlEl = document.getElementById("server-url");
  const loginUserEl = document.getElementById("login-user");
  const loginPassEl = document.getElementById("login-pass");
  const loginErrEl = document.getElementById("login-err");
  const loginSubmitBtn = document.getElementById("login-submit");

  const activeSessCard = document.getElementById("active-sess-card");
  const activeSessTitle = document.getElementById("active-sess-title");
  const activeSessMeta = document.getElementById("active-sess-meta");
  const resumeActiveBtn = document.getElementById("resume-active-btn");
  const gamesListEl = document.getElementById("games-list");
  const startForm = document.getElementById("start-session-form");
  const pickGameName = document.getElementById("pick-game-name");
  const startCheckpoint = document.getElementById("start-checkpoint");
  const startTarget = document.getElementById("start-target");
  const startGuided = document.getElementById("start-guided");

  const sessDot = document.getElementById("sess-dot");
  const sessGameTitle = document.getElementById("sess-game-title");
  const sessTimerLine = document.getElementById("sess-timer-line");
  const pauseSessBtn = document.getElementById("pause-sess-btn");
  const pttBtn = document.getElementById("ptt-btn");
  const pttLabel = document.getElementById("ptt-label");
  const pttStatus = document.getElementById("ptt-status");
  const stopTtsBtn = document.getElementById("stop-tts-btn");
  const toggleTextBtn = document.getElementById("toggle-text-btn");
  const chatLog = document.getElementById("chat-log");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const chatPrevBtn = document.getElementById("chat-prev-btn");
  const chatNextBtn = document.getElementById("chat-next-btn");
  const chatCounter = document.getElementById("chat-counter");

  const finishModal = document.getElementById("finish-modal");
  const finishForm = document.getElementById("finish-form");
  const finishStatus = document.getElementById("finish-status");
  const finishNote = document.getElementById("finish-note");
  const finishMinutes = document.getElementById("finish-minutes");
  const finishCompleted = document.getElementById("finish-completed");

  // State
  let baseUrl = "";
  let authToken = "";
  let selectedGame = null;
  let activeSession = null;
  let timerHandle = null;
  let baseElapsed = 0;
  let syncedAt = Date.now();
  let recording = false;
  let busy = false;
  let history = [];
  let chatCursor = -1;
  let currentAudio = null;
  let currentAudioUrl = "";

  // Browser MediaRecorder fallback state
  let webMediaRecorder = null;
  let webChunks = [];

  function normalizeBaseUrl(raw) {
    return (raw || "").trim().replace(/\/+$/, "");
  }

  function showView(name) {
    viewLogin.hidden = name !== "login";
    viewPick.hidden = name !== "pick";
    viewSession.hidden = name !== "session";
    cfgBtn.hidden = name !== "session";
    logoutBtn.hidden = name === "login";
    if (name !== "session") {
      cfgDrawer.hidden = true;
      setScreenAwake(false);
    }
  }

  function authHeaders(extra = {}) {
    const h = { ...extra };
    if (authToken) h["Authorization"] = `Bearer ${authToken}`;
    return h;
  }

  async function apiJson(path, opts = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...opts,
      headers: authHeaders({
        ...(opts.body && !(opts.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(opts.headers || {}),
      }),
    });
    if (res.status === 401) {
      await handleLogout();
      throw new Error("Sessão expirada. Faça login novamente.");
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `Erro HTTP ${res.status}`);
    }
    return data;
  }

  function fmtHMS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = String(Math.floor(s / 3600)).padStart(2, "0");
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const r = String(s % 60).padStart(2, "0");
    return `${h}:${m}:${r}`;
  }

  function setPttState(mode, statusText) {
    pttBtn.classList.toggle("is-recording", mode === "recording");
    pttBtn.classList.toggle("is-busy", mode === "busy");
    if (mode === "recording") {
      pttLabel.textContent = "Gravando... toque p/ enviar";
    } else if (mode === "busy") {
      pttLabel.textContent = "Processando...";
    } else {
      pttLabel.textContent = "Toque para falar";
    }
    pttStatus.textContent = statusText;
  }

  function updateChatCounter() {
    const nodes = chatLog.querySelectorAll(".msg-user, .msg-assistant");
    chatCounter.textContent = `${nodes.length} ${nodes.length === 1 ? "msg" : "msgs"}`;
    chatCursor = nodes.length - 1;
  }

  function appendMsg(role, text) {
    const div = document.createElement("div");
    div.className = `msg msg-${role}`;
    div.textContent = text;
    chatLog.appendChild(div);
    chatLog.scrollTop = chatLog.scrollHeight;
    if (role === "user" || role === "assistant") updateChatCounter();
    return div;
  }

  function currentElapsedSeconds() {
    if (!activeSession) return 0;
    if (activeSession.status === "paused") return baseElapsed;
    return baseElapsed + Math.floor((Date.now() - syncedAt) / 1000);
  }

  function renderTimerLine() {
    if (!activeSession) return;
    const elapsed = currentElapsedSeconds();
    const meta = activeSession.target_minutes ? ` · meta ${activeSession.target_minutes} min` : "";
    const pausedTxt = activeSession.status === "paused" ? " · pausada" : "";
    sessTimerLine.textContent = `${fmtHMS(elapsed)}${meta}${pausedTxt}`;
  }

  function syncPauseUi() {
    const isPaused = activeSession?.status === "paused";
    pauseSessBtn.textContent = isPaused ? "▶ Retomar" : "⏸ Pausar";
    sessDot.classList.toggle("is-paused", Boolean(isPaused));
    renderTimerLine();
  }

  function startTimerTick() {
    clearInterval(timerHandle);
    renderTimerLine();
    timerHandle = setInterval(renderTimerLine, 1000);
  }

  function stopSpeaking() {
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.currentTime = 0;
      } catch { /* ignore */ }
      currentAudio = null;
    }
    if (currentAudioUrl) {
      URL.revokeObjectURL(currentAudioUrl);
      currentAudioUrl = "";
    }
    if (!recording && !busy) {
      setPttState("idle", "Fala interrompida");
    }
  }

  async function speakText(text, gameId) {
    stopSpeaking();
    const res = await fetch(`${baseUrl}/api/audio/speak`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        text,
        voice: cfgVoice.value || null,
        speed: Number(cfgSpeed.value) || 1.05,
        game_id: gameId || null,
      }),
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    const blob = await res.blob();
    currentAudioUrl = URL.createObjectURL(blob);
    currentAudio = new Audio(currentAudioUrl);
    await new Promise((resolve) => {
      currentAudio.onended = resolve;
      currentAudio.onerror = resolve;
      currentAudio.play().catch(resolve);
    });
  }

  async function loadVoices() {
    try {
      const data = await apiJson("/api/audio/voices");
      const voices = data.voices || [];
      cfgVoice.innerHTML = "";
      for (const v of voices) {
        const opt = document.createElement("option");
        opt.value = `piper:${v.id}`;
        opt.textContent = v.label;
        cfgVoice.appendChild(opt);
      }
      const savedVoice = await store.get("ss_ios_voice", "");
      if (savedVoice) cfgVoice.value = savedVoice;
    } catch { /* optional */ }
  }

  async function loadGamesAndActive() {
    showView("pick");
    gamesListEl.innerHTML = `<p class="muted small">Carregando coleção...</p>`;
    const [actRes, gamesRes] = await Promise.all([
      apiJson("/api/sessions/active").catch(() => ({ session: null })),
      apiJson("/api/games").catch(() => ({ games: [] })),
    ]);

    if (actRes?.session) {
      activeSession = actRes.session;
      activeSessCard.hidden = false;
      activeSessTitle.textContent = activeSession.game_title;
      const mins = Math.round((activeSession.elapsed_seconds || 0) / 60);
      activeSessMeta.textContent = `${mins} min · ${activeSession.start_checkpoint || "Sessão em andamento"}`;
    } else {
      activeSessCard.hidden = true;
    }

    const games = gamesRes?.games || [];
    const sorted = [...games].sort((a, b) => {
      const rank = (g) => {
        if (g.marco?.type === "campanha_concluida") return 3;
        if (g.play_status === "paused") return 2;
        return g.marco ? 0 : 1;
      };
      return rank(a) - rank(b);
    });

    if (!sorted.length) {
      gamesListEl.innerHTML = `<p class="muted small">Nenhum jogo na coleção. Cadastre jogos pelo SaveSlot Web.</p>`;
      return;
    }

    gamesListEl.innerHTML = "";
    for (const g of sorted) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "game-item";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = g.game_title;
      const sub = document.createElement("small");
      sub.textContent = `${g.platform_label} · ${g.situacao}`;
      info.append(title, sub);
      const arrow = document.createElement("span");
      arrow.textContent = "▶";
      btn.append(info, arrow);
      btn.addEventListener("click", () => {
        selectedGame = g;
        pickGameName.textContent = g.game_title;
        startCheckpoint.value = g.marco?.note ? String(g.marco.note).slice(0, 120) : "";
        startGuided.checked = g.play_status === "paused";
        startForm.hidden = false;
        startCheckpoint.focus();
      });
      gamesListEl.appendChild(btn);
    }
  }

  async function enterSession(session) {
    activeSession = session;
    baseElapsed = session.elapsed_seconds || 0;
    syncedAt = Date.now();
    history = [];
    chatLog.innerHTML = "";
    sessGameTitle.textContent = session.game_title;
    showView("session");
    syncPauseUi();
    startTimerTick();
    setPttState("idle", "Pronto para ouvir");
    await setScreenAwake(cfgKeepawake.checked);

    try {
      const histRes = await apiJson(`/api/games/${encodeURIComponent(session.game_id)}/chat/history`);
      const msgs = histRes?.messages || [];
      if (msgs.length) {
        for (const m of msgs) {
          if (!m?.role || !m?.content) continue;
          appendMsg(m.role === "user" ? "user" : "assistant", m.content);
          history.push({ role: m.role, content: m.content });
        }
        return;
      }
    } catch { /* fallback welcome */ }
    appendMsg("assistant", `Sessão ativa em ${session.game_title}. Toque no botão de microfone para falar!`);
  }

  async function streamCopilotReply(gameId, gameTitle, messages, onStatus) {
    const res = await fetch(`${baseUrl}/api/chat/stream`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ game_id: gameId, game_title: gameTitle, messages }),
    });
    if (res.status === 401) {
      await handleLogout();
      throw new Error("Sessão expirada.");
    }
    if (!res.ok || !res.body) {
      throw new Error(`Erro HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let eventName = "message";
    let donePayload = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trimEnd();
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          const dataStr = line.slice(5).trim();
          if (!dataStr) continue;
          try {
            const payload = JSON.parse(dataStr);
            if (eventName === "status" && payload?.text) {
              onStatus(payload.text);
            } else if (eventName === "done") {
              donePayload = payload;
            } else if (eventName === "error") {
              throw new Error(payload?.message || "Erro no copiloto");
            }
          } catch (e) {
            if (eventName === "error") throw e;
          }
        }
      }
    }
    return donePayload;
  }

  async function sendQuestion(text) {
    const clean = (text || "").trim();
    if (!clean || busy || !activeSession) return;
    busy = true;
    stopSpeaking();
    setPttState("busy", "Copiloto pensando...");
    appendMsg("user", clean);
    history.push({ role: "user", content: clean });
    const statusEl = appendMsg("status", "Pensando...");

    try {
      const done = await streamCopilotReply(
        activeSession.game_id,
        activeSession.game_title,
        history,
        (txt) => {
          statusEl.textContent = txt;
          setPttState("busy", txt);
        }
      );
      statusEl.remove();
      const reply = (done?.reply || "").trim() || "Sem resposta.";
      appendMsg("assistant", reply);
      history.push({ role: "assistant", content: reply });

      if (cfgAutoread.checked) {
        setPttState("busy", "🔊 Falando (Piper)...");
        await speakText(reply, activeSession.game_id).catch(() => {});
      }
      setPttState("idle", "Pronto para ouvir");
    } catch (err) {
      statusEl.remove();
      appendMsg("status", `Erro: ${err.message || err}`);
      setPttState("idle", "Pronto para ouvir");
    } finally {
      busy = false;
    }
  }

  function base64ToBlob(base64, mimeType) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  }

  async function transcribeBlob(blob, filename) {
    const fd = new FormData();
    fd.append("file", blob, filename);
    if (activeSession?.game_id) fd.append("game_id", activeSession.game_id);
    const data = await apiJson("/api/audio/transcribe", {
      method: "POST",
      body: fd,
    });
    return (data?.text || "").trim();
  }

  async function beginPtt() {
    if (recording || busy || !activeSession || viewSession.hidden) return;
    stopSpeaking();
    try {
      if (VoiceRecorder) {
        const perm = await VoiceRecorder.requestAudioRecordingPermission();
        if (!perm?.value) throw new Error("Permissão de microfone negada.");
        await VoiceRecorder.startRecording();
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        webChunks = [];
        webMediaRecorder = new MediaRecorder(stream);
        webMediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) webChunks.push(e.data);
        };
        webMediaRecorder.start();
      }
      recording = true;
      await hapticTap("MEDIUM");
      setPttState("recording", "Ouvindo microfone...");
    } catch (err) {
      setPttState("idle", `Erro no microfone: ${err.message || err}`);
    }
  }

  async function endPtt() {
    if (!recording) return;
    recording = false;
    busy = true;
    await hapticTap("LIGHT");
    setPttState("busy", "Transcrevendo (Whisper)...");

    try {
      let blob;
      let filename = "voice.aac";
      if (VoiceRecorder) {
        const rec = await VoiceRecorder.stopRecording();
        const b64 = rec?.value?.recordDataBase64;
        const mime = rec?.value?.mimeType || "audio/aac";
        if (!b64) throw new Error("Áudio vazio.");
        blob = base64ToBlob(b64, mime);
        filename = mime.includes("mp4") || mime.includes("m4a") ? "voice.m4a" : "voice.aac";
      } else {
        blob = await new Promise((resolve, reject) => {
          if (!webMediaRecorder) return reject(new Error("Gravador inativo."));
          webMediaRecorder.onstop = () => {
            const mime = webMediaRecorder.mimeType || "audio/webm";
            webMediaRecorder.stream.getTracks().forEach((t) => t.stop());
            resolve(new Blob(webChunks, { type: mime }));
          };
          webMediaRecorder.stop();
        });
        filename = blob.type.includes("mp4") ? "voice.m4a" : "voice.webm";
      }

      const text = await transcribeBlob(blob, filename);
      busy = false;
      if (text) {
        await sendQuestion(text);
      } else {
        setPttState("idle", "Nenhuma fala detectada.");
      }
    } catch (err) {
      busy = false;
      setPttState("idle", `Erro na transcrição: ${err.message || err}`);
    }
  }

  async function handleLogout() {
    stopSpeaking();
    clearInterval(timerHandle);
    activeSession = null;
    authToken = "";
    await store.remove("ss_ios_token");
    await setScreenAwake(false);
    showView("login");
  }

  // Resync session & KeepAwake when returning from iOS background / lock screen
  async function handleAppResume() {
    if (!activeSession || viewSession.hidden) return;
    await setScreenAwake(cfgKeepawake.checked);
    try {
      const act = await apiJson("/api/sessions/active");
      if (act?.session && act.session.id === activeSession.id) {
        activeSession = act.session;
        baseElapsed = activeSession.elapsed_seconds || 0;
        syncedAt = Date.now();
        syncPauseUi();
      }
    } catch { /* ignore transient offline */ }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") handleAppResume();
  });
  if (CapApp?.addListener) {
    CapApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) handleAppResume();
    });
  }

  // Event listeners
  pttBtn.addEventListener("click", () => {
    if (recording) endPtt();
    else beginPtt();
  });
  stopTtsBtn.addEventListener("click", stopSpeaking);
  toggleTextBtn.addEventListener("click", () => {
    chatForm.hidden = !chatForm.hidden;
    if (!chatForm.hidden) chatInput.focus();
  });

  chatPrevBtn.addEventListener("click", () => {
    const nodes = chatLog.querySelectorAll(".msg-user, .msg-assistant");
    if (!nodes.length) return;
    chatCursor = Math.max(0, chatCursor - 1);
    nodes[chatCursor]?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  chatNextBtn.addEventListener("click", () => {
    const nodes = chatLog.querySelectorAll(".msg-user, .msg-assistant");
    if (!nodes.length) return;
    chatCursor = nodes.length - 1;
    nodes[chatCursor]?.scrollIntoView({ behavior: "smooth", block: "end" });
  });

  cfgBtn.addEventListener("click", () => {
    cfgDrawer.hidden = !cfgDrawer.hidden;
  });
  cfgCloseBtn.addEventListener("click", () => {
    cfgDrawer.hidden = true;
  });
  cfgVoice.addEventListener("change", () => store.set("ss_ios_voice", cfgVoice.value));
  cfgSpeed.addEventListener("change", () => store.set("ss_ios_speed", cfgSpeed.value));
  cfgAutoread.addEventListener("change", () =>
    store.set("ss_ios_autoread", cfgAutoread.checked ? "1" : "0")
  );
  cfgKeepawake.addEventListener("change", async () => {
    await store.set("ss_ios_keepawake", cfgKeepawake.checked ? "1" : "0");
    if (!viewSession.hidden) await setScreenAwake(cfgKeepawake.checked);
  });

  logoutBtn.addEventListener("click", handleLogout);

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginErrEl.hidden = true;
    loginSubmitBtn.disabled = true;
    try {
      baseUrl = normalizeBaseUrl(serverUrlEl.value);
      const username = loginUserEl.value.trim();
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: loginPassEl.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        throw new Error(data.detail || "Falha no login. Verifique URL e credenciais.");
      }
      authToken = data.token;
      loginPassEl.value = "";
      await store.set("ss_ios_url", baseUrl);
      await store.set("ss_ios_user", username);
      await store.set("ss_ios_token", authToken);
      await loadVoices();
      await loadGamesAndActive();
    } catch (err) {
      loginErrEl.textContent = err.message || String(err);
      loginErrEl.hidden = false;
    } finally {
      loginSubmitBtn.disabled = false;
    }
  });

  document.getElementById("refresh-games-btn").addEventListener("click", loadGamesAndActive);
  resumeActiveBtn.addEventListener("click", () => {
    if (activeSession) enterSession(activeSession);
  });
  document.getElementById("cancel-start-btn").addEventListener("click", () => {
    startForm.hidden = true;
  });

  startForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!selectedGame) return;
    const btn = document.getElementById("confirm-start-btn");
    btn.disabled = true;
    try {
      const res = await apiJson(
        `/api/games/${encodeURIComponent(selectedGame.game_id)}/sessions/start`,
        {
          method: "POST",
          body: JSON.stringify({
            start_checkpoint: startCheckpoint.value.trim(),
            guided_mode: startGuided.checked,
            target_minutes: startTarget.value ? Number(startTarget.value) : null,
          }),
        }
      );
      startForm.hidden = true;
      await enterSession(res.session);
    } catch (err) {
      alert(`Erro ao iniciar sessão: ${err.message || err}`);
    } finally {
      btn.disabled = false;
    }
  });

  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = "";
    chatForm.hidden = true;
    sendQuestion(val);
  });

  pauseSessBtn.addEventListener("click", async () => {
    if (!activeSession) return;
    const isPaused = activeSession.status === "paused";
    pauseSessBtn.disabled = true;
    try {
      const res = await apiJson(
        `/api/sessions/${encodeURIComponent(activeSession.id)}/${isPaused ? "resume" : "pause"}`,
        { method: "POST" }
      );
      if (res?.session) {
        activeSession = res.session;
        baseElapsed = activeSession.elapsed_seconds || 0;
        syncedAt = Date.now();
      }
      syncPauseUi();
    } catch (err) {
      alert(`Erro ao atualizar sessão: ${err.message || err}`);
    } finally {
      pauseSessBtn.disabled = false;
    }
  });

  document.getElementById("open-finish-btn").addEventListener("click", async () => {
    if (!activeSession) return;
    stopSpeaking();
    finishModal.hidden = false;
    finishStatus.textContent = "Gerando sugestão de resumo com o Copiloto...";
    finishNote.value = "";
    const elapsedMin = Math.max(1, Math.round(currentElapsedSeconds() / 60));
    finishMinutes.value = String(elapsedMin);
    try {
      const sum = await apiJson(
        `/api/sessions/${encodeURIComponent(activeSession.id)}/summarize`,
        { method: "POST" }
      );
      finishNote.value = sum.suggested_note || "";
      if (sum.suggested_minutes) finishMinutes.value = String(sum.suggested_minutes);
      finishStatus.textContent = "Revise e salve o resumo na sua timeline.";
    } catch {
      finishStatus.textContent = "Escreva o resumo da sua sessão abaixo.";
    }
  });

  document.getElementById("finish-cancel").addEventListener("click", () => {
    finishModal.hidden = true;
  });

  document.getElementById("finish-discard").addEventListener("click", async () => {
    if (!activeSession) return;
    await apiJson(`/api/sessions/${encodeURIComponent(activeSession.id)}/discard`, {
      method: "POST",
    }).catch(() => {});
    clearInterval(timerHandle);
    activeSession = null;
    finishModal.hidden = true;
    await loadGamesAndActive();
  });

  finishForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeSession) return;
    const btn = document.getElementById("finish-save");
    btn.disabled = true;
    try {
      await apiJson(`/api/sessions/${encodeURIComponent(activeSession.id)}/finish`, {
        method: "POST",
        body: JSON.stringify({
          note: finishNote.value.trim(),
          session_minutes: finishMinutes.value ? Number(finishMinutes.value) : null,
          completed: finishCompleted.checked,
        }),
      });
      clearInterval(timerHandle);
      activeSession = null;
      finishModal.hidden = true;
      await loadGamesAndActive();
    } catch (err) {
      alert(`Erro ao salvar sessão: ${err.message || err}`);
    } finally {
      btn.disabled = false;
    }
  });

  // Bootstrap saved preferences & auto-login if token still valid
  (async function bootstrap() {
    baseUrl = normalizeBaseUrl(await store.get("ss_ios_url", ""));
    const savedUser = await store.get("ss_ios_user", "");
    authToken = await store.get("ss_ios_token", "");
    const savedSpeed = await store.get("ss_ios_speed", "1.05");
    const savedAutoread = await store.get("ss_ios_autoread", "1");
    const savedKeepawake = await store.get("ss_ios_keepawake", "1");

    serverUrlEl.value = baseUrl;
    loginUserEl.value = savedUser;
    cfgSpeed.value = savedSpeed;
    cfgAutoread.checked = savedAutoread !== "0";
    cfgKeepawake.checked = savedKeepawake !== "0";

    if (baseUrl && authToken) {
      try {
        const me = await apiJson("/api/auth/me");
        if (me?.authenticated) {
          await loadVoices();
          await loadGamesAndActive();
          return;
        }
      } catch { /* fall through to login */ }
    }
    showView("login");
  })();
})();
