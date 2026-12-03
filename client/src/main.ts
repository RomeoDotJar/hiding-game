import {
  GAME_VERSION,
  TILEMAP_UPSCALE,
  USE_LOCALHOST,
} from "./shared/constants.js";
import {
  Application,
  Assets,
  BlurFilter,
  ColorMatrixFilter,
  Container,
  Filter,
  Graphics,
  isMobile,
  Rectangle,
  Sprite,
  Text,
  Texture,
  TextureStyle,
  Ticker,
} from "pixi.js";
import { connectToGame, GameNetwork } from "./network";
import { DebugUI } from "./ui/DebugUI.js";
import { setInput } from "./input.js";
import { Callbacks } from "@colyseus/sdk";
import { PROXY_URL } from "./shared/constants.js";
import {
  Player,
  WorldInfo,
  InteractableState,
  ChomperState,
  MonsterState,
} from "./shared/schema/MyRoomState.js";
import { WorldMap } from "./shared/world/WorldMap.js";
import { loadMapData } from "./shared/world/utils/load.js";
import { GeneratedGameplayObject as GameplayObject } from "./shared/world/generation/types/GameplayTypes.js";
import { GeneratedRoom } from "./shared/world/generation/types/RoomTypes.js";
import { TILE_HEIGHT, TILE_WIDTH } from "./shared/world/MapGeometry.js";
import { VisionRenderer } from "./render/VisionRenderer.js";
import { RenderSystem } from "./render/RenderSystem.js";
import {
  TransformComponent,
  VelocityComponent,
  SightComponent,
  AttributeComponent,
  MonsterComponent,
  NetworkIdentityComponent,
} from "./shared/simulation/components.js";
import { CRTFilter, RGBSplitFilter } from "pixi-filters";
import gsap from "gsap";
import { BulletSystem } from "./shared/simulation/systems/BulletSystem.js";
import { Entity } from "@esengine/ecs-framework";
import { LinearBehavior } from "./shared/simulation/entities/bullets/LinearBehavior.js";
import { BulletSpawnConfig } from "./shared/simulation/entities/config/BulletSpawnConfig.js";
import { createChomperMonster } from "./shared/simulation/entities/monsters/chomper/factory.js";
import { GotoGoal } from "./shared/pathfinding/goals/GotoGoal.js";
import { clientEngine } from "./clientEngine.js";

const debugUI = new DebugUI();

console.log("Running main.ts");

async function updateUptime() {
  if (USE_LOCALHOST && import.meta.env.DEV) return;
  try {
    const response = await fetch(`${PROXY_URL}/get-uptime`);
    const data = await response.json();

    if (data.remainingSeconds !== undefined) {
      const minutes = Math.floor(data.remainingSeconds / 60);
      const seconds = data.remainingSeconds % 60;
      const timeString = `${minutes}:${seconds.toString().padStart(2, "0")}`;
      debugUI.updateField("Uptime", timeString);
    }
  } catch (err) {
    debugUI.updateField("Uptime", "Error: " + err);
  }
}

let currentWorldId = "";
let currentWorldMap: WorldMap;

let renderSystem: RenderSystem;

const cameraContainer: Container = new Container();
cameraContainer.sortableChildren = true;

const playerContainer: Container = new Container();
playerContainer.sortableChildren = true;
const topEntityContainer: Container = new Container();
topEntityContainer.sortableChildren = true;
const debugContainer: Container = new Container();

const fogContainer = new Container();

let fogTexture: Texture;
let fogSprite: Sprite;

// FILTERS INIT
const crtFilter = new CRTFilter({ curvature: 10 });
const rbgSplitFilter = new RGBSplitFilter({
  red: { x: -5, y: 0 },
  green: { x: 0, y: 5 },
});
const desaturateFilter = new ColorMatrixFilter();
desaturateFilter.desaturate();
const darkFilter = new ColorMatrixFilter();
darkFilter.brightness(0.5, true);
const blurFilter = new BlurFilter({
  strength: 2,
  padding: 2,
  clipToViewport: true,
});

let app: Application;
let zoomScale: number = 1;

