import { Room, Client, CloseCode, type StepContext, Delayed } from "colyseus";
import { Player, MyRoomState, WorldInfo, GamePhase, InteractableState, ClosetState, ChomperState, MonsterState } from "../shared/schema/MyRoomState.js";
import { MoveInput } from "../shared/input/MoveInput.js";
import { TICK_RATE } from "../shared/constants.js";
import { WorldMap } from "../shared/world/WorldMap.js";
import { TiledMap, TiledObject } from "../shared/world/TiledMap.js";
import fs from 'fs';
import { SimulationEngine } from "../shared/simulation/SimulationEngine.js";
import { AttributeComponent, MonsterComponent, NetworkIdentityComponent, PathfindingComponent, SightComponent, StatusEffectComponent, TransformComponent, VelocityComponent } from "../shared/simulation/components.js";
import { LoadedMapData, loadMapData } from "../shared/world/utils/load.js";
import { loadGameplayObjectsToWorldInfo } from "../systems/DataToWorldInfo.js";
import type { BulletSpawnConfig } from "../shared/simulation/entities/config/BulletSpawnConfig.js";
import { Entity } from "@esengine/ecs-framework";
import { createChomperMonster } from "../shared/simulation/entities/monsters/chomper/factory.js";
import { ChargeDashComponent } from "../shared/simulation/entities/monsters/chomper/components.js";
import { ApplyMethod, Modifier } from "../shared/simulation/attributes/Modifier.js";
import { effectFromName } from "../shared/simulation/effects/lookup.js";

export class MyRoom extends Room<{ state: MyRoomState, input: MoveInput }> {
  private entityIdCounter = 0;

  private simEngine!: SimulationEngine;
  private gameBoardId: string | null = null;

  maxClients = 8;
  state = new MyRoomState();
  rewind = this.allowRewindState({ maxRewindMs: 500 });

  inputs = this.defineInput(MoveInput, {
    bufferMaxSize: 128
  });

  private joinCount = 0;
  private phaseTimeLeft = 0;
  private tickAccumulator = 0;

