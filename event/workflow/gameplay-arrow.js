/**
 * event/workflow/gameplay-arrow.js — Workflow riêng mode "Arrow" (id 'arrow', core/gameplay/catalog.js). Đếm ngược / reset điểm / modal End / lưu điểm DÙNG CHUNG
 * event/workflow/gameplay-engine.js (cùng khuôn Circle, event/workflow/gameplay.js). Lối vào chung (arm, đổi media,
 * nút X, hết media, tick) tới đây qua bảng điều phối theo mode của gameplay-engine.js.
 *
 * Cơ chế:
 *   - Mỗi VÒNG = nút tròn trên thanh tiến trình chạy 0 -> 100% (thời lượng theo BPM + tăng tốc —
 *     core/gameplay/arrow.js::computeArrowRoundTiming()), kèm 1 dải mũi tên `level` ô.
 *   - Bấm hướng trên bàn phím tròn: đúng -> ô xanh lá, sang ô kế; sai -> không tính VÀ huỷ mọi ô đã đúng, nhập lại từ
 *     đầu (applyArrowInput()). Vòng đỏ = phải bấm NGƯỢC hướng hiển thị.
 *   - Enter: nút tròn trong vùng đích (tâm 80% + dải blur) VÀ đã nhập đủ dải -> perfect/excellent/good/bad theo độ lệch;
 *     ngoài vùng / chưa đủ dải -> miss. Chạy tới 100% mà chưa commit -> miss. Mỗi vòng chấm đúng 1 lần.
 *   - Hết vòng (100%) -> lên level (quá maxLevel quay về đầu, lap + 1 = mốc tăng tốc), mở dải mới từ 0%.
 *   - Điểm/combo/breakdown dùng chung field engine (`gameplayTotalScore`, `gameplayCircleCount` = số VÒNG đã chấm,
 *     `gameplayHitCounts`, `gameplayComboByTier`) + core chung engine.js (computeComboScoreGain/computeStarRating...).
 *
 * State 1 vòng (`_round`) + level/lap là field RIÊNG của Workflow này (chỉ file này đọc/ghi — cùng lý do field riêng của
 * workflowStatisPanel / `_hardChainQueue` của Circle), không đưa vào appState. Core trả object kết quả, Workflow chỉ gán
 * lại (event-bus-flow.md mục 7.1). Rẽ nhánh theo kết quả nhập = object map (mục 7.2).
 *
 * NẠP SAU: core/gameplay/arrow.js,
 * core/gameplay/engine.js, core/gameplay/engine-ui.js, core/player-controls.js (getActiveMediaElement),
 * event/workflow/gameplay-engine.js (resolveEndModalLabels, GAMEPLAY_TIER_LABEL_KEY_BY_NAME),
 * event/workflow/placeholder-panels.js, core/dom-refs.js.
 * NẠP TRƯỚC: event/router/gameplay.js.
 */
const GAMEPLAY_ARROW_MODE_ID = 'arrow';
// Phản hồi theo kết quả 1 lần bấm hướng (core applyArrowInput() trả `outcome`).
const GAMEPLAY_ARROW_INPUT_FEEDBACK_BY_OUTCOME = {
    correct: () => workflowGameplayArrow._paintInputProgress(false),
    complete: () => workflowGameplayArrow._paintInputProgress(true),
    wrong: () => workflowGameplayArrow._paintWrongInput(),
    ignored: () => {}, // dải đã đủ, chờ Enter — no-op có chủ đích
};

