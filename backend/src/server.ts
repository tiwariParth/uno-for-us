import http from "http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { nanoid } from "nanoid";
import {
  GameState,
  PlayerState,
  initializeGame,
  playCard,
  drawCard,
  sayUno,
  getBotMove,
  isPlayable,
  Color,
  Card,
  challengeWildDraw4,
  canJumpIn,
  jumpIn,
  updateScores,
} from "../../src/engine/unoRules";

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;
const MAX_PLAYERS = 5;
const BOT_TURN_DELAY_MS = 1600;
const BOT_DRAW_PLAY_DELAY_MS = 900;
const ROOM_CLEANUP_INTERVAL_MS = 60000;
const ROOM_IDLE_TIMEOUT_MS = 1800000;
const MAX_NAME_LENGTH = 20;
const MIN_NAME_LENGTH = 1;
const RECONNECT_TIMEOUT_MS = 30000;

interface PlayerSeat {
  playerId: string;
  socketId?: string;
  name: string;
  isBot: boolean;
}

interface Room {
  id: string;
  hostSocketId: string;
  players: PlayerSeat[];
  state?: GameState;
  createdAt: number;
  lastActivity: number;
  maxPlayers: number;
  spectators: Array<{ socketId: string; name: string }>;
  chatMessages: Array<{ name: string; message: string; timestamp: number }>;
}

const rooms = new Map<string, Room>();
const socketToPlayer = new Map<string, { roomId: string; playerId: string }>();
const botLoops = new Set<string>();
const disconnectedPlayers = new Map<string, { roomId: string; playerId: string; timeout: NodeJS.Timeout }>();

const app = express();
app.use(cors());
app.use(express.json());
app.get("/health", (_req, res) => res.json({ ok: true, rooms: rooms.size, connections: io.sockets.sockets.size }));
app.get("/stats", (_req, res) => {
  const stats = {
    totalRooms: rooms.size,
    activeGames: Array.from(rooms.values()).filter(r => r.state).length,
    totalPlayers: io.sockets.sockets.size,
  };
  res.json(stats);
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || "*",
    credentials: true,
  },
});