  onCreate(options: any) {
    this.state = new MyRoomState();
    this.patchRate = 16;

    // Initialize Simulation Engine
    console.log("Initializing simulation");
    this.simEngine = new SimulationEngine();

    console.log("Creating hub");
    // TILEMAP INIT
    let mapPath = "assets/hub.tmj";
    let mapData: TiledMap = JSON.parse(fs.readFileSync(mapPath, 'utf-8'));
    this.simEngine.createWorld("Hub", new WorldMap(mapData));

    const hubInfo = new WorldInfo();
    hubInfo.type = "Hub";
    hubInfo.path = mapPath;

    this.state.worlds.set("Hub", hubInfo);

    // Attach the collection and fields to record.
    this.rewind.attachAll(this.state.players, {
      fields: ["x", "y"],
    });

    this.setFixedTimestep((ctx) => this.step(ctx), TICK_RATE);

    console.log("Initiating messages");
    this.onMessage("pong_response", (client, message: { timestamp: number }) => {
      const rtt = Date.now() - message.timestamp;
      const player = this.state.players.get(client.sessionId);
      if (player) {
        player.ping = rtt;
      }
    });

    this.onMessage("selfHurt", (client, data: { modifier: { label: string, value: number, applyMethod: ApplyMethod } }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      const playerEntity = this.simEngine.getWorld(player.worldId).playerEntities.get(client.sessionId);
      console.log(client.sessionId,"hurt",data);
      if (!playerEntity) return;

      const attrs = playerEntity.getComponent(AttributeComponent);
      const health = attrs.attributes.get("health");
      health.addModifier(data.modifier.label, new Modifier(data.modifier.value, data.modifier.applyMethod));
    });

    this.onMessage("selfInflict", (client, data: { effect: { name: string, label: string, potency: number, duration: number } }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      const playerEntity = this.simEngine.getWorld(player.worldId).playerEntities.get(client.sessionId);
      if (!playerEntity) return;

      const attrs = playerEntity.getComponent(AttributeComponent);
      const effects = playerEntity.getComponent(StatusEffectComponent);
      const effect = effectFromName(data.effect.name);
      effects.addEffect(attrs, new effect(data.effect.potency, data.effect.duration, data.effect.label));
    });

    this.onMessage("playerReconcile", (client, data) => {
      for (const entry of data.entityData) {
        const { networkId, x, y } = entry;

        const entity = this.simEngine.getNetworkEntity(data.worldId, networkId);

        if (entity) {
          const transform = entity.getComponent(TransformComponent);
          
          if (transform) {
            console.log("Reconciling",entity.name,networkId,"by",Math.abs(x-transform.x)+Math.abs(y-transform.y),"units");
            transform.x = x;
            transform.y = y;
          }
        }
      }

      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (player.worldId !== data.worldId)
        return;

      const x: number = data.x;
      const y: number = data.y;

      player.x = x;
      player.y = y;
      
      const playerEntity = this.simEngine.getWorld(player.worldId).playerEntities.get(client.sessionId);
      if (!playerEntity) return;

      const transform = playerEntity.getComponent(TransformComponent);
      if (!transform) return;

      transform.x = data.x;
      transform.y = data.y;
    });

    this.onMessage("interact", (client, data: { targetId: string, type: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      const worldInfo = this.state.worlds.get(player.worldId);
      if (!worldInfo) return;

      // Handle exiting the locker
      if (data.type === "Closet" && player.isHidden) {
        player.isHidden = false;

        // Find the locker we were in and free it
        for (const [id, interactable] of worldInfo.interactables) {
          if (interactable.type === "Closet" && (interactable as ClosetState).isOccupied) {
            // We should ideally check which locker we were in, but for 1 locker per player, this works
            // Ideally, you'd store `player.currentLockerId` in the schema.
          }
        }
        // For simplicity, we'll assume the client sends the correct targetId to exit
        const locker = worldInfo.interactables.get(data.targetId) as ClosetState;
        if (locker) locker.isOccupied = false;
        return;
      }

      // Handle entering the locker
      if (data.type === "Locker" && !player.isHidden) {
        const locker = worldInfo.interactables.get(data.targetId) as ClosetState;
        if (!locker || locker.isOccupied) return;

        // 1. Validate Distance (Anti-cheat)
        // You need the actual coordinates of the locker. If you stored them in the ECS,
        // you can fetch them. Assuming you have a map of object positions:
        const lockerPos = this.simEngine.getWorld(player.worldId).worldMap.findObject(
          (val: TiledObject) => { return val.id.toString() === locker.id; }
        );
        const dx = player.x - lockerPos.x;
        const dy = player.y - lockerPos.y;

        if (Math.sqrt(dx * dx + dy * dy) > 32) return; // Too far away

        // 2. Hide the player
        player.isHidden = true;
        locker.isOccupied = true;

        // 3. Stop movement and snap to locker center
        player.x = lockerPos.x;
        player.y = lockerPos.y;
        this.simEngine.setPlayerInput(player.worldId, client.sessionId, 0, 0);
      }
    });

    this.clock.setInterval(() => {
      this.measurePingsForAllClients();
    }, 3000);

    // this.clock.setInterval(() => {
    //   const world = this.simEngine.getWorld(this.gameBoardId);
    //   if (world) {
    //     console.log(world.networkEntities.keys());
    //   }
    // }, 3000);

    this.onMessage("tag_attempt", (client) => {
      const seen = this.rewind.lastSeenBy(client.sessionId);
      const me = this.state.players.get(client.sessionId);
      if (!me) return;

      let taggedSomeone = false;

      for (const [id, target] of this.state.players) {
        if (id === client.sessionId) continue;
        // Only tag players in the same world!
        if (target.worldId !== me.worldId) continue;

        const targetX = seen.value(target, "x");
        const targetY = seen.value(target, "y");

        const dx = targetX - me.x;
        const dy = targetY - me.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < 10) {
          taggedSomeone = true;
          console.log(`Player ${client.sessionId} lag-compensated tag on ${id}!`);

          const nx = distance > 0 ? dx / distance : 1;
          const ny = distance > 0 ? dy / distance : 0;
          const bounceForce = 10;

          me.x -= nx * bounceForce;
          me.y -= ny * bounceForce;
          target.x += nx * bounceForce;
          target.y += ny * bounceForce;
        }
      }

      if (taggedSomeone) {
        this.broadcast("tag_success", { tagger: client.sessionId });
      }
    });
    
    console.log("Game flow started");
    this.setPhase(GamePhase.Intermission, 5);
    this.generateGameBoard();

    // TODO : REMOVE LATER, THIS HERE IS JUST A SIMPLE BULLET TEST
    console.log("Starting bullet spawner");
    let bulletCount = 0;

    this.clock.setInterval(() => {
      let i = 0;
      let target: Entity;
      let playerCount = 0;
      const players: Entity[] = [];
      this.state.players.forEach((player: Player, sessionId: string) => {
        const world = this.state.worlds.get(player.worldId);
        if (world.type!=="GameBoard") {
          return;
        }
        const playerEntity = this.simEngine.getWorld(player.worldId).playerEntities.get(sessionId);
        if (!playerEntity)
          return;
        players.push(playerEntity);
        playerCount++;
        i++;
      });
      if (playerCount <= 0) {
        return;
      }
      target = players.at(Math.floor(Math.random()*playerCount));
      if (!target) {
        return;
      }
      bulletCount++;

      const createdAt = Date.now();
      const bulletSpawnConfig: BulletSpawnConfig = {
        targetNetworkId: target.getComponent(NetworkIdentityComponent).networkId,
        bulletId: bulletCount,
        createdAt
      }
      this.broadcast("spawnBullet", bulletSpawnConfig);
    }, 2000);
  }

