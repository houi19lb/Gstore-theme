/**
 * Gstore - Quick action de atendimento (Telegram + Chat do site/Chatwoot)
 *
 * - Mantem o link do Telegram dinamico a partir da top bar (sem hardcode)
 * - Fallback seguro: se a bridge do plugin nao existir, Telegram continua funcional
 * - Modal "fake" para Chatwoot (estrategia A): tema controla moldura/overlay e aciona o widget
 */
(function () {
	'use strict';

	var CONFIG = window.gstoreSupportQuickAction || {};
	var TEXTS = CONFIG.texts || {};
	var STORAGE_KEY = (CONFIG.storageKey || 'gstore_support_preference').toString();
	var CHAT_PREF_VALUE = (CONFIG.chatPreferenceValue || 'chat_site').toString();
	var CHAT_UI_STRATEGY = (CONFIG.uiStrategy || 'A').toString().toUpperCase();
	var SITE_CONTACT_MESSAGE = (CONFIG.siteContactMessage || 'Olá, eu vim através do site e gostaria de mais informações.').toString();
	var SITE_TELEGRAM_MESSAGE = (CONFIG.siteTelegramMessage || 'Olá, eu vim através do site e gostaria de mais informações.').toString();

	var FLOAT_ID = 'gstore-support-float';
	var FLOAT_CLASS = 'Gstore-support-float';
	var FLOAT_LEGACY_CLASS = 'Gstore-telegram-float';
	var SELECTOR_MODAL_ID = 'gstore-support-selector-modal';
	var PEEK_ID = 'gstore-support-peek';
	var PEEK_CLASS = 'Gstore-support-peek';
	var PEEK_ACTIVE_CLASS = 'is-peeking';
	var CHAT_MODAL_ID = 'gstore-support-chat-modal';
	var BODY_MODAL_CLASS = 'gstore-support-modal-open';
	var BODY_CHAT_CLASS = 'gstore-support-chat-open';
	var AGE_MODAL_ID = 'gstore-age-modal';
	var BODY_AGE_MODAL_CLASS = 'gstore-age-modal-open';
	var BODY_CHATWOOT_WIDGET_OPEN_CLASS = 'gstore-chatwoot-widget-open';

	var MINI_CART_DRAWER_SELECTOR = '.wc-block-mini-cart__drawer';
	var MINI_CART_OVERLAY_SELECTOR = '.wc-block-components-drawer__screen-overlay';
	var READY_EVENT_NAMES = [
		'gstore:chatwoot:ready',
		'gstore-chatwoot-ready',
		'gstore:support:chat-ready',
		'gstore-support-chat-ready',
		'chatwoot:ready',
		'chatwoot-ready',
		'chatwoot:widget-ready'
	];

	var state = {
		chatReady: false,
		preferredChannel: null,
		telegramLink: null,
		activeModal: null,
		quickActionConfig: null
	};

	function demojibakePt(value) {
		if (typeof value !== 'string' || value.indexOf('Ã') === -1) return value;
		return value
			.replace(/ÃƒÂ£/g, '\u00e3')
			.replace(/ÃƒÂµ/g, '\u00f5')
			.replace(/ÃƒÂ¡/g, '\u00e1')
			.replace(/ÃƒÂ©/g, '\u00e9')
			.replace(/ÃƒÂ­/g, '\u00ed')
			.replace(/ÃƒÂ³/g, '\u00f3')
			.replace(/ÃƒÂº/g, '\u00fa')
			.replace(/ÃƒÂ§/g, '\u00e7')
			.replace(/Ã£/g, '\u00e3')
			.replace(/Ãµ/g, '\u00f5')
			.replace(/Ã¡/g, '\u00e1')
			.replace(/Ã©/g, '\u00e9')
			.replace(/Ã­/g, '\u00ed')
			.replace(/Ã³/g, '\u00f3')
			.replace(/Ãº/g, '\u00fa')
			.replace(/Ã§/g, '\u00e7');
	}

	function normalizeTextMap(map) {
		if (!map || typeof map !== 'object') return map;
		for (var key in map) {
			if (Object.prototype.hasOwnProperty.call(map, key)) {
				map[key] = demojibakePt(map[key]);
			}
		}
		return map;
	}

	normalizeTextMap(TEXTS);

	function text(key, fallback) {
		if (TEXTS && typeof TEXTS[key] === 'string' && TEXTS[key]) return TEXTS[key];
		return fallback;
	}

	function normalizeText(str) {
		return (str || '').toString().trim().toLowerCase();
	}

	function isValidHref(href) {
		if (!href) return false;
		var h = normalizeText(href);
		if (h === '#' || h === '#0') return false;
		if (h.indexOf('javascript:') === 0) return false;
		if (h.indexOf('{{') !== -1 || h.indexOf('}}') !== -1) return false;
		return true;
	}

	function withSiteContactMessage(href, channel) {
		if (!isValidHref(href)) return href;
		try {
			var url = new URL(href);
			if (url.protocol !== 'https:') return href;
			var host = url.hostname.toLowerCase();
			if (channel === 'whatsapp') {
				if (['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].indexOf(host) === -1) return href;
			} else if (channel === 'telegram') {
				if (['t.me', 'telegram.me'].indexOf(host) === -1 || !/^\/[a-zA-Z0-9_]+\/?$/.test(url.pathname)) return href;
			} else {
				return href;
			}
			url.searchParams.set('text', channel === 'whatsapp' ? SITE_CONTACT_MESSAGE : SITE_TELEGRAM_MESSAGE);
			return url.toString();
		} catch (e) {
			return href;
		}
	}

	function safeJsonParse(value) {
		try {
			return JSON.parse(value);
		} catch (e) {
			return null;
		}
	}

	function canUseStorage() {
		try {
			var key = '__gstore_support_test__';
			window.localStorage.setItem(key, '1');
			window.localStorage.removeItem(key);
			return true;
		} catch (e) {
			return false;
		}
	}

	function readLocalPreference() {
		if (!canUseStorage()) return null;
		var raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return null;

		var parsed = safeJsonParse(raw);
		if (parsed && parsed.channel === CHAT_PREF_VALUE) return CHAT_PREF_VALUE;
		if (raw === CHAT_PREF_VALUE) return CHAT_PREF_VALUE;
		return null;
	}

	function writeLocalPreference(channel) {
		if (!canUseStorage()) return;
		try {
			if (channel === CHAT_PREF_VALUE) {
				window.localStorage.setItem(
					STORAGE_KEY,
					JSON.stringify({
						channel: CHAT_PREF_VALUE,
						updatedAt: Date.now()
					})
				);
				return;
			}
			window.localStorage.removeItem(STORAGE_KEY);
		} catch (e) {
			// Silencioso: armazenamento pode falhar em modo privado/restrito.
		}
	}

	function emitEvent(name, detail) {
		try {
			window.dispatchEvent(
				new CustomEvent(name, {
					detail: detail || {}
				})
			);
		} catch (e) {
			// Fallback para browsers sem CustomEvent constructor.
			try {
				var evt = document.createEvent('CustomEvent');
				evt.initCustomEvent(name, false, false, detail || {});
				window.dispatchEvent(evt);
			} catch (e2) {
				// Sem suporte.
			}
		}
	}

	function getBridge() {
		if (window.GstoreSupportBridge) return window.GstoreSupportBridge;
		if (window.gstoreSupportBridge) return window.gstoreSupportBridge;
		if (window.GSTORE && window.GSTORE.supportBridge) return window.GSTORE.supportBridge;
		return null;
	}

	function callBridge(methodNames, args) {
		var bridge = getBridge();
		if (!bridge) return { ok: false };

		var names = Array.isArray(methodNames) ? methodNames : [methodNames];
		for (var i = 0; i < names.length; i++) {
			var name = names[i];
			if (typeof bridge[name] === 'function') {
				try {
					return { ok: true, value: bridge[name].apply(bridge, args || []) };
				} catch (e) {
					return { ok: false, error: e };
				}
			}
		}
		return { ok: false };
	}

	function getBridgeQuickActionConfig() {
		var viaMethod = callBridge(['getQuickActionConfig'], []);
		if (viaMethod.ok && viaMethod.value && typeof viaMethod.value === 'object') {
			return viaMethod.value;
		}

		var bridge = getBridge();
		if (bridge && bridge.quickAction && typeof bridge.quickAction === 'object') {
			return bridge.quickAction;
		}

		return null;
	}

	function syncQuickActionConfigFromBridge() {
		var qa = getBridgeQuickActionConfig() || (window.gstoreChatwootBridgeConfig && window.gstoreChatwootBridgeConfig.quickAction);
		if (!qa || typeof qa !== 'object') return false;

		state.quickActionConfig = qa;
		if (isValidHref(qa.telegramUrl)) {
			state.telegramLink = qa.telegramUrl;
		}
		return true;
	}

	function getEffectiveQuickActionConfig() {
		return state.quickActionConfig && typeof state.quickActionConfig === 'object'
			? state.quickActionConfig
			: null;
	}

	function getEffectiveQuickActionType() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && typeof qa.effectiveType === 'string' && qa.effectiveType) {
			return qa.effectiveType;
		}
		return 'selector';
	}

	function getEffectiveQuickActionChannel() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && typeof qa.effectiveChannel === 'string' && qa.effectiveChannel) {
			return qa.effectiveChannel;
		}
		return getEffectiveQuickActionType();
	}

	function getEnabledChannels() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && Array.isArray(qa.enabledChannels)) return qa.enabledChannels;
		var channel = getEffectiveQuickActionChannel();
		if (channel === 'both') return ['whatsapp', 'telegram'];
		if (channel === 'chatwoot') return ['chatwoot', 'telegram'];
		return channel === 'none' ? [] : [channel];
	}

	function getQuickActionDisplayMode() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && qa.display === 'icon_only') return 'icon_only';
		return 'icon_label';
	}

	function getQuickActionLabel() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && typeof qa.effectiveLabel === 'string' && qa.effectiveLabel.trim()) {
			return qa.effectiveLabel.trim();
		}
		return null;
	}

	function getQuickActionIconKind() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && typeof qa.effectiveIcon === 'string' && qa.effectiveIcon) {
			return qa.effectiveIcon;
		}
		var channel = getEffectiveQuickActionChannel();
		if (channel === 'whatsapp') return 'whatsapp';
		return channel === 'telegram' ? 'telegram' : 'chat';
	}

	function detectChatReady() {
		var qa = getEffectiveQuickActionConfig();
		if (qa && qa.chatwootEnabled === false) {
			return false;
		}

		var bridge = getBridge();
		if (bridge) {
			if (typeof bridge.isChatReady === 'function') {
				try {
					return !!bridge.isChatReady();
				} catch (e) {}
			}
			if (typeof bridge.isReady === 'function') {
				try {
					return !!bridge.isReady('chat');
				} catch (e2) {}
			}
			if (bridge.chatReady === true || bridge.isChatwootReady === true || bridge.ready === true) {
				return true;
			}
		}

		if (window.$chatwoot && typeof window.$chatwoot.toggle === 'function') return true;
		return false;
	}

	function openChatEngine() {
		var bridgeResult = callBridge(
			['openChat', 'openChatwoot', 'showChat', 'open'],
			[
				{
					presentation: 'modal-shell',
					strategy: CHAT_UI_STRATEGY
				}
			]
		);
		if (bridgeResult.ok) return true;

		if (window.$chatwoot && typeof window.$chatwoot.toggle === 'function') {
			try {
				window.$chatwoot.toggle('open');
				return true;
			} catch (e) {}
			try {
				window.$chatwoot.toggle();
				return true;
			} catch (e2) {}
		}

		emitEvent('gstore:support:open-chat', { strategy: CHAT_UI_STRATEGY });
		return false;
	}

	function closeChatEngine() {
		var bridgeResult = callBridge(
			['closeChat', 'closeChatwoot', 'hideChat', 'close'],
			[
				{
					presentation: 'modal-shell',
					strategy: CHAT_UI_STRATEGY
				}
			]
		);
		if (bridgeResult.ok) return true;

		if (window.$chatwoot && typeof window.$chatwoot.toggle === 'function') {
			try {
				window.$chatwoot.toggle('close');
				return true;
			} catch (e) {}
		}

		emitEvent('gstore:support:close-chat', { strategy: CHAT_UI_STRATEGY });
		return false;
	}

	function getPreferredChannel() {
		var fromBridge = callBridge(['getPreferredChannel', 'getPreference'], []);
		if (fromBridge.ok && fromBridge.value === CHAT_PREF_VALUE) return CHAT_PREF_VALUE;
		return readLocalPreference();
	}

	function persistPreferredChannel(channel) {
		state.preferredChannel = channel === CHAT_PREF_VALUE ? CHAT_PREF_VALUE : null;

		callBridge(
			['setPreferredChannel', 'setPreference'],
			[state.preferredChannel, { source: 'theme-quick-action' }]
		);

		if (!state.preferredChannel) {
			callBridge(['resetPreference'], [{ source: 'theme-quick-action' }]);
		}

		writeLocalPreference(state.preferredChannel);
		updateQuickActionPresentation();
	}

	function pickTelegramLink(anchors) {
		if (!anchors || !anchors.length) return null;

		for (var i = 0; i < anchors.length; i++) {
			var byAria = anchors[i];
			var aria = normalizeText(byAria.getAttribute('aria-label'));
			if (aria === 'telegram') return byAria;
		}

		for (var j = 0; j < anchors.length; j++) {
			var byText = anchors[j];
			var txt = normalizeText(byText.textContent);
			if (txt.indexOf('telegram') !== -1) return byText;
		}

		return null;
	}

	function findTelegramAnchor() {
		var scope =
			document.querySelector('.Gstore-top-bar__contacts') ||
			document.querySelector('.Gstore-top-bar__contact') ||
			document.querySelector('.Gstore-top-bar');

		if (!scope) return null;
		var anchors = scope.querySelectorAll('a.Gstore-top-bar__link:not(.Gstore-top-bar__link--extra)');
		return pickTelegramLink(anchors);
	}

	function chatFloatIconSvg() {
		return (
			'<svg class="Gstore-support-float__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
			'<path d="M12 2C6.478 2 2 6.145 2 11.258c0 2.911 1.452 5.507 3.72 7.202V22l3.22-1.763c.97.27 2.002.413 3.06.413 5.523 0 10-4.145 10-9.258C22 6.145 17.523 2 12 2zm-4.1 8.9h8.2a.9.9 0 1 1 0 1.8H7.9a.9.9 0 1 1 0-1.8zm0-3.4h8.2a.9.9 0 1 1 0 1.8H7.9a.9.9 0 1 1 0-1.8z"/>' +
			'</svg>'
		);
	}

	function telegramFloatIconSvg() {
		return (
			'<svg class="Gstore-support-float__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
			'<path d="M21.4 4.6a1.4 1.4 0 0 0-1.45-.22L4.17 10.84a1.5 1.5 0 0 0 .1 2.81l4.2 1.47 1.47 4.2a1.5 1.5 0 0 0 2.81.08l6.86-15.33a1.4 1.4 0 0 0-.21-1.47zM9.35 14.65l-.7 3.15-1.1-3.15 7.6-6.7-5.8 6.7z"/>' +
			'</svg>'
		);
	}

	function whatsappFloatIconSvg() {
		return (
			'<svg class="Gstore-support-float__icon" viewBox="0 0 448 512" aria-hidden="true" focusable="false">' +
			'<path d="M380.9 97.1C339 55.1 283.2 32 223.9 32 101.5 32 1.9 131.6 1.9 254c0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1C346.2 476.1 448 376.5 448 254.1c0-59.3-25.2-115-67.1-157zM223.9 438.7c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7C49.1 322.8 39.4 288.9 39.4 254c0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3s19.9 53.7 22.6 57.4c2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z"/>' +
			'</svg>'
		);
	}

	function supportFloatIconSvg(kind) {
		if (kind === 'whatsapp') return whatsappFloatIconSvg();
		return kind === 'telegram' ? telegramFloatIconSvg() : chatFloatIconSvg();
	}

	function closeIconSvg() {
		return (
			'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
			'<path d="M6.7 5.3a1 1 0 0 0-1.4 1.4L10.6 12l-5.3 5.3a1 1 0 1 0 1.4 1.4l5.3-5.3 5.3 5.3a1 1 0 0 0 1.4-1.4L13.4 12l5.3-5.3a1 1 0 0 0-1.4-1.4L12 10.6 6.7 5.3z"/>' +
			'</svg>'
		);
	}

	function ensureQuickActionButton() {
		var existing = document.getElementById(FLOAT_ID);
		if (existing) return existing;

		var button = document.createElement('button');
		button.type = 'button';
		button.id = FLOAT_ID;
		button.className = FLOAT_CLASS + ' ' + FLOAT_LEGACY_CLASS;
		button.setAttribute('aria-haspopup', 'dialog');
		button.setAttribute('aria-label', text('openSupport', 'Atendimento'));
		button.setAttribute('title', text('openSupport', 'Atendimento'));
		button.innerHTML =
			'<span class="Gstore-support-float__icon-wrap">' + supportFloatIconSvg(getQuickActionIconKind()) + '</span>' +
			'<span class="Gstore-support-float__label"></span>';

		button.addEventListener('click', onQuickActionClick);
		document.body.appendChild(button);
		document.body.classList.add('gstore-support-quick-action-mounted');
		if (document.documentElement) {
			document.documentElement.classList.add('gstore-support-quick-action-mounted');
		}
		return button;
	}

	function getPeekImageUrl() {
		var qa = getEffectiveQuickActionConfig();
		var url = qa && typeof qa.peekImageUrl === 'string' && qa.peekImageUrl ? qa.peekImageUrl : CONFIG.peekImageUrl;
		return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : '';
	}

	function escapeAttr(value) {
		return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	}

	// Imagem surpresa: sobe por tras do botao no hover e "segura" a caixa do seletor.
	function positionPeek() {
		var peek = document.getElementById(PEEK_ID);
		var button = document.getElementById(FLOAT_ID);
		if (!peek || !button) return;
		var rect = button.getBoundingClientRect();
		if (!rect.width) return;
		var width = peek.offsetWidth || 0;
		var left = rect.left + (rect.width / 2) - (width / 2);
		var maxLeft = Math.max(8, window.innerWidth - width - 8);
		peek.style.left = Math.min(Math.max(8, left), maxLeft) + 'px';
		peek.style.top = (rect.top + (rect.height / 2) - peek.offsetHeight) + 'px';
	}

	function setPeekActive(active) {
		var peek = document.getElementById(PEEK_ID);
		if (!peek) return;
		if (active) positionPeek();
		peek.classList.toggle(PEEK_ACTIVE_CLASS, !!active);
	}

	function ensurePeek() {
		var url = getPeekImageUrl();
		var peek = document.getElementById(PEEK_ID);
		var panel = document.querySelector('#' + SELECTOR_MODAL_ID + ' .Gstore-support-modal__panel');
		var panelPeek = panel ? panel.querySelector('.Gstore-support-modal__peek') : null;

		if (!url) {
			if (peek) peek.parentNode.removeChild(peek);
			if (panelPeek) panelPeek.parentNode.removeChild(panelPeek);
			return;
		}

		var imgHtml = '<img src="' + escapeAttr(url) + '" alt="" decoding="async" draggable="false">';
		if (!peek) {
			peek = document.createElement('div');
			peek.id = PEEK_ID;
			peek.className = PEEK_CLASS;
			peek.setAttribute('aria-hidden', 'true');
			peek.innerHTML = imgHtml;
			document.body.appendChild(peek);

			var button = document.getElementById(FLOAT_ID);
			if (button && !button.__gstorePeekBound) {
				button.__gstorePeekBound = true;
				button.addEventListener('mouseenter', function () { setPeekActive(true); });
				button.addEventListener('mouseleave', function () { setPeekActive(false); });
				button.addEventListener('focus', function () { setPeekActive(true); });
				button.addEventListener('blur', function () { setPeekActive(false); });
				window.addEventListener('resize', positionPeek);
			}
		} else {
			var currentImg = peek.querySelector('img');
			if (currentImg && currentImg.getAttribute('src') !== url) currentImg.setAttribute('src', url);
		}

		if (panel && !panelPeek) {
			panelPeek = document.createElement('div');
			panelPeek.className = 'Gstore-support-modal__peek';
			panelPeek.setAttribute('aria-hidden', 'true');
			panelPeek.innerHTML = imgHtml;
			panel.insertBefore(panelPeek, panel.firstChild);
		} else if (panelPeek) {
			var panelImg = panelPeek.querySelector('img');
			if (panelImg && panelImg.getAttribute('src') !== url) panelImg.setAttribute('src', url);
		}
		if (panel) panel.classList.add('has-peek');
	}

	function ensureSelectorModal() {
		var existing = document.getElementById(SELECTOR_MODAL_ID);
		if (existing) return existing;

		var modal = document.createElement('div');
		modal.id = SELECTOR_MODAL_ID;
		modal.className = 'Gstore-support-modal';
		modal.setAttribute('aria-hidden', 'true');
		var channels = getEnabledChannels();
		var hasChat = channels.indexOf('chatwoot') !== -1;
		var hasWhatsApp = channels.indexOf('whatsapp') !== -1;
		var hasTelegram = channels.indexOf('telegram') !== -1;
		modal.innerHTML =
			'<div class="Gstore-support-modal__backdrop" data-action="close"></div>' +
			'<div class="Gstore-support-modal__panel" role="dialog" aria-modal="true" aria-labelledby="gstore-support-selector-title">' +
			'<button type="button" class="Gstore-support-modal__close" data-action="close" aria-label="' + text('close', 'Fechar') + '">' + closeIconSvg() + '</button>' +
			'<div class="Gstore-support-modal__body">' +
			'<p class="Gstore-support-modal__eyebrow">' + text('selectorEyebrow', 'Atendimento') + '</p>' +
			'<h3 id="gstore-support-selector-title" class="Gstore-support-modal__title">' + text('selectorTitle', 'Como prefere falar com a gente?') + '</h3>' +
			'<p class="Gstore-support-modal__text">' + (hasChat ? text('selectorText', 'Escolha o canal. Se optar pelo chat do site, o botão passa a abrir o chat direto.') : text('selectorExternalText', 'Escolha como prefere falar com a gente.')) + '</p>' +
			'<div class="Gstore-support-modal__options">' +
			(hasChat ? '<button type="button" class="Gstore-support-option" data-channel="chat">' +
			'<span class="Gstore-support-option__title">' + text('chatTitle', 'Chat do site') + '</span>' +
			'<span class="Gstore-support-option__desc" data-chat-status></span>' +
			'</button>' : '') +
			(hasWhatsApp ? '<button type="button" class="Gstore-support-option" data-channel="whatsapp"><span class="Gstore-support-option__title">WhatsApp</span><span class="Gstore-support-option__desc">Abrir conversa no WhatsApp</span></button>' : '') +
			(hasTelegram ? '<button type="button" class="Gstore-support-option" data-channel="telegram">' +
			'<span class="Gstore-support-option__title">' + text('telegramTitle', 'Telegram') + '</span>' +
			'<span class="Gstore-support-option__desc">' + text('telegramDesc', 'Abrir grupo oficial no Telegram') + '</span>' +
			'</button>' : '') +
			'</div>' +
			'</div>' +
			'</div>';

		modal.addEventListener('click', onModalClick);
		document.body.appendChild(modal);
		ensurePeek();
		return modal;
	}

	function ensureChatShellModal() {
		var existing = document.getElementById(CHAT_MODAL_ID);
		if (existing) return existing;

		var modal = document.createElement('div');
		modal.id = CHAT_MODAL_ID;
		modal.className = 'Gstore-support-chat-shell';
		modal.setAttribute('aria-hidden', 'true');
		modal.innerHTML =
			'<div class="Gstore-support-chat-shell__backdrop" data-action="close-chat"></div>' +
			'<div class="Gstore-support-chat-shell__frame" aria-hidden="true">' +
			'<div class="Gstore-support-chat-shell__header" role="dialog" aria-modal="true" aria-labelledby="gstore-support-chat-title">' +
			'<div class="Gstore-support-chat-shell__headings">' +
			'<p class="Gstore-support-chat-shell__eyebrow">' + text('chatEyebrow', 'Atendimento online') + '</p>' +
			'<h3 id="gstore-support-chat-title" class="Gstore-support-chat-shell__title">' + text('chatModalTitle', 'Chat do site') + '</h3>' +
			'</div>' +
			'<div class="Gstore-support-chat-shell__actions">' +
			'<button type="button" class="Gstore-support-chat-shell__link" data-action="change-channel">' + text('changeChannel', 'Trocar canal') + '</button>' +
			'<button type="button" class="Gstore-support-chat-shell__close" data-action="close-chat" aria-label="' + text('close', 'Fechar') + '">' + closeIconSvg() + '</button>' +
			'</div>' +
			'</div>' +
			'<div class="Gstore-support-chat-shell__body">' +
			'<p>' + text('chatModalHint', 'Abrindo o chat do site. Se o widget estiver carregando, aguarde alguns segundos.') + '</p>' +
			'</div>' +
			'</div>';

		modal.addEventListener('click', onModalClick);
		document.body.appendChild(modal);
		return modal;
	}

	function getSelectorModal() {
		return document.getElementById(SELECTOR_MODAL_ID) || ensureSelectorModal();
	}

	function getChatShellModal() {
		return document.getElementById(CHAT_MODAL_ID) || ensureChatShellModal();
	}

	function onModalClick(event) {
		var actionEl = event.target && event.target.closest ? event.target.closest('[data-action], [data-channel]') : null;
		if (!actionEl) return;

		var action = actionEl.getAttribute('data-action');
		var channel = actionEl.getAttribute('data-channel');

		if (channel === 'chat') {
			event.preventDefault();
			handleSelectChat();
			return;
		}

		if (channel === 'telegram') {
			event.preventDefault();
			handleSelectTelegram();
			return;
		}
		if (channel === 'whatsapp') {
			event.preventDefault();
			handleSelectWhatsApp();
			return;
		}

		if (action === 'close') {
			event.preventDefault();
			closeSelectorModal();
			return;
		}

		if (action === 'close-chat') {
			event.preventDefault();
			closeChatShellModal();
			return;
		}

		if (action === 'change-channel') {
			event.preventDefault();
			handleChangeChannel();
		}
	}

	function onQuickActionClick(event) {
		if (event) event.preventDefault();

		if (isAgeModalOpen()) {
			var confirmBtn = document.getElementById('gstore-age-confirm');
			if (confirmBtn && typeof confirmBtn.focus === 'function') {
				confirmBtn.focus();
			}
			return;
		}

		var channels = getEnabledChannels();
		if (channels.length === 1 && channels[0] === 'whatsapp') return handleSelectWhatsApp();
		if (channels.length === 1 && channels[0] === 'telegram') return handleSelectTelegram();
		if (channels.length === 1 && channels[0] === 'chatwoot' && state.chatReady) return handleSelectChat();
		if (!channels.length) return;

		openSelectorModal();
	}

	function updateQuickActionPresentation() {
		var button = document.getElementById(FLOAT_ID);
		if (!button) return;

		var labelEl = button.querySelector('.Gstore-support-float__label');
		var iconWrapEl = button.querySelector('.Gstore-support-float__icon-wrap');
		var channels = getEnabledChannels();
		var isDirectChat = channels.length === 1 && channels[0] === 'chatwoot' && state.preferredChannel === CHAT_PREF_VALUE;
		var iconKind = getQuickActionIconKind();
		var displayMode = getQuickActionDisplayMode();
		var configuredLabel = getQuickActionLabel();
		var isDirectWhatsApp = channels.length === 1 && channels[0] === 'whatsapp';
		var isDirectTelegram = channels.length === 1 && channels[0] === 'telegram';

		button.classList.toggle('is-direct-chat', !!isDirectChat);
		button.classList.toggle('is-direct-telegram', !!isDirectTelegram);
		button.classList.toggle('is-direct-whatsapp', !!isDirectWhatsApp);
		button.classList.toggle('is-chat-ready', !!state.chatReady);
		button.classList.toggle('is-icon-only', displayMode === 'icon_only');

		if (iconWrapEl) {
			iconWrapEl.innerHTML = supportFloatIconSvg(iconKind);
		}

		var ariaLabel;
		if (isDirectWhatsApp) {
			ariaLabel = configuredLabel || 'WhatsApp';
		} else if (isDirectTelegram) {
			ariaLabel = configuredLabel || text('telegramTitle', 'Telegram');
		} else if (isDirectChat) {
			ariaLabel = text('openChat', 'Abrir chat');
		} else {
			ariaLabel = configuredLabel || text('openSupport', 'Atendimento');
		}
		button.setAttribute('aria-label', ariaLabel);
		button.setAttribute('title', ariaLabel);
		button.setAttribute('aria-expanded', state.activeModal ? 'true' : 'false');

		if (labelEl) {
			labelEl.style.display = displayMode === 'icon_only' ? 'none' : '';
			if (isDirectWhatsApp) {
				labelEl.textContent = configuredLabel || 'WhatsApp';
			} else if (isDirectTelegram) {
				labelEl.textContent = configuredLabel || text('telegramTitle', 'Telegram');
			} else if (isDirectChat) {
				labelEl.textContent = text('openChat', 'Abrir chat');
			} else {
				labelEl.textContent = configuredLabel || text('openSupportShort', 'Atendimento');
			}
		}
	}

	function updateSelectorChatOptionStatus() {
		var modal = document.getElementById(SELECTOR_MODAL_ID);
		if (!modal) return;

		var chatBtn = modal.querySelector('[data-channel="chat"]');
		var statusEl = modal.querySelector('[data-chat-status]');
		if (!chatBtn || !statusEl) return;

		if (getEnabledChannels().indexOf('chatwoot') === -1) {
			chatBtn.disabled = true;
			chatBtn.classList.add('is-disabled');
			statusEl.textContent = text('chatDisabledDesc', 'Chat do site desativado no momento');
			return;
		}

		if (state.chatReady) {
			chatBtn.disabled = false;
			chatBtn.classList.remove('is-disabled');
			statusEl.textContent = text('chatReadyDesc', 'Atendimento dentro do site (abre direto nas próximas vezes)');
		} else {
			chatBtn.disabled = true;
			chatBtn.classList.add('is-disabled');
			statusEl.textContent = text('chatLoadingDesc', 'Carregando chat...');
		}
	}

	function setChatReady(ready) {
		var next = !!ready;
		if (state.chatReady === next) return;
		state.chatReady = next;
		updateSelectorChatOptionStatus();
		updateQuickActionPresentation();
	}

	function openSelectorModal() {
		// Trigger SDK pre-load so the chat option becomes available while the
		// user is looking at the selector (lazy load: SDK only loads on demand).
		if (getEnabledChannels().indexOf('chatwoot') !== -1 && !state.chatReady) {
			callBridge(['prepareSdk'], []);
			// Poll until SDK is ready so we can enable the "Chat do site" button.
			var readyPoll = window.setInterval(function () {
				if (detectChatReady()) {
					setChatReady(true);
					window.clearInterval(readyPoll);
				}
			}, 500);
			// Stop polling after 30s.
			window.setTimeout(function () { window.clearInterval(readyPoll); }, 30000);
		}

		var modal = getSelectorModal();
		closeChatShellModal(true);
		state.activeModal = 'selector';

		setPeekActive(false);
		modal.setAttribute('aria-hidden', 'false');
		document.body.classList.add(BODY_MODAL_CLASS);
		updateSelectorChatOptionStatus();
		updateQuickActionPresentation();

		var firstBtn = modal.querySelector('.Gstore-support-option:not(.is-disabled)');
		if (firstBtn && typeof firstBtn.focus === 'function') {
			window.setTimeout(function () {
				firstBtn.focus();
			}, 0);
		}
	}

	function closeSelectorModal(silent) {
		var modal = document.getElementById(SELECTOR_MODAL_ID);
		if (!modal) return;

		modal.setAttribute('aria-hidden', 'true');
		if (state.activeModal === 'selector') state.activeModal = null;
		syncBodyModalClasses();
		updateQuickActionPresentation();
		if (!silent) emitEvent('gstore:support:selector-closed', {});
	}

	function openChatShellModal() {
		if (!state.chatReady) {
			openSelectorModal();
			return;
		}

		closeSelectorModal(true);

		var modal = getChatShellModal();
		state.activeModal = 'chat';
		modal.setAttribute('aria-hidden', 'false');
		document.body.classList.add(BODY_MODAL_CLASS);
		document.body.classList.add(BODY_CHAT_CLASS);
		document.body.setAttribute('data-gstore-chat-strategy', CHAT_UI_STRATEGY);

		updateQuickActionPresentation();
		openChatEngine();
		emitEvent('gstore:support:chat-shell-open', { strategy: CHAT_UI_STRATEGY });
	}

	function openChatDirect() {
		closeSelectorModal(true);
		closeChatShellModal(true);
		openChatEngine();
		emitEvent('gstore:support:chat-open-native', { strategy: CHAT_UI_STRATEGY });
	}

	function closeChatShellModal(silent) {
		var modal = document.getElementById(CHAT_MODAL_ID);
		if (modal) modal.setAttribute('aria-hidden', 'true');
		if (state.activeModal === 'chat') state.activeModal = null;

		document.body.classList.remove(BODY_CHAT_CLASS);
		document.body.removeAttribute('data-gstore-chat-strategy');
		syncBodyModalClasses();

		closeChatEngine();
		updateQuickActionPresentation();
		if (!silent) emitEvent('gstore:support:chat-shell-closed', { strategy: CHAT_UI_STRATEGY });
	}

	function syncBodyModalClasses() {
		var selectorOpen = false;
		var chatOpen = false;

		var selector = document.getElementById(SELECTOR_MODAL_ID);
		if (selector && selector.getAttribute('aria-hidden') === 'false') selectorOpen = true;

		var chat = document.getElementById(CHAT_MODAL_ID);
		if (chat && chat.getAttribute('aria-hidden') === 'false') chatOpen = true;

		if (!selectorOpen && !chatOpen) {
			document.body.classList.remove(BODY_MODAL_CLASS);
		}
	}

	function handleSelectChat() {
		if (!state.chatReady) return;
		persistPreferredChannel(CHAT_PREF_VALUE);
		openChatDirect();
		emitEvent('gstore:support:channel-selected', { channel: CHAT_PREF_VALUE });
	}

	function handleSelectTelegram() {
		persistPreferredChannel(null);
		closeSelectorModal(true);
		emitEvent('gstore:support:channel-selected', { channel: 'telegram' });
		openTelegramLink();
	}

	function handleSelectWhatsApp() {
		var qa = getEffectiveQuickActionConfig();
		var href = CONFIG.whatsappContactUrl || withSiteContactMessage(qa && qa.whatsappUrl, 'whatsapp');
		if (!isValidHref(href)) return;
		persistPreferredChannel(null);
		closeSelectorModal(true);
		emitEvent('gstore:support:channel-selected', { channel: 'whatsapp' });
		try {
			window.open(href, '_blank', 'noopener');
		} catch (e) {
			window.location.href = href;
		}
	}

	function handleChangeChannel() {
		persistPreferredChannel(null);
		closeChatShellModal(true);
		openSelectorModal();
		emitEvent('gstore:support:change-channel', {});
	}

	function openTelegramLink() {
		var href = withSiteContactMessage(state.telegramLink, 'telegram');
		if (!isValidHref(href)) return;
		try {
			window.open(href, '_blank', 'noopener');
		} catch (e) {
			window.location.href = href;
		}
	}

	function applyTelegramLinkFromSource(sourceAnchor) {
		var qa = getEffectiveQuickActionConfig();
		if (qa && isValidHref(qa.telegramUrl)) {
			state.telegramLink = qa.telegramUrl;
			return true;
		}
		if (!sourceAnchor) return false;
		var href = sourceAnchor.getAttribute('href');
		if (!isValidHref(href)) return false;
		state.telegramLink = href;
		return true;
	}

	function isMiniCartDrawerOpen(drawer) {
		if (!drawer) return false;
		if (drawer.classList.contains('is-open')) return true;

		var drawerAriaHidden = drawer.getAttribute('aria-hidden');
		if (drawerAriaHidden === 'false') return true;
		if (drawerAriaHidden === 'true') return false;
		if (drawer.hasAttribute('hidden')) return false;

		var overlay = document.querySelector(MINI_CART_OVERLAY_SELECTOR);
		if (overlay) {
			var overlayAriaHidden = overlay.getAttribute('aria-hidden');
			if (overlayAriaHidden === 'false') return true;
			if (overlayAriaHidden === 'true') return false;
			if (overlay.hasAttribute('hidden')) return false;

			var overlayStyle = window.getComputedStyle(overlay);
			if (overlayStyle && overlayStyle.pointerEvents !== 'none' && overlayStyle.opacity !== '0') return true;
		}

		var drawerStyle = window.getComputedStyle(drawer);
		if (
			drawerStyle &&
			drawerStyle.display !== 'none' &&
			drawerStyle.visibility !== 'hidden' &&
			drawerStyle.pointerEvents !== 'none'
		) {
			return true;
		}
		return false;
	}

	function isAgeModalOpen() {
		if (document.body.classList.contains(BODY_AGE_MODAL_CLASS)) {
			return true;
		}

		var modal = document.getElementById(AGE_MODAL_ID);
		if (!modal) return false;
		if (modal.getAttribute('aria-hidden') === 'false') return true;

		try {
			var style = window.getComputedStyle(modal);
			if (!style) return false;
			return style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'none' && style.opacity !== '0';
		} catch (e) {
			return false;
		}
	}

	function isChatwootWidgetOpen() {
		var holder = document.querySelector('.woot-widget-holder');
		if (!holder) return false;
		if (holder.classList && holder.classList.contains('woot--hide')) return false;

		try {
			var style = window.getComputedStyle(holder);
			if (!style) return false;
			return (
				style.display !== 'none' &&
				style.visibility !== 'hidden' &&
				style.opacity !== '0' &&
				style.zIndex !== '-1'
			);
		} catch (e) {
			return false;
		}
	}

	function syncChatwootWidgetOpenState() {
		var open = isChatwootWidgetOpen();
		document.body.classList.toggle(BODY_CHATWOOT_WIDGET_OPEN_CLASS, open);
		return open;
	}

	function toggleQuickActionVisibility() {
		var quick = document.getElementById(FLOAT_ID);
		if (!quick) return;

		if (syncChatwootWidgetOpenState()) {
			quick.style.display = 'none';
			return;
		}

		if (isAgeModalOpen()) {
			quick.style.display = 'none';
			return;
		}

		if (document.body.classList.contains(BODY_CHAT_CLASS)) {
			quick.style.display = 'none';
			return;
		}

		var drawer = document.querySelector(MINI_CART_DRAWER_SELECTOR);
		if (isMiniCartDrawerOpen(drawer)) {
			quick.style.display = 'none';
		} else {
			quick.style.display = '';
		}
	}

	function observeChatwootWidgetState() {
		if (document.__gstoreChatwootStateObserverBound) return;
		document.__gstoreChatwootStateObserverBound = true;

		function attachHolderObserver() {
			var holder = document.querySelector('.woot-widget-holder');
			if (!holder || holder.__gstoreStateObserved) return;

			try {
				var holderObs = new MutationObserver(function () {
					syncChatwootWidgetOpenState();
					toggleQuickActionVisibility();
				});
				holderObs.observe(holder, {
					attributes: true,
					attributeFilter: ['class', 'style']
				});
				holder.__gstoreStateObserved = true;
			} catch (e) {}
		}

		try {
			var bodyObs = new MutationObserver(function () {
				attachHolderObserver();
				syncChatwootWidgetOpenState();
				toggleQuickActionVisibility();
			});
			bodyObs.observe(document.body, { childList: true, subtree: true });
		} catch (e2) {}

		window.addEventListener('resize', function () {
			syncChatwootWidgetOpenState();
			toggleQuickActionVisibility();
		});

		attachHolderObserver();
		syncChatwootWidgetOpenState();
	}

	function observeAgeModalState() {
		var quick = document.getElementById(FLOAT_ID);
		if (!quick || quick.__gstoreAgeModalObserver) return false;

		function syncAgeState() {
			toggleQuickActionVisibility();
		}

		function bindModalObserver() {
			var modal = document.getElementById(AGE_MODAL_ID);
			if (!modal || modal.__gstoreAgeModalObserved) return;

			try {
				var modalObs = new MutationObserver(syncAgeState);
				modalObs.observe(modal, { attributes: true, attributeFilter: ['aria-hidden', 'class', 'style'] });
				modal.__gstoreAgeModalObserved = true;
			} catch (e) {}
		}

		try {
			var bodyObs = new MutationObserver(function () {
				bindModalObserver();
				syncAgeState();
			});
			bodyObs.observe(document.body, { attributes: true, attributeFilter: ['class'], childList: true });
			bindModalObserver();
			syncAgeState();
			quick.__gstoreAgeModalObserver = true;
			return true;
		} catch (e) {
			return false;
		}
	}

	function observeMiniCartDrawer() {
		var quick = document.getElementById(FLOAT_ID);
		if (!quick || quick.__gstoreMiniCartObserver) return false;

		var drawer = document.querySelector(MINI_CART_DRAWER_SELECTOR);
		if (!drawer) return false;

		toggleQuickActionVisibility();

		try {
			var obs = new MutationObserver(function () {
				toggleQuickActionVisibility();
			});
			obs.observe(drawer, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden'] });
			var overlay = document.querySelector(MINI_CART_OVERLAY_SELECTOR);
			if (overlay) {
				obs.observe(overlay, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden'] });
			}
			quick.__gstoreMiniCartObserver = true;
			return true;
		} catch (e) {
			return false;
		}
	}

	function observeMiniCartMount() {
		var quick = document.getElementById(FLOAT_ID);
		if (!quick || quick.__gstoreMiniCartMountObserver) return;

		try {
			var obs = new MutationObserver(function () {
				if (observeMiniCartDrawer()) {
					obs.disconnect();
					quick.__gstoreMiniCartMountObserver = true;
				}
			});
			obs.observe(document.body, { childList: true, subtree: true });
			quick.__gstoreMiniCartMountObserver = true;
		} catch (e) {}
	}

	function bindKeyboardShortcuts() {
		if (document.__gstoreSupportKeyboardBound) return;
		document.__gstoreSupportKeyboardBound = true;

		document.addEventListener('keydown', function (e) {
			if (e.key !== 'Escape') return;

			var chat = document.getElementById(CHAT_MODAL_ID);
			if (chat && chat.getAttribute('aria-hidden') === 'false') {
				closeChatShellModal();
				return;
			}

			var selector = document.getElementById(SELECTOR_MODAL_ID);
			if (selector && selector.getAttribute('aria-hidden') === 'false') {
				closeSelectorModal();
			}
		});
	}

	function bindChatReadySignals() {
		for (var i = 0; i < READY_EVENT_NAMES.length; i++) {
			window.addEventListener(READY_EVENT_NAMES[i], function () {
				setChatReady(true);
			});
		}

		var tries = 0;
		var maxTries = 60;
		var timer = window.setInterval(function () {
			tries++;
			if (detectChatReady()) {
				setChatReady(true);
				window.clearInterval(timer);
				return;
			}
			if (tries >= maxTries) {
				window.clearInterval(timer);
			}
		}, 1000);
	}

	function hideChatwootBrandingBestEffort(scope) {
		var root = scope && scope.querySelectorAll ? scope : document;
		var selector =
			'.woot-widget-holder [class*="powered"], ' +
			'.woot-widget-holder [class*="Powered"], ' +
			'[class*="woot"] [class*="powered"], ' +
			'[class*="woot"] [class*="Powered"], ' +
			'.woot-widget-holder a[href*="chatwoot"], ' +
			'[class*="woot"] a[href*="chatwoot"]';

		try {
			var directMatches = root.querySelectorAll(selector);
			for (var i = 0; i < directMatches.length; i++) {
				directMatches[i].style.display = 'none';
			}
		} catch (e) {}

		try {
			var textNodes = root.querySelectorAll('a, span, small, p, div');
			for (var j = 0; j < textNodes.length; j++) {
				var el = textNodes[j];
				if (!el || !el.textContent) continue;
				if (!el.closest || !el.closest('.woot-widget-holder, [class*="woot"]')) continue;
				if (el.querySelector && el.querySelector('iframe, button, input, textarea')) continue;
				var txt = normalizeText(el.textContent);
				if (!txt) continue;
				if (txt.length > 80) continue;
				if (txt.indexOf('chatwoot') === -1) continue;
				if (txt.indexOf('powered') === -1 && txt.indexOf('desenvolvido') === -1) continue;
				el.style.display = 'none';
			}
		} catch (e2) {}
	}

	function hideChatwootBubbleBestEffort(scope) {
		var root = scope && scope.querySelectorAll ? scope : document;
		var selector = '#cw-bubble-holder, .woot-widget-bubble, [class*="woot-widget-bubble"]';

		try {
			var nodes = root.querySelectorAll(selector);
			for (var i = 0; i < nodes.length; i++) {
				nodes[i].style.setProperty('display', 'none', 'important');
				nodes[i].style.setProperty('opacity', '0', 'important');
				nodes[i].style.setProperty('visibility', 'hidden', 'important');
				nodes[i].style.setProperty('pointer-events', 'none', 'important');
			}
		} catch (e) {}
	}

	function bindChatwootBrandingCleanup() {
		hideChatwootBubbleBestEffort(document);
		hideChatwootBrandingBestEffort(document);

		try {
			if (document.__gstoreChatwootBrandingObserverBound) return;
			var obs = new MutationObserver(function (mutations) {
				for (var i = 0; i < mutations.length; i++) {
					var m = mutations[i];
					if (m.addedNodes && m.addedNodes.length) {
						for (var j = 0; j < m.addedNodes.length; j++) {
							var node = m.addedNodes[j];
							if (node && node.nodeType === 1) {
								hideChatwootBubbleBestEffort(node);
								hideChatwootBrandingBestEffort(node);
							}
						}
					}
				}
			});
			obs.observe(document.body, { childList: true, subtree: true });
			document.__gstoreChatwootBrandingObserverBound = true;
		} catch (e) {}
	}

	function syncSourceAndUI() {
		syncQuickActionConfigFromBridge();

		var src = findTelegramAnchor();
		if (!getEnabledChannels().length) return false;
		applyTelegramLinkFromSource(src);

		ensureQuickActionButton();
		document.body.classList.add('gstore-support-quick-action-mounted');
		if (document.documentElement) {
			document.documentElement.classList.add('gstore-support-quick-action-mounted');
		}
		ensureSelectorModal();
		ensureChatShellModal();
		ensurePeek();

		observeChatwootWidgetState();
		observeAgeModalState();
		if (!observeMiniCartDrawer()) observeMiniCartMount();
		toggleQuickActionVisibility();

		try {
			if (src && !src.__gstoreTelegramObserved) {
				var obs = new MutationObserver(function () {
					applyTelegramLinkFromSource(src);
				});
				obs.observe(src, { attributes: true, attributeFilter: ['href', 'target', 'rel', 'style', 'class'] });
				src.__gstoreTelegramObserved = true;
			}
		} catch (e) {}

		return true;
	}

	function boot() {
		syncQuickActionConfigFromBridge();
		state.preferredChannel = getPreferredChannel();
		setChatReady(detectChatReady());

		if (!syncSourceAndUI()) {
			var tries = 0;
			var maxTries = 20;
			var timer = window.setInterval(function () {
				tries++;
				if (syncSourceAndUI() || tries >= maxTries) {
					window.clearInterval(timer);
					updateSelectorChatOptionStatus();
					updateQuickActionPresentation();
				}
			}, 250);
		} else {
			updateSelectorChatOptionStatus();
			updateQuickActionPresentation();
		}

		bindKeyboardShortcuts();
		bindChatReadySignals();
		bindChatwootBrandingCleanup();
		window.addEventListener('gstore:support-config-ready', function () {
			syncQuickActionConfigFromBridge();
			if (document.getElementById(FLOAT_ID)) ensurePeek();
			setChatReady(detectChatReady());
			updateSelectorChatOptionStatus();
			updateQuickActionPresentation();
		});

		// When fresh user-specific data arrives (after LiteSpeed cache),
		// re-sync preference and update button state.
		window.addEventListener('gstore:support-dynamic-ready', function (e) {
			var detail = e && e.detail ? e.detail : {};
			if (detail.preference === CHAT_PREF_VALUE) {
				state.preferredChannel = CHAT_PREF_VALUE;
			} else {
				// Also check localStorage as fallback.
				state.preferredChannel = readLocalPreference();
			}
			syncQuickActionConfigFromBridge();
			setChatReady(detectChatReady());
			updateSelectorChatOptionStatus();
			updateQuickActionPresentation();
		});

		window.addEventListener('resize', toggleQuickActionVisibility);
		window.addEventListener('gstore:support:chat-shell-open', toggleQuickActionVisibility);
		window.addEventListener('gstore:support:chat-shell-closed', toggleQuickActionVisibility);
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot);
	} else {
		boot();
	}
})();