io.on("connection", (socket) => {
  log(`Socket connected: ${socket.id}`);

  socket.on("room:create", ({ name, maxPlayers }: { name: string; maxPlayers?: number }) => {
    try {
      const validName = validateName(name);
      if (!validName.valid) {
        socket.emit("room:error", { message: validName.error });
        return;
      }

      const playerCount = maxPlayers ?? MAX_PLAYERS;
      if (playerCount < 2 || playerCount > MAX_PLAYERS) {
        socket.emit("room:error", { message: `Player count must be between 2 and ${MAX_PLAYERS}.` });
        return;
      }

      const roomId = generateUniqueRoomId();
      const playerId = nanoid();
      const now = Date.now();
      const room: Room = {
        id: roomId,
        hostSocketId: socket.id,
        players: [
          {
            playerId,
            socketId: socket.id,
            name: validName.name!,
            isBot: false,
          },
        ],
        createdAt: now,
        lastActivity: now,
        maxPlayers: playerCount,
        spectators: [],
        chatMessages: [],
      };
      rooms.set(roomId, room);
      socketToPlayer.set(socket.id, { roomId, playerId });
      socket.join(roomId);
      socket.emit("room:created", { roomId, playerId });
      sendLobby(room);
      log(`Room created: ${roomId} by ${validName.name!}`);
    } catch (error) {
      log(`Error creating room: ${error}`);
      socket.emit("room:error", { message: "Failed to create room." });
    }
  });

  socket.on("room:join", ({ roomId, name }: { roomId: string; name: string }) => {
    try {
      const validName = validateName(name);
      if (!validName.valid) {
        socket.emit("room:error", { message: validName.error });
        return;
      }

      const normalizedRoomId = roomId?.trim().toUpperCase();
      if (!normalizedRoomId || normalizedRoomId.length !== 6) {
        socket.emit("room:error", { message: "Invalid room code." });
        return;
      }

      const room = rooms.get(normalizedRoomId);
      if (!room) {
        socket.emit("room:error", { message: "Room not found." });
        return;
      }

      const existingPlayer = room.players.find((p) => p.socketId === socket.id);
      if (existingPlayer) {
        socket.emit("room:error", { message: "Already in this room." });
        return;
      }

      if (room.state) {
        const disconnectedPlayer = room.players.find((p) => !p.socketId && !p.isBot);
        if (disconnectedPlayer) {
          handleReconnection(socket, room, disconnectedPlayer);
          return;
        }
        socket.emit("room:error", { message: "Game already in progress." });
        return;
      }

      const humanCount = room.players.filter((p) => !p.isBot).length;
      if (humanCount >= room.maxPlayers) {
        socket.emit("room:error", { message: "Room is full." });
        return;
      }

      const playerId = nanoid();
      room.players.push({ playerId, socketId: socket.id, name: validName.name!, isBot: false });
      socketToPlayer.set(socket.id, { roomId: normalizedRoomId, playerId });
      socket.join(normalizedRoomId);
      room.lastActivity = Date.now();
      socket.emit("room:joined", { roomId: normalizedRoomId, playerId });
      sendLobby(room);
      log(`Player ${validName.name!} joined room ${normalizedRoomId}`);
    } catch (error) {
      log(`Error joining room: ${error}`);
      socket.emit("room:error", { message: "Failed to join room." });
    }
  });

  socket.on("room:setMaxPlayers", ({ maxPlayers }: { maxPlayers: number }) => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        socket.emit("room:error", { message: "Not in a room." });
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room) {
        socket.emit("room:error", { message: "Room not found." });
        return;
      }
      if (room.hostSocketId !== socket.id) {
        socket.emit("room:error", { message: "Only host can change player count." });
        return;
      }
      if (room.state) {
        socket.emit("room:error", { message: "Cannot change after game started." });
        return;
      }
      if (maxPlayers < 2 || maxPlayers > MAX_PLAYERS) {
        socket.emit("room:error", { message: `Player count must be between 2 and ${MAX_PLAYERS}.` });
        return;
      }
      
      const humanCount = room.players.filter((p) => !p.isBot).length;
      if (maxPlayers < humanCount) {
        socket.emit("room:error", { message: `Cannot set below current player count (${humanCount}).` });
        return;
      }

      room.maxPlayers = maxPlayers;
      room.lastActivity = Date.now();
      sendLobby(room);
      log(`Room ${room.id} max players set to ${maxPlayers}`);
    } catch (error) {
      log(`Error setting max players: ${error}`);
      socket.emit("room:error", { message: "Failed to set player count." });
    }
  });

  socket.on("room:start", () => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        socket.emit("room:error", { message: "Not in a room." });
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room) {
        socket.emit("room:error", { message: "Room not found." });
        return;
      }
      if (room.hostSocketId !== socket.id) {
        socket.emit("room:error", { message: "Only host can start." });
        return;
      }
      if (room.state) {
        socket.emit("room:error", { message: "Game already started." });
        return;
      }

      const humanCount = room.players.filter((p) => !p.isBot).length;
      if (humanCount < 1) {
        socket.emit("room:error", { message: "Need at least one player." });
        return;
      }

      fillWithBots(room);
      room.state = initializeGame(
        room.players.map((player) => ({ id: player.playerId, name: player.name, isBot: player.isBot }))
      );
      room.lastActivity = Date.now();
      sendState(room);
      log(`Game started in room ${room.id}`);
      scheduleBotTurns(room);
    } catch (error) {
      log(`Error starting game: ${error}`);
      socket.emit("room:error", { message: "Failed to start game." });
    }
  });

  socket.on("game:play", ({ cardId, chosenColor, targetPlayerId }: { cardId: string; chosenColor?: Color; targetPlayerId?: string }) => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room?.state) {
        socket.emit("game:error", { message: "Game not found." });
        return;
      }

      if (room.state.winnerId) {
        socket.emit("game:error", { message: "Game already ended." });
        return;
      }

      const result = playCard(room.state, mapping.playerId, cardId, chosenColor, targetPlayerId);
      if (result.invalidReason) {
        socket.emit("game:error", { message: result.invalidReason });
        return;
      }

      room.lastActivity = Date.now();
      sendState(room);
      
      if (room.state.winnerId) {
        log(`Game ended in room ${room.id}, winner: ${room.state.players.find(p => p.id === room.state?.winnerId)?.name}`);
        updateScores(room.state);
      }
      
      scheduleBotTurns(room);
    } catch (error) {
      log(`Error playing card: ${error}`);
      socket.emit("game:error", { message: "Failed to play card." });
    }
  });

  socket.on("game:draw", () => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room?.state) {
        socket.emit("game:error", { message: "Game not found." });
        return;
      }

      if (room.state.winnerId) {
        socket.emit("game:error", { message: "Game already ended." });
        return;
      }

      const result = drawCard(room.state, mapping.playerId);
      if (result.invalidReason) {
        socket.emit("game:error", { message: result.invalidReason });
        return;
      }

      room.lastActivity = Date.now();
      sendState(room);
      scheduleBotTurns(room);
    } catch (error) {
      log(`Error drawing card: ${error}`);
      socket.emit("game:error", { message: "Failed to draw card." });
    }
  });

  socket.on("game:uno", () => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room?.state) {
        socket.emit("game:error", { message: "Game not found." });
        return;
      }

      if (room.state.winnerId) {
        return;
      }

      sayUno(room.state, mapping.playerId);
      room.lastActivity = Date.now();
      sendState(room);
    } catch (error) {
      log(`Error saying UNO: ${error}`);
      socket.emit("game:error", { message: "Failed to say UNO." });
    }
  });

  socket.on("game:challenge", () => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room?.state) {
        socket.emit("game:error", { message: "Game not found." });
        return;
      }

      if (room.state.winnerId) {
        return;
      }

      const result = challengeWildDraw4(room.state, mapping.playerId);
      if (result.invalidReason) {
        socket.emit("game:error", { message: result.invalidReason });
        return;
      }

      room.lastActivity = Date.now();
      sendState(room);
      scheduleBotTurns(room);
    } catch (error) {
      log(`Error challenging: ${error}`);
      socket.emit("game:error", { message: "Failed to challenge." });
    }
  });

  socket.on("game:jumpIn", ({ cardId }: { cardId: string }) => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room?.state) {
        socket.emit("game:error", { message: "Game not found." });
        return;
      }

      if (room.state.winnerId) {
        return;
      }

      if (!canJumpIn(room.state, mapping.playerId, cardId)) {
        socket.emit("game:error", { message: "Cannot jump in with that card." });
        return;
      }

      const result = jumpIn(room.state, mapping.playerId, cardId);
      if (result.invalidReason) {
        socket.emit("game:error", { message: result.invalidReason });
        return;
      }

      room.lastActivity = Date.now();
      sendState(room);
      
      if (room.state.winnerId) {
        updateScores(room.state);
        log(`Game ended in room ${room.id} via jump-in`);
      }
      
      scheduleBotTurns(room);
    } catch (error) {
      log(`Error jumping in: ${error}`);
      socket.emit("game:error", { message: "Failed to jump in." });
    }
  });

  socket.on("chat:message", ({ message }: { message: string }) => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      if (!mapping) {
        return;
      }
      const room = rooms.get(mapping.roomId);
      if (!room) {
        return;
      }

      const player = room.players.find(p => p.playerId === mapping.playerId);
      const spectator = room.spectators.find(s => s.socketId === socket.id);
      const senderName = player?.name || spectator?.name || "Unknown";
      
      const trimmed = message.trim();
      if (!trimmed || trimmed.length > 200) {
        return;
      }

      const chatMsg = {
        name: senderName,
        message: trimmed,
        timestamp: Date.now(),
      };

      room.chatMessages.push(chatMsg);
      if (room.chatMessages.length > 100) {
        room.chatMessages.shift();
      }

      room.lastActivity = Date.now();
      io.to(room.id).emit("chat:message", chatMsg);
    } catch (error) {
      log(`Error sending chat: ${error}`);
    }
  });

  socket.on("room:spectate", ({ roomId, name }: { roomId: string; name: string }) => {
    try {
      const validName = validateName(name);
      if (!validName.valid) {
        socket.emit("room:error", { message: validName.error });
        return;
      }

      const normalizedRoomId = roomId?.trim().toUpperCase();
      if (!normalizedRoomId || normalizedRoomId.length !== 6) {
        socket.emit("room:error", { message: "Invalid room code." });
        return;
      }

      const room = rooms.get(normalizedRoomId);
      if (!room) {
        socket.emit("room:error", { message: "Room not found." });
        return;
      }

      room.spectators.push({ socketId: socket.id, name: validName.name! });
      socket.join(normalizedRoomId);
      socket.emit("room:spectating", { roomId: normalizedRoomId });
      
      if (room.state) {
        const spectatorView = buildSpectatorView(room.state);
        socket.emit("game:state", spectatorView);
      } else {
        sendLobby(room);
      }
      
      log(`${validName.name!} is spectating room ${normalizedRoomId}`);
    } catch (error) {
      log(`Error spectating: ${error}`);
      socket.emit("room:error", { message: "Failed to spectate." });
    }
  });

  socket.on("disconnect", () => {
    try {
      const mapping = socketToPlayer.get(socket.id);
      
      for (const [roomId, room] of rooms.entries()) {
        const spectatorIndex = room.spectators.findIndex(s => s.socketId === socket.id);
        if (spectatorIndex !== -1) {
          room.spectators.splice(spectatorIndex, 1);
          log(`Spectator left room ${roomId}`);
          return;
        }
      }
      
      if (!mapping) {
        return;
      }
      
      log(`Socket disconnected: ${socket.id}`);
      socketToPlayer.delete(socket.id);
      const room = rooms.get(mapping.roomId);
      if (!room) {
        return;
      }

      const player = room.players.find((p) => p.playerId === mapping.playerId);
      if (player) {
        player.socketId = undefined;
        log(`Player ${player.name} disconnected from room ${room.id}`);

        if (room.state && !player.isBot) {
          const timeout = setTimeout(() => {
            disconnectedPlayers.delete(mapping.playerId);
            const currentRoom = rooms.get(mapping.roomId);
            if (currentRoom && currentRoom.players.every((p) => p.isBot || !p.socketId)) {
              log(`Room ${mapping.roomId} cleaned up after timeout`);
              rooms.delete(mapping.roomId);
            }
          }, RECONNECT_TIMEOUT_MS);
          disconnectedPlayers.set(mapping.playerId, { roomId: mapping.roomId, playerId: mapping.playerId, timeout });
        }
      }

      if (room.players.every((p) => p.isBot || !p.socketId)) {
        if (!room.state) {
          log(`Room ${room.id} deleted (all players left)`);
          rooms.delete(room.id);
        }
        return;
      }

      if (!room.state) {
        sendLobby(room);
        return;
      }

      sendState(room);
    } catch (error) {
      log(`Error handling disconnect: ${error}`);
    }
  });
});

