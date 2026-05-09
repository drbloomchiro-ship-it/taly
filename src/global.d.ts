export {};

declare global {
  interface NetworkInformation extends EventTarget {
    effectiveType?: string;
    saveData?: boolean;
  }

  interface Window {
    AppleID?: {
      auth?: {
        init?: (config: {
          clientId: string;
          scope: string;
          redirectURI: string;
          state: string;
          nonce: string;
          usePopup: boolean;
        }) => void;
        signIn?: () => Promise<unknown>;
      };
    };
    __talyAllowAudibleAutoplay?: boolean;
    __talyHadMediaGesture?: boolean;
    __talyHomeFeedStartupSettled?: boolean;
    __talyRecoverFromModuleLoadFailure?: (error?: unknown) => boolean;
    __talyReleaseInitialScrollLock?: () => void;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        LocalNotifications?: {
          schedule?: (payload: Record<string, unknown>) => Promise<unknown>;
          requestPermissions?: () => Promise<{
            display?: string;
            receive?: string;
          }>;
        };
      };
    };
    TALYStoreKit?: {
      purchaseConsumable?: (payload: {
        type: string;
        requestId: string;
        productId: string;
        packId: string;
        coins: number;
      }) => Promise<{
        status?: string;
        requestId?: string;
        productId?: string;
        product_id?: string;
        transactionId?: string;
        transaction_id?: string;
        receiptData?: string;
        receipt_data?: string;
        appReceipt?: string;
      }>;
      purchaseSubscription?: (payload: {
        type: string;
        requestId: string;
        productId: string;
        planTier: string;
        billingInterval: string;
      }) => Promise<{
        status?: string;
        requestId?: string;
        productId?: string;
        product_id?: string;
        transactionId?: string;
        transaction_id?: string;
        originalTransactionId?: string;
        original_transaction_id?: string;
        expiresAt?: string;
        expires_at?: string;
        receiptData?: string;
        receipt_data?: string;
        appReceipt?: string;
      }>;
      restoreSubscriptions?: (payload: {
        type: string;
        requestId: string;
      }) => Promise<{
        status?: string;
        requestId?: string;
        restoredCount?: number;
        restored_count?: number;
        subscriptions?: Array<Record<string, unknown>>;
        entitlements?: Array<Record<string, unknown>>;
      }>;
    };
    webkit?: {
      messageHandlers?: {
        talyStoreKit?: {
          postMessage: (payload: Record<string, unknown>) => void;
        };
      };
    };
  }

  interface Navigator {
    connection?: NetworkInformation;
    getAutoplayPolicy?: (target?: string | Element) => string;
    mozConnection?: NetworkInformation;
    webkitConnection?: NetworkInformation;
  }

  interface HTMLVideoElement {
    __talyHls?: {
      destroy?: () => void;
      attachMedia?: (video: HTMLVideoElement) => void;
      loadSource?: (source: string) => void;
      on?: (eventName: string, callback: (...args: any[]) => void) => void;
    };
    __talyMuxModule?: any;
    __talyMuxMonitorActive?: boolean;
    __talyMuxMonitorIdleId?: number;
    __talyMuxMonitorTimeoutId?: number;
  }

  interface CustomEventMap {
    "taly:storekit-result": CustomEvent<{
      requestId?: string;
      status?: string;
      message?: string;
      productId?: string;
      product_id?: string;
      transactionId?: string;
      transaction_id?: string;
      originalTransactionId?: string;
      original_transaction_id?: string;
      expiresAt?: string;
      expires_at?: string;
      receiptData?: string;
      receipt_data?: string;
      appReceipt?: string;
      restoredCount?: number;
      restored_count?: number;
      subscriptions?: Array<Record<string, unknown>>;
      entitlements?: Array<Record<string, unknown>>;
    }>;
  }
}
