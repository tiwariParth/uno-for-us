export type Color = "red" | "yellow" | "green" | "blue" | "wild";

export type CardType =
  | "number"
  | "skip"
  | "reverse"
  | "draw2"
  | "wild"
  | "wild_draw4"
  | "wild_draw6"
  | "wild_swap";

export interface Card {
  id: string;
  type: CardType;
  color: Color;
  number?: number;
}

export interface PlayerView {
  id: string;
  name: string;
  isBot: boolean;
  saidUno: boolean;
  hand?: Card[];
  handCount: number;
}

export interface GameStateView {
  id: string;
  players: PlayerView[];
  drawPile: Card[];
  discardPile: Card[];
  currentPlayerIndex: number;
  direction: 1 | -1;
  pendingDraw: number;
  pendingColor?: Color;
  lastAction?: string;
  winnerId?: string;
  canChallenge?: boolean;
  actionHistory: string[];
  scores?: Record<string, number>;
  rules?: {
    sevenZeroEnabled?: boolean;
    jumpInEnabled?: boolean;
    forcePlayEnabled?: boolean;
    challengeEnabled?: boolean;
  };
}

export interface ChatMessage {
  name: string;
  message: string;
  timestamp: number;
}