const workflowGameplayArrow = {
    _diffCfg: GAMEPLAY_ARROW_CONFIG.difficulty.hard,
    _level: 1,
    _lap: 0,
    _round: null, // { arrows, inputIndex, periodMs, elapsedMs, lastTickAt, progressPercent, isResolved } | null
    _frameProgress: 0,
    _speedMultiplier: 1,
    _inputComplete: false,
    _feedbackText: '',
    _feedbackColor: '#f8fafc',
    _feedbackUntil: 0,
    _pressedDirection: null,
    _pressedKeyCode: null,


    /** Shared runtime contract: mode-owned Canvas presentation and raw input interpretation. */
    stop() {
        this._round = null;
        this._frameProgress = 0;
        this._inputComplete = false;
        this._feedbackText = '';
        this._feedbackUntil = 0;
        this._pressedDirection = null;
        this._pressedKeyCode = null;
        gameplayRawInputSurface.classList.add('hidden');
    },

    reset() {
        this._round = null;
        this._frameProgress = 0;
        this._inputComplete = false;
        this._feedbackText = '';
        this._paintIdleStage();
    },

    resize(context, geometry) {
        this._layoutGeometry = geometry;
    },

    update(context, deltaTime) {
        this.tick(performance.now());
    },

    render(context) {
        const ctx = context.ctx;
        const geometry = context.geometry;
        if (!ctx || !geometry) return;
        ctx.clearRect(0, 0, geometry.width, geometry.height);
        const portrait = geometry.width < geometry.height;
        const logical = portrait
            ? { width: geometry.height, height: geometry.width }
            : { width: geometry.width, height: geometry.height };
        ctx.save();
        if (portrait) {
            // Restore the original Arrow landscape composition in portrait phones.
            ctx.translate(geometry.width, 0);
            ctx.rotate(Math.PI / 2);
        }
        this._renderArrowBoard(ctx, logical);
        ctx.restore();
    },

    handleInput(context, rawInput) {
        if (rawInput.type === 'pointerdown') this._handlePointerInput(rawInput);
        if (rawInput.type === 'pointerup' || rawInput.type === 'pointercancel') {
            this._pressedDirection = null;
            this._pressedKeyCode = null;
        }
        if (rawInput.type === 'keyup' && this._pressedKeyCode === rawInput.code) {
            this._pressedDirection = null;
            this._pressedKeyCode = null;
        }
        if (rawInput.type === 'blur') {
            this._pressedDirection = null;
            this._pressedKeyCode = null;
        }
        if (rawInput.type === 'keydown') this._handleKeyboardInput(rawInput);
    },

    _handlePointerInput(rawInput) {
        const { gameplayPhase } = appState.get(['gameplayPhase']);
        if (gameplayPhase !== 'playing') return;
        const geometry = this._layoutGeometry;
        if (!geometry) return;
        const portrait = geometry.width < geometry.height;
        const w = portrait ? geometry.height : geometry.width;
        const h = portrait ? geometry.width : geometry.height;
        // Inverse of the render rotation: logical x = screen y; logical y = screen width - screen x.
        const x = portrait ? rawInput.y : rawInput.x;
        const y = portrait ? geometry.width - rawInput.x : rawInput.y;
        const landscape = true;
        const centerX = w * 0.23;
        const centerY = h * 0.76;
        const radius = Math.max(32, Math.min(82, Math.min(w, h) * 0.13));
        const dx = x - centerX, dy = y - centerY;
        const distance = Math.hypot(dx, dy);
        if (distance <= radius * 1.28 && distance >= radius * 0.42) {
            const angle = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
            const direction = Math.round(angle / (Math.PI / 4)) % 8;
            this._pressedKeyCode = null;
            this._pressedDirection = direction;
            this.handleDirection(direction);
            return;
        }
        const commitX = landscape ? w * 0.78 : w * 0.79;
        if (Math.hypot(x - commitX, y - centerY) <= Math.max(26, radius * 0.72) * 1.18) {
            this.handleCommit();
        }
    },

    _handleKeyboardInput(rawInput) {
        if (rawInput.repeat) return;
        const directionByCode = {
            ArrowUp: 0, ArrowRight: 2, ArrowDown: 4, ArrowLeft: 6,
            Numpad8: 0, Numpad9: 1, Numpad6: 2, Numpad3: 3,
            Numpad2: 4, Numpad1: 5, Numpad4: 6, Numpad7: 7,
        };
        const direction = directionByCode[rawInput.code];
        if (direction !== undefined) {
            this._pressedKeyCode = rawInput.code;
            this._pressedDirection = direction;
            this.handleDirection(direction);
        }
        if (rawInput.code === 'Enter' || rawInput.code === 'Space') this.handleCommit();
    },

    _renderArrowBoard(ctx, geometry) {
        const w = geometry.width, h = geometry.height;
        const landscape = w > h;
        const pad = Math.max(18, Math.min(w, h) * 0.06);
        const topY = landscape ? h * 0.18 : h * 0.22;
        const trackX = pad, trackWidth = Math.max(1, w - pad * 2);
        const progress = this._frameProgress || 0;
        const radius = Math.max(9, Math.min(18, h * 0.025));
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 14px system-ui';
        ctx.fillText(`LEVEL ${this._level}`, w * 0.42, topY - 18);
        ctx.fillStyle = '#fde68a';
        ctx.fillText(`×${(this._speedMultiplier || 1).toFixed(2)}`, w * 0.58, topY - 18);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(203,213,225,0.2)';
        ctx.lineWidth = radius * 0.65;
        ctx.beginPath(); ctx.moveTo(trackX, topY); ctx.lineTo(trackX + trackWidth, topY); ctx.stroke();
        ctx.strokeStyle = 'rgba(56,189,248,0.72)';
        ctx.beginPath(); ctx.moveTo(trackX, topY); ctx.lineTo(trackX + trackWidth * progress / 100, topY); ctx.stroke();
        const targetX = trackX + trackWidth * 0.8;
        ctx.strokeStyle = 'rgba(250,204,21,0.32)';
        ctx.lineWidth = radius * 1.9;
        ctx.beginPath(); ctx.moveTo(targetX - radius * 1.4, topY); ctx.lineTo(targetX + radius * 1.4, topY); ctx.stroke();
        ctx.fillStyle = '#e2e8f0'; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(trackX + trackWidth * progress / 100, topY, radius, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;

        const arrows = this._round ? this._round.arrows : [];
        const cellSize = Math.min(112, Math.max(56, (w - pad * 2) / Math.max(1, arrows.length)));
        const stripWidth = cellSize * arrows.length;
        const startX = (w - stripWidth) / 2;
        const stripY = landscape ? h * 0.44 : h * 0.43;
        arrows.forEach((arrow, index) => {
            const x = startX + index * cellSize + cellSize / 2;
            const done = !!this._round && index < this._round.inputIndex;
            const current = !!this._round && index === this._round.inputIndex;
            const hi = arrow.reversed ? '#fca5a5' : done ? '#86efac' : '#93c5fd';
            const mid = arrow.reversed ? '#dc2626' : done ? '#16a34a' : '#2563eb';
            const lo = arrow.reversed ? '#7f1d1d' : done ? '#14532d' : '#1e3a8a';
            const cellR = cellSize * 0.38;
            const gradient = ctx.createRadialGradient(x - cellR * 0.36, stripY - cellR * 0.42, cellR * 0.08, x, stripY, cellR);
            gradient.addColorStop(0, hi); gradient.addColorStop(0.55, mid); gradient.addColorStop(1, lo);
            ctx.save();
            ctx.shadowColor = current ? 'rgba(255,255,255,0.65)' : 'rgba(0,0,0,0.45)';
            ctx.shadowBlur = current ? 12 : 7;
            ctx.fillStyle = gradient;
            ctx.beginPath(); ctx.arc(x, stripY, cellR, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = current ? '#ffffff' : 'rgba(226,232,240,0.22)';
            ctx.lineWidth = current ? 2.5 : 1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.28)';
            ctx.beginPath(); ctx.ellipse(x, stripY - cellR * 0.45, cellR * 0.48, cellR * 0.22, 0, 0, Math.PI * 2); ctx.fill();
            ctx.translate(x, stripY); ctx.rotate(arrow.dir * Math.PI / 4);
            ctx.fillStyle = '#ffffff'; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3;
            ctx.beginPath(); ctx.moveTo(0, -cellSize * 0.23); ctx.lineTo(-cellSize * 0.15, cellSize * 0.14); ctx.lineTo(cellSize * 0.15, cellSize * 0.14); ctx.closePath(); ctx.fill();
            ctx.restore();
        });

        const padCenterX = landscape ? w * 0.23 : w * 0.5;
        const padCenterY = landscape ? h * 0.76 : h * 0.76;
        const padRadius = Math.max(32, Math.min(82, Math.min(w, h) * 0.13));
        ctx.strokeStyle = 'rgba(203,213,225,0.25)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(padCenterX, padCenterY, padRadius, 0, Math.PI * 2); ctx.stroke();
        for (let dir = 0; dir < 8; dir++) {
            const angle = -Math.PI / 2 + dir * Math.PI / 4;
            const x = padCenterX + Math.cos(angle) * padRadius * 0.72;
            const y = padCenterY + Math.sin(angle) * padRadius * 0.72;
            const active = this._pressedDirection === dir;
            ctx.fillStyle = active ? 'rgba(56,189,248,0.4)' : 'rgba(148,163,184,0.18)';
            ctx.beginPath(); ctx.arc(x, y, padRadius * 0.23, 0, Math.PI * 2); ctx.fill();
            ctx.save(); ctx.translate(x, y); ctx.rotate(angle + Math.PI / 2);
            ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.moveTo(0, -padRadius * 0.13); ctx.lineTo(-padRadius * 0.1, padRadius * 0.1); ctx.lineTo(padRadius * 0.1, padRadius * 0.1); ctx.closePath(); ctx.fill();
            ctx.restore();
        }
        const commitX = landscape ? w * 0.78 : w * 0.79;
        ctx.fillStyle = this._inputComplete ? 'rgba(74,222,128,0.3)' : 'rgba(148,163,184,0.18)';
        ctx.strokeStyle = this._inputComplete ? '#4ade80' : 'rgba(203,213,225,0.3)';
        ctx.lineWidth = this._inputComplete ? 2.5 : 1.5;
        ctx.beginPath(); ctx.arc(commitX, padCenterY, Math.max(26, padRadius * 0.72), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#f8fafc'; ctx.font = '700 12px system-ui';
        ctx.fillText('ENTER', commitX, padCenterY);
        if (this._feedbackText && performance.now() < this._feedbackUntil) {
            ctx.fillStyle = this._feedbackColor || '#f8fafc';
            ctx.font = '800 19px system-ui';
            ctx.fillText(this._feedbackText, w / 2, landscape ? h * 0.58 : h * 0.62);
        }
        ctx.restore();
    },

    // ===================== Vòng đời phiên =====================

    /** Mở phiên — từ workflowGameplayEngine.startMode('arrow') (game armed + media đổi, hoặc armed lúc đã có media).
     * Đóng Game Panel (đúng hành động nút X), media về đầu, hiện stage Arrow, khoá + ẩn thanh phát nhạc đáy màn (chỗ cho
     * bàn phím), vẽ vùng đích theo config, rồi THẲNG vào đếm ngược (cùng khuôn workflowGameplay.start()). */
    start() {
        const gameplayDifficulty = appState.get('gameplayDifficulty');
        this._resetSession(gameplayDifficulty);
        appState.set('gameplayMode', GAMEPLAY_ARROW_MODE_ID, { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow.start", page: "gameplayMode", content: "${GAMEPLAY_ARROW_MODE_ID}"`);
        appState.set('gameplayPhase', 'ready', { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow.start", page: "gameplayPhase", content: "ready"`);

        workflowPlaceholderPanels.close(gamePanel); // event/workflow/placeholder-panels.js — idempotent
        workflowGameplayEngine.rewindActiveMedia(); // event/workflow/gameplay-engine.js

        setGameplayLayerMode(gameplayLayer, GAMEPLAY_ARROW_MODE_ID); // core-ui (engine-ui.js)
        showGameplayLayer(gameplayLayer); // core-ui (engine-ui.js)
        gameplayRawInputSurface.classList.remove('hidden');
        gameplayRawInputSurface.focus({ preventScroll: true });
        this._paintIdleStage();
        workflowGameplayRuntime.activate(GAMEPLAY_ARROW_MODE_ID, this);

        this.startCountdown();
    },

    startCountdown() {
        appState.set('gameplayPhase', 'countdown', { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow.startCountdown", page: "gameplayPhase", content: "countdown"`);
        workflowGameplayEngine.startCountdown(() => this._beginPlaying());
    },

    /** Hết đếm ngược -> mở vòng đầu + phát media thật. */
    _beginPlaying() {
        appState.set('gameplayPhase', 'playing', { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow._beginPlaying", page: "gameplayPhase", content: "playing"`);
        this._beginRound(performance.now());
        workflowGameplayEngine.playActiveMedia(); // event/workflow/gameplay-engine.js
    },

    /** Nút "Chơi lại" ở modal kết quả — media về đầu, phiên mới từ level đầu, thẳng vào đếm ngược. */
    replay() {
        const gameplayDifficulty = appState.get('gameplayDifficulty');
        workflowGameplayEngine.rewindActiveMedia(); // event/workflow/gameplay-engine.js — vừa hết bài: qua cổng seek (iOS lọt đuôi tiếng cũ)
        this._resetSession(gameplayDifficulty);
        appState.set('gameplayPhase', 'ready', { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow.replay", page: "gameplayPhase", content: "ready"`);
        this._paintIdleStage();
        this.startCountdown();
    },

    /** Thoát hẳn — nút X overlay / "Về Playlist" ở modal / disarm trên Game Panel (qua workflowGameplayEngine.
     * exitActiveMode()). Dừng mọi task phiên, media về đầu, ẩn layer, mở lại + hiện thanh phát nhạc, về Playlist. */
    exitToPlaylist() {
        appState.set('gameplayPhase', 'idle', { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow.exitToPlaylist", page: "gameplayPhase", content: "idle"`);
        taskManager.kill(GAMEPLAY_COUNTDOWN_TASK);
        taskManager.kill(GAMEPLAY_SCORE_COUNTUP_TASK);
        this._round = null;

        workflowGameplayEngine.rewindActiveMedia(); // event/workflow/gameplay-engine.js
        hideGameplayCountdown(gameplayCountdownScreen); // core-ui
        hideGameplayLayer(gameplayLayer); // core-ui
        workflowGameplayRuntime.deactivate();
        this._paintIdleStage();

        eventBus.send({ router: 'playerControls', type: 'playerControls.backToPlaylist.click', payload: {} });
    },

    /** Hết bài/video lúc đang ở Game (router player-controls -> workflowGameplayEngine.onActiveModeMediaEnded()).
     * Vòng đang dở (chưa chấm) bỏ qua, không tính. Đọc thời lượng/loại media TRƯỚC khi lưu điểm (Next đổi currentKey). */
    async onMediaEnded() {
        workflowListenStats.stopClock(); // event/workflow/listen-stats.js — parity với Circle / handleMediaEnded()
        const cfg = GAMEPLAY_ARROW_CONFIG;
        const {
            gameplayTotalScore, gameplayCircleCount, gameplayHitCounts, gameplayDifficulty,
            isVideoPlayerMode, playlistCache, currentKey,
        } = appState.get([
            'gameplayTotalScore', 'gameplayCircleCount', 'gameplayHitCounts', 'gameplayDifficulty',
            'isVideoPlayerMode', 'playlistCache', 'currentKey',
        ]);
        this._round = null; // tick()/bàn phím dừng ngay, kể cả lúc chờ lưu điểm
        this._paintIdleStage();

        const durationLabel = formatTime(getActiveMediaElement(isVideoPlayerMode).duration); // core (core/playlist/state.js)
        const endedCached = playlistCache.get(currentKey);
        const playingMediaType = isVideoPlayerMode ? 'video' : 'song'; // chọn giá trị, cùng nguồn getActiveMediaElement()

        const finalScore = computeFinalAverageScore(gameplayTotalScore, gameplayCircleCount); // core (engine.js)
        const { title, playCount } = await workflowGameplayEngine.persistScore(GAMEPLAY_ARROW_MODE_ID, gameplayDifficulty, finalScore, playingMediaType);
        const extras = computeArrowEndExtras(gameplayCircleCount, playCount, cfg); // core (arrow.js)
        const starRating = computeStarRating(gameplayTotalScore, extras.maxScore, cfg); // core (engine.js)

        appState.set('gameplayPhase', 'ended', { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow.onMediaEnded", page: "gameplayPhase", content: "ended"`);

        workflowGameplayEngine.showEndModal({
            finalScore, totalScore: gameplayTotalScore, maxScore: extras.maxScore, starMax: cfg.starMax, starRating,
            hitCounts: gameplayHitCounts,
            ...workflowGameplayEngine.resolveEndModalLabels(gameplayDifficulty, playCount, extras.isPluralPlayCount, endedCached && endedCached.mediaType),
            title: escapeHtml(title), // core (modal-choice-ui.js) — tên file/tag là dữ liệu người dùng
            durationLabel,
            onReplay: () => this.replay(),
            onNext: () => workflowPlayerControls.goToNextTrack(true), // event/workflow/player-controls.js — sang media kế; 'gameplay.mediaChanged' tự mở lại phiên (game vẫn armed)
            onEnd: () => this.exitToPlaylist(),
        });
    },

    // ===================== Mỗi frame =====================

    /** Hot path (event/workflow/audio-analysis.js -> workflowGameplayEngine.tickActiveMode()) — CHỈ guard + core.
     * Media đang dừng -> nút tròn đứng yên (mốc frame trước giữ nguyên; frame chạy lại đầu tiên bị kẹp maxFrameDeltaMs). */
    tick(now) {
        const { gameplayPhase, isVideoPlayerMode } = appState.get(['gameplayPhase', 'isVideoPlayerMode']);
        const round = this._round;
        if (gameplayPhase !== 'playing' || !round) return;
        if (getActiveMediaElement(isVideoPlayerMode).paused) return; // core/player-controls.js

        const step = advanceArrowCursor(round.elapsedMs, round.lastTickAt, now, round.periodMs, GAMEPLAY_ARROW_CONFIG.maxFrameDeltaMs); // core
        round.elapsedMs = step.elapsedMs;
        round.lastTickAt = now;
        round.progressPercent = step.progressPercent;
        this._frameProgress = step.progressPercent;

        if (step.hasWrapped) this._finishRound(now); // bước tuỳ chọn — chạm 100%
    },

    // ===================== Bàn phím =====================

    /** 'gameplay.arrow.direction.press' — 1 lần bấm hướng (0..7). Vòng đã chấm (đã commit) -> bỏ qua tới vòng sau. */
    handleDirection(dir) {
        const { gameplayPhase, isVideoPlayerMode } = appState.get(['gameplayPhase', 'isVideoPlayerMode']);
        const round = this._round;
        if (gameplayPhase !== 'playing' || !round || round.isResolved) return;
        if (getActiveMediaElement(isVideoPlayerMode).paused) return;

        const result = applyArrowInput(round.arrows, round.inputIndex, dir); // core
        round.inputIndex = result.inputIndex;
        GAMEPLAY_ARROW_INPUT_FEEDBACK_BY_OUTCOME[result.outcome]();
    },

    /** 'gameplay.arrow.commit.press' — Enter: chấm theo vị trí nút tròn hiện tại (frame gần nhất). Mỗi vòng 1 lần. */
    handleCommit() {
        const { gameplayPhase, isVideoPlayerMode } = appState.get(['gameplayPhase', 'isVideoPlayerMode']);
        const round = this._round;
        if (gameplayPhase !== 'playing' || !round || round.isResolved) return;
        if (getActiveMediaElement(isVideoPlayerMode).paused) return;

        const tier = classifyArrowCommitTier(round.progressPercent, round.inputIndex, round.arrows.length, GAMEPLAY_ARROW_CONFIG); // core
        this._resolveRound(tier);
    },

    // ===================== Nội bộ =====================

    /** Phiên mới: level đầu của độ khó, lap 0, xoá vòng, reset điểm/combo chung (engine). Độ khó lạ -> hard. */
    _resetSession(difficulty) {
        this._diffCfg = GAMEPLAY_ARROW_CONFIG.difficulty[difficulty] || GAMEPLAY_ARROW_CONFIG.difficulty.hard;
        this._level = this._diffCfg.minLevel;
        this._lap = 0;
        this._round = null;
        workflowGameplayEngine.resetScoreCounters();
    },

    /** Mở 1 vòng: dải mũi tên theo level (random do Workflow chuẩn bị), thời lượng theo BPM + lap, vẽ lại stage. */
    _beginRound(now) {
        const cfg = GAMEPLAY_ARROW_CONFIG;
        const randomValues = Array.from({ length: cfg.randomPoolSize }, () => Math.random()); // chuẩn bị input ngẫu nhiên (Core không tự random)
        const arrows = buildArrowRoundArrows(this._level, this._diffCfg, cfg, randomValues); // core
        const timing = computeArrowRoundTiming(audioAnalysis.bpmText(), this._lap, this._diffCfg, cfg); // core + service/audio-analysis.js
        this._round = { arrows, inputIndex: 0, periodMs: timing.periodMs, elapsedMs: 0, lastTickAt: now, progressPercent: 0, isResolved: false };

        this._frameProgress = 0;
        this._speedMultiplier = timing.speedMultiplier;
    },

    /** Nút tròn chạm 100%: vòng chưa commit -> miss; lên level rồi mở vòng mới. */
    _finishRound(now) {
        if (!this._round.isResolved) this._resolveRound({ name: 'miss', score: GAMEPLAY_ARROW_CONFIG.missScore }); // bước tuỳ chọn
        const next = computeNextArrowLevel(this._level, this._lap, this._diffCfg); // core
        this._level = next.level;
        this._lap = next.lap;
        this._beginRound(now);
    },

    /** Chấm 1 vòng (commit hoặc hết giờ) — điểm + combo + breakdown (core chung engine.js), khoá vòng, hiện kết quả. */
    _resolveRound(tier) {
        const cfg = GAMEPLAY_ARROW_CONFIG;
        const { gameplayComboByTier, gameplayTotalScore, gameplayCircleCount, gameplayHitCounts } = appState.get([
            'gameplayComboByTier', 'gameplayTotalScore', 'gameplayCircleCount', 'gameplayHitCounts',
        ]);
        const { pointsGained, newComboByTier } = computeComboScoreGain(tier.name, tier.score, gameplayComboByTier, cfg); // core (engine.js)
        const totals = computeScoreTotalsAfterResolve(gameplayTotalScore, gameplayCircleCount, gameplayHitCounts, tier.name, pointsGained); // core (engine.js)
        this._round.isResolved = true;

        appState.set('gameplayComboByTier', newComboByTier, { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow._resolveRound", page: "gameplayComboByTier", content: "${JSON.stringify(newComboByTier)}"`);
        appState.set('gameplayTotalScore', totals.totalScore, { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow._resolveRound", page: "gameplayTotalScore", content: "${totals.totalScore}"`);
        appState.set('gameplayCircleCount', totals.resolvedCount, { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow._resolveRound", page: "gameplayCircleCount", content: "${totals.resolvedCount}"`);
        appState.set('gameplayHitCounts', totals.hitCounts, { skipCheck: true });
        console.log(`writer: "workflowGameplayArrow._resolveRound", page: "gameplayHitCounts", content: "${tier.name}+1"`);

        this._feedbackText = `${t(GAMEPLAY_TIER_LABEL_KEY_BY_NAME[tier.name])}${newComboByTier[tier.name] > 1 ? ` x${newComboByTier[tier.name]}` : ''}`;
        this._feedbackColor = tier.name === 'miss' ? '#fb7185' : '#4ade80';
        this._feedbackUntil = performance.now() + 650;
    },

    /** Bấm đúng — tô lại tiến độ dải; `isComplete` -> nút Enter sáng chờ commit. */
    _paintInputProgress(isComplete) {
        this._inputComplete = isComplete;
    },

    /** Bấm sai — mọi ô về chưa nhập, dải rung. */
    _paintWrongInput() {
        this._inputComplete = false;
        this._feedbackText = t('gameplayArrow.input.wrong');
        this._feedbackColor = '#fb7185';
        this._feedbackUntil = performance.now() + 500;
    },

    /** Stage rỗng (trước đếm ngược / sau khi thoát / hết bài): không dải, nút tròn ở 0%, Enter tắt, HUD level đầu. */
    _paintIdleStage() {
        this._frameProgress = 0;
        this._inputComplete = false;
        this._speedMultiplier = 1;
        this._feedbackText = '';
        this._feedbackUntil = 0;
        this._pressedDirection = null;
        this._pressedKeyCode = null;
    },
};