const resizeFogSprite = (t: number = 0) => {
  if (cameraContainer) {
    const BASE_WIDTH = 850; // The width at which zoom is 1.0
    const MIN_ZOOM = 0.6; // Don't zoom out further than this

    zoomScale = Math.max(MIN_ZOOM, Math.min(1, window.innerWidth / BASE_WIDTH));

    cameraContainer.scale.set(zoomScale);
  }

  if (crtFilter) {
    crtFilter.vignetting = 0.4 * zoomScale * zoomScale;
  }

  if (!fogTexture) return;
  const width = window.innerWidth / zoomScale;
  const height = window.innerHeight / zoomScale;

  const targetWidth = width + 150 + ((1 + Math.cos(t / 4000)) * width) / 16;
  const targetHeight = height + 150 + ((1 + Math.sin(t / 3000)) * height) / 16;

  const scaleX = targetWidth / fogTexture.width;
  const scaleY = targetHeight / fogTexture.height;

  fogSprite.scale.set(scaleX, scaleY);
};
resizeFogSprite();

const visionRenderer = new VisionRenderer(fogContainer);
const visionGraphics = visionRenderer.getGraphics();
visionGraphics.blendMode = "erase";

let copyContainers: Container[] = [];

fogContainer.filters = [blurFilter, rbgSplitFilter, darkFilter];
cameraContainer.filters = [crtFilter];

const copyContainerFilters: Filter[] = [desaturateFilter];

const guiContainer = new Container();
const loadingGuiContainer = new Container();
loadingGuiContainer.zIndex = 100000;
guiContainer.addChild(loadingGuiContainer);

const leftBorder = new Graphics();
const rightBorder = new Graphics();
const loadingText = new Text({
  text: "",
  style: { fill: "#efefef", fontSize: 24, fontFamily: "Consolas,Arial" },
});
const loadingTextTitle = new Text({
  text: "",
  style: { fill: "#ffffff", fontSize: 64, fontFamily: "Consolas,Arial" },
});

loadingGuiContainer.addChild(
  leftBorder,
  rightBorder,
  loadingText,
  loadingTextTitle,
);
loadingGuiContainer.visible = false;

function startLoadingScreen(worldId: string): void {
  gsap.killTweensOf([leftBorder, rightBorder, loadingText, loadingTextTitle]);

  leftBorder
    .clear()
    .rect(0, 0, window.innerWidth / 2, window.innerHeight)
    .fill(0x000000);
  rightBorder
    .clear()
    .rect(0, 0, window.innerWidth / 2, window.innerHeight)
    .fill(0x000000);

  leftBorder.x = -window.innerWidth / 2;
  rightBorder.x = window.innerWidth;
  loadingText.text = "Traversing to...";
  loadingText.anchor.set(0.5);
  loadingText.position.set(window.innerWidth / 2, window.innerHeight / 2 - 64);
  loadingText.alpha = 0;

  loadingTextTitle.text = worldId.toUpperCase();
  loadingTextTitle.anchor.set(0.5);
  loadingTextTitle.position.set(window.innerWidth / 2, window.innerHeight / 2);
  loadingTextTitle.alpha = 0;

  loadingGuiContainer.visible = true;

  gsap.to(leftBorder, { x: 0, duration: 0.2, ease: "power2.inOut" });
  gsap.to(rightBorder, {
    x: window.innerWidth / 2,
    duration: 0.2,
    ease: "power2.inOut",
  });
  gsap.to(loadingText, { alpha: 1, delay: 0.125, duration: 0.5 });
  gsap.to(loadingTextTitle, { alpha: 1, delay: 0.25, duration: 0.5 });
}

function stopLoadingScreen(): void {
  gsap.killTweensOf([leftBorder, rightBorder, loadingText, loadingTextTitle]);

  const width = window.innerWidth;

  gsap
    .timeline({
      onComplete: () => {
        loadingGuiContainer.visible = false;
        leftBorder.x = -width / 2;
        rightBorder.x = width;
        loadingText.alpha = 0;
        loadingTextTitle.alpha = 0;
      },
    })
    .to(leftBorder, { x: -width / 2, duration: 0.45, ease: "power3.in" }, 0)
    .to(rightBorder, { x: width, duration: 0.45, ease: "power3.in" }, 0)
    .to(loadingText, { alpha: 0, duration: 0.2, ease: "power2.in" }, 0)
    .to(loadingTextTitle, { alpha: 0, duration: 0.5, ease: "power2.in" }, 0);
}

