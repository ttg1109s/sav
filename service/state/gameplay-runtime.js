/**
 * service/state/gameplay-runtime.js — Package STATE domain "gameplay-runtime": trạng thái phiên
 * chơi Game Mode trên màn Visualizer (mode 1 "Circle"). Xem cơ chế package ở service/state.js.
 * PHẢI nạp SAU service/state.js, TRƯỚC service/state/record/index.js (registry('player','all')
 * cần package này đã định nghĩa xong).
 *
 * Đặt TÊN FIELD có tiền tố `gameplay` để tránh trùng flat key với các package khác đã có (field
 * KHÔNG namespace theo tên package — appState.get('...') đọc thẳng flat key).
 *
 * `gameplayWaves`: mảng { id, spawnedAt, startRadius, shrinkDurationMs, x, y, colorMain, colorLight }.
 * `x`/`y` là PX THẬT trong hệ toạ độ canvas gameplay (không phải %, canvas vẽ trực tiếp bằng px) —
 * xác định lúc spawn qua lưới pitch→ô (core/gameplay/circle-mode.js), CỐ ĐỊNH suốt vòng đời wave.
 * `colorMain`/`colorLight` cũng chốt 1 lần lúc spawn theo effect đang chạy (core/custom-effect.js),
 * đóng băng suốt vòng đời wave — không đổi màu giữa chừng dù effect nền có đổi. KHÔNG lưu radius/
 * opacity hiện tại (suy ra mỗi frame từ spawnedAt/now/shrinkDurationMs qua circle-mode.js::
 * computeWaveRadius()/computeWaveOpacity(), tránh 2 nguồn sự thật).
 */
        /**
         * `gameplayPhase` (enum string) — 5 giá trị hợp lệ:
         *   'idle'      — chưa vào Game Mode, #gameplay-layer ẩn hẳn.
         *   'ready'     — layer đã mở, hiện modal Start (kèm chọn độ khó), CHƯA spawn wave nào.
         *   'countdown' — đang đếm ngược (gameplayCountdownValue N->0), CHƯA spawn wave, CHƯA phát nhạc.
         *   'playing'   — nhạc đang phát, wave đang spawn/tick/nhận tap thật.
         *   'ended'     — hết bài, hiện modal kết quả (Replay/Next/End).
         *
         * `gameplayPositionRefreshPending` — true khi 1 trigger audio (section/energy/phrase, xem
         * circle-mode.js) vừa nổ ra: chặn spawn wave MỚI, chờ `gameplayWaves` rỗng rồi mới xáo lại
         * bảng gán pitch→ô (`gameplayPitchCellMap`) và tắt cờ này — KHÔNG ép các wave đang sống đổi
         * vị trí giữa chừng.
         */
        /**
         * `gameplayArmedGameId` (nullable-string) — MỚI (02/09/2026, Game Panel app-store list,
         * [SỬA cùng ngày] Giang yêu cầu "game mode không lưu, trạng thái tạm thời RAM"). ĐÚNG game
         * đang armed (nút Play trên card Game Panel đã đổi Exit) — null = không game nào armed.
         * SESSION-ONLY (mất khi reload trang, KHÔNG PERSISTENT — KHÁC mọi field khác cùng file này
         * chỉ ở điểm KHÔNG có bản sao nào trong AppConfig/vizConfig, đây LÀ field duy nhất của cụm
         * "Game Mode" từng cân nhắc lưu persistent (core/config.js, bản cũ boolean
         * `gameplayModeEnabled`) rồi bỏ hẳn ý định đó). Ghi/đọc qua
         * setGameplayArmedGameId()/appState.get() như mọi field khác — KHÔNG có cơ chế đặc biệt
         * nào, chỉ đơn giản là schema này KHÔNG có mặt trong core/config.js.
         */
        AppState.definePackage('gameplay-runtime', {
            schema: {
                gameplayPhase: 'string',
                gameplayMode: 'nullable-string',
                gameplayArmedGameId: 'nullable-string',
                gameplayDifficulty: 'string',
                gameplayWaves: 'array',
                gameplayComboByTier: 'any',
                gameplayTotalScore: 'number',
                gameplayCircleCount: 'number',
                gameplayHitCounts: 'any',
                gameplayCountdownValue: 'number',
                gameplayPitchCellMap: 'array',
                gameplayRefreshPending: 'boolean',
            },
            buildDefaults() {
                return {
                    gameplayPhase: 'idle', gameplayMode: null, gameplayArmedGameId: null,
                    gameplayDifficulty: 'hard', gameplayWaves: [],
                    gameplayComboByTier: { perfect: 0, excellent: 0 },
                    gameplayTotalScore: 0, gameplayCircleCount: 0,
                    gameplayHitCounts: { perfect: 0, excellent: 0, good: 0, bad: 0, miss: 0 },
                    gameplayCountdownValue: GAMEPLAY_COUNTDOWN_SECONDS,
                    gameplayPitchCellMap: [], gameplayRefreshPending: false,
                };
            },
        });

        const GAMEPLAY_COUNTDOWN_SECONDS = 5;

        const GAMEPLAY_CIRCLE_CONFIG = Object.freeze({
            centerRadius: 42, waveStartRadius: 84, gapOuter: 20, gapInner: 5, beatsPerWave: 3,
            fallbackShrinkDurationMs: 1500, minShrinkDurationMs: 500, maxShrinkDurationMs: 5000,
            spawnProbabilityMin: 0.35, spawnProbabilityMax: 1,
            spawnZone: Object.freeze({ xMinPercent: 15, xMaxPercent: 85, yMinPercent: 25, yMaxPercent: 82 }),
            gridCellSizePx: 55, cellJitterMarginPx: 1, tapHitTolerancePx: 70,
            tiers: Object.freeze([
                Object.freeze({ name: 'perfect', maxRatio: 0.15, score: 5 }),
                Object.freeze({ name: 'excellent', maxRatio: 0.40, score: 3 }),
                Object.freeze({ name: 'good', maxRatio: 0.70, score: 1 }),
                Object.freeze({ name: 'bad', maxRatio: 1, score: 0 }),
            ]),
            missScore: -2, comboTierNames: Object.freeze(['perfect', 'excellent']),
            comboMultiplierConfig: Object.freeze({
                perfect: Object.freeze({ stepSize: 5, stepValue: 0.15 }),
                excellent: Object.freeze({ stepSize: 8, stepValue: 0.1 }),
            }),
            comboPopupScalePerStreak: 0.08, comboPopupScaleMax: 1.8,
            opacityBase: 0.5, opacityAtInnerEdge: 0.9,
            starMax: 5, starRoundingThreshold: 0.8, refreshBeatsForPhrase: 16,
            difficulty: Object.freeze({
                easy: Object.freeze({ maxConcurrentWaves: 1, spawnEligibleEveryNBeats: 1, shrinkDurationMultiplier: 1.3, energyWindowBeats: 4, sectionWindowBeats: 12, fluxThreshold: 0.5 }),
                medium: Object.freeze({ minConcurrentWaves: 3, maxConcurrentWaves: 5, spawnEligibleEveryNBeats: 1, shrinkDurationMultiplier: 1.2, energyWindowBeats: 3, sectionWindowBeats: 9, fluxThreshold: 0.8 }),
                hard: Object.freeze({ maxConcurrentWaves: Infinity, spawnEligibleEveryNBeats: 1, shrinkDurationMultiplier: 1, energyWindowBeats: 2, sectionWindowBeats: 6, fluxThreshold: 0.3, chainReproductionEnabled: true, chainMaxLevel: 8 }),
            }),
        });
