# GOLDEN GRIND

3D browser MMORPG prototype with real-time multiplayer.

## Alpha 0.8 features
- Nickname-keyed character save file at data/characters.json; saves gold, inventory, equipment, class, health and kills
- Party creation, invitations, acceptance and leaving; maximum five members
- Party dungeon entrance at X:0, Z:-50; leader starts the run when all members are nearby
- Two-stage shared dungeon: floor-one guards followed by the Abyss Warden boss
- Dungeon boss has three health-based combat phases; a clear rewards each member with 500G and a dungeon seal
- Dungeon enemies only target members of the party running that dungeon

## Alpha 0.7 features
- Four selectable classes with distinct damage and health stats
- Craftable leather, iron and crystal armor; armor reduces incoming monster damage
- Server-side monster pursuit AI with different movement speeds and attack ranges
- Ancient Flame Dragon world boss with 1,400 HP, stronger attacks, 1,800G reward and dragon-scale drops

## Alpha 0.6 features
- Four weapon tiers: training sword, copper sword, iron sword and crystal blade
- Weapon crafting uses materials and gold at the blacksmith
- Weapon enhancement up to +5; each level adds 5 attack damage
- Server-validated weapon crafting, upgrades and damage calculation
- Monsters counterattack nearby players; slime, wolf and golem have different damage and attack intervals
- Player health is displayed; being defeated returns the player to the village with restored health

## Alpha 0.5 features
- Three enemy types: meadow slime, forest wolf and stone golem
- Server-validated close-range combat with a 750ms attack cooldown
- Monster HP, respawns, gold rewards, kill count and chance-based material drops
- Monster materials can be sold, bought or traded in the player marketplace

## Alpha 0.4 features
- Three.js 3D frontier village and multiplayer movement
- Nickname entry, world chat, online count and gold leaderboard
- Mine: copper, iron, gold ore and crystal gathering; nodes regenerate after 12 seconds
- NPC shop: buy and sell gathered materials in quantities from 1 to 99
- Player marketplace: list items, cancel your own listings, buy other players' listings
- Pickaxe progression: wooden, copper, iron and gold tiers
- Blacksmith crafting with material and gold recipes
- Higher-tier ore veins require the matching pickaxe tier
- Marketplace limits: up to 5 active listings per player; listing prices are capped at 100,000G
- Game currency is virtual only

## Run locally
1. Install Node.js 20+
2. Run `npm install`
3. Run `npm run dev`
4. Open the Vite URL shown in the terminal.

## Current prototype limitations
Monster AI has no pathfinding around buildings. Character saves use a local JSON file keyed by nickname and are not account-secure; ephemeral hosting filesystems may reset on redeploy. A production account/database service is needed for reliable long-term saves.
Player gold, inventory, equipment, class and kill count are written to the local JSON save file. Market listings and world resource cooldowns are still in memory and reset when the server restarts. Nickname-based saves are not protected by account authentication.