function fillWithBots(room: Room): void {
  const currentCount = room.players.length;
  const needed = room.maxPlayers - currentCount;
  if (needed <= 0) {
    return;
  }
  for (let i = 0; i < needed; i += 1) {
    room.players.push({
      playerId: `bot-${nanoid(6)}`,
      name: `Bot ${currentCount + i + 1}`,
      isBot: true,
    });
  }
}

function sendLobby(room: Room): void {
  const payload = {
    roomId: room.id,
    players: room.players.map((player) => ({
      playerId: player.playerId,
      name: player.name,
      isBot: player.isBot,
    })),
    maxPlayers: room.maxPlayers,
  };
  io.to(room.id).emit("room:update", payload);
}

function sendState(room: Room): void {
  if (!room.state) {
    return;
  }
  for (const player of room.players) {
    if (!player.socketId) {
      continue;
    }
    const view = buildPlayerView(room.state, player.playerId);
    io.to(player.socketId).emit("game:state", view);
  }
}

function buildPlayerView(state: GameState, viewerId: string) {
  return {
    ...state,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      isBot: player.isBot,
      saidUno: player.saidUno,
      hand: player.id === viewerId ? player.hand : undefined,
      handCount: player.hand.length,
    })),
    lastWildDraw4Hand: undefined,
  };
}

