(function () {
    'use strict';

    const INSTALL_ID_KEY = 'we_pwa_install_id';
    const INSTALL_RECORDED_KEY = 'we_pwa_install_recorded';
    let deferredPrompt = null;
    let isInstalled = false;

    function getOrCreateInstallId() {
        try {
            let id = localStorage.getItem(INSTALL_ID_KEY);
            if (!id) {
                id = (window.crypto && typeof window.crypto.randomUUID === 'function')
                    ? 'pwa_' + window.crypto.randomUUID()
                    : 'pwa_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
                localStorage.setItem(INSTALL_ID_KEY, id);
            }
            return id;
        } catch (e) {
            return '';
        }
    }

    function detectPlatform() {
        const ua = window.navigator.userAgent || '';
        if (isIOSDevice()) return 'ios';
        if (/Android/i.test(ua)) return 'android';
        return 'other';
    }

    function recordSuccessfulInstall(source) {
        try {
            if (localStorage.getItem(INSTALL_RECORDED_KEY) === 'true') return;
        } catch (e) {}

        const installId = getOrCreateInstallId();
        if (!installId) return;

        fetch('/api/pwa/install', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                installId,
                platform: detectPlatform(),
                source: source || 'appinstalled'
            }),
            keepalive: true
        })
            .then((res) => {
                if (res && res.ok) {
                    try { localStorage.setItem(INSTALL_RECORDED_KEY, 'true'); } catch (e) {}
                }
            })
            .catch(() => {});
    }

    function isStandaloneMode() {
        return (
            (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
            window.navigator.standalone === true
        );
    }

    function isIOSDevice() {
        const ua = window.navigator.userAgent || '';
        const isIPhonePad = /iPad|iPhone|iPod/i.test(ua);
        const isIPadOS = window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
        return isIPhonePad || isIPadOS;
    }

    function isMobileViewportOrDevice() {
        const narrowScreen = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
        const ua = window.navigator.userAgent || '';
        const mobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
        return Boolean(narrowScreen || (mobileUA && window.innerWidth <= 1024));
    }

    function shouldShowInstallButton() {
        if (isInstalled || isStandaloneMode()) return false;
        if (!isMobileViewportOrDevice()) return false;
        if (deferredPrompt) return true;
        if (isIOSDevice()) return true;
        return false;
    }

    function syncInstallButtons() {
        const visible = shouldShowInstallButton();
        const triggers = document.querySelectorAll('.pwa-install-trigger');
        triggers.forEach((btn) => {
            if (visible) {
                btn.classList.add('pwa-install-visible');
                btn.style.display = '';
                btn.setAttribute('aria-hidden', 'false');
            } else {
                btn.classList.remove('pwa-install-visible');
                btn.style.display = 'none';
                btn.setAttribute('aria-hidden', 'true');
            }
        });
    }

    function closeIOSModal() {
        const modal = document.getElementById('ios-install-modal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
        if (window.WeekendHistory && typeof window.WeekendHistory.clearOverlay === 'function') {
            window.WeekendHistory.clearOverlay('ios-install');
        }
        setTimeout(() => {
            if (!modal.classList.contains('active')) {
                modal.style.display = 'none';
            }
        }, 220);
    }

    function openIOSModal() {
        const modal = document.getElementById('ios-install-modal');
        if (!modal) return;
        modal.style.display = 'flex';
        modal.setAttribute('aria-hidden', 'false');
        requestAnimationFrame(() => {
            modal.classList.add('active');
        });
        if (window.WeekendHistory && typeof window.WeekendHistory.pushOverlay === 'function') {
            window.WeekendHistory.pushOverlay('ios-install', closeIOSModal);
        }
    }

    async function handleInstallClick(event) {
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }

        // Close mobile drawer smoothly if clicked from inside #menu-drawer
        if (typeof window.closeMenuDrawer === 'function') {
            const drawer = document.getElementById('menu-drawer');
            if (drawer && drawer.classList.contains('active')) {
                window.closeMenuDrawer();
            }
        }

        if (isStandaloneMode() || isInstalled) {
            isInstalled = true;
            syncInstallButtons();
            return;
        }

        if (deferredPrompt) {
            try {
                deferredPrompt.prompt();
                const choiceResult = await deferredPrompt.userChoice;
                deferredPrompt = null;
                if (choiceResult && choiceResult.outcome === 'accepted') {
                    isInstalled = true;
                }
            } catch (err) {
                deferredPrompt = null;
            }
            syncInstallButtons();
            return;
        }

        if (isIOSDevice()) {
            openIOSModal();
        }
    }

    function bindModalEvents() {
        const modal = document.getElementById('ios-install-modal');
        const closeBtn = document.getElementById('ios-install-close-btn');
        const okBtn = document.getElementById('ios-install-ok-btn');

        if (closeBtn && !closeBtn.dataset.pwaBound) {
            closeBtn.dataset.pwaBound = '1';
            closeBtn.addEventListener('click', closeIOSModal);
        }
        if (okBtn && !okBtn.dataset.pwaBound) {
            okBtn.dataset.pwaBound = '1';
            okBtn.addEventListener('click', closeIOSModal);
        }
        if (modal && !modal.dataset.pwaBound) {
            modal.dataset.pwaBound = '1';
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeIOSModal();
            });
        }
    }

    // Initialize standalone check
    isInstalled = isStandaloneMode();

    // Capture native Android install prompt without forcing popup automatically
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        syncInstallButtons();
    });

    // Hide install buttons immediately after successful installation & record install once
    window.addEventListener('appinstalled', () => {
        isInstalled = true;
        deferredPrompt = null;
        closeIOSModal();
        syncInstallButtons();
        recordSuccessfulInstall('appinstalled');
    });

    // Re-evaluate on viewport resize or display-mode change
    window.addEventListener('resize', () => {
        syncInstallButtons();
    }, { passive: true });

    if (window.matchMedia) {
        const standaloneQuery = window.matchMedia('(display-mode: standalone)');
        const onModeChange = (e) => {
            if (e.matches) {
                isInstalled = true;
                deferredPrompt = null;
                closeIOSModal();
            }
            syncInstallButtons();
        };
        if (standaloneQuery.addEventListener) {
            standaloneQuery.addEventListener('change', onModeChange);
        }
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeIOSModal();
    });

    function init() {
        bindModalEvents();
        syncInstallButtons();
        // Best-effort iOS standalone install tracking (recorded once, never on button click)
        if (isIOSDevice() && isStandaloneMode()) {
            recordSuccessfulInstall('ios_standalone_launch');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.WeekendPWAInstall = {
        sync: syncInstallButtons,
        trigger: handleInstallClick,
        openIOSGuide: openIOSModal,
        closeIOSGuide: closeIOSModal
    };
})();