async function initGame(app: Application, net: GameNetwork) {
  const { room } = net;

  clientEngine.initCollisionHandlers(room);

  console.log("Successfully connected to the game room", room.roomId);
  debugUI.updateField("Room", room.roomId);
  debugUI.updateField("PlayerID", room.sessionId);

  const worldId = room.state.players.get(room.sessionId)?.worldId;
  let worldInfo = room.state.worlds.get(worldId!);

  if (!worldInfo) {
    console.error("No world info found for player!");
    return;
  }

  const callbacks = Callbacks.get(room);

  const spawnInteractableEntity = (state: InteractableState) => {
    const world = clientEngine.getWorld(currentWorldId);
    if (!world) return;

    if (world.networkEntities.has(state.id))
      return world.networkEntities.get(state.id);

    let entity: Entity | undefined;

    if (state.type === "Chomper") {
      const chomperState = state as ChomperState;
      entity = createChomperMonster(
        clientEngine,
        currentWorldId,
        chomperState.x,
        chomperState.y,
        state.id,
      );
    } else {
      // Generic interactables (Chest, Door, etc.)e
      entity = clientEngine.createEntity(
        currentWorldId,
        `Interactable_${state.id}`,
        state.id,
      );
      const t = entity?.getOrCreateComponent(TransformComponent);
      if (t) {
        t.x = state.x;
        t.y = state.y;
      }
    }
    return entity;
  };

  const removeInteractableEntity = (id: string) => {
    const world = clientEngine.getWorld(currentWorldId);
    const entity = clientEngine.getNetworkEntity(currentWorldId, id);
    if (world && entity) {
      clientEngine.destroyEntity(currentWorldId, entity);
      world.scene.destroyEntities([entity]);
    }
  };

  // --- Player Entity Management ---
  const spawnPlayerEntity = (player: Player, sessionId: string) => {
    const world = clientEngine.getWorld(currentWorldId);
    if (!world) return;

    const isMe = sessionId === room.sessionId;
    clientEngine.createPlayerEntity(
      currentWorldId,
      sessionId,
      player.x,
      player.y,
    );

    if (isMe) {
      callbacks.listen(player, "isHidden", (isHidden: boolean) => {
        console.log(isHidden ? "You are hiding." : "You left the closet.");
      });
    }
  };

  const removePlayerEntity = (player: Player, sessionId: string) => {
    clientEngine.removePlayer(player.worldId, sessionId);
  };

  const syncPlayerWorld = (player: Player, sessionId: string) => {
    const world = clientEngine.getWorld(currentWorldId);
    if (!world) return;

    const existingEntity = world.playerEntities.get(sessionId);

    if (player.worldId !== currentWorldId) {
      if (existingEntity) removePlayerEntity(player, sessionId);
      return;
    }

    if (!existingEntity) spawnPlayerEntity(player, sessionId);
  };

  callbacks.onAdd("players", (player: Player, sessionId: string) => {
    callbacks.listen(player, "worldId", () =>
      syncPlayerWorld(player, sessionId),
    );
    syncPlayerWorld(player, sessionId);
  });
  callbacks.onRemove("players", removePlayerEntity);

  const updatePlayerList = () => {
    const playerIds = Array.from(room.state.players.keys());
    const shortIds = playerIds.map((id: string) => id.substring(0, 4));
    const displayString = `${playerIds.length} [${shortIds.join(", ")}]`;
    debugUI.updateField("Players", displayString);
  };

  callbacks.onAdd("players", () => updatePlayerList());
  callbacks.onRemove("players", () => updatePlayerList());
  updatePlayerList();

  // --- World Transition ---
  room.onMessage(
    "moveToWorld",
    async ({ worldInfo: newWorldInfo, worldId }) => {
      if (worldId === currentWorldId) return;
      startLoadingScreen(worldId);

      await new Promise<void>((resolve) => setTimeout(resolve, 500));

      // Cleanup old world
      room.state.players.forEach((player, sessionId) =>
        removePlayerEntity(player, sessionId),
      );

      clientEngine.removeWorld(currentWorldId);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      currentWorldId = worldId;
      const newWorldMap = await loadFromWorldInfo(app, newWorldInfo);
      if (!newWorldMap) return;

      currentWorldMap = newWorldMap;

      // Spawn players
      room.state.players.forEach((player, sessionId) => {
        if (player.worldId === currentWorldId)
          spawnPlayerEntity(player, sessionId);
      });

      // Initial spawn of interactables/monsters (the ticker will handle the rest)
      if (newWorldInfo.interactables.forEach)
        newWorldInfo.interactables.forEach((state: InteractableState) => {
          spawnInteractableEntity(state);
        });
      worldInfo = newWorldInfo;

      await new Promise<void>((resolve) => setTimeout(resolve, 100));
      stopLoadingScreen();
    },
  );

  callbacks.listen("phase", (newPhase: string) =>
    debugUI.updateField("Phase", newPhase.toUpperCase()),
  );
  callbacks.listen("phaseTimer", (timeRemaining: number) =>
    debugUI.updateField("Timer", `${timeRemaining}s`),
  );

  setInterval(
    () => room.ping((ms: number) => debugUI.updateField("Ping", `${ms}ms`)),
    1000,
  );
  setInterval(updateUptime, 15000);
  updateUptime();

  // setInterval(
  //   () => {
  //     const world = clientEngine.getWorld(currentWorldId);
  //     if (world) {
  //       console.log(world.networkEntities);
  //     }
  //   }, 3000
  // );

  currentWorldId = worldId ?? "";

  while (!currentWorldMap) {
    const worldMap = await loadFromWorldInfo(app, worldInfo);
    if (!worldMap) continue;
    currentWorldMap = worldMap;
  }

  // Initial spawn
  room.state.players.forEach((player, sessionId) =>
    spawnPlayerEntity(player, sessionId),
  );
  worldInfo.interactables.forEach((state) => spawnInteractableEntity(state));

  let lastVisibleAt = 0;
  let pendingEvents: { event: () => void; age: number }[] = [];

  // --- Main Game Loop ---
  app.ticker.add((ticker: Ticker) => {
    const now = performance.now();
    const deltaTime = Math.min(0.1, ticker.deltaMS / 1000);

    if (pendingEvents.length > 0) {
      for (const data of pendingEvents) {
        const age = data.age + deltaTime;
        if (age >= 0) data.event();
        data.age = age;
      }
      pendingEvents = pendingEvents.filter((data) => data.age < 0);
    }
    lastVisibleAt = Date.now();

    const world = clientEngine.getWorld(currentWorldId);
    if (!world) return;

    if (bulletSystem) bulletSystem.dt = deltaTime;

    const localPlayerSchema = room.state.players.get(room.sessionId);
    const localEntity = world.playerEntities.get(room.sessionId);

    // 1. Local Input
    if (localPlayerSchema) {
      setInput(now, localPlayerSchema, net, clientEngine);
    }

    // 2. Filters
    crtFilter.time = app.ticker.lastTime / 2;
    rbgSplitFilter.red.x = (3 - Math.sin(app.ticker.lastTime / 8000)) / 2;
    rbgSplitFilter.green.y = -(3 - Math.cos(app.ticker.lastTime / 9000)) / 2;

    // 3. Fog of War
    resizeFogSprite(app.ticker.lastTime);
    if (localEntity) {
      const transform = localEntity.getComponent(TransformComponent);
      const sight = localEntity.getComponent(SightComponent);

      if (transform && sight) {
        let allEntities =
          clientEngine
            .getWorld(currentWorldId)
            ?.scene.querySystem.queryAll(TransformComponent).entities || [];
        allEntities = allEntities.filter((ent) => ent.id !== localEntity.id);

        visionRenderer.draw(
          currentWorldMap,
          transform.x,
          transform.y,
          sight,
          allEntities,
        );
        visionRenderer.getGraphics().scale.set(TILEMAP_UPSCALE);
      }

      const attrs = localEntity.getComponent(AttributeComponent);
      if (attrs) {
        const speed = attrs.attributes.get("speed");
        if (speed) debugUI.updateField("Speed", speed.current);
        const health = attrs.attributes.get("health");
        if (health) debugUI.updateField("Health", health.current);
      }
    }

    const myNetworkId = localEntity?.getComponent(
      NetworkIdentityComponent,
    )?.networkId;

    // 4. Sync Interactables (Spawn, Sync, and Remove via Polling)
    const currentWorldInfo = room.state.worlds.get(currentWorldId);
    if (currentWorldInfo) {
      // Spawn new + Sync existing
      currentWorldInfo.interactables.forEach((state) => {
        const entity = spawnInteractableEntity(state);

        if (!entity) return;

        const debugSprite = renderSystem.debugSprites.get(entity);

        if (debugSprite) {
          debugSprite.x = state.x * TILEMAP_UPSCALE;
          debugSprite.y = state.y * TILEMAP_UPSCALE;
        }

        const transform = entity.getComponent(TransformComponent);
        const ai = entity.getComponent(MonsterComponent);

        if (ai && ai.targetEntityId !== myNetworkId && transform) {
          if (
            Math.abs(state.x - transform.x) >
            32 + (localPlayerSchema?.ping ?? 0) / 20
          ) {
            transform.x = state.x;
          }
          if (
            Math.abs(state.y - transform.y) >
            32 + (localPlayerSchema?.ping ?? 0) / 20
          ) {
            transform.y = state.y;
          }
        }
        if (ai) {
          const mState = state as MonsterState;

          if (!ai.currentGoal) {
            ai.currentGoal = new GotoGoal();
          }

          const endpoint = ai.currentGoal.getCurrentTarget();

          if (mState.currentTargetX && mState.currentTargetY) {
            if (
              !endpoint ||
              endpoint.x !== mState.currentTargetX ||
              endpoint.y !== mState.currentTargetY
            ) {
              ai.currentGoal = new GotoGoal(
                mState.currentTargetX,
                mState.currentTargetY,
              );
            }
          } else if (mState.currentTargetEntityId) {
            const targetEntity = world.networkEntities.get(
              mState.currentTargetEntityId,
            );
            if (targetEntity) {
              const t = targetEntity.getComponent(TransformComponent);
              if (t) {
                if (!endpoint || endpoint.x !== t.x || endpoint.y !== t.y) {
                  ai.currentGoal = new GotoGoal(t.x, t.y);
                }
              }
            }
          }

          const sight = entity.getComponent(SightComponent);
          if (sight) {
            sight.direction = mState.direction ?? sight.direction;
          }

          const pos = ai.currentGoal?.getCurrentTarget();
          if (pos) {
            debugUI.updateField(
              "ChomperGoal",
              Math.round(pos.x) * TILE_WIDTH * TILEMAP_UPSCALE +
                " " +
                Math.round(pos.y) * TILE_HEIGHT * TILEMAP_UPSCALE,
            );
            debugUI.updateField("ChomperState", mState.aiState);
          }

          if (state.type === "Chomper") {
            const cState = state as ChomperState;
            debugUI.updateField(
              "ChomperPos",
              Math.round(cState.x) * TILEMAP_UPSCALE +
                " " +
                Math.round(cState.y) * TILEMAP_UPSCALE,
            );
          }
        }
      });

      // Remove stale interactables
      for (const [id] of world.networkEntities.keys()) {
        if (!currentWorldInfo.interactables.has(id)) {
          removeInteractableEntity(id);
        }
      }
    }

    // 5. Sync Remote Players
    for (const [sessionId, playerSchema] of room.state.players) {
      const entity = world.playerEntities.get(sessionId);
      if (!entity) continue;

      const transform = entity.getComponent(TransformComponent);
      const vel = entity.getComponent(VelocityComponent);

      if (transform && vel) {
        if (sessionId === room.sessionId) {
          const deltaX = playerSchema.x - transform.x;
          const deltaY = playerSchema.y - transform.y;
          let tooFar = false;

          if (Math.abs(deltaX) > 40) {
            // transform.x = playerSchema.x;
            tooFar = true;
          }
          if (Math.abs(deltaY) > 40) {
            // transform.y = playerSchema.y;
            tooFar = true;
          }
          if (tooFar) {
            room.send("playerReconcile", {
              x: transform.x,
              y: transform.y,
              worldId: currentWorldId,
              entityData: [],
            });
          }
          continue;
        }
        transform.x += (playerSchema.x - transform.x) * 0.3;
        transform.y += (playerSchema.y - transform.y) * 0.3;
        vel.vx = playerSchema.vx;
        vel.vy = playerSchema.vy;
      }
    }

    // 6. Tick ECS
    clientEngine.tick(deltaTime);

    if (renderSystem && localEntity && localPlayerSchema) {
      const debugSprite = renderSystem.debugSprites.get(localEntity);

      if (debugSprite) {
        debugSprite.x = localPlayerSchema?.x * TILEMAP_UPSCALE;
        debugSprite.y = localPlayerSchema?.y * TILEMAP_UPSCALE;
      }
    }

    // 7. Camera
    const localTransform = localEntity?.getComponent(TransformComponent);
    if (localTransform) {
      cameraContainer.x =
        window.innerWidth / 2 - localTransform.x * TILEMAP_UPSCALE * zoomScale;
      cameraContainer.y =
        window.innerHeight / 2 - localTransform.y * TILEMAP_UPSCALE * zoomScale;

      if (isMobile.any) {
        cameraContainer.y -= 60;
      }

      fogSprite.x = localTransform.x * TILEMAP_UPSCALE - 64;
      fogSprite.y = localTransform.y * TILEMAP_UPSCALE - 64;
    }
  });

  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });

  const RELOAD_AFTER_MS_AFK = 1000 * 60 * 2.5;

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    const now = Date.now();
    const hiddenMs = now - lastVisibleAt;
    lastVisibleAt = Date.now();

    if (hiddenMs >= RELOAD_AFTER_MS_AFK) {
      console.warn(`Tab hidden ${(hiddenMs / 1000) | 0}s, reloading`);
      location.reload();
      return;
    }

    const world = clientEngine.getWorld(currentWorldId);
    if (!world) return;

    let remaining = Math.min(hiddenMs / 1000, 20);
    if (remaining > 0.05) console.log("Caught up by", remaining);
    while (remaining > 0) {
      const step = Math.min(remaining, 0.05);
      clientEngine.tick(step);
      remaining -= step;

      for (const data of pendingEvents) {
        const age = data.age + step;
        if (age >= 0) data.event();
        data.age = age;
      }
      pendingEvents = pendingEvents.filter((data) => data.age < 0);
    }
  });

  setInterval(() => {
    const player = room.state.players.get(room.sessionId);
    if (!player) return;

    const playerEntity = clientEngine
      .getWorld(player.worldId)
      ?.playerEntities.get(room.sessionId);
    if (!playerEntity) return;

    const transform = playerEntity.getComponent(TransformComponent);
    if (!transform) return;

    const currentWorldInfo = room.state.worlds.get(currentWorldId);
    const entityData: { networkId: string; x: number; y: number }[] = [];
    if (currentWorldInfo) {
      // Spawn new + Sync existing
      currentWorldInfo.interactables.forEach((state) => {
        const entity = spawnInteractableEntity(state);

        if (entity) {
          const transform = entity.getComponent(TransformComponent);
          const ai = entity.getComponent(MonsterComponent);
          const networkId = entity.getComponent(
            NetworkIdentityComponent,
          )?.networkId;
          const myNetworkId = playerEntity.getComponent(
            NetworkIdentityComponent,
          )?.networkId;

          if (
            ai &&
            ai.targetEntityId === myNetworkId &&
            transform &&
            networkId
          ) {
            entityData.push({ networkId, x: transform.x, y: transform.y });
          }
        }
      });
    }

    room.send("playerReconcile", {
      x: transform.x,
      y: transform.y,
      worldId: currentWorldId,
      entityData,
    });
  }, 1000);

  room.onMessage("spawnBullet", (bulletSpawnConfig: BulletSpawnConfig) => {
    const world = clientEngine.getWorld(currentWorldId);
    if (!world) return;

    const ageSec = (lastVisibleAt - bulletSpawnConfig.createdAt) / 1000;

    pendingEvents.push({
      event: () => {
        const target = clientEngine.getNetworkEntity(
          currentWorldId,
          bulletSpawnConfig.targetNetworkId,
        );
        if (!target) return;
        let behaviorType = LinearBehavior;
        for (const bt of [LinearBehavior]) {
          if (bt.name === bulletSpawnConfig.behavior) {
            behaviorType = bt;
            break;
          }
        }
        const behavior = new behaviorType(target);
        clientEngine.createBulletEntity(
          world.id,
          "" + bulletSpawnConfig.bulletId,
          behavior,
          bulletSeed,
        );
      },
      age: ageSec,
    });
  });
}

