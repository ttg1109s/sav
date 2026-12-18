/**
 * event/workflow/app-boot.js — chuỗi bước khởi động app (`app.boot` sau DOMContentLoaded). Thứ tự các bước có ràng buộc,
 * ghi ngay tại từng bước. Seed config chạy sớm hơn, lúc nạp core/config.js. Chạy sau khi MỌI script đã nạp nên gọi thẳng
 * mọi Workflow (không cần kiểm `typeof`).
 */
// Tiến trình nạp Playlist lúc boot — chỉ Song có lớp loading "x/y bài".
const BOOT_PLAYLIST_PROGRESS_BY_SOURCE = {
    song: () => workflowAppBoot._createSongLoadingProgress(),
    video: () => undefined,
    photo: () => undefined,
};

const workflowAppBoot = {
    async boot() {
        if (window.__appBootInProgress) {
            console.warn('[app-boot] Bỏ qua yêu cầu boot chồng khi chuỗi khởi động trước vẫn đang chạy.');
            return false;
        }
        window.__appBootInProgress = true;
        window.__appBootCompleted = false;
        window.__appBootStage = 'boot-entered';
        try {
        // App luôn mở ở Playlist: đưa sân khấu Visualizer ra khỏi cây render ngay từ đầu.
        window.__appBootStage = 'boot-initialize-ui';
        workflowPlayerControls.offstageVisualStageOnBoot();
        window.__appBootStage = 'boot-config';
        await workflowConfig.loadOnBoot(); // event/workflow/config.js
        // Nền App Panel + nền màu Visualizer theo config vừa nạp (media nền đã resolve/fallback trong loadOnBoot()).
        workflowTheme.repaintAppBackground(); // event/workflow/theme.js
        workflowTheme.syncPlayerControlStyle(); // kiểu nền + độ đục Bottom Player
        workflowVisualBg.paintSolidBg(); // event/workflow/visual-bg-common.js
        workflowAutoSwitchVisual.syncLockedControls(); // event/workflow/auto-switch-visual.js — khoá đổi hiệu ứng tay theo Auto-Switch đã lưu
        workflowHud.syncSpeedUI(appConfigViz.getAll().playbackSpeed); // event/workflow/hud.js — badge tốc độ trên nút Speed
        // Kích hoạt style đã lưu (nhãn icon, vizConfig, scene WebGL nếu cần).
        window.__appBootStage = 'boot-visualizer-style';
        workflowVisualizerRender.activateCurrentStyle(); // event/workflow/visualizer-render.js
        workflowSubtitleDisplay.initFromConfig(); // event/workflow/subtitle-display.js — cờ bật/tắt, style khung, karaoke
        // Áp UI theme càng sớm càng tốt, trước khi Generic Drawer nào kịp mở; domain độc lập, không await.
        workflowUiTheme.loadPersistedUiThemeOnBoot(); // event/workflow/ui-theme.js
        // Tô nút nav tab Media ngay khung hình đầu (sau dòng nạp theme ở trên).
        workflowAppPanelNav.paintActiveTab('media'); // event/workflow/app-panel-nav.js
        // Nạp danh sách Motion theo schema hiện tại trước khi các nơi tiêu thụ mở picker.
        window.__appBootStage = 'boot-motion-presets';
        await workflowMotionPresets.loadPresetsOnBoot(); // event/workflow/motion-presets.js
        // Player display (Resolution + Motion lúc phát Video/Photo) — domain độc lập.
        window.__appBootStage = 'boot-player-display';
        await workflowPlayerDisplaySettings.loadPersistedPlayerDisplayOnBoot(); // event/workflow/player-display-settings.js
        // Pagination — nạp trước khi danh sách phân trang nào kịp dựng (mọi danh sách dựng sau boot).
        window.__appBootStage = 'boot-pagination';
        await workflowPagination.loadPersistedPaginationOnBoot(); // event/workflow/pagination.js
        window.__appBootStage = 'boot-recorder-config';
        await workflowRecorder.loadPersistedConfigOnBoot(); // event/workflow/recorder.js — meta.recorderConfig
        // Performance HUD: khôi phục cấu hình + bật lại nếu lần trước đang bật. Không await — độc lập.
        workflowPerfHud.loadPersistedConfigOnBoot(); // event/workflow/perf-hud.js
        // Nạp cấu hình nền và loại nguồn Folder đã bật Password trước khi bất kỳ luồng nền nào có thể dùng media đó.
        await workflowVisualBg.loadPersistedSettingsOnBoot(); // event/workflow/visual-bg-common.js

        // Dọn thư mục zip tạm OPFS còn sót từ phiên trước (đóng app giữa lúc nén / lúc modal tải còn mở). Không chặn boot.
        workflowStreamingZip.sweepTemp(); // event/workflow/streaming-zip.js
        // Nhận diện thiết bị (lưu deviceInfo + 1 dòng log) và xin lưu trữ bền — ngầm, không chặn boot.
        workflowDeviceInfo.detectOnBoot(); // event/workflow/device-info.js
        workflowFileManagerStorage.requestPersistOnBoot(); // event/workflow/file-manager-storage.js
        // Nạp Scope theo schema hiện tại; cài đặt mới mặc định không chọn folder.
        appState.set('activePlayListFolder', (await getMeta('activePlayListFolder')) || { song: null, video: null, photo: null });
        console.log(`writer: "workflowAppBoot.boot", page: "activePlayListFolder", content: "nạp từ meta"`);
        window.__appBootStage = 'boot-media-stats';
        await workflowListenStats.loadAll(); // event/workflow/listen-stats.js — thống kê nằm trong meta từng media

        // Khôi phục Nguồn/Sắp xếp/Kiểu xem TRƯỚC khi nạp playlistCache — phải biết `activeMediaSource` trước.
        window.__appBootStage = 'boot-playlist-config';
        await workflowPlaylist.loadPersistedPlaylistConfigOnBoot(); // event/workflow/playlist.js
        // Khôi phục `playlistFilterConfig` TRƯỚC khối Scope ngay dưới (applyAllSongsScope()/applyFolderScope() lọc theo nó).
        window.__appBootStage = 'boot-playlist-filter';
        await workflowPlaylist.loadPersistedFilterConfigOnBoot();

        // Khôi phục Shuffle/Repeat (Bottom Player) + Stats panel — độc lập với dòng trên.
        window.__appBootStage = 'boot-player-controls';
        await workflowPlayerControls.loadPersistedPlayerConfigOnBoot(); // event/workflow/player-controls.js

        // Nạp/seed meta.eqPresets — await để appState.eqPresets sẵn sàng trước khi người dùng kịp bấm phát (audio graph
        // chỉ dựng ở lần phát đầu tiên).
        window.__appBootStage = 'boot-eq-presets';
        await workflowEqPresets.loadPresetsOnBoot(); // event/workflow/eq-presets.js

        // Khai báo Audio Session 'playback' TRƯỚC lần phát đầu tiên (iOS chọn loại session lúc bắt đầu phát).
        workflowAppVisibility.registerAudioSessionOnBoot(); // event/workflow/app-visibility.js

        // Nạp playlistCache theo Nguồn + Scope vừa khôi phục (event/workflow/playlist-scope.js tự lo phạm vi + Filter + render +
        // badge cho cả 3 Nguồn; không có Scope vẫn chạy để lọc Exclude đúng ngay từ boot).
        const activeMediaSource = appState.get('activeMediaSource');
        window.__appBootStage = 'boot-clear-recovery';
        await this._resumeInterruptedClearAll(activeMediaSource);
        window.__appBootStage = 'boot-playlist-scope';
        await this._loadBootPlaylist(activeMediaSource);
        // Cuộn tới bài vừa sửa phụ đề (quay lại từ subtitle-editor.html) — sau khi đã nạp cache.
        window.__appBootStage = 'boot-playlist-finalize';
        workflowPlaylistRender.scrollToSongIfPending(); // event/workflow/playlist-render.js

        // Chốt ẩn lớp loading Playlist — no-op nếu chưa từng hiện (Nguồn không phải Song) hoặc đã ẩn.
        workflowPlaylistRender.hidePlaylistLoading(); // event/workflow/playlist-render.js

        // Ẩn preloader full-screen khi Playlist đã thật sự dựng xong — sau mọi bước Scope/Filter/render.
        window.__appBootStage = 'boot-hide-preloader';
        hideAppPreloader(document.documentElement); // core/loading-shield-util.js
        window.__appBootStage = 'boot-complete';
        window.__appBootCompleted = true;
        window.__appBootInProgress = false;
        return true;
        } catch (error) {
            const failedStage = window.__appBootStage || 'unknown';
            try { error.__appBootLogged = true; } catch (markError) {}
            const errorDetail = error && error.stack ? error.stack : String(error);
            console.error(`[app-boot] Boot thất bại tại stage "${failedStage}".\n${errorDetail}`);
            window.__appBootInProgress = false;
            throw error;
        }
    },

    /** Phòng "Clear All bị gián đoạn" (đóng tab/crash giữa lúc xoá): chạy lại trước khi đọc playlist — chỉ Nguồn Song (cờ
     * `clearingInProgress`); clearAllStoredData() idempotent. @param {string} mediaSource */
    async _resumeInterruptedClearAll(mediaSource) {
        if (mediaSource !== 'song') return; // guard
        if (!(await getMeta('clearingInProgress'))) return; // guard — service/db.js
        const shieldResult = await withLoadingShield(t('common.playlist.cleaningUpPrevious'), async () => { // core/loading-shield-util.js
            await workflowFileManagerStorage.clearAllStoredData(); // event/workflow/file-manager-storage.js
        });
        if (shieldResult === LOADING_SHIELD_BUSY) return { status: 'busy' }; // giữ clearingInProgress để boot sau tiếp tục recovery
    },

    /** Đọc Scope SAU bước Clear All dở dang (bước đó có thể xoá Scope đang nhớ). @param {string} mediaSource */
    async _loadBootPlaylist(mediaSource) {
        const folderId = appState.get('activePlayListFolder')[mediaSource];
        const access = folderId
            ? await workflowPassword.requestAccess({ type: 'folder', id: folderId })
            : null;
        if (folderId && !access.authorized) {
            // Keep the remembered Folder ID in IndexedDB; show the unscoped library for this boot.
            await workflowPlaylistScope.applyAllSongsScope(mediaSource, BOOT_PLAYLIST_PROGRESS_BY_SOURCE[mediaSource]());
            return;
        }
        try {
            const applied = await workflowPlaylistScope.applyRememberedScope(
                folderId,
                mediaSource,
                BOOT_PLAYLIST_PROGRESS_BY_SOURCE[mediaSource](),
                { authorization: access && access.authorization }
            ); // event/workflow/playlist-scope.js
            if (applied && applied.status === 'locked') {
                await workflowPlaylistScope.applyAllSongsScope(mediaSource, BOOT_PLAYLIST_PROGRESS_BY_SOURCE[mediaSource]());
            }
        } finally {
            if (access) workflowPassword.releaseAuthorization(access);
        }
    },

    /** Tiến trình "x/y bài" lúc boot: lớp loading Playlist hiện ở lần báo đầu tiên (thư viện/folder rỗng thì không bao giờ hiện),
     * tự fade out khi list dựng xong. @returns {(done: number, total: number) => void} */
    _createSongLoadingProgress() {
        let shown = false;
        return (done, total) => {
            if (!shown) { workflowPlaylistRender.showPlaylistLoading(0, total); shown = true; } // event/workflow/playlist-render.js
            updatePlaylistLoading(done, total); // core/playlist/render.js
        };
    },
};
