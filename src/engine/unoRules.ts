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

export type Direction = 1 | -1;

export interface Card {
  id: string;
  type: CardType;
  color: Color;
  number?: number;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  hand: Card[];
  saidUno: boolean;
}

export interface GameRules {
  stackingEnabled: boolean;
  unoPenaltyEnabled: boolean;
  unoPenaltyCards: number;
  allowDrawToPlay: boolean;
  includeSpecials: boolean;
  wildDraw6Count: number;
  wildSwapCount: number;
  challengeEnabled: boolean;
  sevenZeroEnabled: boolean;
  jumpInEnabled: boolean;
  forcePlayEnabled: boolean;
}

export interface GameState {
  id: string;
  players: PlayerState[];
  drawPile: Card[];
  discardPile: Card[];
  currentPlayerIndex: number;
  direction: Direction;
  pendingDraw: number;
  pendingColor?: Color;
  pendingUnoPlayerId?: string;
  lastAction?: string;
  winnerId?: string;
  rules: GameRules;
  canChallenge?: boolean;
  lastWildDraw4PlayerId?: string;
  lastWildDraw4Hand?: Card[];
  actionHistory: string[];
  scores?: Record<string, number>;
}

export interface DealOptions {
  seed?: number;
  handSize?: number;
  rules?: Partial<GameRules>;
}

const COLORS: Color[] = ["red", "yellow", "green", "blue"];

const NUMBER_DISTRIBUTION = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9];

const ACTIONS_PER_COLOR: Array<CardType> = ["skip", "skip", "reverse", "reverse", "draw2", "draw2"];

const WILD_COUNT = 4;
const WILD_DRAW4_COUNT = 4;

const DEFAULT_RULES: GameRules = {
  stackingEnabled: true,
  unoPenaltyEnabled: true,
  unoPenaltyCards: 2,
  allowDrawToPlay: false,
  includeSpecials: true,
  wildDraw6Count: 2,
  wildSwapCount: 2,
  challengeEnabled: true,
  sevenZeroEnabled: true,
  jumpInEnabled: true,
  forcePlayEnabled: false,
};

export function createDeck(rules: GameRules = DEFAULT_RULES): Card[] {
  const deck: Card[] = [];

  for (const color of COLORS) {
    for (const number of NUMBER_DISTRIBUTION) {
      deck.push({
        id: `${color}-${number}-${deck.length}`,
        type: "number",
        color,
        number,
      });
    }

    for (const action of ACTIONS_PER_COLOR) {
      deck.push({
        id: `${color}-${action}-${deck.length}`,
        type: action,
        color,
      });
    }
  }

  for (let i = 0; i < WILD_COUNT; i += 1) {
    deck.push({
      id: `wild-${i}`,
      type: "wild",
      color: "wild",
    });
  }

  for (let i = 0; i < WILD_DRAW4_COUNT; i += 1) {
    deck.push({
      id: `wild_draw4-${i}`,
      type: "wild_draw4",
      color: "wild",
    });
  }

  if (rules.includeSpecials) {
    for (let i = 0; i < rules.wildDraw6Count; i += 1) {
      deck.push({
        id: `wild_draw6-${i}`,
        type: "wild_draw6",
        color: "wild",
      });
    }

    for (let i = 0; i < rules.wildSwapCount; i += 1) {
      deck.push({
        id: `wild_swap-${i}`,
        type: "wild_swap",
        color: "wild",
      });
    }
  }

  return deck;
}