async function renderMapData(
  worldMap: WorldMap,
  cameraContainer: Container,
  gameplayObjects?: GameplayObject[],
  generatedRooms: GeneratedRoom[] = [],
) {
  if (!gameplayObjects && !generatedRooms) return;
  const mapData = worldMap.mapData;

  const tilesetInfo = mapData.tilesets[0];
  const baseTexture = await Assets.load(
    `assets/${tilesetInfo.source.split(".")[0]}.png`,
  );

  for (const copyContainer of copyContainers) {
    copyContainer.destroy({ children: true, texture: false });
  }
  copyContainers = [];

  window.addEventListener("resize", () => resizeFogSprite());

  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  const renderScale = TILEMAP_UPSCALE;
  const tileTextures: Record<number, Texture> = {};
  const cols = Math.floor(baseTexture.width / mapData.tilewidth);
  const rows = Math.floor(baseTexture.height / mapData.tileheight);

  let gid = tilesetInfo.firstgid || 1;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const frame = new Rectangle(
        col * (mapData.tilewidth + 1),
        row * (mapData.tileheight + 1),
        mapData.tilewidth,
        mapData.tileheight,
      );
      tileTextures[gid] = new Texture({ source: baseTexture.source, frame });
      gid++;
    }
  }

  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  for (const layer of mapData.layers) {
    if (layer.type !== "tilelayer" || !layer.visible || !layer.data) continue;

    const layerContainer = new Container();
    layerContainer.alpha = layer.opacity ?? 1;

    let copyContainer: Container | undefined = undefined;

    if (layer.name === "wall") {
      copyContainer = new Container();
      copyContainer.alpha = layerContainer.alpha;
      copyContainer.filters = copyContainerFilters;
      copyContainers.push(copyContainer);
    }

    for (let i = 0; i < layer.data.length; i++) {
      const rawGid = layer.data[i];
      if (rawGid === 0) continue;

      const cleanGid = rawGid & ~(FLIP_D | FLIP_H | FLIP_V);
      const texture = tileTextures[cleanGid];

      if (texture) {
        const getSprite = (): Sprite => {
          const sprite = new Sprite(texture);
          sprite.anchor = 0.5;
          sprite.width *= renderScale;
          sprite.height *= renderScale;
          const col = i % (layer.width ?? 10);
          const row = Math.floor(i / (layer.width ?? 10));

          const flipH = (rawGid & FLIP_H) !== 0 ? 1 : 0;
          const flipV = (rawGid & FLIP_V) !== 0 ? 1 : 0;
          const flipD = (rawGid & FLIP_D) !== 0 ? 1 : 0;

          if (flipD) {
            sprite.rotation = Math.PI / 2;
            sprite.scale.x *= flipV ? -1 : 1;
            sprite.scale.y *= flipH ? 1 : -1;
          } else {
            sprite.scale.x *= flipH ? -1 : 1;
            sprite.scale.y *= flipV ? -1 : 1;
          }

          sprite.x = (col + 0.5) * mapData.tilewidth * renderScale;
          sprite.y = (row + 0.5) * mapData.tileheight * renderScale;
          return sprite;
        };

        layerContainer.addChild(getSprite());
        if (copyContainer) {
          const sprite = getSprite();
          sprite.scale.x += 0.1;
          sprite.scale.y += 0.1;
          copyContainer.addChild(sprite);
        }
      }
    }

    if (
      layer.properties?.find((prop) => prop.name == "Background")?.value !==
      true
    ) {
      try {
        cameraContainer.getChildIndex(playerContainer);
      } catch {
        cameraContainer.addChild(playerContainer);
      }
    }

    layerContainer.cacheAsTexture(true);
    cameraContainer.addChild(layerContainer);
  }
  cameraContainer.addChild(fogContainer);
  cameraContainer.addChild(topEntityContainer);
  for (const copyContainer of copyContainers) {
    fogContainer.addChildAt(copyContainer, 1);
  }
  cameraContainer.addChild(debugContainer);
}