function buildSpectatorView(state: GameState) {
  return {
    ...state,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      isBot: player.isBot,
      saidUno: player.saidUno,
      hand: undefined,
      handCount: player.hand.length,
    })),
    lastWildDraw4Hand: undefined,
  };
}

function scheduleBotTurns(room: Room): void {
  if (botLoops.has(room.id)) {
    return;
  }
  botLoops.add(room.id);
  void runBotTurns(room).finally(() => {
    botLoops.delete(room.id);
  });
}

async function runBotTurns(room: Room): Promise<void> {
  if (!room.state) {
    return;
  }
  const state = room.state;

  while (!state.winnerId && state.players[state.currentPlayerIndex]?.isBot) {
    await sleep(BOT_TURN_DELAY_MS);
    if (state.winnerId || !state.players[state.currentPlayerIndex]?.isBot) {
      break;
    }

    const bot = state.players[state.currentPlayerIndex];
    
    if (bot.hand.length === 1 && !bot.saidUno) {
      sayUno(state, bot.id);
      await sleep(300);
      sendState(room);
      await sleep(300);
    }

    const move = getBotMove(state, bot.id);
    if (move.type === "play" && move.cardId) {
      const result = playCard(state, bot.id, move.cardId, move.chosenColor, move.targetPlayerId);
      if (result.invalidReason) {
        log(`Bot ${bot.name} failed to play: ${result.invalidReason}`);
        break;
      }
      room.lastActivity = Date.now();
      sendState(room);
      continue;
    }

    const result = drawCard(state, bot.id);
    if (result.invalidReason) {
      log(`Bot ${bot.name} failed to draw: ${result.invalidReason}`);
      break;
    }
    room.lastActivity = Date.now();
    sendState(room);

    if (state.rules.allowDrawToPlay && result.drewCards?.length === 1) {
      const drawnCard = result.drewCards[0];
      if (drawnCard && isPlayable(drawnCard, state)) {
        await sleep(BOT_DRAW_PLAY_DELAY_MS);
        const chosenColor =
          drawnCard.type === "wild" ||
          drawnCard.type === "wild_draw4" ||
          drawnCard.type === "wild_draw6" ||
          drawnCard.type === "wild_swap"
            ? pickBestColor(state.players.find((p) => p.id === bot.id)?.hand ?? [])
            : undefined;
        playCard(state, bot.id, drawnCard.id, chosenColor, pickSwapTarget(state, bot.id));
        room.lastActivity = Date.now();
        sendState(room);
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

  return (Object.entries(counts)
    .filter(([color]) => color !== "wild")
    .sort((a, b) => b[1] - a[1])[0]?.[0] ?? "red") as Color;
}

function pickSwapTarget(state: GameState, playerId: string): string | undefined {
  const candidates = state.players
    .filter((player) => player.id !== playerId)
    .sort((a, b) => b.hand.length - a.hand.length);
  return candidates[0]?.id;
}

setInterval(() => {
  cleanupIdleRooms();
}, ROOM_CLEANUP_INTERVAL_MS);

server.listen(PORT, () => {
  console.log(`🎮 UNO backend listening on :${PORT}`);
  console.log(`📊 Stats endpoint: http://localhost:${PORT}/stats`);
  console.log(`💚 Health check: http://localhost:${PORT}/health`);
});

function log(message: string): void {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${message}`);
}

function validateName(name: string): { valid: boolean; name?: string; error?: string } {
  if (!name || typeof name !== "string") {
    return { valid: false, error: "Name is required." };
  }
  const trimmed = name.trim();
  if (trimmed.length < MIN_NAME_LENGTH) {
    return { valid: false, error: `Name must be at least ${MIN_NAME_LENGTH} character.` };
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    return { valid: false, error: `Name must be at most ${MAX_NAME_LENGTH} characters.` };
  }
  const sanitized = trimmed.replace(/[^a-zA-Z0-9\s_-]/g, "");
  if (sanitized.length < MIN_NAME_LENGTH) {
    return { valid: false, error: "Name contains invalid characters." };
  }
  return { valid: true, name: sanitized };
}

function generateUniqueRoomId(): string {
  let attempts = 0;
  while (attempts < 10) {
    const id = nanoid(6).toUpperCase();
    if (!rooms.has(id)) {
      return id;
    }
    attempts++;
  }
  return nanoid(8).toUpperCase();
}

function cleanupIdleRooms(): void {
  const now = Date.now();
  const toDelete: string[] = [];
  
  for (const [roomId, room] of rooms.entries()) {
    const idleTime = now - room.lastActivity;
    if (idleTime > ROOM_IDLE_TIMEOUT_MS) {
      toDelete.push(roomId);
    }
  }
  
  for (const roomId of toDelete) {
    const room = rooms.get(roomId);
    if (room) {
      const idleTime = now - room.lastActivity;
      for (const player of room.players) {
        if (player.socketId) {
          const socket = io.sockets.sockets.get(player.socketId);
          socket?.emit("room:error", { message: "Room closed due to inactivity." });
        }
      }
      rooms.delete(roomId);
      log(`Room ${roomId} cleaned up (idle for ${Math.round(idleTime / 60000)}m)`);
    }
  }
  
  if (toDelete.length > 0) {
    log(`Cleaned up ${toDelete.length} idle room(s)`);
  }
}

function handleReconnection(socket: any, room: Room, player: PlayerSeat): void {
  const oldTimeout = disconnectedPlayers.get(player.playerId);
  if (oldTimeout) {
    clearTimeout(oldTimeout.timeout);
    disconnectedPlayers.delete(player.playerId);
  }
  
  player.socketId = socket.id;
  socketToPlayer.set(socket.id, { roomId: room.id, playerId: player.playerId });
  socket.join(room.id);
  socket.emit("room:joined", { roomId: room.id, playerId: player.playerId });
  
  if (room.state) {
    sendState(room);
    log(`Player ${player.name} reconnected to room ${room.id}`);
  } else {
    sendLobby(room);
  }
}
