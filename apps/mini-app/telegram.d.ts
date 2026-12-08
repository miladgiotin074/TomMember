interface TelegramBackButton {
  show?: () => void;
  hide?: () => void;
  onClick?: (handler: () => void) => void;
  offClick?: (handler: () => void) => void;
}

interface TelegramWebApp {
  readonly initData?: string;
  ready?: () => void;
  expand?: () => void;
  readonly BackButton?: TelegramBackButton;
}

interface Window {
  Telegram?: {
    readonly WebApp?: TelegramWebApp;
  };
}