export function shuffle<T>(items: T[], seed?: number): T[] {
  const result = [...items];
  let random = Math.random;

  if (typeof seed === "number") {
    let state = seed >>> 0;
    random = () => {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
  }

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

export function initializeGame(playerIds: Array<{ id: string; name: string; isBot: boolean }>, options: DealOptions = {}): GameState {
  const handSize = options.handSize ?? 7;
  const rules = { ...DEFAULT_RULES, ...(options.rules ?? {}) };
  const deck = shuffle(createDeck(rules), options.seed);

  const players: PlayerState[] = playerIds.map((player) => ({
    ...player,
    hand: [],
    saidUno: false,
  }));

  for (let i = 0; i < handSize; i += 1) {
    for (const player of players) {
      const card = deck.shift();
      if (!card) {
        throw new Error("Deck ran out during dealing.");
      }
      player.hand.push(card);
    }
  }

  const discardPile: Card[] = [];
  while (deck.length > 0) {
    const card = deck.shift()!;
    if (card.type === "number") {
      discardPile.push(card);
      break;
    }
    deck.push(card);
  }

  return {
    id: `game-${Date.now()}`,
    players,
    drawPile: deck,
    discardPile,
    currentPlayerIndex: 0,
    direction: 1,
    pendingDraw: 0,
    pendingUnoPlayerId: undefined,
    rules,
    actionHistory: [],
    scores: playerIds.reduce((acc, p) => ({ ...acc, [p.id]: 0 }), {}),
  };
}

export function getTopCard(state: GameState): Card {
  const card = state.discardPile[state.discardPile.length - 1];
  if (!card) {
    throw new Error("Discard pile is empty.");
  }
  return card;
}

export function getCurrentPlayer(state: GameState): PlayerState {
  return state.players[state.currentPlayerIndex];
}

export function isPlayable(card: Card, state: GameState): boolean {
  const top = getTopCard(state);
  const activeColor = state.pendingColor ?? top.color;

  if (state.pendingDraw > 0) {
    if (state.rules.stackingEnabled) {
      return card.type === "draw2" || card.type === "wild_draw4" || card.type === "wild_draw6";
    }
    return false;
  }

  if (card.type === "wild" || card.type === "wild_draw4" || card.type === "wild_draw6" || card.type === "wild_swap") {
    return true;
  }

  if (card.color === activeColor) {
    return true;
  }

  if (card.type === "number" && top.type === "number") {
    return card.number === top.number;
  }

  return card.type === top.type;
}

export interface PlayResult {
  state: GameState;
  drewCards?: Card[];
  invalidReason?: string;
}

export function playCard(
  state: GameState,
  playerId: string,
  cardId: string,
  chosenColor?: Color,
  targetPlayerId?: string
): PlayResult {
  if (state.winnerId) {
    return { state, invalidReason: "Game already ended." };
  }

  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex !== state.currentPlayerIndex) {
    return { state, invalidReason: "Not your turn." };
  }

  applyUnoPenaltyIfNeeded(state, playerId);

  const player = state.players[playerIndex];
  const cardIndex = player.hand.findIndex((c) => c.id === cardId);
  if (cardIndex === -1) {
    return { state, invalidReason: "Card not in hand." };
  }

  const card = player.hand[cardIndex];
  if (!isPlayable(card, state)) {
    return { state, invalidReason: "Card not playable." };
  }

  player.hand.splice(cardIndex, 1);
  if (player.hand.length === 1) {
    player.saidUno = false;
    state.pendingUnoPlayerId = player.id;
  } else if (state.pendingUnoPlayerId === player.id) {
    state.pendingUnoPlayerId = undefined;
  }

  state.discardPile.push(card);
  state.pendingColor = undefined;
  const actionMsg = `${player.name} played ${formatCardForLog(card)}`;
  state.lastAction = actionMsg;
  addToHistory(state, actionMsg);

  if (card.type === "wild_draw4" && state.rules.challengeEnabled) {
    state.canChallenge = true;
    state.lastWildDraw4PlayerId = playerId;
    state.lastWildDraw4Hand = [...player.hand, card];
  } else {
    state.canChallenge = false;
  }

  applyCardEffect(state, card, chosenColor, targetPlayerId, player.id);

  if (player.hand.length === 0) {
    state.winnerId = player.id;
    state.pendingUnoPlayerId = undefined;
  }

  return { state };
}

function applyCardEffect(state: GameState, card: Card, chosenColor?: Color, targetPlayerId?: string, actingPlayerId?: string): void {
  switch (card.type) {
    case "number":
      if (state.rules.sevenZeroEnabled && card.number === 7 && targetPlayerId && actingPlayerId) {
        swapHands(state, actingPlayerId, targetPlayerId);
      } else if (state.rules.sevenZeroEnabled && card.number === 0) {
        rotateHands(state);
      }
      advanceTurn(state, 1);
      return;
    case "skip":
      advanceTurn(state, 2);
      return;
    case "reverse":
      if (state.players.length === 2) {
        advanceTurn(state, 2);
      } else {
        state.direction = state.direction === 1 ? -1 : 1;
        advanceTurn(state, 1);
      }
      return;
    case "draw2":
      state.pendingDraw += 2;
      advanceTurn(state, 1);
      return;
    case "wild":
      state.pendingColor = normalizeChosenColor(chosenColor);
      advanceTurn(state, 1);
      return;
    case "wild_draw4":
      state.pendingDraw += 4;
      state.pendingColor = normalizeChosenColor(chosenColor);
      advanceTurn(state, 1);
      return;
    case "wild_draw6":
      state.pendingDraw += 6;
      state.pendingColor = normalizeChosenColor(chosenColor);
      advanceTurn(state, 1);
      return;
    case "wild_swap":
      state.pendingColor = normalizeChosenColor(chosenColor);
      if (targetPlayerId && actingPlayerId) {
        swapHands(state, actingPlayerId, targetPlayerId);
      }
      advanceTurn(state, 1);
      return;
    default:
      advanceTurn(state, 1);
  }
}

function normalizeChosenColor(color?: Color): Color {
  if (color && COLORS.includes(color)) {
    return color;
  }
  return COLORS[Math.floor(Math.random() * COLORS.length)];
}

function advanceTurn(state: GameState, steps: number): void {
  const total = state.players.length;
  let index = state.currentPlayerIndex;

  for (let i = 0; i < steps; i += 1) {
    index = (index + state.direction + total) % total;
  }

  state.currentPlayerIndex = index;
}

export function drawCard(state: GameState, playerId: string): PlayResult {
  if (state.winnerId) {
    return { state, invalidReason: "Game already ended." };
  }

  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex !== state.currentPlayerIndex) {
    return { state, invalidReason: "Not your turn." };
  }

  if (state.rules.forcePlayEnabled && state.pendingDraw === 0) {
    const player = state.players[playerIndex];
    const hasPlayable = player.hand.some(card => isPlayable(card, state));
    if (hasPlayable) {
      return { state, invalidReason: "You must play a card if possible." };
    }
  }

  applyUnoPenaltyIfNeeded(state, playerId);

  const drawCount = Math.max(1, state.pendingDraw || 1);
  const drawn = drawMultiple(state, drawCount);

  state.players[playerIndex].hand.push(...drawn);
  state.players[playerIndex].saidUno = false;
  state.pendingDraw = 0;
  state.canChallenge = false;

  const msg = `${state.players[playerIndex].name} drew ${drawn.length} card(s)`;
  state.lastAction = msg;
  addToHistory(state, msg);

  if (state.rules.allowDrawToPlay && drawn.length === 1) {
    const drawnCard = drawn[0];
    if (drawnCard && isPlayable(drawnCard, state)) {
      return { state, drewCards: drawn };
    }
  }

  advanceTurn(state, 1);

  return { state, drewCards: drawn };
}

