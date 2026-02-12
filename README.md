# 🎮 UNO for Us

A feature-rich online multiplayer UNO game built for playing with friends and family over distance. Supports 2-5 players with bot fill-in, real-time multiplayer, and tons of customization!

## ✨ Features

### 🎯 Core Gameplay
- **Official UNO Rules**: Number matching, color matching, skip, reverse, draw 2
- **Wild Cards**: Wild, Wild Draw 4
- **Special Cards**: Wild Draw 6 💥, Wild Swap Hands 🔄
- **UNO Call System**: Must say UNO when down to 1 card or draw 2 penalty
- **Smart Bot AI**: Bots play strategically with color optimization

### 🏆 Advanced Rules (All Enabled by Default!)

#### 1. **Challenge System** ⚔️
- When someone plays Wild Draw 4, the next player can challenge
- If the previous player had a playable card, they draw 4 instead
- If challenge fails, challenger draws 6 cards
- Official UNO tournament rule!

#### 2. **7-0 Rule** 🎲 (House Rule)
- **Playing a 7**: Swap hands with any player of your choice
- **Playing a 0**: All players pass their hands in the direction of play
- Adds chaos and strategy!

#### 3. **Jump-In Rule** ⚡ (House Rule)
- If you have the EXACT same card (color AND number/type), you can play out of turn
- Cards glow when jump-in is possible
- Fast-paced gameplay!

#### 4. **Force Play** (Optional, Disabled by Default)
- Must play a card if you have one that's playable
- Can't draw strategically
- More competitive play

#### 5. **Stacking** 📚
- Draw 2 can be stacked on Draw 2
- Wild Draw 4 can be stacked on any draw card
- Wild Draw 6 can be stacked on any draw card
- Penalties add up!

### 🎨 UI Features

#### **Active Color Indicator**
- Large, glowing badge shows the current active color after wild cards
- Never forget what color is in play!

#### **Activity Log** 📜
- Scrollable history of last 20 game actions
- See who played what, who drew cards, who said UNO
- Toggle on/off with button

#### **Real-time Chat** 💬
- Chat with players during lobby and game
- Spectators can chat too
- 200 character limit, auto-scroll

#### **Scoreboard** 🏅
- Track points across multiple rounds
- First to 500 points wins the championship
- Card values:
  - Numbers: Face value
  - Skip/Reverse/Draw 2: 20 points
  - Wild/Wild Draw 4: 50 points
  - Wild Draw 6: 60 points
  - Wild Swap: 40 points

#### **Sound Effects** 🔊
- Card play sounds
- Draw card sounds
- UNO call celebration
- Win fanfare
- Challenge alert
- Toggle on/off in settings

#### **Visual Effects**
- Floating card notifications
- Turn glow animation
- Card pop on play
- Color change effects
- UNO button pulse when you have 1 card

### 👥 Multiplayer Features

#### **Room System**
- Create private rooms with 6-character codes
- Choose 2-5 total players when creating
- Bots automatically fill empty slots
- Host controls game start

#### **Spectator Mode** 👀
- Watch games without playing
- See all players' card counts
- Can chat with players
- Great for learning or waiting for next round

#### **Reconnection Support**
- 30-second grace period if you disconnect
- Rejoin seamlessly
- Room cleanup after inactivity (30 minutes)

### 🎮 Controls & Shortcuts

- **Click card**: Play card (if your turn)
- **Click card (not your turn)**: Jump-in if exact match
- **Draw Card button**: Draw from deck
- **Say UNO button**: Pulses yellow when you have 1 card
- **Challenge button**: Appears when Wild Draw 4 is played against you
- **Enter in chat**: Send message
- **Activity Log toggle**: Show/hide game history

## 🛠️ Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Socket.IO Client
- **Backend**: Node.js, Express, Socket.IO, TypeScript
- **Game Engine**: Pure functional TypeScript (shared between client/server)
- **Styling**: Custom CSS with animations
- **Audio**: Web Audio API (procedural sound generation)

## 📦 Installation

### Backend
```powershell
cd backend
npm install
npm run dev
```

Server runs on `http://localhost:4000`

### Frontend
```powershell
cd frontend
npm install  
npm run dev
```

Frontend runs on `http://localhost:5173`

## 🎯 How to Play

### Starting a Game
1. Enter your name
2. Choose number of players (2-5)
3. Click "Create Room" or enter a room code to join
4. Share the 6-character room code with friends
5. Host clicks "Start Game" when ready

