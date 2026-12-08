interface TelegramBackButton {
  readonly isVisible?: boolean;
  show?: () => void;
  hide?: () => void;
  onClick?: (handler: () => void) => void;
  offClick?: (handler: () => void) => void;
}

interface TelegramHapticFeedback {
  impactOccurred?: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
  notificationOccurred?: (type: "error" | "success" | "warning") => void;
  selectionChanged?: () => void;
}

interface TelegramThemeParams {
  readonly bg_color?: string;
  readonly secondary_bg_color?: string;
  readonly section_bg_color?: string;
  readonly text_color?: string;
  readonly hint_color?: string;
  readonly link_color?: string;
  readonly button_color?: string;
  readonly button_text_color?: string;
  readonly destructive_text_color?: string;
  readonly header_bg_color?: string;
  readonly bottom_bar_bg_color?: string;
}

interface TelegramInitDataUnsafe {
  readonly start_param?: string;
  readonly user?: {
    readonly id?: number;
    readonly first_name?: string;
    readonly photo_url?: string;
  };
}

interface TelegramWebApp {
  readonly initData?: string;
  readonly initDataUnsafe?: TelegramInitDataUnsafe;
  readonly version?: string;
  readonly platform?: string;
  readonly colorScheme?: "light" | "dark";
  readonly themeParams?: TelegramThemeParams;
  readonly isExpanded?: boolean;
  readonly BackButton?: TelegramBackButton;
  readonly HapticFeedback?: TelegramHapticFeedback;
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
  isVersionAtLeast?: (version: string) => boolean;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  disableVerticalSwipes?: () => void;
  openLink?: (url: string, options?: { readonly try_instant_view?: boolean }) => void;
  onEvent?: (event: string, handler: () => void) => void;
  offEvent?: (event: string, handler: () => void) => void;
}

interface Window {
  Telegram?: {
    readonly WebApp?: TelegramWebApp;
  };
}