function drawFromPile(state: GameState): Card | undefined {
  if (state.drawPile.length === 0) {
    reshuffleFromDiscard(state);
  }
  return state.drawPile.shift();
}

function drawMultiple(state: GameState, count: number): Card[] {
  const drawn: Card[] = [];
  for (let i = 0; i < count; i += 1) {
    const card = drawFromPile(state);
    if (!card) {
      break;
    }
    drawn.push(card);
  }
  return drawn;
}

function reshuffleFromDiscard(state: GameState): void {
  if (state.discardPile.length <= 1) {
    return;
  }

  const top = state.discardPile.pop()!;
  const rest = shuffle(state.discardPile);
  state.drawPile.push(...rest);
  state.discardPile = [top];
}

export interface BotMove {
  type: "play" | "draw";
  cardId?: string;
  chosenColor?: Color;
  targetPlayerId?: string;
}

export function getBotMove(state: GameState, playerId: string): BotMove {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    return { type: "draw" };
  }

  const playable = player.hand.filter((card) => isPlayable(card, state));
  if (playable.length === 0) {
    return { type: "draw" };
  }

  const prioritized = playable.sort((a, b) => scoreCard(b) - scoreCard(a));
  const chosen = prioritized[0];

  if (chosen.type === "wild" || chosen.type === "wild_draw4" || chosen.type === "wild_draw6" || chosen.type === "wild_swap") {
    const move: BotMove = { type: "play", cardId: chosen.id, chosenColor: pickBestColor(player.hand) };
    if (chosen.type === "wild_swap") {
      const target = pickSwapTarget(state, playerId);
      if (target) {
        move.targetPlayerId = target;
      }
    }
    return move;
  }

  return { type: "play", cardId: chosen.id };
}