  private setPhase(newPhase: GamePhase, durationSeconds: number) {
    console.log(`[GameFlow] Transitioning to phase: ${newPhase} for ${durationSeconds}s`);
    this.state.phase = newPhase;
    this.state.phaseTimer = durationSeconds;
    this.phaseTimeLeft = durationSeconds;
    this.tickAccumulator = 0;

    if (newPhase === GamePhase.Playing) {
      this.startRound();
    } else if (newPhase === GamePhase.Intermission) {
      this.returnToHub();
      this.clock.setTimeout(this.generateGameBoard, durationSeconds-5, this);
    }
  }

  measurePingsForAllClients() {
    this.clients.forEach((client) => {
      client.send("ping_request", { timestamp: Date.now() });
    })
  }

  onJoin(client: Client, options: any) {
    console.log(client.sessionId, "joined!");

    let targetWorldId = "Hub";
    let { x: spawnX, y: spawnY } = this.getSpawnPoint(targetWorldId);

    // 1. Add to Colyseus Schema
    const newPlayer = new Player({ x: spawnX, y: spawnY, sessionId: client.sessionId });
    newPlayer.worldId = targetWorldId;
    this.state.players.set(client.sessionId, newPlayer);

    // 2. Add to ECS Engine
    const playerEntity = this.simEngine.createPlayerEntity(targetWorldId, client.sessionId, spawnX, spawnY);
  }

  onLeave(client: Client, code: CloseCode) {
    console.log(client.sessionId, "left!", code);
    const player = this.state.players.get(client.sessionId);

    if (player) {
      // Remove from ECS Engine
      this.simEngine.removePlayer(player.worldId, client.sessionId);
      // Remove from Schema
      this.state.players.delete(client.sessionId);
    }
  }

  onDispose() {
    console.log("room", this.roomId, "disposing...");
  }

