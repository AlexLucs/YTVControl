// ==UserScript==
// @name         YouTube Volume Control on Scroll
// @namespace    https://github.com/AlexLucs/Userscripts
// @version      2.1.2
// @description  Control YouTube volume using the mouse wheel over the video player.
// @author       AlexLucs
// @homepageURL  https://github.com/AlexLucs/YTVControl
// @supportURL   https://github.com/AlexLucs/YTVControl/issues
// @updateURL    https://raw.githubusercontent.com/AlexLucs/YTVControl/main/youtube-volume.user.js
// @downloadURL  https://raw.githubusercontent.com/AlexLucs/YTVControl/main/youtube-volume.user.js
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-end
// @noframes
// @license      MIT
// ==/UserScript==
(function () {
	'use strict';

	const INSTALL_MARKER = 'data-vm-youtube-volume-control-installed';
	if (window.top !== window.self || document.documentElement.hasAttribute(INSTALL_MARKER)) return;
	document.documentElement.setAttribute(INSTALL_MARKER, '1');

	const SCRIPT_VERSION = GM_info.script.version;
	const SETTING_SPECS = Object.freeze({
		volumeStep: Object.freeze({ defaultValue: 5, min: 1, max: 50, step: 1, unit: '%' }),
		enableDefaultVolume: Object.freeze({ defaultValue: false, type: 'boolean' }),
		defaultVolume: Object.freeze({ defaultValue: 20, min: 0, max: 100, step: 1, unit: '%' }),
		overlayDuration: Object.freeze({ defaultValue: 1000, min: 250, max: 3000, step: 250, unit: ' ms' }),
		overlayFontSize: Object.freeze({ defaultValue: 36, min: 14, max: 96, step: 1, unit: ' px' }),
		showHoverVolume: Object.freeze({ defaultValue: true, type: 'boolean' }),
		showSettingsButton: Object.freeze({ defaultValue: true, type: 'boolean' }),
		hoverControlsSize: Object.freeze({ defaultValue: 18, min: 12, max: 40, step: 1, unit: ' px' }),
		hoverControlsPosition: Object.freeze({
			defaultValue: 'right', type: 'choice',
			options: Object.freeze({ right: 'Superior direito', left: 'Superior esquerdo' })
		})
	});
	const DEFAULT_SETTINGS = Object.freeze(Object.fromEntries(
		Object.entries(SETTING_SPECS).map(([key, spec]) => [key, spec.defaultValue])
	));
	const STORAGE_KEY = 'youtubeVolumeSettings';
	const LAST_VERSION_KEY = 'lastLoadedVersion';
	const LOG_PREFIX = '[YouTube Volume Control]';
	const Z_INDEX_OVERLAY = '999999';
	const Z_INDEX_SETTINGS = '2147483646';
	const Z_INDEX_INLINE_EDITOR = '2147483647';

	const OVERLAY_ATTRIBUTE = 'data-vm-youtube-volume-overlay';
	const OVERLAY_SELECTOR = `[${OVERLAY_ATTRIBUTE}]`;
	const OVERLAY_HIDDEN_TRANSFORM = 'translateY(-4px) scale(0.97)';
	const OVERLAY_VISIBLE_TRANSFORM = 'translateY(0) scale(1)';
	const OVERLAY_HIDE_TRANSITION_MS = 150;
	const SETTINGS_ID = 'vm-youtube-settings';
	const SETTINGS_EDITOR_ATTRIBUTE = 'data-vm-youtube-volume-editor';
	const SETTINGS_UI_SELECTOR = `#${SETTINGS_ID}, [${SETTINGS_EDITOR_ATTRIBUTE}]`;
	const SETTINGS_CLOSE_EVENT = 'vm-youtube-volume-close-settings';
	const SETTINGS_ISOLATED_POINTER_EVENTS = Object.freeze([
		'click', 'dblclick', 'auxclick', 'contextmenu', 'mousedown', 'mouseup',
		'pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel'
	]);
	const SETTINGS_SHORTCUT_LABEL = 'Alt+V';
	const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
	const SETTINGS_BUTTON_ATTRIBUTE = 'data-vm-youtube-volume-settings-button';
	const HOVER_CONTROLS_ATTRIBUTE = 'data-vm-youtube-volume-hover-controls';
	const HOVER_CONTROLS_IDLE_MS = 2000;
	const HOVER_CONTROLS_MIN_PLAYER_HEIGHT = 300;
	const HOVER_CONTROLS_INSET = 'clamp(5px, 1vw, 30px)';
	const SHORTS_CENTER_STYLES = Object.freeze({ left: '0', right: '0', margin: '0 auto', width: 'fit-content' });
	const SHORTS_OVERLAY_TOP = '16px';
	const SHORTS_HOVER_CONTROLS_TOP = 'max(4px, calc(40px - 1.1111em))';
	const SETTINGS_BUTTON_ICON_PATH = 'M4 7h9.4M18.6 7H20M4 17h1.4M10.6 17H20M13.4 7a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0M5.4 17a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0';

	const PLAYER_SELECTOR = '.html5-video-player';
	const PRIMARY_PLAYER_SELECTOR = '#movie_player';
	const SHORTS_PLAYER_SELECTOR = '#shorts-player';
	const INLINE_PREVIEW_SELECTOR = 'ytd-video-preview, #inline-preview-player, #inline-player';
	const VIDEO_ID_PATTERN = /^[\w-]{11}$/;
	const VIDEO_PATH_PATTERNS = Object.freeze([
		/^\/live\/([\w-]{11})\/?$/,
		/^\/shorts\/([\w-]{11})\/?$/,
		/^\/embed\/([\w-]{11})\/?$/
	]);
	const SHORTS_PATH_PREFIX = '/shorts/';
	const SHORTS_NAVIGATION_KEYS = Object.freeze(['arrowup', 'arrowdown']);
	const NAVIGATION_START_EVENTS = Object.freeze(['yt-navigate-start', 'state-navigatestart']);
	const NAVIGATION_FINISH_EVENTS = Object.freeze(['yt-navigate-finish', 'state-navigateend']);
	const VOLUME_CONTROL_SELECTOR = '.ytp-volume-panel, .ytp-mute-button, .ytp-volume-slider, .ytp-volume-control';
	const VOLUME_SHORTCUT_KEYS = Object.freeze(['arrowup', 'arrowdown', 'm']);
	const YOUTUBE_VOLUME_STORAGE_KEY = 'yt-player-volume';
	const YOUTUBE_VOLUME_STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
	const VOLUME_WRITE_RESULT = Object.freeze({ WRITTEN: 'written', ABSENT: 'absent', UNRECOGNIZED: 'unrecognized' });
	const PERSIST_DEBOUNCE_MS = 300;
	const VOLUME_CHANGE_EPSILON = 0.5;

	const WHEEL_NOTCH_MIN_PIXELS = 30;
	const WHEEL_PIXELS_PER_STEP = 60;
	const WHEEL_IDLE_RESET_MS = 200;

	const DEFAULT_VOLUME_MAX_ATTEMPTS = 30;
	const DEFAULT_VOLUME_RETRY_MS = 250;
	const DEFAULT_VOLUME_TOLERANCE = 1;

	const THUMB_CARD_SELECTOR = '.ytp-modern-videowall-still, .ytp-videowall-still';
	const THUMB_GRID_SELECTOR = '.ytp-fullscreen-grid, .ytp-fullscreen-grid-main-content, .ytp-fullscreen-grid-stills, .ytp-fullscreen-grid-stills-container, [class*="fullscreen-grid"]';
	const THUMB_RELEVANT_SELECTOR = `${THUMB_CARD_SELECTOR}, ${THUMB_GRID_SELECTOR}, .ytp-more-videos`;
	const MORE_VIDEOS_BUTTON_SELECTOR = '.ytp-fullscreen-grid-expand-button';
	const GRID_OPEN_CLASS = 'ytp-fullscreen-grid-active';
	const GRID_CLOSED_CLASS = 'ytp-fullscreen-grid-peeking';
	const DISMISS_CLASS_PATTERN = /(?:^|[-_ ])(?:close|dismiss|collapse|minimize)(?:$|[-_ ])/i;
	const THUMBS_OPEN_TIMEOUT_MS = 5000;
	const THUMBS_EXIT_CHECK_DELAY_MS = 160;
	const THUMBS_STATE = Object.freeze({ VOLUME: 'volume', OPENING: 'opening', ACTIVE: 'active' });

	let settings = loadSettings();
	const overlaysByPlayer = new WeakMap();
	const overlayPartsByElement = new WeakMap();
	const overlayTypographyByElement = new WeakMap();
	const overlayTimersByElement = new WeakMap();
	const warnedVolumeStorageTypes = new Set();
	let cachedCurrentPlayer = null;
	let lastDefaultVideoId = null;
	let defaultVolumeToken = 0;
	let defaultVolumeRetryTimer = null;
	let pendingVolumePreference = null;
	let persistVolumeTimer = null;
	let wheelAccumulatedPixels = 0;
	let wheelLastEventAt = 0;
	let fullscreenThumbsState = THUMBS_STATE.VOLUME;
	let fullscreenThumbsObserver = null;
	let fullscreenThumbsObservedPlayer = null;
	let fullscreenThumbsActivatedAt = 0;
	let fullscreenThumbsSyncTimer = null;
	let fullscreenThumbsSyncFrame = null;
	let fullscreenThumbsOpeningTimer = null;
	let activeInlineEditor = null;
	let hoverControls = null;
	let hoverControlsTimer = null;
	let hoverControlsStyledFor = null;
	let hoverControlsStyledForShorts = null;

	function recordLoadedVersion() {
		try {
			if (GM_getValue(LAST_VERSION_KEY, null) !== SCRIPT_VERSION) GM_setValue(LAST_VERSION_KEY, SCRIPT_VERSION);
		} catch (error) {
			console.warn(`${LOG_PREFIX} Não foi possível registrar a versão:`, error);
		}
	}

	function getVersionLabel() {
		let latest = null;
		try {
			latest = GM_getValue(LAST_VERSION_KEY, null);
		} catch {
		}
		if (typeof latest !== 'string' || latest === SCRIPT_VERSION) return `v${SCRIPT_VERSION}`;
		return `v${SCRIPT_VERSION} · Recarregue a página para usar a ${latest}`;
	}

	function clamp(value, min, max) {
		return Math.max(min, Math.min(max, value));
	}

	function normalizeSettingValue(key, value) {
		const spec = SETTING_SPECS[key];
		if (!spec) return value;
		if (spec.type === 'boolean') {
			if (value === true || value === 'true') return true;
			if (value === false || value === 'false') return false;
			return spec.defaultValue;
		}
		if (spec.type === 'choice') return Object.keys(spec.options).includes(value) ? value : spec.defaultValue;
		const numeric = Number(value);
		const fallback = Number.isFinite(numeric) ? numeric : spec.defaultValue;
		const bounded = clamp(fallback, spec.min, spec.max);
		const stepped = spec.min + Math.round((bounded - spec.min) / spec.step) * spec.step;
		return clamp(stepped, spec.min, spec.max);
	}

	function normalizeSettings(values) {
		const source = values && typeof values === 'object' && !Array.isArray(values) ? values : {};
		return Object.fromEntries(Object.entries(SETTING_SPECS).map(([key, spec]) => [
			key,
			normalizeSettingValue(key, source[key] ?? spec.defaultValue)
		]));
	}

	function loadSettings(fallback = DEFAULT_SETTINGS) {
		try {
			return normalizeSettings(GM_getValue(STORAGE_KEY, DEFAULT_SETTINGS));
		} catch {
			return { ...fallback };
		}
	}

	function saveSettings(newSettings) {
		const sanitized = normalizeSettings(newSettings);
		try {
			const stored = GM_getValue(STORAGE_KEY, null);
			GM_setValue(STORAGE_KEY, { ...(isPlainRecord(stored) ? stored : {}), ...sanitized });
			settings = sanitized;
			return true;
		} catch (error) {
			console.error(`${LOG_PREFIX} Falha ao salvar configurações:`, error);
			return false;
		}
	}

	function isInlinePreviewPlayer(player) {
		return Boolean(player && typeof player.closest === 'function' && player.closest(INLINE_PREVIEW_SELECTOR));
	}

	function isUsablePlayer(player) {
		return Boolean(player && player.isConnected &&
			typeof player.getVolume === 'function' && typeof player.setVolume === 'function' &&
			!isInlinePreviewPlayer(player));
	}

	function isElementVisible(element) {
		const rect = element.getBoundingClientRect();
		return rect.width > 0 && rect.height > 0;
	}

	function isShortsPage() {
		return location.pathname.startsWith(SHORTS_PATH_PREFIX);
	}

	function isShortsPlayer(player) {
		return player.matches(SHORTS_PLAYER_SELECTOR);
	}

	function isPlayerFullscreen(player) {
		if (!player || !player.isConnected) return false;
		const fullscreenElement = document.fullscreenElement;
		return player.classList.contains('ytp-fullscreen') ||
			Boolean(fullscreenElement && (fullscreenElement === player || player.contains(fullscreenElement)));
	}

	function findFullscreenPlayer() {
		const fullscreenElement = document.fullscreenElement;
		const candidate = (fullscreenElement instanceof Element ? fullscreenElement.closest(PLAYER_SELECTOR) : null) ||
			document.querySelector(`${PLAYER_SELECTOR}.ytp-fullscreen`);
		return isUsablePlayer(candidate) ? candidate : null;
	}

	function findPrimaryPlayer() {
		const candidate = document.querySelector(isShortsPage() ? SHORTS_PLAYER_SELECTOR : PRIMARY_PLAYER_SELECTOR);
		if (!isUsablePlayer(candidate)) return null;
		return getVideoIdFromUrl() || isElementVisible(candidate) ? candidate : null;
	}

	function invalidateCurrentPlayerCache() {
		cachedCurrentPlayer = null;
	}

	function isCurrentPlayerReference(player) {
		if (!isUsablePlayer(player)) return false;
		const fullscreenPlayer = findFullscreenPlayer();
		if (fullscreenPlayer) return player === fullscreenPlayer;
		const primaryPlayer = findPrimaryPlayer();
		if (primaryPlayer) return player === primaryPlayer;
		return isElementVisible(player);
	}

	function getCurrentPlayer(forceRefresh = false) {
		if (!forceRefresh && isCurrentPlayerReference(cachedCurrentPlayer)) return cachedCurrentPlayer;

		const preferredPlayer = findFullscreenPlayer() || findPrimaryPlayer();
		if (preferredPlayer) {
			cachedCurrentPlayer = preferredPlayer;
			return cachedCurrentPlayer;
		}

		let fallbackPlayer = null;
		let visiblePlayer = null;
		let visiblePlayingPlayer = null;
		for (const player of document.querySelectorAll(PLAYER_SELECTOR)) {
			if (!isUsablePlayer(player)) continue;
			fallbackPlayer ||= player;
			if (!isElementVisible(player)) continue;
			visiblePlayer ||= player;
			const video = player.querySelector('video');
			if (!visiblePlayingPlayer && video && video.readyState > 0 && !video.paused) {
				visiblePlayingPlayer = player;
			}
		}
		cachedCurrentPlayer = visiblePlayingPlayer || visiblePlayer || fallbackPlayer;
		return cachedCurrentPlayer;
	}

	function getEventPath(event) {
		return typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
	}

	function getEventTargetElement(event) {
		return getEventPath(event).find(node => node instanceof Element) || null;
	}

	function getPlayer(target) {
		if (!(target instanceof Element)) return null;
		const player = target.closest(PLAYER_SELECTOR);
		return isUsablePlayer(player) ? player : null;
	}

	function getPlayerFromEvent(event) {
		for (const node of getEventPath(event)) {
			const player = getPlayer(node);
			if (player) return player;
		}
		return null;
	}

	function isFromSettingsUi(event) {
		const target = getEventTargetElement(event);
		return Boolean(target && target.closest(SETTINGS_UI_SELECTOR));
	}

	function isThumbsShelfInViewport(el, player, ancestorVisibility) {
		if (!el || !el.isConnected) return false;
		for (let node = el; node && node !== player.parentElement; node = node.parentElement) {
			if (!(node instanceof Element)) break;
			let visible = ancestorVisibility.get(node);
			if (visible === undefined) {
				if (node.hidden || node.getAttribute('aria-hidden') === 'true') {
					visible = false;
				} else {
					const style = getComputedStyle(node);
					visible = style.display !== 'none' && style.visibility !== 'hidden' &&
						style.contentVisibility !== 'hidden' && Number(style.opacity) > 0.01;
				}
				ancestorVisibility.set(node, visible);
			}
			if (!visible) return false;
		}
		const rect = el.getBoundingClientRect();
		const vw = window.innerWidth || document.documentElement.clientWidth || 0;
		const vh = window.innerHeight || document.documentElement.clientHeight || 0;
		return rect.width > 0 && rect.height > 0 &&
			rect.right > 1 && rect.left < vw - 1 &&
			rect.bottom > 1 && rect.top < vh - 1;
	}

	function hasAnyVisibleThumbsShelf(player) {
		if (!player) return false;

		const ancestorVisibility = new Map();
		for (const item of player.querySelectorAll(THUMB_CARD_SELECTOR)) {
			if (isThumbsShelfInViewport(item, player, ancestorVisibility)) return true;
		}
		return false;
	}

	function readNativeGridOpen(player) {
		if (!player?.classList) return null;
		if (player.classList.contains(GRID_OPEN_CLASS)) return true;
		if (player.classList.contains(GRID_CLOSED_CLASS)) return false;
		return null;
	}

	function getMoreVideosButton(el) {
		if (!(el instanceof Element)) return null;
		const btn = el.closest(MORE_VIDEOS_BUTTON_SELECTOR);
		return btn && !btn.closest(THUMB_CARD_SELECTOR) ? btn : null;
	}

	function isDismissThumbsButton(el) {
		if (!(el instanceof Element)) return false;
		const btn = el.closest('button, [role="button"]');
		if (!btn || !btn.closest(THUMB_GRID_SELECTOR) || btn.closest(THUMB_CARD_SELECTOR)) return false;
		return DISMISS_CLASS_PATTERN.test(btn.getAttribute('class') || '');
	}

	function isThumbsOpeningTimedOut(now = Date.now()) {
		return Boolean(fullscreenThumbsActivatedAt) && now - fullscreenThumbsActivatedAt > THUMBS_OPEN_TIMEOUT_MS;
	}

	function cancelThumbsOpeningTimeout() {
		if (fullscreenThumbsOpeningTimer !== null) {
			clearTimeout(fullscreenThumbsOpeningTimer);
			fullscreenThumbsOpeningTimer = null;
		}
	}

	function scheduleThumbsOpeningTimeout() {
		cancelThumbsOpeningTimeout();
		fullscreenThumbsOpeningTimer = setTimeout(() => {
			fullscreenThumbsOpeningTimer = null;
			if (fullscreenThumbsState === THUMBS_STATE.OPENING) syncFullscreenThumbsState();
		}, THUMBS_OPEN_TIMEOUT_MS + THUMBS_EXIT_CHECK_DELAY_MS);
	}

	function markFullscreenThumbsActive() {
		fullscreenThumbsState = THUMBS_STATE.ACTIVE;
		fullscreenThumbsActivatedAt = 0;
		cancelThumbsOpeningTimeout();
	}

	function resetFullscreenThumbsMode() {
		fullscreenThumbsState = THUMBS_STATE.VOLUME;
		fullscreenThumbsActivatedAt = 0;
		cancelThumbsOpeningTimeout();
		if (fullscreenThumbsSyncTimer !== null) {
			clearTimeout(fullscreenThumbsSyncTimer);
			fullscreenThumbsSyncTimer = null;
		}
		if (fullscreenThumbsSyncFrame !== null) {
			cancelAnimationFrame(fullscreenThumbsSyncFrame);
			fullscreenThumbsSyncFrame = null;
		}
		if (fullscreenThumbsObserver) {
			fullscreenThumbsObserver.disconnect();
			fullscreenThumbsObserver = null;
			fullscreenThumbsObservedPlayer = null;
		}
	}

	function withFullscreenPlayerNextFrame(callback) {
		requestAnimationFrame(() => {
			const currentPlayer = getCurrentPlayer(true);
			if (!isPlayerFullscreen(currentPlayer)) {
				resetFullscreenThumbsMode();
				return;
			}
			callback(currentPlayer);
		});
	}

	function scheduleFullscreenThumbsSync(delay = 0) {
		if (fullscreenThumbsState === THUMBS_STATE.VOLUME ||
			fullscreenThumbsSyncTimer !== null || fullscreenThumbsSyncFrame !== null) return;

		const scheduleFrame = () => {
			fullscreenThumbsSyncTimer = null;
			if (fullscreenThumbsState === THUMBS_STATE.VOLUME) return;
			fullscreenThumbsSyncFrame = requestAnimationFrame(() => {
				fullscreenThumbsSyncFrame = null;
				syncFullscreenThumbsState();
			});
		};

		if (delay > 0) fullscreenThumbsSyncTimer = setTimeout(scheduleFrame, delay);
		else scheduleFrame();
	}

	function syncFullscreenThumbsState() {
		const player = getCurrentPlayer();
		if (!isPlayerFullscreen(player)) {
			resetFullscreenThumbsMode();
			return;
		}
		if (fullscreenThumbsState === THUMBS_STATE.VOLUME) return;
		if (hasAnyVisibleThumbsShelf(player)) {
			markFullscreenThumbsActive();
		} else if (fullscreenThumbsState === THUMBS_STATE.ACTIVE || isThumbsOpeningTimedOut()) {
			resetFullscreenThumbsMode();
		}
	}

	function nodeContainsThumbs(node) {
		return node instanceof Element &&
			(node.matches(THUMB_RELEVANT_SELECTOR) || Boolean(node.querySelector(THUMB_RELEVANT_SELECTOR)));
	}

	function isRelevantThumbsMutation(record, player) {
		const target = record.target;
		if (!(target instanceof Element)) return false;
		if (target === player || target.matches(THUMB_RELEVANT_SELECTOR) || target.closest(THUMB_GRID_SELECTOR)) return true;

		if (record.type === 'childList') {
			for (const node of record.addedNodes) {
				if (nodeContainsThumbs(node)) return true;
			}
			for (const node of record.removedNodes) {
				if (nodeContainsThumbs(node)) return true;
			}
			return false;
		}

		if (record.attributeName === 'class' || record.attributeName === 'aria-hidden' ||
			record.attributeName === 'hidden') {
			return Boolean(target.querySelector(THUMB_CARD_SELECTOR));
		}
		return false;
	}

	function observeFullscreenThumbs(player) {
		if (!player || fullscreenThumbsState === THUMBS_STATE.VOLUME) return;
		if (fullscreenThumbsObserver && fullscreenThumbsObservedPlayer === player) return;
		if (fullscreenThumbsObserver) fullscreenThumbsObserver.disconnect();

		fullscreenThumbsObservedPlayer = player;
		fullscreenThumbsObserver = new MutationObserver(records => {
			if (records.some(record => isRelevantThumbsMutation(record, player))) {
				scheduleFullscreenThumbsSync(THUMBS_EXIT_CHECK_DELAY_MS);
			}
		});
		fullscreenThumbsObserver.observe(player, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['class', 'aria-hidden', 'hidden']
		});
	}

	function activateFullscreenThumbsMode(player) {
		if (!isPlayerFullscreen(player)) return;
		fullscreenThumbsState = THUMBS_STATE.OPENING;
		fullscreenThumbsActivatedAt = Date.now();
		scheduleThumbsOpeningTimeout();
		observeFullscreenThumbs(player);
		withFullscreenPlayerNextFrame(currentPlayer => {
			if (fullscreenThumbsState === THUMBS_STATE.VOLUME) return;
			if (hasAnyVisibleThumbsShelf(currentPlayer)) {
				markFullscreenThumbsActive();
				observeFullscreenThumbs(currentPlayer);
			}
		});
	}

	function handleFullscreenChange() {
		invalidateCurrentPlayerCache();
		resetWheelAccumulator();
		const player = getCurrentPlayer(true);
		if (!isPlayerFullscreen(player)) {
			resetFullscreenThumbsMode();
		} else if (fullscreenThumbsState !== THUMBS_STATE.VOLUME) {
			observeFullscreenThumbs(player);
			syncFullscreenThumbsState();
		}
	}

	function handleDocumentClick(event) {
		const target = getEventTargetElement(event);
		if (!(target instanceof Element) || isFromSettingsUi(event)) return;
		const player = getPlayerFromEvent(event) || getCurrentPlayer(true);
		if (!isPlayerFullscreen(player)) return;
		if (readNativeGridOpen(player) !== null) return;

		if (isDismissThumbsButton(target)) {
			if (fullscreenThumbsState !== THUMBS_STATE.VOLUME) resetFullscreenThumbsMode();
			return;
		}

		const toggleButton = getMoreVideosButton(target);
		if (toggleButton) {
			if (fullscreenThumbsState !== THUMBS_STATE.VOLUME) resetFullscreenThumbsMode();
			else activateFullscreenThumbsMode(player);
			return;
		}

		if (fullscreenThumbsState === THUMBS_STATE.ACTIVE) {
			withFullscreenPlayerNextFrame(currentPlayer => {
				if (!hasAnyVisibleThumbsShelf(currentPlayer)) resetFullscreenThumbsMode();
			});
		}
	}

	function handleFullscreenThumbsShortcut(event) {
		if (isFromSettingsUi(event)) return;
		if (event.key === 'Escape' && fullscreenThumbsState !== THUMBS_STATE.VOLUME) {
			resetFullscreenThumbsMode();
			return;
		}
		if (event.key?.toLowerCase() !== 'v' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
		const target = event.target;
		if (target instanceof Element && target.closest(EDITABLE_SELECTOR)) return;
		const player = getCurrentPlayer(true);
		if (!isPlayerFullscreen(player)) return;
		if (readNativeGridOpen(player) !== null) return;
		if (fullscreenThumbsState !== THUMBS_STATE.VOLUME) resetFullscreenThumbsMode();
		else activateFullscreenThumbsMode(player);
	}

	function handleWindowScroll() {
		scheduleFullscreenThumbsSync(THUMBS_EXIT_CHECK_DELAY_MS);
	}

	function resolveThumbsWheelMode(player) {
		if (!isPlayerFullscreen(player)) {
			resetFullscreenThumbsMode();
			return false;
		}
		const nativeOpen = readNativeGridOpen(player);
		if (nativeOpen !== null) {
			if (fullscreenThumbsState !== THUMBS_STATE.VOLUME) resetFullscreenThumbsMode();
			return nativeOpen;
		}
		if (fullscreenThumbsState === THUMBS_STATE.VOLUME) return false;

		if (fullscreenThumbsState !== THUMBS_STATE.ACTIVE) {
			if (hasAnyVisibleThumbsShelf(player)) {
				markFullscreenThumbsActive();
			} else if (isThumbsOpeningTimedOut()) {
				resetFullscreenThumbsMode();
				return false;
			}
		}
		scheduleFullscreenThumbsSync(THUMBS_EXIT_CHECK_DELAY_MS);
		return true;
	}

	function createEl(tag, props = {}, children = []) {
		const el = document.createElement(tag);
		for (const [key, value] of Object.entries(props)) {
			if (value === undefined || value === null) continue;
			if (key === 'className') {
				el.className = value;
			} else if (key === 'textContent') {
				el.textContent = value;
			} else if (key.startsWith('on') && typeof value === 'function') {
				el.addEventListener(key.slice(2).toLowerCase(), value);
			} else {
				el.setAttribute(key, String(value));
			}
		}
		for (const child of children) {
			if (child !== null && child !== undefined) {
				el.append(child);
			}
		}
		return el;
	}

	function setImportantStyles(element, styles) {
		for (const [property, value] of Object.entries(styles)) {
			element.style.setProperty(property, String(value), 'important');
		}
	}

	function stopEventPropagation(event) {
		event.stopPropagation();
	}

	function focusElement(element) {
		if (!element?.isConnected || typeof element.focus !== 'function') return;
		try {
			element.focus({ preventScroll: true });
		} catch {
			element.focus();
		}
	}

	function getSettingsMountRoot() {
		return document.fullscreenElement || document.body || document.documentElement;
	}

	const SETTINGS_CSS = `
		:host {
			all: initial;
			--bg: #ffffff;
			--text: #18181b;
			--muted: #52525b;
			--accent: #2563eb;
			--accent-hover: #1d4ed8;
			--btn-secondary: #e5e7eb;
			--btn-secondary-text: #1f2937;
			--border: rgba(0, 0, 0, 0.12);
			--error: #b91c1c;
		}
		@media (prefers-color-scheme: dark) {
			:host {
				--bg: #18181b;
				--text: #f4f4f5;
				--muted: #a1a1aa;
				--accent: #3b82f6;
				--accent-hover: #2563eb;
				--btn-secondary: #27272a;
				--btn-secondary-text: #f4f4f5;
				--border: rgba(255, 255, 255, 0.14);
				--error: #f87171;
			}
		}
		* {
			box-sizing: border-box;
		}
		.backdrop {
			position: absolute;
			inset: 0;
			background: rgba(0, 0, 0, 0.65);
			backdrop-filter: blur(3px);
			display: flex;
			align-items: center;
			justify-content: center;
			font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
			color: var(--text);
			padding: 16px;
			pointer-events: auto;
		}
		.panel {
			outline: none;
			position: relative;
			width: min(440px, 100%);
			max-height: 100%;
			overflow-y: auto;
			overscroll-behavior: contain;
			background: var(--bg);
			border: 1px solid var(--border);
			border-radius: 14px;
			padding: 24px 24px 8px;
			box-shadow: 0 12px 44px rgba(0, 0, 0, 0.45);
		}
		.header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
			margin-bottom: 20px;
		}
		h2 {
			margin: 0;
			font-size: 20px;
			font-weight: 700;
			letter-spacing: -0.01em;
		}
		.close-x {
			width: 32px;
			height: 32px;
			border: 0;
			border-radius: 8px;
			background: transparent;
			color: var(--muted);
			font-size: 20px;
			line-height: 1;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			cursor: pointer;
			transition: background-color 140ms ease, color 140ms ease;
		}
		.close-x:hover {
			background: var(--btn-secondary);
			color: var(--text);
		}
		.group {
			margin-bottom: 20px;
		}
		.label {
			display: flex;
			justify-content: space-between;
			align-items: center;
			margin-bottom: 8px;
			font-size: 14px;
			font-weight: 600;
			gap: 8px;
		}
		.value {
			border: 0;
			background: transparent;
			font: inherit;
			font-weight: 700;
			font-variant-numeric: tabular-nums;
			color: var(--accent);
			cursor: pointer;
			padding: 2px 6px;
			border-radius: 6px;
			transition: background-color 140ms ease;
		}
		.value:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.value:hover {
			background: var(--btn-secondary);
		}
		input[type=range] {
			width: 100%;
			cursor: pointer;
			accent-color: var(--accent);
		}
		select {
			flex-shrink: 0;
			padding: 6px 8px;
			border: 1px solid var(--border);
			border-radius: 6px;
			background: var(--bg);
			color: var(--text);
			font: inherit;
			font-size: 13px;
			cursor: pointer;
		}
		select:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.section {
			margin: 0 0 12px;
			font-size: 13px;
			font-weight: 700;
			color: var(--accent);
		}
		input[type=checkbox] {
			width: 18px;
			height: 18px;
			flex-shrink: 0;
			accent-color: var(--accent);
			cursor: pointer;
		}
		.description {
			font-size: 12px;
			color: var(--muted);
			margin-top: 4px;
			line-height: 1.4;
		}
		.row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 14px;
		}
		.buttons {
			display: flex;
			gap: 10px;
			margin-top: 24px;
		}
		.buttons button {
			flex: 1 1 0;
			border: 0;
			border-radius: 8px;
			padding: 11px 14px;
			font-size: 13px;
			font-weight: 600;
			cursor: pointer;
			transition: background-color 140ms ease, opacity 140ms ease;
		}
		button:focus-visible {
			outline: 2px solid var(--accent);
			outline-offset: 2px;
		}
		.save {
			background: var(--accent);
			color: #ffffff;
		}
		.save:hover {
			background: var(--accent-hover);
		}
		.reset {
			background: var(--btn-secondary);
			color: var(--btn-secondary-text);
		}
		.reset:hover {
			opacity: 0.9;
		}
		.status {
			font-size: 12px;
			font-weight: 500;
			margin-top: 10px;
			min-height: 16px;
			color: var(--error);
		}
		.version {
			display: block;
			margin-top: 8px;
			text-align: right;
			line-height: 12px;
			font-size: 10px;
			color: var(--muted);
			opacity: 0.75;
			user-select: none;
		}
		.hidden {
			display: none !important;
		}
	`;

	function applySettingsStylesheet(shadow) {
		if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in shadow) {
			try {
				const sheet = new CSSStyleSheet();
				sheet.replaceSync(SETTINGS_CSS);
				shadow.adoptedStyleSheets = [sheet];
				return;
			} catch {
			}
		}
		shadow.appendChild(createEl('style', { textContent: SETTINGS_CSS }));
	}

	function openInlineNumberEditor({ shadow, valueEl, settingKey, label, getCurrent, onCommit, mountRoot, onClose }) {
		const spec = SETTING_SPECS[settingKey];
		const current = normalizeSettingValue(settingKey, getCurrent());
		const rect = valueEl.getBoundingClientRect();
		const panel = valueEl.closest('.panel');
		const panelStyle = window.getComputedStyle(panel || valueEl);
		const valueStyle = window.getComputedStyle(valueEl);
		const accent = panelStyle.getPropertyValue('--accent').trim() || '#2563eb';
		const secondary = panelStyle.getPropertyValue('--btn-secondary').trim() || '#e5e7eb';
		const textColor = panelStyle.color || '#18181b';
		const mutedColor = panelStyle.getPropertyValue('--muted').trim() || textColor;
		const fontFamily = panelStyle.fontFamily || 'system-ui, sans-serif';
		const fontSize = Math.max(12, parseFloat(valueStyle.fontSize) || 13);
		const digitWidth = Math.max(34, String(spec.max).length * 9 + 4);
		const unitWidth = Math.ceil(spec.unit.length * fontSize * 0.52);
		const editorWidth = clamp(digitWidth + unitWidth + 20, 56, 112);
		const editorHeight = Math.max(26, Math.ceil(rect.height + 6));
		const editorLeft = clamp(rect.right - editorWidth, 4, window.innerWidth - editorWidth - 4);
		const editorTop = clamp(
			rect.top + (rect.height - editorHeight) / 2,
			4,
			window.innerHeight - editorHeight - 4
		);

		const editor = createEl('div', {
			role: 'group',
			'aria-label': `Editar ${label}`,
			[SETTINGS_EDITOR_ATTRIBUTE]: '1'
		});
		setImportantStyles(editor, {
			all: 'initial', position: 'fixed', top: `${Math.round(editorTop)}px`,
			left: `${Math.round(editorLeft)}px`, width: `${Math.round(editorWidth)}px`,
			height: `${Math.round(editorHeight)}px`, 'box-sizing': 'border-box',
			display: 'flex', 'align-items': 'center', gap: '3px', padding: '2px 6px',
			margin: '0', background: secondary, border: `1px solid ${accent}`,
			'border-radius': '7px', 'box-shadow': '0 2px 10px rgba(0,0,0,.22)',
			'font-family': fontFamily, 'font-size': `${fontSize}px`, 'font-weight': '700',
			'line-height': '1', color: textColor, 'z-index': Z_INDEX_INLINE_EDITOR,
			'pointer-events': 'auto'
		});

		const input = createEl('input', {
			type: 'text',
			inputmode: 'numeric',
			pattern: '[0-9]*',
			autocomplete: 'off',
			spellcheck: 'false',
			maxlength: String(String(spec.max).length),
			value: String(current),
			'aria-label': `Digite o valor de ${label}`
		});
		setImportantStyles(input, {
			all: 'initial', display: 'block', flex: '1 1 auto', 'min-width': '0',
			width: '100%', height: '100%', 'box-sizing': 'border-box', padding: '0',
			margin: '0', border: '0', outline: 'none', background: 'transparent',
			'font-family': fontFamily, 'font-size': `${fontSize}px`, 'font-weight': '700',
			'font-variant-numeric': 'tabular-nums', 'line-height': '1',
			'text-align': 'right', color: textColor, 'caret-color': accent,
			'user-select': 'text'
		});

		const unitEl = createEl('span', { textContent: spec.unit, 'aria-hidden': 'true' });
		setImportantStyles(unitEl, {
			all: 'initial', display: 'block', flex: '0 0 auto',
			'font-family': fontFamily, 'font-size': `${fontSize}px`,
			'font-weight': '700', 'line-height': '1', color: mutedColor,
			'white-space': 'pre'
		});

		editor.append(input, unitEl);
		for (const type of SETTINGS_ISOLATED_POINTER_EVENTS) editor.addEventListener(type, stopEventPropagation);
		valueEl.style.visibility = 'hidden';
		mountRoot.appendChild(editor);

		let open = true;
		const commitAndClose = () => finish(true);

		function finish(commit) {
			if (!open) return;
			open = false;
			window.removeEventListener('resize', commitAndClose);
			panel?.removeEventListener('scroll', commitAndClose);
			if (activeInlineEditor?.input === input) activeInlineEditor = null;
			if (commit) {
				const digits = input.value.replace(/\D/g, '');
				if (digits.length) onCommit(normalizeSettingValue(settingKey, digits));
			}
			editor.remove();
			valueEl.style.visibility = '';
			onClose();
		}

		input.addEventListener('input', () => {
			const digits = input.value.replace(/\D/g, '');
			if (input.value !== digits) input.value = digits;
		});
		input.addEventListener('keydown', event => {
			if (event.key === 'Enter' || event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				finish(event.key === 'Enter');
				focusElement(valueEl);
				return;
			}
			if (event.key !== 'Tab') event.stopPropagation();
		});
		input.addEventListener('blur', commitAndClose);
		window.addEventListener('resize', commitAndClose);
		panel?.addEventListener('scroll', commitAndClose);
		activeInlineEditor = { input, finish, shadow, valueEl };
		focusElement(input);
		input.select();
	}

	function createEditableValue({ shadow, labelContainer, settingKey, label, getCurrent, onCommit, getMountRoot }) {
		const valueEl = createEl('span', {
			className: 'value',
			role: 'button',
			tabindex: '0',
			'aria-label': `Editar ${label}`,
			title: 'Clique ou pressione Enter para digitar'
		});
		labelContainer.appendChild(valueEl);

		let editing = false;
		function startEditing(event) {
			event.stopPropagation();
			if (editing) return;
			if (activeInlineEditor) activeInlineEditor.finish(false);
			editing = true;
			openInlineNumberEditor({
				shadow, valueEl, settingKey, label, getCurrent, onCommit,
				mountRoot: getMountRoot(),
				onClose: () => { editing = false; }
			});
		}

		valueEl.addEventListener('click', startEditing);
		valueEl.addEventListener('keydown', event => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				startEditing(event);
			}
		});

		return {
			setText(text) {
				valueEl.textContent = text;
			}
		};
	}

	function createRangeSettingControl({ shadow, key, label, description, getMountRoot }) {
		const spec = SETTING_SPECS[key];
		const inputId = `${SETTINGS_ID}-${key}`;
		const labelEl = createEl('div', { className: 'label' }, [
			createEl('label', { for: inputId, textContent: label })
		]);
		const inputEl = createEl('input', {
			id: inputId,
			type: 'range',
			min: String(spec.min),
			max: String(spec.max),
			step: String(spec.step)
		});
		const display = createEditableValue({
			shadow,
			labelContainer: labelEl,
			settingKey: key,
			label,
			getMountRoot,
			getCurrent: () => inputEl.value,
			onCommit: value => {
				inputEl.value = String(value);
				refreshDisplay();
			}
		});

		function refreshDisplay() {
			display.setText(`${inputEl.value}${spec.unit}`);
		}

		inputEl.addEventListener('input', refreshDisplay);
		const children = [labelEl, inputEl];
		if (description) {
			children.push(createEl('div', { className: 'description', textContent: description }));
		}
		const groupEl = createEl('div', { className: 'group' }, children);

		return {
			groupEl,
			inputEl,
			getValue: () => normalizeSettingValue(key, inputEl.value),
			setValue(value) {
				inputEl.value = String(normalizeSettingValue(key, value));
				refreshDisplay();
			}
		};
	}

	function createInlineSettingControl({ key, label, description }) {
		const spec = SETTING_SPECS[key];
		const inputId = `${SETTINGS_ID}-${key}`;
		const descriptionId = `${inputId}-description`;
		const isBoolean = spec.type === 'boolean';
		const inputEl = isBoolean
			? createEl('input', { id: inputId, type: 'checkbox', 'aria-describedby': descriptionId })
			: createEl('select', { id: inputId, 'aria-describedby': descriptionId },
				Object.entries(spec.options).map(([value, text]) => createEl('option', { value, textContent: text })));
		const groupEl = createEl('div', { className: 'group' }, [
			createEl('div', { className: 'row' }, [
				createEl('div', {}, [
					createEl('label', { for: inputId, className: 'label', textContent: label }),
					createEl('div', { id: descriptionId, className: 'description', textContent: description })
				]),
				inputEl
			])
		]);
		return {
			groupEl,
			inputEl,
			getValue: () => normalizeSettingValue(key, isBoolean ? inputEl.checked : inputEl.value),
			setValue(value) {
				const normalized = normalizeSettingValue(key, value);
				if (isBoolean) inputEl.checked = normalized;
				else inputEl.value = normalized;
			}
		};
	}

	function getFocusableElements(shadow) {
		return [...shadow.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')]
			.filter(element => !element.closest('.hidden'));
	}

	function focusSettingsControl(element) {
		focusElement(element);
		element.scrollIntoView({ block: 'nearest' });
	}

	function handleSettingsTab(event, shadow) {
		const focusable = getFocusableElements(shadow);
		if (!focusable.length) return;
		const inlineEditor = activeInlineEditor?.shadow === shadow ? activeInlineEditor : null;
		if (inlineEditor && document.activeElement === inlineEditor.input) {
			const originIndex = focusable.indexOf(inlineEditor.valueEl);
			const baseIndex = originIndex >= 0 ? originIndex : 0;
			const nextIndex = (baseIndex + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
			event.preventDefault();
			inlineEditor.finish(true);
			focusSettingsControl(focusable[nextIndex]);
			return;
		}

		const currentIndex = focusable.indexOf(shadow.activeElement);
		if (currentIndex < 0) {
			event.preventDefault();
			focusSettingsControl(event.shiftKey ? focusable[focusable.length - 1] : focusable[0]);
		} else if (event.shiftKey && currentIndex === 0) {
			event.preventDefault();
			focusSettingsControl(focusable[focusable.length - 1]);
		} else if (!event.shiftKey && currentIndex === focusable.length - 1) {
			event.preventDefault();
			focusSettingsControl(focusable[0]);
		}
	}

	function buildSettingsPanel({ shadow, getMountRoot, initialValues, onClose }) {
		const statusEl = createEl('div', {
			className: 'status',
			role: 'status',
			'aria-live': 'polite'
		});
		const setStatus = (message = '') => {
			statusEl.textContent = message;
		};

		const stepControl = createRangeSettingControl({
			shadow, getMountRoot,
			key: 'volumeStep',
			label: 'Incremento por rolagem',
			description: 'Percentual de alteração a cada movimento do scroll.'
		});
		const enableDefaultControl = createInlineSettingControl({
			key: 'enableDefaultVolume',
			label: 'Volume padrão automático',
			description: 'Aplicar ao abrir cada vídeo.'
		});
		const defaultVolumeControl = createRangeSettingControl({
			shadow, getMountRoot,
			key: 'defaultVolume',
			label: 'Volume padrão'
		});
		const durationControl = createRangeSettingControl({
			shadow, getMountRoot,
			key: 'overlayDuration',
			label: 'Duração do indicador',
			description: 'Tempo de exibição do percentual na tela.'
		});
		const fontSizeControl = createRangeSettingControl({
			shadow, getMountRoot,
			key: 'overlayFontSize',
			label: 'Tamanho do indicador',
			description: 'Tamanho do valor de volume exibido na tela.'
		});
		const showVolumeControl = createInlineSettingControl({
			key: 'showHoverVolume',
			label: 'Mostrar o volume atual',
			description: 'Percentual no canto do vídeo.'
		});
		const showButtonControl = createInlineSettingControl({
			key: 'showSettingsButton',
			label: 'Mostrar o botão das configurações',
			description: `Sem ele, use ${SETTINGS_SHORTCUT_LABEL} ou o menu do gerenciador de scripts.`
		});
		const hoverSizeControl = createRangeSettingControl({
			shadow, getMountRoot,
			key: 'hoverControlsSize',
			label: 'Tamanho',
			description: 'Aumenta o volume atual e o botão juntos.'
		});
		const hoverPositionControl = createInlineSettingControl({
			key: 'hoverControlsPosition',
			label: 'Posição',
			description: 'Canto do vídeo. Nos Shorts, fica no centro.'
		});
		const updateDefaultGroupVisibility = () => {
			defaultVolumeControl.groupEl.classList.toggle('hidden', !enableDefaultControl.inputEl.checked);
		};

		const controls = {
			volumeStep: stepControl,
			enableDefaultVolume: enableDefaultControl,
			defaultVolume: defaultVolumeControl,
			overlayDuration: durationControl,
			overlayFontSize: fontSizeControl,
			showHoverVolume: showVolumeControl,
			showSettingsButton: showButtonControl,
			hoverControlsSize: hoverSizeControl,
			hoverControlsPosition: hoverPositionControl
		};

		function setValues(values) {
			for (const [key, control] of Object.entries(controls)) control.setValue(values[key]);
			updateDefaultGroupVisibility();
		}

		function getValues() {
			return Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.getValue()]));
		}

		enableDefaultControl.inputEl.addEventListener('change', updateDefaultGroupVisibility);

		const closeXButton = createEl('button', {
			className: 'close-x',
			type: 'button',
			'aria-label': 'Fechar',
			textContent: '×',
			onClick: onClose
		});

		const resetButton = createEl('button', {
			className: 'reset',
			type: 'button',
			textContent: 'Restaurar',
			onClick: () => {
				setValues(DEFAULT_SETTINGS);
				setStatus('Valores padrão restaurados. Clique em Salvar para aplicar.');
			}
		});

		const saveButton = createEl('button', {
			className: 'save',
			type: 'button',
			textContent: 'Salvar',
			onClick: () => {
				if (saveSettings(getValues())) {
					onClose();
				} else {
					setStatus('Erro ao salvar configurações.');
				}
			}
		});

		const panel = createEl('div', {
			className: 'panel',
			role: 'dialog',
			tabindex: '-1',
			'aria-modal': 'true',
			'aria-labelledby': 'settings-title'
		}, [
			createEl('div', { className: 'header' }, [
				createEl('h2', {
					id: 'settings-title',
					textContent: 'YouTube Volume Control'
				}),
				closeXButton
			]),
			stepControl.groupEl,
			enableDefaultControl.groupEl,
			defaultVolumeControl.groupEl,
			durationControl.groupEl,
			fontSizeControl.groupEl,
			createEl('h3', { className: 'section', textContent: 'Ao passar o mouse' }),
			showVolumeControl.groupEl,
			showButtonControl.groupEl,
			hoverSizeControl.groupEl,
			hoverPositionControl.groupEl,
			createEl('div', { className: 'buttons' }, [
				resetButton,
				saveButton
			]),
			statusEl,
			createEl('span', {
				className: 'version',
				textContent: getVersionLabel()
			})
		]);

		let pressedBackdrop = false;
		const backdrop = createEl('div', {
			className: 'backdrop',
			onPointerdown: event => { pressedBackdrop = event.target === backdrop; },
			onClick: event => {
				if (pressedBackdrop && event.target === backdrop) onClose();
			}
		}, [panel]);

		setValues(initialValues);
		return { backdrop, panel, initialFocusEl: stepControl.inputEl };
	}

	function bindSettingsEvents({ host, shadow, backdrop, panel, onClose }) {
		function onKeyDown(event) {
			if (event.key === 'Escape' && !activeInlineEditor) {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key === 'Tab') handleSettingsTab(event, shadow);
		}

		function onHostKeyEvent(event) {
			if (event.type === 'keydown') onKeyDown(event);
			event.stopPropagation();
		}

		function onBackdropWheel(event) {
			if (event.ctrlKey) return;
			const panelScrolls = panel.scrollHeight > panel.clientHeight;
			if (event.target === backdrop || !panelScrolls) event.preventDefault();
		}

		for (const type of ['keydown', 'keyup', 'keypress']) {
			host.addEventListener(type, onHostKeyEvent);
		}
		for (const type of SETTINGS_ISOLATED_POINTER_EVENTS) {
			host.addEventListener(type, stopEventPropagation);
		}
		backdrop.addEventListener('wheel', onBackdropWheel, { passive: false });
		document.addEventListener('keydown', onKeyDown);
		document.addEventListener(SETTINGS_CLOSE_EVENT, onClose);

		return () => {
			document.removeEventListener('keydown', onKeyDown);
			document.removeEventListener(SETTINGS_CLOSE_EVENT, onClose);
		};
	}

	function isSettingsOpen() {
		return Boolean(document.getElementById(SETTINGS_ID));
	}

	function handleSettingsMenu() {
		if (!isSettingsOpen()) openSettings();
	}

	function openSettings() {
		try {
			document.dispatchEvent(new Event(SETTINGS_CLOSE_EVENT));
			document.querySelectorAll(`#${SETTINGS_ID}`).forEach(existing => existing.remove());

			const mountRoot = getSettingsMountRoot();
			if (!mountRoot) return;

			const host = createEl('div', { id: SETTINGS_ID });
			setImportantStyles(host, {
				all: 'initial', position: 'fixed', inset: '0', display: 'block',
				width: '100vw', height: '100vh', margin: '0', padding: '0',
				border: '0', 'z-index': Z_INDEX_SETTINGS, 'pointer-events': 'none'
			});
			const previousFocus = document.activeElement;
			mountRoot.appendChild(host);

			const shadow = host.attachShadow({ mode: 'closed' });
			applySettingsStylesheet(shadow);
			const getMountRoot = () => host.parentNode || getSettingsMountRoot();

			let unbindEvents = null;
			function closeSettings() {
				unbindEvents?.();
				if (activeInlineEditor?.shadow === shadow) {
					activeInlineEditor.finish(false);
				}
				host.remove();
				if (previousFocus?.isConnected) focusElement(previousFocus);
			}

			settings = loadSettings(settings);
			const { backdrop, panel, initialFocusEl } = buildSettingsPanel({
				shadow, getMountRoot, initialValues: settings, onClose: closeSettings
			});
			shadow.appendChild(backdrop);
			unbindEvents = bindSettingsEvents({ host, shadow, backdrop, panel, onClose: closeSettings });
			focusElement(initialFocusEl);
		} catch (error) {
			console.error(`${LOG_PREFIX} Falha ao abrir configurações:`, error);
			document.getElementById(SETTINGS_ID)?.remove();
		}
	}

	function handleSettingsShortcut(event) {
		if (event.code !== 'KeyV' && event.key?.toLowerCase() !== 'v') return;
		if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
		const isOpen = isSettingsOpen();
		const target = getEventTargetElement(event);
		if (!isOpen && target?.closest(EDITABLE_SELECTOR)) return;
		event.preventDefault();
		event.stopPropagation();
		if (!isOpen && !event.repeat) openSettings();
	}

	function createSettingsButton() {
		const label = `Configurações do volume (${SETTINGS_SHORTCUT_LABEL})`;
		const button = createEl('button', {
			[SETTINGS_BUTTON_ATTRIBUTE]: '1', type: 'button', tabindex: '-1', title: label, 'aria-label': label
		});
		setImportantStyles(button, {
			all: 'initial', 'font-size': 'inherit', visibility: 'inherit',
			'align-items': 'center', 'justify-content': 'center', 'box-sizing': 'border-box',
			width: '2.2222em', height: '2.2222em', 'border-radius': '50%', cursor: 'pointer'
		});

		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
		for (const [name, value] of Object.entries({ viewBox: '0 0 24 24', width: '1.2222em', height: '1.2222em', 'aria-hidden': 'true' })) {
			svg.setAttribute(name, value);
		}
		for (const [name, value] of Object.entries({
			d: SETTINGS_BUTTON_ICON_PATH, fill: 'none', stroke: '#ffffff', 'stroke-width': '2', 'stroke-linecap': 'round'
		})) path.setAttribute(name, value);
		svg.append(path);
		button.append(svg);

		for (const type of SETTINGS_ISOLATED_POINTER_EVENTS) button.addEventListener(type, stopEventPropagation);
		button.addEventListener('mousedown', event => event.preventDefault());
		button.addEventListener('pointerleave', scheduleHoverControlsHide);
		button.addEventListener('click', () => {
			hideHoverControls();
			openSettings();
		});
		return button;
	}

	function createHoverControls() {
		const element = createEl('div', { [HOVER_CONTROLS_ATTRIBUTE]: '1' });
		setImportantStyles(element, {
			all: 'initial', position: 'absolute',
			display: 'flex', 'align-items': 'center', height: '2.2222em', 'border-radius': '1.1111em',
			background: 'rgba(15, 15, 15, 0.6)', 'box-shadow': 'inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
			color: '#ffffff', 'font-weight': '700', 'line-height': '1', 'white-space': 'nowrap',
			'font-family': 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
			'font-variant-numeric': 'tabular-nums', 'pointer-events': 'none',
			'z-index': Z_INDEX_OVERLAY, transition: 'opacity 140ms ease, visibility 140ms ease'
		});
		const volume = createEl('span');
		const button = createSettingsButton();
		element.append(volume, button);
		return { element, volume, button };
	}

	function applyHoverControlsSettings(player) {
		const isShorts = isShortsPlayer(player);
		if (hoverControlsStyledFor === settings && hoverControlsStyledForShorts === isShorts) return;
		hoverControlsStyledFor = settings;
		hoverControlsStyledForShorts = isShorts;
		const onLeft = !isShorts && settings.hoverControlsPosition === 'left';
		setImportantStyles(hoverControls.element, isShorts ? { ...SHORTS_CENTER_STYLES, top: SHORTS_HOVER_CONTROLS_TOP } : {
			top: HOVER_CONTROLS_INSET, margin: '0', width: 'auto',
			left: onLeft ? HOVER_CONTROLS_INSET : 'auto',
			right: onLeft ? 'auto' : HOVER_CONTROLS_INSET
		});
		setImportantStyles(hoverControls.element, {
			'flex-direction': onLeft ? 'row-reverse' : 'row',
			'font-size': `${settings.hoverControlsSize}px`
		});
		const innerPadding = settings.showSettingsButton ? '0.1em' : '0.9em';
		setImportantStyles(hoverControls.volume, {
			padding: onLeft ? `0 0.9em 0 ${innerPadding}` : `0 ${innerPadding} 0 0.9em`
		});
		setImportantStyles(hoverControls.button, { display: settings.showSettingsButton ? 'flex' : 'none' });
	}

	function getHoverVolumeText(player) {
		try {
			const volume = player.getVolume();
			if (!Number.isFinite(volume)) return null;
			return `${readPlayerMuted(player) === true ? '🔇 ' : ''}${Math.round(volume)}%`;
		} catch {
			return null;
		}
	}

	function updateHoverVolume(player) {
		const text = settings.showHoverVolume ? getHoverVolumeText(player) : null;
		if (hoverControls.volume.textContent !== (text ?? '')) hoverControls.volume.textContent = text ?? '';
		setImportantStyles(hoverControls.volume, { display: text === null ? 'none' : 'block' });
		return text !== null || settings.showSettingsButton;
	}

	function setHoverControlsVisible(visible) {
		setImportantStyles(hoverControls.element, {
			opacity: visible ? '1' : '0',
			visibility: visible ? 'visible' : 'hidden'
		});
		setImportantStyles(hoverControls.button, { 'pointer-events': visible ? 'auto' : 'none' });
	}

	function isHoverControlsVisible() {
		return hoverControls?.element.style.visibility === 'visible';
	}

	function hideHoverControls() {
		clearTimeout(hoverControlsTimer);
		hoverControlsTimer = null;
		if (hoverControls) setHoverControlsVisible(false);
	}

	function scheduleHoverControlsHide() {
		clearTimeout(hoverControlsTimer);
		hoverControlsTimer = setTimeout(hideHoverControls, HOVER_CONTROLS_IDLE_MS);
	}

	function canShowHoverControls(player) {
		return (settings.showHoverVolume || settings.showSettingsButton)
			&& player.clientHeight >= HOVER_CONTROLS_MIN_PLAYER_HEIGHT
			&& overlaysByPlayer.get(player)?.style.visibility !== 'visible'
			&& !(isPlayerFullscreen(player) && readNativeGridOpen(player))
			&& Boolean(getVideoId(player));
	}

	function handlePointerMove(event) {
		if (event.pointerType !== 'mouse') return;
		const target = getEventTargetElement(event);
		const player = getPlayer(target);
		if (!player || !canShowHoverControls(player)) {
			if (hoverControlsTimer !== null || isHoverControlsVisible()) hideHoverControls();
			return;
		}
		hoverControls ??= createHoverControls();
		applyHoverControlsSettings(player);
		if (!updateHoverVolume(player)) {
			hideHoverControls();
			return;
		}
		if (hoverControls.element.parentElement !== player) player.appendChild(hoverControls.element);
		setHoverControlsVisible(true);
		if (hoverControls.button.contains(target)) {
			clearTimeout(hoverControlsTimer);
			hoverControlsTimer = null;
		} else {
			scheduleHoverControlsHide();
		}
	}

	function handleVolumeChange(event) {
		if (!isHoverControlsVisible()) return;
		const player = hoverControls.element.parentElement;
		if (player?.contains(event.target) && !updateHoverVolume(player)) hideHoverControls();
	}

	function getVideoIdFromUrl(loc = location) {
		const pathname = String(loc?.pathname || '');
		if (pathname === '/watch') {
			const id = new URLSearchParams(loc.search || '').get('v');
			return id && VIDEO_ID_PATTERN.test(id) ? id : null;
		}
		for (const pattern of VIDEO_PATH_PATTERNS) {
			const match = pattern.exec(pathname);
			if (match) return match[1];
		}
		return null;
	}

	function getPlayerVideoId(player) {
		try {
			if (!player || typeof player.getVideoData !== 'function') return null;
			const id = player.getVideoData()?.video_id;
			return typeof id === 'string' && VIDEO_ID_PATTERN.test(id) ? id : null;
		} catch {
			return null;
		}
	}

	function getVideoId(player = getCurrentPlayer()) {
		return getVideoIdFromUrl() || getPlayerVideoId(player);
	}

	function markManualVolumeInteraction(videoId = getVideoId()) {
		defaultVolumeToken++;
		cancelDefaultVolumeRetry();
		if (videoId) lastDefaultVideoId = videoId;
	}

	function handleUserVolumeInteraction(event) {
		const target = event.target;
		if (!(target instanceof Element) || isFromSettingsUi(event)) return;
		const volumeControl = Boolean(target.closest(VOLUME_CONTROL_SELECTOR));
		let volumeShortcut = false;
		if (event.type === 'keydown' && VOLUME_SHORTCUT_KEYS.includes(String(event.key || '').toLowerCase())) {
			const insidePlayer = Boolean(target.closest(PLAYER_SELECTOR));
			const globalTarget = target === document.body || target === document.documentElement;
			const shortsNavigation = isShortsPage() && SHORTS_NAVIGATION_KEYS.includes(String(event.key).toLowerCase());
			volumeShortcut = !shortsNavigation && (insidePlayer || (globalTarget && Boolean(getVideoId())));
		}
		if (volumeControl || volumeShortcut) {
			flushPendingVolumePreference();
			markManualVolumeInteraction();
		}
	}

	function readPlayerMuted(player) {
		try {
			if (typeof player.isMuted !== 'function') return null;
			const muted = player.isMuted();
			return typeof muted === 'boolean' ? muted : null;
		} catch {
			return null;
		}
	}

	function unmutePlayer(player) {
		const muted = readPlayerMuted(player);
		if (muted !== true || typeof player.unMute !== 'function') return muted;
		try {
			player.unMute();
		} catch (error) {
			console.warn(`${LOG_PREFIX} Não foi possível atualizar o estado de mudo:`, error);
			return true;
		}
		return readPlayerMuted(player) === false ? false : null;
	}

	function getVolumeIcon(volume, muted) {
		if (muted === true || volume === 0) return '🔇';
		if (volume < 50) return '🔉';
		return '🔊';
	}

	function applyOverlayTypography(el) {
		const fontSize = `${normalizeSettingValue('overlayFontSize', settings.overlayFontSize)}px`;
		if (overlayTypographyByElement.get(el) !== fontSize) {
			el.style.fontSize = fontSize;
			overlayTypographyByElement.set(el, fontSize);
		}
	}

	function setOverlayVisualState(el, visible) {
		el.style.opacity = visible ? '1' : '0';
		el.style.transform = visible ? OVERLAY_VISIBLE_TRANSFORM : OVERLAY_HIDDEN_TRANSFORM;
	}

	function createOverlayElement() {
		const el = createEl('div', {
			[OVERLAY_ATTRIBUTE]: '1',
			role: 'status',
			'aria-live': 'polite'
		});
		Object.assign(el.style, {
			position: 'absolute',
			top: 'clamp(12px, 2.5vw, 24px)',
			right: 'clamp(14px, 3vw, 32px)',
			display: 'flex',
			alignItems: 'center',
			gap: '10px',
			padding: '8px 14px',
			background: 'rgba(15, 15, 15, 0.78)',
			backdropFilter: 'blur(6px)',
			color: '#ffffff',
			fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
			fontWeight: '700',
			fontVariantNumeric: 'tabular-nums',
			lineHeight: '1.15',
			borderRadius: '10px',
			border: '1px solid rgba(255, 255, 255, 0.14)',
			boxShadow: '0 6px 24px rgba(0, 0, 0, 0.35)',
			zIndex: Z_INDEX_OVERLAY,
			pointerEvents: 'none',
			transition: 'opacity 140ms ease, transform 140ms ease',
			visibility: 'hidden'
		});
		setOverlayVisualState(el, false);
		applyOverlayTypography(el);

		const icon = createEl('span', { 'aria-hidden': 'true' });
		const text = createEl('span');
		el.append(icon, text);
		overlayPartsByElement.set(el, { icon, text });
		return el;
	}

	function getOverlay(player) {
		let element = overlaysByPlayer.get(player);
		if (!element) {
			element = createOverlayElement();
			if (isShortsPlayer(player)) Object.assign(element.style, SHORTS_CENTER_STYLES, { top: SHORTS_OVERLAY_TOP });
			overlaysByPlayer.set(player, element);
		}
		if (element.parentElement !== player) player.appendChild(element);
		applyOverlayTypography(element);
		return element;
	}

	function getOverlayTimerState(element) {
		let state = overlayTimersByElement.get(element);
		if (!state) {
			state = { durationTimer: null, hideTimer: null, frame: null };
			overlayTimersByElement.set(element, state);
		}
		return state;
	}

	function clearOverlayTimers(timers) {
		clearTimeout(timers.durationTimer);
		clearTimeout(timers.hideTimer);
		if (timers.frame !== null) cancelAnimationFrame(timers.frame);
		timers.durationTimer = null;
		timers.hideTimer = null;
		timers.frame = null;
	}

	function showOverlay(player, volume, muted = null) {
		hideHoverControls();
		const element = getOverlay(player);
		const { icon, text } = overlayPartsByElement.get(element);
		icon.textContent = getVolumeIcon(volume, muted);
		text.textContent = `${Math.round(volume)}%`;

		const timers = getOverlayTimerState(element);
		clearOverlayTimers(timers);

		element.style.visibility = 'visible';
		timers.frame = requestAnimationFrame(() => {
			timers.frame = null;
			if (element.isConnected) setOverlayVisualState(element, true);
		});

		timers.durationTimer = setTimeout(() => {
			timers.durationTimer = null;
			if (!element.isConnected) return;
			setOverlayVisualState(element, false);
			timers.hideTimer = setTimeout(() => {
				timers.hideTimer = null;
				if (element.isConnected) element.style.visibility = 'hidden';
			}, OVERLAY_HIDE_TRANSITION_MS);
		}, settings.overlayDuration);
	}

	function safeShowOverlay(player, volume, muted) {
		try {
			showOverlay(player, volume, muted);
		} catch (error) {
			console.warn(`${LOG_PREFIX} Não foi possível exibir o indicador de volume:`, error);
		}
	}

	function hideAllOverlays() {
		for (const element of document.querySelectorAll(OVERLAY_SELECTOR)) {
			clearOverlayTimers(getOverlayTimerState(element));
			setOverlayVisualState(element, false);
			element.style.visibility = 'hidden';
		}
	}

	function isPlainRecord(value) {
		return Boolean(value && typeof value === 'object' && !Array.isArray(value));
	}

	function isRecognizedVolumeData(data) {
		if (!isPlainRecord(data)) return false;
		if (typeof data.volume !== 'number' || !Number.isFinite(data.volume) || data.volume < 0 || data.volume > 100) return false;
		return data.muted === undefined || typeof data.muted === 'boolean';
	}

	function writeYouTubeVolumePreference(storage, volume, muted, storageType) {
		const raw = storage.getItem(YOUTUBE_VOLUME_STORAGE_KEY);
		if (raw === null) return VOLUME_WRITE_RESULT.ABSENT;

		let envelope;
		try {
			envelope = JSON.parse(raw);
		} catch {
			return VOLUME_WRITE_RESULT.UNRECOGNIZED;
		}
		if (!isPlainRecord(envelope) || !Object.prototype.hasOwnProperty.call(envelope, 'data')) {
			return VOLUME_WRITE_RESULT.UNRECOGNIZED;
		}

		const dataAsString = typeof envelope.data === 'string';
		let previousData;
		if (dataAsString) {
			try {
				previousData = JSON.parse(envelope.data);
			} catch {
				return VOLUME_WRITE_RESULT.UNRECOGNIZED;
			}
		} else {
			previousData = envelope.data;
		}
		if (!isRecognizedVolumeData(previousData)) return VOLUME_WRITE_RESULT.UNRECOGNIZED;

		const now = Date.now();
		const updatedData = { ...previousData, volume };
		if (typeof muted === 'boolean') updatedData.muted = muted;
		envelope.data = dataAsString ? JSON.stringify(updatedData) : updatedData;
		envelope.creation = now;
		if (storageType === 'local') envelope.expiration = now + YOUTUBE_VOLUME_STORAGE_TTL_MS;
		storage.setItem(YOUTUBE_VOLUME_STORAGE_KEY, JSON.stringify(envelope));
		return VOLUME_WRITE_RESULT.WRITTEN;
	}

	function createYouTubeVolumePreference(storage, volume, muted, storageType) {
		const now = Date.now();
		const envelope = { data: JSON.stringify(typeof muted === 'boolean' ? { volume, muted } : { volume }) };
		if (storageType === 'local') envelope.expiration = now + YOUTUBE_VOLUME_STORAGE_TTL_MS;
		envelope.creation = now;
		storage.setItem(YOUTUBE_VOLUME_STORAGE_KEY, JSON.stringify(envelope));
	}

	function warnVolumeStorageOnce(storageType, message, error) {
		if (warnedVolumeStorageTypes.has(storageType)) return;
		warnedVolumeStorageTypes.add(storageType);
		if (error === undefined) console.warn(`${LOG_PREFIX} ${message}`);
		else console.warn(`${LOG_PREFIX} ${message}`, error);
	}

	function persistYouTubeVolumePreference(volume, muted) {
		const numericVolume = Number(volume);
		if (!Number.isFinite(numericVolume)) return false;
		const safeVolume = clamp(Math.round(numericVolume), 0, 100);
		const safeMuted = typeof muted === 'boolean' ? muted : null;
		const getStorage = storageType => (storageType === 'local' ? window.localStorage : window.sessionStorage);
		const absentTypes = [];
		let foundUnrecognized = false;
		let saved = false;

		for (const storageType of ['local', 'session']) {
			try {
				const storage = getStorage(storageType);
				const result = writeYouTubeVolumePreference(storage, safeVolume, safeMuted, storageType);
				if (result === VOLUME_WRITE_RESULT.WRITTEN) {
					saved = true;
					warnedVolumeStorageTypes.delete(storageType);
				} else if (result === VOLUME_WRITE_RESULT.ABSENT) {
					absentTypes.push(storageType);
				} else if (result === VOLUME_WRITE_RESULT.UNRECOGNIZED) {
					foundUnrecognized = true;
					warnVolumeStorageOnce(storageType, `O formato de yt-player-volume no ${storageType}Storage não foi reconhecido; a preferência foi preservada sem alteração.`);
				}
			} catch (error) {
				warnVolumeStorageOnce(storageType, `Não foi possível atualizar yt-player-volume no ${storageType}Storage:`, error);
			}
		}

		if (foundUnrecognized) return saved;
		for (const storageType of absentTypes) {
			try {
				createYouTubeVolumePreference(getStorage(storageType), safeVolume, safeMuted, storageType);
				saved = true;
				warnedVolumeStorageTypes.delete(storageType);
			} catch (error) {
				warnVolumeStorageOnce(storageType, `Não foi possível criar yt-player-volume no ${storageType}Storage:`, error);
			}
		}
		return saved;
	}

	function schedulePersistYouTubeVolumePreference(volume, player) {
		pendingVolumePreference = { volume, player };
		if (persistVolumeTimer !== null) clearTimeout(persistVolumeTimer);
		persistVolumeTimer = setTimeout(flushPendingVolumePreference, PERSIST_DEBOUNCE_MS);
	}

	function flushPendingVolumePreference() {
		if (persistVolumeTimer !== null) {
			clearTimeout(persistVolumeTimer);
			persistVolumeTimer = null;
		}
		if (!pendingVolumePreference) return false;
		const { volume, player } = pendingVolumePreference;
		pendingVolumePreference = null;
		return persistYouTubeVolumePreference(volume, readPlayerMuted(player));
	}

	function resetWheelAccumulator() {
		wheelAccumulatedPixels = 0;
		wheelLastEventAt = 0;
	}

	function getWheelDirection(event) {
		return event.deltaY < 0 ? 1 : -1;
	}

	function consumeWheelStep(event, now = Date.now()) {
		const direction = getWheelDirection(event);
		if (event.deltaMode !== 0 || Math.abs(event.deltaY) >= WHEEL_NOTCH_MIN_PIXELS) {
			resetWheelAccumulator();
			return direction;
		}
		const upPixels = -event.deltaY;
		if (now - wheelLastEventAt > WHEEL_IDLE_RESET_MS || Math.sign(upPixels) !== Math.sign(wheelAccumulatedPixels)) {
			wheelAccumulatedPixels = 0;
		}
		wheelLastEventAt = now;
		wheelAccumulatedPixels += upPixels;
		if (Math.abs(wheelAccumulatedPixels) < WHEEL_PIXELS_PER_STEP) return 0;
		wheelAccumulatedPixels -= Math.sign(wheelAccumulatedPixels) * WHEEL_PIXELS_PER_STEP;
		return direction;
	}

	function trySetPlayerVolume(player, targetVolume) {
		try {
			player.setVolume(targetVolume);
		} catch (error) {
			return { applied: false, confirmedVolume: null, error };
		}
		try {
			const reportedVolume = player.getVolume();
			return { applied: true, confirmedVolume: Number.isFinite(reportedVolume) ? reportedVolume : null, error: null };
		} catch (error) {
			return { applied: true, confirmedVolume: null, error };
		}
	}

	function consumeWheelEvent(event) {
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	function handleWheel(event) {
		if (event.deltaY === 0) return;
		if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
		if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
		if (isFromSettingsUi(event)) return;

		const player = getPlayerFromEvent(event);
		if (!player) return;
		const videoId = getVideoId(player);
		if (!videoId) return;
		if (resolveThumbsWheelMode(player)) {
			resetWheelAccumulator();
			return;
		}

		let currentVolume;
		try {
			currentVolume = player.getVolume();
		} catch (error) {
			console.warn(`${LOG_PREFIX} Não foi possível ler o volume do player:`, error);
			return;
		}
		if (!Number.isFinite(currentVolume)) return;

		const direction = getWheelDirection(event);
		const atLimit = direction > 0 ? currentVolume >= 100 : currentVolume <= 0;
		if (atLimit) {
			const completedStep = consumeWheelStep(event) !== 0;
			consumeWheelEvent(event);
			markManualVolumeInteraction(videoId);
			const wasMuted = readPlayerMuted(player);
			const isMuted = direction > 0 && completedStep ? unmutePlayer(player) : wasMuted;
			if (isMuted !== wasMuted) schedulePersistYouTubeVolumePreference(currentVolume, player);
			safeShowOverlay(player, currentVolume, isMuted);
			return;
		}

		const step = consumeWheelStep(event);
		if (step === 0) {
			consumeWheelEvent(event);
			return;
		}

		const newVolume = clamp(currentVolume + step * settings.volumeStep, 0, 100);
		const result = trySetPlayerVolume(player, newVolume);
		if (!result.applied) {
			console.warn(`${LOG_PREFIX} Não foi possível alterar o volume do player:`, result.error);
			return;
		}

		const { confirmedVolume } = result;
		if (confirmedVolume === null) {
			console.warn(`${LOG_PREFIX} Não foi possível confirmar o volume aplicado:`, result.error ?? 'valor não numérico');
			consumeWheelEvent(event);
			markManualVolumeInteraction(videoId);
			safeShowOverlay(player, newVolume, readPlayerMuted(player));
			return;
		}
		if (Math.abs(confirmedVolume - currentVolume) < VOLUME_CHANGE_EPSILON) {
			console.warn(`${LOG_PREFIX} O player não confirmou a alteração solicitada; o evento wheel não será consumido.`);
			return;
		}

		consumeWheelEvent(event);
		markManualVolumeInteraction(videoId);

		const isMuted = direction > 0 ? unmutePlayer(player) : readPlayerMuted(player);
		schedulePersistYouTubeVolumePreference(confirmedVolume, player);
		safeShowOverlay(player, confirmedVolume, isMuted);
	}

	function cancelDefaultVolumeRetry() {
		if (defaultVolumeRetryTimer !== null) {
			clearTimeout(defaultVolumeRetryTimer);
			defaultVolumeRetryTimer = null;
		}
	}

	function isPlayerOfVideo(player, videoId) {
		return player === findPrimaryPlayer() || getPlayerVideoId(player) === videoId;
	}

	function applyDefaultVolume(token, videoId, attempts = 0) {
		cancelDefaultVolumeRetry();
		if (token !== defaultVolumeToken) return;
		if (getVideoId() !== videoId) return;
		if (!settings.enableDefaultVolume) return;

		const player = getCurrentPlayer();
		if (isUsablePlayer(player) && isPlayerOfVideo(player, videoId)) {
			const { confirmedVolume } = trySetPlayerVolume(player, settings.defaultVolume);
			if (confirmedVolume !== null &&
				Math.abs(confirmedVolume - settings.defaultVolume) <= DEFAULT_VOLUME_TOLERANCE) {
				lastDefaultVideoId = videoId;
				return;
			}
		}

		if (attempts < DEFAULT_VOLUME_MAX_ATTEMPTS) {
			defaultVolumeRetryTimer = setTimeout(() => {
				applyDefaultVolume(token, videoId, attempts + 1);
			}, DEFAULT_VOLUME_RETRY_MS);
		}
	}

	function startDefaultVolume(token, attempts = 0) {
		cancelDefaultVolumeRetry();
		if (token !== defaultVolumeToken) return;
		const videoId = getVideoId();
		if (videoId !== lastDefaultVideoId) lastDefaultVideoId = null;
		if (!settings.enableDefaultVolume) return;
		if (videoId) {
			if (lastDefaultVideoId === null) applyDefaultVolume(token, videoId);
			return;
		}
		if (attempts < DEFAULT_VOLUME_MAX_ATTEMPTS) {
			defaultVolumeRetryTimer = setTimeout(() => {
				startDefaultVolume(token, attempts + 1);
			}, DEFAULT_VOLUME_RETRY_MS);
		}
	}

	function handleNavigationStart() {
		flushPendingVolumePreference();
		invalidateCurrentPlayerCache();
		resetWheelAccumulator();
		hideAllOverlays();
		hideHoverControls();
		resetFullscreenThumbsMode();
		cancelDefaultVolumeRetry();
		defaultVolumeToken++;
	}

	function handleNavigationFinish() {
		invalidateCurrentPlayerCache();
		hideAllOverlays();
		resetFullscreenThumbsMode();
		cancelDefaultVolumeRetry();
		startDefaultVolume(++defaultVolumeToken);
	}

	recordLoadedVersion();
	GM_registerMenuCommand('Configurações do controle de volume', handleSettingsMenu);
	window.addEventListener('wheel', handleWheel, { capture: true, passive: false });
	document.addEventListener('click', handleDocumentClick, { capture: true });
	document.addEventListener('pointerdown', handleUserVolumeInteraction, { capture: true });
	document.addEventListener('keydown', handleSettingsShortcut, { capture: true });
	document.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true });
	document.addEventListener('volumechange', handleVolumeChange, { capture: true });
	document.addEventListener('keydown', handleUserVolumeInteraction, { capture: true });
	document.addEventListener('keydown', handleFullscreenThumbsShortcut, { capture: true });
	window.addEventListener('scroll', handleWindowScroll, { capture: true, passive: true });
	window.addEventListener('pagehide', flushPendingVolumePreference);
	document.addEventListener('fullscreenchange', handleFullscreenChange);
	for (const type of NAVIGATION_START_EVENTS) window.addEventListener(type, handleNavigationStart);
	for (const type of NAVIGATION_FINISH_EVENTS) window.addEventListener(type, handleNavigationFinish);
	handleNavigationFinish();
})();