function scoreCard(card: Card): number {
  switch (card.type) {
    case "wild_draw6":
      return 7;
    case "wild_draw4":
      return 6;
    case "wild":
      return 5;
    case "draw2":
      return 4;
    case "skip":
    case "reverse":
      return 3;
    case "number":
      return 2;
    case "wild_swap":
      return 2;
    default:
      return 1;
  }
}

function pickBestColor(hand: Card[]): Color {
  const counts: Record<Color, number> = {
    red: 0,
    yellow: 0,
    green: 0,
    blue: 0,
    wild: 0,
  };

  for (const card of hand) {
    counts[card.color] += 1;
  }

  const choices = COLORS.map((color) => ({ color, count: counts[color] }));
  choices.sort((a, b) => b.count - a.count);

  return choices[0].color;
}

function pickSwapTarget(state: GameState, playerId: string): string | undefined {
  const candidates = state.players
    .filter((player) => player.id !== playerId)
    .sort((a, b) => b.hand.length - a.hand.length);
  return candidates[0]?.id;
}

export function canSayUno(state: GameState, playerId: string): boolean {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    return false;
  }
  return player.hand.length === 1;
}

export function sayUno(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (player && player.hand.length === 1) {
    player.saidUno = true;
    if (state.pendingUnoPlayerId === playerId) {
      state.pendingUnoPlayerId = undefined;
    }
    const msg = `${player.name} said UNO!`;
    state.lastAction = msg;
    addToHistory(state, msg);
  }
  return state;
}

function swapHands(state: GameState, playerAId: string, playerBId: string): void {
  const playerA = state.players.find((p) => p.id === playerAId);
  const playerB = state.players.find((p) => p.id === playerBId);
  if (!playerA || !playerB) {
    return;
  }

  const temp = playerA.hand;
  playerA.hand = playerB.hand;
  playerB.hand = temp;
  playerA.saidUno = playerA.hand.length === 1;
  playerB.saidUno = playerB.hand.length === 1;
  state.pendingUnoPlayerId = undefined;
  state.lastAction = `${playerA.name} swapped hands with ${playerB.name}.`;
}

function applyUnoPenaltyIfNeeded(state: GameState, currentPlayerId: string): void {
  if (!state.rules.unoPenaltyEnabled || !state.pendingUnoPlayerId) {
    return;
  }
  if (state.pendingUnoPlayerId === currentPlayerId) {
    return;
  }

  const pendingPlayer = state.players.find((p) => p.id === state.pendingUnoPlayerId);
  if (!pendingPlayer) {
    state.pendingUnoPlayerId = undefined;
    return;
  }

  if (pendingPlayer.hand.length === 1 && !pendingPlayer.saidUno) {
    const penaltyCards = drawMultiple(state, state.rules.unoPenaltyCards);
    pendingPlayer.hand.push(...penaltyCards);
    pendingPlayer.saidUno = false;
    const msg = `${pendingPlayer.name} missed UNO and drew ${penaltyCards.length}.`;
    state.lastAction = msg;
    addToHistory(state, msg);
  }

  state.pendingUnoPlayerId = undefined;
}

function addToHistory(state: GameState, message: string): void {
  state.actionHistory.push(message);
  if (state.actionHistory.length > 50) {
    state.actionHistory.shift();
  }
}

function formatCardForLog(card: Card): string {
  const colorStr = card.color !== "wild" ? `${card.color} ` : "";
  switch (card.type) {
    case "number":
      return `${colorStr}${card.number}`;
    case "skip":
      return `${colorStr}Skip`;
    case "reverse":
      return `${colorStr}Reverse`;
    case "draw2":
      return `${colorStr}Draw 2`;
    case "wild":
      return "Wild";
    case "wild_draw4":
      return "Wild Draw 4";
    case "wild_draw6":
      return "Wild Draw 6";
    case "wild_swap":
      return "Wild Swap";
    default:
      return card.type;
  }
}