  step(ctx: StepContext) {
    this.phaseTimeLeft -= ctx.dt;
    this.tickAccumulator += ctx.dt;

    if (this.tickAccumulator >= 1.0) {
      this.tickAccumulator -= 1.0;
      this.state.phaseTimer = Math.max(0, Math.ceil(this.phaseTimeLeft));
      //console.log(this.state.phase,this.state.phaseTimer);

      if (this.state.phase === GamePhase.Playing) {
        const playerInRound = this.state.players.entries().filter((data: [string, Player]) => {
          const player = data[1];
          const world: WorldInfo = this.state.worlds.get(player.worldId);

          if (world.type === 'GameBoard') {
            return true;
          }
          return false;
        });

        if (playerInRound.toArray().length <= 0) {
          this.state.phaseTimer = 0;
        }
      }
    }

    // Evaluate Phase Transitions
    if (this.phaseTimeLeft <= 0) {
      if (this.state.phase === GamePhase.Intermission) {
        this.setPhase(GamePhase.Playing, 40);
      } else if (this.state.phase === GamePhase.Playing) {
        this.setPhase(GamePhase.Intermission, 10);
      } else if (this.state.phase === GamePhase.Ended) {
        this.setPhase(GamePhase.Intermission, 10);
      }
    }

    // Apply inputs to the correct world
    for (const [sessionId, player] of this.state.players) {
      let cmd;
      do {
        cmd = this.inputs.get(sessionId).next();
        if (cmd) {
          this.simEngine.setPlayerInput(player.worldId, sessionId, cmd.moveX, cmd.moveY);
        }
      } while (cmd);
    }

    // Tick ALL worlds at once
    this.simEngine.tick(ctx.dt);

    // Sync ECS state back to Colyseus Schema
    for (const [sessionId, player] of this.state.players) {
      const world = this.simEngine.getWorld(player.worldId);
      if (!world) continue;

      const entity = world.playerEntities.get(sessionId);
      if (!entity) continue;

      const transform = entity.getComponent(TransformComponent);
      const vel = entity.getComponent(VelocityComponent);

      if (transform) {
        player.x = transform.x;
        player.y = transform.y;
      }
      if (vel) {
        player.vx = vel.vx;
        player.vy = vel.vy;
      }
    }

    for (const [worldId, worldInfo] of this.state.worlds) {
      const world = this.simEngine.getWorld(worldId);
      if (!world) continue;

      worldInfo.interactables.forEach((state, entityId) => {
        const entity = world.entities.get(entityId);
        if (!entity) return;
        
        const monster = entity.getComponent(MonsterComponent);
        
        if (monster) {
          const mState = state as MonsterState;
          mState.aiState = monster.state;

          const path = entity.getComponent(PathfindingComponent);
          if (path) {
            if (path.path && path.path.length > 0) {
              const goal = path.path.at(path.path.length-1);
              mState.currentTargetX = goal.x;
              mState.currentTargetY = goal.y;
              mState.currentTargetEntityId = monster.targetEntityId;
            }
          }

          const sight = entity.getComponent(SightComponent);
          if (sight) mState.direction = sight.direction;
          
          if (state.type === "Chomper") {
            const cState = state as ChomperState;
            
            const dash = entity.getComponent(ChargeDashComponent);
            if (dash) cState.dashState = dash.state;
          }
        }

        const transform = entity.getComponent(TransformComponent);

        if (transform) {
          state.x = transform.x;
          state.y = transform.y;
        }
      });
    }
  }

  generateGameBoard(room?: MyRoom) {
    if ((room ?? this).gameBoardId) return; // Prevent multiple concurrent boards

    console.log("Generating Game Board!");
    const seed = Math.floor(Math.random() * 1000000);
    const bulletSeed = Math.floor(Math.random() * 1000000);
    (room ?? this).gameBoardId = `Game_${seed}`;

    const info = new WorldInfo();
    info.type = "GameBoard";
    info.mapSeed = seed;
    info.bulletSeed = bulletSeed;
    //this.state.worlds.set(this.gameBoardId, info);

    loadMapData(info).then((loadedMapData: LoadedMapData) => {
      info.mapData = loadedMapData;
      (room ?? this).state.worlds.set((room ?? this).gameBoardId, info);
    });
  }

