import { useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import type { Card, Color, GameStateView, PlayerView, ChatMessage } from "./types";
import { soundPlayer } from "./sounds";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:4000";
const MAX_NAME_LENGTH = 20;
const MIN_NAME_LENGTH = 1;
const ROOM_CODE_LENGTH = 6;
const ERROR_DISPLAY_DURATION = 5000;
const RECONNECT_DELAY_MS = 2000;

type LobbyState = {
  roomId: string;
  players: Array<{ playerId: string; name: string; isBot: boolean }>;
  maxPlayers: number;
};

type ClientState = {
  socket?: Socket;
  playerId?: string;
  roomId?: string;
  lobby?: LobbyState;
  game?: GameStateView;
  error?: string;
  isConnecting?: boolean;
  isConnected?: boolean;
  lastDisconnect?: number;
};

type GameEffect = {
  id: string;
  text: string;
  color: Color;
};

const COLOR_OPTIONS: Color[] = ["red", "yellow", "green", "blue"];

export default function App() {
  const [name, setName] = useState("");
  const [roomInput, setRoomInput] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(5);
  const [state, setState] = useState<ClientState>({});
  const [chosenColor, setChosenColor] = useState<Color>("red");
  const [targetPlayerId, setTargetPlayerId] = useState<string | undefined>(undefined);
  const [effects, setEffects] = useState<GameEffect[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isSpectator, setIsSpectator] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showActivityLog, setShowActivityLog] = useState(false);
  const prevGameRef = useRef<GameStateView | undefined>(undefined);
  const prevColorRef = useRef<Color | undefined>(undefined);
  const errorTimeoutRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const socket = io(SERVER_URL, { autoConnect: false, reconnection: true, reconnectionDelay: RECONNECT_DELAY_MS });

    socket.on("connect", () => {
      setState((prev) => ({ ...prev, isConnected: true, isConnecting: false, error: undefined }));
      log("Connected to server");
    });

    socket.on("disconnect", () => {
      setState((prev) => ({ ...prev, isConnected: false, lastDisconnect: Date.now() }));
      log("Disconnected from server");
    });

    socket.on("connect_error", (error) => {
      setState((prev) => ({ ...prev, isConnecting: false }));
      showError("Connection failed. Please try again.");
      log(`Connection error: ${error.message}`);
    });

    socket.on("room:created", ({ roomId, playerId }) => {
      setState((prev) => ({ ...prev, roomId, playerId }));
    });

    socket.on("room:joined", ({ roomId, playerId }) => {
      setState((prev) => ({ ...prev, roomId, playerId }));
    });

    socket.on("room:update", (payload: LobbyState) => {
      setState((prev) => ({ ...prev, lobby: payload }));
    });

    socket.on("game:state", (game: GameStateView) => {
      setState((prev) => ({ ...prev, game }));
    });

    socket.on("room:error", ({ message }) => {
      setState((prev) => ({ ...prev, error: message }));
    });

    socket.on("game:error", ({ message }) => {
      setState((prev) => ({ ...prev, error: message }));
    });

    socket.on("chat:message", (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev, msg]);
    });

    socket.on("room:spectating", ({ roomId }) => {
      setState((prev) => ({ ...prev, roomId }));
      setIsSpectator(true);
    });

    setState((prev) => ({ ...prev, socket }));

    return () => {
      socket.disconnect();
      if (errorTimeoutRef.current) {
        clearTimeout(errorTimeoutRef.current);
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!state.game) return;
    const prev = prevGameRef.current;
    const next = state.game;

    if (prev) {
      const pendingDiff = next.pendingDraw - prev.pendingDraw;
      if (pendingDiff > 0) {
        const color = next.pendingColor ?? "wild";
        pushEffect(`+${pendingDiff}`, color);
      }

      const prevTop = prev.discardPile[prev.discardPile.length - 1];
      const nextTop = next.discardPile[next.discardPile.length - 1];
      if (prevTop?.id !== nextTop?.id && nextTop) {
        pushEffect(formatCard(nextTop), nextTop.color);
        soundPlayer.playCardSound();
      }

      if (next.pendingColor && next.pendingColor !== prevColorRef.current && next.pendingColor !== "wild") {
        pushEffect(`Color → ${next.pendingColor.toUpperCase()}`, next.pendingColor);
      }

      if (next.winnerId && !prev.winnerId) {
        soundPlayer.playWinSound();
      }
    }

    prevGameRef.current = next;
    prevColorRef.current = next.pendingColor;
  }, [state.game]);

  const game = state.game;

  const player = useMemo(() => {
    if (!game || !state.playerId) return undefined;
    return game.players.find((p) => p.id === state.playerId);
  }, [game, state.playerId]);

  const isMyTurn = game
    ? game.players[game.currentPlayerIndex]?.id === state.playerId
    : false;

  const topCard = game?.discardPile[game.discardPile.length - 1];

  const roomActionsDisabled = !state.socket || !name.trim();
  const canStart = Boolean(state.roomId && state.socket && state.lobby);

  const joinRoom = () => {
    if (!state.socket) {
      showError("Connection not initialized.");
      return;
    }
    
    const nameValidation = validateName(name);
    if (!nameValidation.valid) {
      showError(nameValidation.error!);
      return;
    }

    const roomValidation = validateRoomCode(roomInput);
    if (!roomValidation.valid) {
      showError(roomValidation.error!);
      return;
    }

    setState((prev) => ({ ...prev, isConnecting: true }));
    state.socket.connect();
    state.socket.emit("room:join", { roomId: roomInput.trim().toUpperCase(), name: name.trim() });
    log(`Attempting to join room: ${roomInput.trim().toUpperCase()}`);
  };

  const createRoom = () => {
    if (!state.socket) {
      showError("Connection not initialized.");
      return;
    }

    const nameValidation = validateName(name);
    if (!nameValidation.valid) {
      showError(nameValidation.error!);
      return;
    }

    setState((prev) => ({ ...prev, isConnecting: true }));
    state.socket.connect();
    state.socket.emit("room:create", { name: name.trim(), maxPlayers });
    log(`Attempting to create room with ${maxPlayers} players`);
  };

  const startGame = () => {
    state.socket?.emit("room:start");
  };

  const playCard = (card: Card) => {
    if (!state.socket) return;
    const payload: { cardId: string; chosenColor?: Color; targetPlayerId?: string } = { cardId: card.id };
    if (card.type.startsWith("wild")) {
      payload.chosenColor = chosenColor;
      if (card.type === "wild_swap") {
        payload.targetPlayerId = targetPlayerId;
      }
    }
    if (card.type === "number" && card.number === 7 && game?.rules?.sevenZeroEnabled) {
      payload.targetPlayerId = targetPlayerId;
    }
    state.socket.emit("game:play", payload);
    soundPlayer.playCardSound();
  };

  const drawCard = () => {
    state.socket?.emit("game:draw");
  };

  const sayUno = () => {
    state.socket?.emit("game:uno");
    soundPlayer.playUnoSound();
  };

  const challengeWildDraw4 = () => {
    state.socket?.emit("game:challenge");
    soundPlayer.playChallengeSound();
  };

  const jumpInWithCard = (card: Card) => {
    if (!state.socket || !game) return;
    state.socket.emit("game:jumpIn", { cardId: card.id });
  };

  const sendChatMessage = () => {
    if (!chatInput.trim() || !state.socket) return;
    state.socket.emit("chat:message", { message: chatInput.trim() });
    setChatInput("");
  };

  const spectateRoom = () => {
    if (!state.socket) {
      showError("Connection not initialized.");
      return;
    }

    const nameValidation = validateName(name);
    if (!nameValidation.valid) {
      showError(nameValidation.error!);
      return;
    }

    const roomValidation = validateRoomCode(roomInput);
    if (!roomValidation.valid) {
      showError(roomValidation.error!);
      return;
    }

    setState((prev) => ({ ...prev, isConnecting: true }));
    state.socket.connect();
    state.socket.emit("room:spectate", { roomId: roomInput.trim().toUpperCase(), name: name.trim() });
    log(`Attempting to spectate room: ${roomInput.trim().toUpperCase()}`);
  };

  const showError = (message: string) => {
    setState((prev) => ({ ...prev, error: message }));
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
    }
    errorTimeoutRef.current = setTimeout(() => {
      setState((prev) => ({ ...prev, error: undefined }));
    }, ERROR_DISPLAY_DURATION);
  };

  const resetError = () => {
    setState((prev) => ({ ...prev, error: undefined }));
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
    }
  };

  const validateName = (nameInput: string): { valid: boolean; error?: string } => {
    const trimmed = nameInput.trim();
    if (trimmed.length < MIN_NAME_LENGTH) {
      return { valid: false, error: `Name must be at least ${MIN_NAME_LENGTH} character.` };
    }
    if (trimmed.length > MAX_NAME_LENGTH) {
      return { valid: false, error: `Name must be at most ${MAX_NAME_LENGTH} characters.` };
    }
    const sanitized = trimmed.replace(/[^a-zA-Z0-9\s_-]/g, "");
    if (sanitized.length < MIN_NAME_LENGTH) {
      return { valid: false, error: "Name contains only invalid characters." };
    }
    return { valid: true };
  };

  const validateRoomCode = (code: string): { valid: boolean; error?: string } => {
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length !== ROOM_CODE_LENGTH) {
      return { valid: false, error: `Room code must be ${ROOM_CODE_LENGTH} characters.` };
    }
    if (!/^[A-Z0-9]+$/.test(trimmed)) {
      return { valid: false, error: "Room code can only contain letters and numbers." };
    }
    return { valid: true };
  };

  const log = (message: string) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${message}`);
  };

  const pushEffect = (text: string, color: Color) => {
    const effect: GameEffect = { id: `${Date.now()}-${Math.random()}`, text, color };
    setEffects((prev) => [...prev, effect]);
    window.setTimeout(() => {
      setEffects((prev) => prev.filter((item) => item.id !== effect.id));
    }, 1400);
  };

  useEffect(() => {
    soundPlayer.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages]);

  return (
    <div className="app">
      <header>
        <h1>UNO for Us</h1>
        <p>Room up to 5 players (bots fill remaining seats).</p>
        {state.socket && (
          <div className={`connection-status ${state.isConnected ? 'connected' : 'disconnected'}`}>
            <span className="status-dot"></span>
            {state.isConnecting ? "Connecting..." : state.isConnected ? "Connected" : "Disconnected"}
          </div>
        )}
      </header>

      {!state.roomId && (
        <section className="panel">
          <h2>Join or Create</h2>
          <label>
            Name
            <input 
              value={name} 
              onChange={(e) => setName(e.target.value)} 
              placeholder="Your name"
              maxLength={MAX_NAME_LENGTH}
              aria-label="Your name"
              aria-required="true"
            />
            <span className="char-counter">{name.length}/{MAX_NAME_LENGTH}</span>
          </label>
          <label>
            Number of Players
            <select 
              value={maxPlayers} 
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              aria-label="Select total number of players"
            >
              {[2, 3, 4, 5].map((count) => (
                <option key={count} value={count}>
                  {count} Players
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button disabled={roomActionsDisabled || state.isConnecting} onClick={createRoom}>
              {state.isConnecting ? "Creating..." : "Create Room"}
            </button>
            <input 
              value={roomInput} 
              onChange={(e) => setRoomInput(e.target.value.toUpperCase())} 
              placeholder="Room code"
              maxLength={ROOM_CODE_LENGTH}
              aria-label="Room code"
            />
            <button disabled={roomActionsDisabled || !roomInput.trim() || state.isConnecting} onClick={joinRoom}>
              {state.isConnecting ? "Joining..." : "Join Room"}
            </button>
            <button disabled={roomActionsDisabled || !roomInput.trim() || state.isConnecting} onClick={spectateRoom}>
              Spectate
            </button>
          </div>
          <div className="sound-toggle">
            <label>
              <input 
                type="checkbox" 
                checked={soundEnabled} 
                onChange={(e) => setSoundEnabled(e.target.checked)}
              />
              <span>Sound Effects</span>
            </label>
          </div>
        </section>
      )}

      {state.lobby && !game && (
        <section className="panel">
          <h2>Lobby: {state.lobby.roomId}</h2>
          <p className="lobby-info">Total Players: {state.lobby.maxPlayers} (bots will fill empty slots)</p>
          <ul>
            {state.lobby.players.map((p) => (
              <li key={p.playerId}>
                {p.name} {p.isBot ? "(bot)" : ""}
              </li>
            ))}
            {Array.from({ length: state.lobby.maxPlayers - state.lobby.players.length }).map((_, i) => (
              <li key={`empty-${i}`} className="empty-slot">
                <em>Waiting for player or bot...</em>
              </li>
            ))}
          </ul>
          <button disabled={!canStart} onClick={startGame}>
            Start Game ({state.lobby.players.length}/{state.lobby.maxPlayers} players)
          </button>
        </section>
      )}

      {game && (
        <section className="panel game">
          <div className="effects">
            {effects.map((effect) => (
              <div key={effect.id} className={`effect ${effect.color}`}>
                {effect.text}
              </div>
            ))}
          </div>
          <div className="board">
            <div className="top-card">
              <h3>Top Card</h3>
              {topCard ? (
                <div className={`card ${topCard.color} ${game.lastAction ? "played" : ""}`}>
                  <span>{formatCard(topCard)}</span>
                </div>
              ) : (
                <p>None</p>
              )}
              {game.pendingColor && game.pendingColor !== "wild" && (
                <div className="active-color-indicator">
                  <strong>Active Color:</strong>
                  <div className={`color-badge ${game.pendingColor}`}>
                    {game.pendingColor.toUpperCase()}
                  </div>
                </div>
              )}
              {game.pendingDraw > 0 && <p className="pending-draw">Pending draw: +{game.pendingDraw}</p>}
            </div>

            <div className="players">
              {game.players.map((p, idx) => (
                <div
                  key={p.id}
                  className={`player ${idx === game.currentPlayerIndex ? "active turn-glow" : ""}`}
                >
                  <strong>
                    {p.name} {p.isBot ? "(bot)" : ""}
                  </strong>
                  <span>Cards: {p.handCount}</span>
                  {p.saidUno && <span className="uno">UNO!</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="controls">
            <button disabled={!isMyTurn} onClick={drawCard} aria-label="Draw a card">
              Draw Card
            </button>
            <button 
              disabled={!player || player.handCount !== 1} 
              onClick={sayUno}
              aria-label="Say UNO"
              className={player && player.handCount === 1 && !player.saidUno ? "uno-pulse" : ""}
            >
              Say UNO
            </button>
            {game.canChallenge && isMyTurn && (
              <button onClick={challengeWildDraw4} className="challenge-btn">
                Challenge! 🎯
              </button>
            )}
            <button onClick={() => setShowActivityLog(!showActivityLog)} className="log-toggle">
              {showActivityLog ? "Hide" : "Show"} Activity Log
            </button>
            {isMyTurn && (
              <div className="wild-config">
                <label>
                  Wild Color
                  <select 
                    value={chosenColor} 
                    onChange={(e) => setChosenColor(e.target.value as Color)}
                    aria-label="Choose color for wild card"
                  >
                    {COLOR_OPTIONS.map((color) => (
                      <option key={color} value={color}>
                        {color}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Swap/7 Target
                  <select 
                    value={targetPlayerId ?? ""} 
                    onChange={(e) => setTargetPlayerId(e.target.value || undefined)}
                    aria-label="Choose player to swap hands with or target for 7"
                  >
                    <option value="">Choose player</option>
                    {game.players
                      .filter((p) => p.id !== state.playerId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          <div className="hand">
            <h3>Your hand ({player?.handCount ?? 0} cards){isSpectator && " (Spectating)"}</h3>
            <div className="cards">
              {player?.hand?.map((card) => {
                const canJump = !isMyTurn && game.rules?.jumpInEnabled && !isSpectator;
                return (
                  <button
                    key={card.id}
                    className={`card ${card.color} ${canJump ? "jump-enabled" : ""}`}
                    disabled={!isMyTurn && !canJump}
                    onClick={() => isMyTurn ? playCard(card) : jumpInWithCard(card)}
                    aria-label={`${canJump ? "Jump in with" : "Play"} ${formatCard(card)} ${card.color !== 'wild' ? card.color : ''} card`}
                    tabIndex={isMyTurn || canJump ? 0 : -1}
                  >
                    {formatCard(card)}
                  </button>
                );
              })}
            </div>
          </div>

          {showActivityLog && game.actionHistory && (
            <div className="activity-log">
              <h3>Activity Log</h3>
              <div className="log-content">
                {game.actionHistory.slice(-20).map((action, i) => (
                  <div key={i} className="log-entry">{action}</div>
                ))}
              </div>
            </div>
          )}

          <div className="chat-section">
            <h3>Chat</h3>
            <div className="chat-messages">
              {chatMessages.map((msg, i) => (
                <div key={i} className="chat-msg">
                  <strong>{msg.name}:</strong> {msg.message}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <div className="chat-input">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyPress={(e) => e.key === "Enter" && sendChatMessage()}
                placeholder="Type a message..."
                maxLength={200}
                disabled={isSpectator}
              />
              <button onClick={sendChatMessage} disabled={!chatInput.trim() || isSpectator}>
                Send
              </button>
            </div>
          </div>

          {game.scores && (
            <div className="scoreboard">
              <h3>Scores</h3>
              {game.players.map((p) => (
                <div key={p.id} className="score-entry">
                  <span>{p.name}</span>
                  <span>{game.scores?.[p.id] ?? 0} pts</span>
                </div>
              ))}
            </div>
          )}

          {game.winnerId && (
            <div className="winner">
              Winner: {game.players.find((p) => p.id === game.winnerId)?.name}
              {game.scores && game.scores[game.winnerId] >= 500 && " 🏆 GAME CHAMPION!"}
            </div>
          )}
        </section>
      )}

      {state.error && (
        <div className="toast" onClick={resetError}>
          {state.error}
        </div>
      )}
    </div>
  );
}

function formatCard(card: Card): string {
  switch (card.type) {
    case "number":
      return `${card.number}`;
    case "skip":
      return "Skip";
    case "reverse":
      return "Reverse";
    case "draw2":
      return "Draw 2";
    case "wild":
      return "Wild";
    case "wild_draw4":
      return "Wild +4";
    case "wild_draw6":
      return "Wild +6";
    case "wild_swap":
      return "Wild Swap";
    default:
      return card.type;
  }
}