let bulletSystem: BulletSystem;
let bulletSeed: number = 0;

async function loadFromWorldInfo(app: Application, worldInfo: WorldInfo) {
  const { worldMap, gameplayObjects, generatedRooms } =
    await loadMapData(worldInfo);
  if (!worldMap) return;
  bulletSeed = worldInfo.bulletSeed ?? bulletSeed;
  return loadFromWorldMap(app, worldMap, gameplayObjects, generatedRooms);
}

async function loadFromWorldMap(
  app: Application,
  worldMap: WorldMap,
  gameplayObjects?: GameplayObject[],
  generatedRooms: GeneratedRoom[] = [],
) {
  generatedRooms = generatedRooms ?? [];

  cameraContainer.removeChildren();

  app.stage.addChildAt(cameraContainer, 0);
  if (!app.stage.children.find((v) => v === guiContainer)) {
    app.stage.addChild(guiContainer);
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await renderMapData(
    worldMap,
    cameraContainer,
    gameplayObjects,
    generatedRooms,
  );

  const tryWorld = clientEngine.getWorld(currentWorldId);
  if (!tryWorld) clientEngine.createWorld(currentWorldId, worldMap);
  const world = clientEngine.getWorld(currentWorldId)!;

  renderSystem = new RenderSystem(worldMap);
  renderSystem.setStage(playerContainer, topEntityContainer, debugContainer);
  world.scene.addSystem(renderSystem);

  bulletSystem = new BulletSystem();
  world.scene.addSystem(bulletSystem);

  return worldMap;
}

TextureStyle.defaultOptions.scaleMode = "nearest";

const FLIP_H = 0x80000000;
const FLIP_V = 0x40000000;
const FLIP_D = 0x20000000;

(async () => {
  if (window.location.pathname !== "/hiding-game/") {
    console.log("Trying to reach", window.location.pathname);
    return;
  }
  app = new Application();
  await app.init({ background: "#110011", resizeTo: window });

  fogTexture = await Assets.load<Texture>(
    "assets/sprites/vfx/bg/eyesbg_noise.png",
  );
  fogSprite = new Sprite(fogTexture);
  fogSprite.anchor = 0.5;
  fogContainer.addChildAt(fogSprite, 0);

  document.getElementById("pixi-container")!.appendChild(app.canvas);
  debugUI.addField("Version", GAME_VERSION);
  debugUI.addField("FPS", "");
  debugUI.addField("Room", "connecting...");
  debugUI.addField("Phase", "connecting...");
  debugUI.addField("Timer", "0s");
  debugUI.addField("Ping", "");
  debugUI.addField("Uptime", "");
  debugUI.addField("PlayerID", "");
  debugUI.addField("Position", "");
  debugUI.addField("Velocity", "");
  debugUI.addField("ServerPos", "");
  debugUI.addField("Players", "");

  if (!isMobile.any) {
    debugUI.addInputField("FPS Cap", 0, (val) => {
      const newCap = parseInt(val, 10);
      if (!isNaN(newCap) && newCap > 0) app.ticker.maxFPS = newCap;
    });
  }

  app.ticker.add(() => debugUI.updateField("FPS", Math.round(app.ticker.FPS)));

  window.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.key == "`") debugUI.setVisible(!debugUI.isVisible());
  });

  connectToGame()
    .then((net: GameNetwork) => initGame(app, net))
    .catch((error) => {
      console.error("Failed to connect to the game server:", error);
      debugUI.updateField("Room", "ERROR! " + error);
    });
})();