  async startRound() {
    while (!this.state.worlds.get(this.gameBoardId)) {
      await this.clock.duration(1000);
    }
    const info = this.state.worlds.get(this.gameBoardId);
    while (!info.mapData) {
      await this.clock.duration(1000);
    }
    const gbWorld = info.mapData.worldMap;
    const gameplayObjects = info.mapData.gameplayObjects;

    const simWorld = this.simEngine.createWorld(this.gameBoardId, gbWorld);
    this.simEngine.spawnGameplayObjects(this.gameBoardId, gameplayObjects);

    loadGameplayObjectsToWorldInfo(gameplayObjects, info);

    // Move all players into the new world
    let spawnPoint = this.getSpawnPoint(this.gameBoardId);
    for (const [sessionId, player] of this.state.players) {
      this.movePlayerToWorld(sessionId, player, this.gameBoardId, spawnPoint.x, spawnPoint.y);
    }
    
    let spawnPointMonster = this.getSpawnPoint(this.gameBoardId, "MONSTER");
    const monsterEntity = createChomperMonster(this.simEngine, this.gameBoardId, spawnPointMonster.x, spawnPointMonster.y, "entity_"+this.entityIdCounter++);
    const monsterId = monsterEntity.id.toString();

    const mState = new ChomperState();
    mState.id = monsterEntity.getComponent(NetworkIdentityComponent).networkId;
    mState.x = spawnPointMonster.x;
    mState.y = spawnPointMonster.y;
    
    info.interactables.set(monsterId, mState);
    
    simWorld.entities.set(monsterId, monsterEntity);
  }

  returnToHub() {
    if (!this.gameBoardId) return;

    console.log("Returning everyone to the Hub!");
    const oldGameBoardId = this.gameBoardId;
    this.gameBoardId = null; // Clear it before moving players back

    // Move all players back to Hub
    for (const [sessionId, player] of this.state.players) {
      let spawnPoint = this.getSpawnPoint("Hub");
      this.movePlayerToWorld(sessionId, player, "Hub", spawnPoint.x, spawnPoint.y);
    }

    // Destroy the Game Board
    this.simEngine.removeWorld(oldGameBoardId);
    this.state.worlds.delete(oldGameBoardId);
  }

  private movePlayerToWorld(sessionId: string, player: Player, targetWorldId: string, spawnX: number, spawnY: number) {
    this.simEngine.removePlayer(player.worldId, sessionId);
    const targetWorldInfo = this.state.worlds.get(targetWorldId);

    player.worldId = targetWorldId;
    player.x = spawnX;
    player.y = spawnY;
    player.vx = 0;
    player.vy = 0;

    this.clients.get(sessionId)?.send("moveToWorld", { worldInfo: targetWorldInfo, worldId: targetWorldId });

    this.simEngine.createPlayerEntity(targetWorldId, sessionId, spawnX, spawnY);
  }

  private getSpawnPoint(worldId: string, affiliation: string = "PLAYER"): { x: number, y: number } {
    const world = this.simEngine.getWorld(worldId);
    if (!world || !world.worldMap) return { x: 500, y: 500 };

    if (affiliation)
      affiliation = affiliation.toUpperCase();

    let spawnArea = world.worldMap.findObject((val: TiledObject) => val.type == 'SpawnArea' && (
      !affiliation || !val.properties || val.properties.find((prop) => prop.name==="faction" && prop.value===affiliation)
    ));

    if (spawnArea) {
      return { x: spawnArea.x + spawnArea.width / 2, y: spawnArea.y + spawnArea.height / 2 };
    } else {
      return {
        x: (world.worldMap.mapData.width * world.worldMap.mapData.tilewidth) / 2,
        y: (world.worldMap.mapData.height * world.worldMap.mapData.tileheight) / 2
      };
    }
  }

  onDrop(client: Client, code: CloseCode) {
    this.allowReconnection(client, 30).catch(() => { });
  }

  onReconnect(client: Client) {
    console.log(client.sessionId, "reconnected!");
  }
}