function rotateHands(state: GameState): void {
  if (state.players.length < 2) return;
  
  const hands = state.players.map(p => p.hand);
  if (state.direction === 1) {
    const lastHand = hands.pop()!;
    hands.unshift(lastHand);
  } else {
    const firstHand = hands.shift()!;
    hands.push(firstHand);
  }
  
  state.players.forEach((p, i) => {
    p.hand = hands[i];
    p.saidUno = p.hand.length === 1;
  });
  
  state.pendingUnoPlayerId = undefined;
  const msg = "All players rotated hands!";
  state.lastAction = msg;
  addToHistory(state, msg);
}

export function challengeWildDraw4(state: GameState, challengerId: string): PlayResult {
  if (!state.canChallenge || !state.lastWildDraw4PlayerId || !state.lastWildDraw4Hand) {
    return { state, invalidReason: "No challenge available." };
  }

  const challengerIndex = state.players.findIndex(p => p.id === challengerId);
  if (challengerIndex !== state.currentPlayerIndex) {
    return { state, invalidReason: "Not your turn to challenge." };
  }

  state.canChallenge = false;
  const wildPlayer = state.players.find(p => p.id === state.lastWildDraw4PlayerId);
  const challenger = state.players[challengerIndex];
  
  if (!wildPlayer || !challenger) {
    return { state, invalidReason: "Players not found." };
  }

  const topCard = state.discardPile[state.discardPile.length - 2];
  const activeColor = state.pendingColor ?? topCard?.color;
  const hadPlayable = state.lastWildDraw4Hand.some(card => {
    if (card.type === "wild_draw4") return false;
    if (card.color === activeColor) return true;
    if (card.type === "number" && topCard?.type === "number" && card.number === topCard.number) return true;
    return card.type === topCard?.type;
  });

  if (hadPlayable) {
    const penaltyCards = drawMultiple(state, 4);
    wildPlayer.hand.push(...penaltyCards);
    const msg = `${challenger.name} challenged successfully! ${wildPlayer.name} draws 4.`;
    state.lastAction = msg;
    addToHistory(state, msg);
    state.pendingDraw = 0;
  } else {
    const challengeCards = drawMultiple(state, 6);
    challenger.hand.push(...challengeCards);
    const msg = `${challenger.name} challenged but failed! Drew 6 cards.`;
    state.lastAction = msg;
    addToHistory(state, msg);
  }

  state.lastWildDraw4PlayerId = undefined;
  state.lastWildDraw4Hand = undefined;
  advanceTurn(state, 1);

  return { state };
}

export function canJumpIn(state: GameState, playerId: string, cardId: string): boolean {
  if (!state.rules.jumpInEnabled || state.winnerId) return false;
  
  const player = state.players.find(p => p.id === playerId);
  if (!player) return false;
  
  const card = player.hand.find(c => c.id === cardId);
  if (!card) return false;
  
  const topCard = getTopCard(state);
  
  return card.type === topCard.type && 
         card.color === topCard.color && 
         (card.type !== "number" || card.number === topCard.number);
}

export function jumpIn(state: GameState, playerId: string, cardId: string): PlayResult {
  if (!canJumpIn(state, playerId, cardId)) {
    return { state, invalidReason: "Cannot jump in with this card." };
  }

  const playerIndex = state.players.findIndex(p => p.id === playerId);
  state.currentPlayerIndex = playerIndex;
  
  return playCard(state, playerId, cardId);
}

export function calculateScore(player: PlayerState): number {
  return player.hand.reduce((sum, card) => {
    switch (card.type) {
      case "number":
        return sum + (card.number ?? 0);
      case "skip":
      case "reverse":
      case "draw2":
        return sum + 20;
      case "wild":
      case "wild_draw4":
        return sum + 50;
      case "wild_draw6":
        return sum + 60;
      case "wild_swap":
        return sum + 40;
      default:
        return sum;
    }
  }, 0);
}

export function updateScores(state: GameState): void {
  if (!state.winnerId || !state.scores) return;
  
  const totalScore = state.players
    .filter(p => p.id !== state.winnerId)
    .reduce((sum, p) => sum + calculateScore(p), 0);
  
  state.scores[state.winnerId] = (state.scores[state.winnerId] || 0) + totalScore;
}