### Playing
1. **On your turn**:
   - Click a card to play it (must match color, number, or type)
   - Or click "Draw Card" if you can't/won't play
   - Choose color when playing wild cards
   - Choose target player when playing 7 or Wild Swap

2. **Special Actions**:
   - Click "Say UNO" when you have 1 card left
   - Click "Challenge!" if you think someone illegally played Wild Draw 4
   - Click matching cards to Jump-In (even when not your turn!)

3. **Win Condition**:
   - First player to play all cards wins the round
   - Points are scored based on remaining cards in other players' hands
   - First to 500 points wins the championship!

## 🎲 Game Rules Reference

### Card Effects
- **Number (0-9)**: Normal play
  - **0**: Rotates all hands (7-0 rule)
  - **7**: Swap hands with chosen player (7-0 rule)
- **Skip**: Next player loses their turn
- **Reverse**: Reverses play direction (or skips in 2-player)
- **Draw 2**: Next player draws 2 (can be stacked)
- **Wild**: Change color
- **Wild Draw 4**: Change color + next player draws 4 (can be challenged!)
- **Wild Draw 6**: Change color + next player draws 6
- **Wild Swap**: Change color + swap hands with any player

### UNO Penalties
- Forget to say UNO when down to 1 card = Draw 2 cards
- Penalty applies when next player starts their turn

### Challenge Rules
- Only available when Wild Draw 4 is played against you
- Success: Original player draws 4, you don't draw
- Failure: You draw 6 instead of 4
- Illegal Wild Draw 4 = having a playable card of the active color

## 🚀 API Endpoints

### WebSocket Events

**Client → Server:**
- `room:create` - Create new room
- `room:join` - Join existing room
- `room:spectate` - Join as spectator
- `room:start` - Start game (host only)
- `room:setMaxPlayers` - Set player count (deprecated, set at creation)
- `game:play` - Play a card
- `game:draw` - Draw card(s)
- `game:uno` - Say UNO
- `game:challenge` - Challenge Wild Draw 4
- `game:jumpIn` - Jump in with matching card
- `chat:message` - Send chat message

**Server → Client:**
- `room:created` - Room created successfully
- `room:joined` - Joined room successfully
- `room:spectating` - Spectating room
- `room:update` - Lobby state update
- `room:error` - Room-related error
- `game:state` - Full game state update
- `game:error` - Game-related error
- `chat:message` - Chat message broadcast

### HTTP Endpoints
- `GET /health` - Health check
- `GET /stats` - Server statistics

## 🎨 Customization

### Enabling/Disabling Rules
Edit `src/engine/unoRules.ts`:

```typescript
const DEFAULT_RULES: GameRules = {
  stackingEnabled: true,        // Stack draw cards
  unoPenaltyEnabled: true,       // Penalty for forgetting UNO
  unoPenaltyCards: 2,           // How many cards for penalty
  allowDrawToPlay: false,        // Play drawn card immediately
  includeSpecials: true,         // Wild Draw 6, Wild Swap
  wildDraw6Count: 2,            // Number of Wild Draw 6 cards
  wildSwapCount: 2,             // Number of Wild Swap cards
  challengeEnabled: true,        // Challenge Wild Draw 4
  sevenZeroEnabled: true,        // 7-0 house rule
  jumpInEnabled: true,           // Jump-in with exact matches
  forcePlayEnabled: false,       // Must play if possible
};
```

### Adjusting Bot Delays
Edit `backend/src/server.ts`:

```typescript
const BOT_TURN_DELAY_MS = 1600;        // Delay before bot plays
const BOT_DRAW_PLAY_DELAY_MS = 900;    // Delay before playing drawn card
```

## 🐛 Troubleshooting

### "Connection failed"
- Ensure backend is running on port 4000
- Check firewall settings
- Update `SERVER_URL` in `frontend/src/App.tsx` if backend is on different host

### "Room not found"
- Room codes expire after 30 minutes of inactivity
- Codes are case-insensitive but must be exactly 6 characters

### "Cannot play card"
- Verify card matches color, number, or type
- Wild cards can always be played
- Check if you have pending draw cards (must draw or stack)

### Sound not working
- Click anywhere on the page first (browser autoplay policy)
- Check sound toggle in settings
- Try enabling/disabling sound effects

## 📝 License

MIT License - Feel free to use and modify!

## 💖 Credits

Built with love for long-distance gaming. Perfect for staying connected with friends and family!

---

**Have fun and remember**: The first rule of UNO is... you must say UNO! 🎉
