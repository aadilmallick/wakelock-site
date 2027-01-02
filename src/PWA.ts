import { registerSW } from "virtual:pwa-register";

const DISMISS_STORAGE_KEY = "keepawake-install-dismissed";

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    nav.standalone === true
  );
}

function isIOSSafari(): boolean {
  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isWebKit = /WebKit/.test(ua);
  const isOtherBrowser = /CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
  return isIOS && isWebKit && !isOtherBrowser;
}

function wasDismissedThisSession(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function markDismissedThisSession(): void {
  try {
    sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export class PWAManager {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private toastTimeout: number | null = null;

  private installBanner: HTMLElement | null;
  private installBannerDesc: HTMLElement | null;
  private installBtn: HTMLButtonElement | null;
  private dismissBtn: HTMLButtonElement | null;
  private inlineInstallContainer: HTMLElement | null;
  private inlineInstallBtn: HTMLButtonElement | null;
  private statusToast: HTMLElement | null;
  private statusToastText: HTMLElement | null;
  private offlineBadge: HTMLElement | null;

  constructor() {
    this.installBanner = document.getElementById("pwa-install-banner");
    this.installBannerDesc = document.getElementById("pwa-install-desc");
    this.installBtn = document.getElementById(
      "pwa-install-btn"
    ) as HTMLButtonElement | null;
    this.dismissBtn = document.getElementById(
      "pwa-install-dismiss"
    ) as HTMLButtonElement | null;
    this.inlineInstallContainer = document.getElementById(
      "pwa-inline-install-container"
    );
    this.inlineInstallBtn = document.getElementById(
      "pwa-inline-install-btn"
    ) as HTMLButtonElement | null;
    this.statusToast = document.getElementById("pwa-status-toast");
    this.statusToastText = document.getElementById("pwa-status-toast-text");
    this.offlineBadge = document.getElementById("offline-badge");

    this.registerServiceWorker();
    this.setupInstallPrompt();
    this.setupNetworkListeners();
  }

  private registerServiceWorker(): void {
    registerSW({
      immediate: true,
      onOfflineReady: () => {
        this.showToast("App cached — ready to work offline");
      },
      onRegisterError: (error: unknown) => {
        console.error("Service worker registration failed:", error);
      },
    });
  }

  private setupInstallPrompt(): void {
    if (isStandalone()) {
      this.hideInstallUI();
      return;
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.deferredPrompt = event;

      if (this.installBannerDesc) {
        this.installBannerDesc.textContent =
          "Run offline in a standalone window";
      }
      if (this.installBtn) {
        this.installBtn.classList.remove("hidden");
      }

      if (wasDismissedThisSession()) {
        this.showInlineInstall();
      } else {
        this.showBanner();
      }
    });

    window.addEventListener("appinstalled", () => {
      this.deferredPrompt = null;
      this.hideInstallUI();
      this.showToast("Keep Awake installed!");
    });

    const handleInstallClick = async () => {
      await this.triggerInstall();
    };

    this.installBtn?.addEventListener("click", handleInstallClick);
    this.inlineInstallBtn?.addEventListener("click", handleInstallClick);

    this.dismissBtn?.addEventListener("click", () => {
      markDismissedThisSession();
      this.hideBanner();
      if (this.deferredPrompt) {
        this.showInlineInstall();
      }
    });

    // Show non-blocking Add to Home Screen instructions on iOS Safari
    if (isIOSSafari() && !wasDismissedThisSession()) {
      if (this.installBannerDesc) {
        this.installBannerDesc.textContent =
          'Tap Share, then "Add to Home Screen"';
      }
      if (this.installBtn) {
        this.installBtn.classList.add("hidden");
      }
      this.showBanner();
    }
  }

  private async triggerInstall(): Promise<void> {
    if (!this.deferredPrompt) {
      return;
    }

    const promptEvent = this.deferredPrompt;
    this.deferredPrompt = null;

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        this.hideInstallUI();
      } else {
        this.hideBanner();
      }
    } catch (error) {
      console.error("Error showing install prompt:", error);
      this.hideBanner();
    }
  }

  private setupNetworkListeners(): void {
    const updateOfflineBadge = () => {
      if (!this.offlineBadge) return;
      if (navigator.onLine) {
        this.offlineBadge.classList.add("hidden");
      } else {
        this.offlineBadge.classList.remove("hidden");
      }
    };

    updateOfflineBadge();
    window.addEventListener("online", updateOfflineBadge);
    window.addEventListener("offline", updateOfflineBadge);
  }

  private syncToastPosition(): void {
    if (!this.statusToast) return;
    const bannerVisible =
      this.installBanner !== null &&
      !this.installBanner.classList.contains("hidden");
    this.statusToast.classList.toggle("bottom-24", bannerVisible);
    this.statusToast.classList.toggle("bottom-4", !bannerVisible);
  }

  private showBanner(): void {
    this.installBanner?.classList.remove("hidden");
    this.inlineInstallContainer?.classList.add("hidden");
    this.syncToastPosition();
  }

  private hideBanner(): void {
    this.installBanner?.classList.add("hidden");
    this.syncToastPosition();
  }

  private showInlineInstall(): void {
    this.inlineInstallContainer?.classList.remove("hidden");
  }

  private hideInstallUI(): void {
    this.hideBanner();
    this.inlineInstallContainer?.classList.add("hidden");
  }

  private showToast(message: string): void {
    if (!this.statusToast || !this.statusToastText) return;

    this.statusToastText.textContent = message;
    this.syncToastPosition();
    this.statusToast.classList.remove("hidden");

    if (this.toastTimeout !== null) {
      window.clearTimeout(this.toastTimeout);
    }
    this.toastTimeout = window.setTimeout(() => {
      this.statusToast?.classList.add("hidden");
      this.toastTimeout = null;
    }, 4000);
  }
}
