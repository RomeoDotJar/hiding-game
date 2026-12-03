import {
  Core,
  WorldManager,
  World as ESEngineWorld,
  Scene,
  Entity,
  ComponentType,
} from "@esengine/ecs-framework";
import { WorldMap } from "../world/WorldMap.js";
import {
  TransformComponent,
  VelocityComponent,
  ColliderComponent,
  PlayerComponent,
  InteractableComponent,
  DoorComponent,
  SightComponent,
  AttributeComponent,
  BulletComponent,
  RandomComponent,
  NetworkIdentityComponent,
  MonsterComponent,
  StatusEffectComponent,
} from "./components.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../world/MapGeometry.js";
import { GeneratedGameplayObject as GameplayObject } from "../world/generation/types/GameplayTypes.js";
import { MovementSystem } from "./systems/MovementSystem.js";
import {
  DEFAULT_BULLET_COLLISIONS,
  DEFAULT_PLAYER_COLLISIONS,
} from "./collisionLayers.js";
import { Bullet } from "./entities/Bullet.js";
import { IBulletBehavior } from "./entities/bullets/IBulletBehavior.js";
import { PRNG } from "../PRNG.js";
import { TickMovementSystem } from "./systems/monster/chomper/TickMovementSystem.js";
import { IEntitySystem } from "./systems/IEntitySystem.js";
import { MonsterAISystem } from "./systems/MonsterAISystem.js";
import { SightSystem } from "./systems/SightSystem.js";
import { IS_CLIENT } from "../../constants.js";
import { StatusEffectSystem } from "./systems/StatusEffectSystem.js";
import { SpeedEffect } from "./effects/SpeedEffect.js";
import { Modifier } from "./attributes/Modifier.js";
import { MyRoomState } from "../schema/MyRoomState.js";
import { Room } from "@colyseus/sdk";

// Renamed to SimWorld to avoid clashing with ESEngine's World class
export interface SimWorld {
  id: string;
  engineWorld: ESEngineWorld; // Store the engine world so we can stop/destroy it later
  scene: Scene;
  worldMap: WorldMap;
  playerEntities: Map<string, Entity>;
  entities: Map<string, Entity>;
  networkEntities: Map<string, Entity>;
  movementSystem: MovementSystem;
}

export class SimulationEngine {
  private worlds: Map<string, SimWorld> = new Map();
  private worldManager: WorldManager;

  public collisionHandlers: ((
    world: SimWorld,
    toucher: Entity,
    touched: Entity,
  ) => void)[] = [];

  constructor() {
    Core.create();

    this.worldManager = new WorldManager();
  }

  public createWorld(worldId: string, worldMap: WorldMap): SimWorld {
    const engineWorld = this.worldManager.createWorld(worldId);

    const scene = new Scene();
    const movementSystem = new MovementSystem(worldMap);
    scene.addSystem(movementSystem);

    // Register the scene with the engine World
    engineWorld.createScene("main", scene);

    engineWorld.setSceneActive("main", true);

    // Start the World so its systems begin updating automatically
    engineWorld.start();

    const simWorld: SimWorld = {
      id: worldId,
      engineWorld,
      scene,
      worldMap,
      playerEntities: new Map(),
      entities: new Map(),
      networkEntities: new Map(),
      movementSystem,
    };

    movementSystem.setCallback((toucher: Entity, touched: Entity) => {
      if (!IS_CLIENT) return;

      for (const handler of this.collisionHandlers) {
        handler(simWorld, toucher, touched);
      }

      const t0 = touched.getComponent(TransformComponent);
      const v0 = touched.getComponent(VelocityComponent);
      const t1Comp = toucher.getComponent(TransformComponent);
      const t1 = { x: t1Comp?.x, y: t1Comp?.y };

      if (toucher.getComponent(BulletComponent)) {
        this.destroyEntity(worldId, toucher);
      }

      if (!t0 || !t1.x || !t1.y || !v0) return;

      let deltaX = t0.x - t1.x;
      let deltaY = t0.x - t1.x;
      if (touched.getComponent(PlayerComponent)) {
        deltaX *= 4;
        deltaY *= 4;
      }
      if (touched.getComponent(MonsterComponent)) {
        deltaX *= 0.25;
        deltaY *= 0.25;
      }
      v0.vx += deltaX;
      v0.vy += deltaY;
    });
    movementSystem.setNetworkEntities(simWorld.networkEntities);
    scene.addSystem(new SightSystem(worldMap, simWorld.networkEntities));
    scene.addSystem(new MonsterAISystem(simWorld.networkEntities));
    scene.addSystem(new TickMovementSystem(worldMap));
    scene.addSystem(new StatusEffectSystem());

    this.worlds.set(worldId, simWorld);
    return simWorld;
  }

  public initCollisionHandlers(room: Room<MyRoomState>) {
    this.collisionHandlers.push(
      (world: SimWorld, toucher: Entity, touched: Entity) => {
        if (!world) return;

        const attackers = [
          { comp: MonsterComponent, prefix: "Monster" },
          { comp: BulletComponent, prefix: "Bullet" },
        ];

        for (const { comp, prefix } of attackers) {
          if (toucher.getComponent(comp as ComponentType)) {
            const mAttrs = toucher.getComponent(AttributeComponent);
            if (!mAttrs) return;
            const damageAttr = mAttrs.attributes.get("damage");
            const damage = damageAttr?.current ?? 0;

            const attrs = touched.getComponent(AttributeComponent);
            const effects = touched.getComponent(StatusEffectComponent);
            if (effects && attrs) {
              const label = prefix + "Damage";
              if (effects.getEffectByLabel(label)) return;

              const effect = new SpeedEffect(25 + 2.5 * damage, damage * 0.15);
              effect.label = label;
              effects.addEffect(attrs, effect);

              room.send("selfInflict", {
                effect: {
                  name: SpeedEffect.name,
                  label: effect.label,
                  potency: effect.potency,
                  duration: effect.duration,
                },
              });
            }
            if (attrs) {
              const mod = new Modifier(-damage);
              const health = attrs.attributes.get("health");
              const label =
                toucher.getComponent(NetworkIdentityComponent)?.networkId +
                "Damage" +
                health?.modifiers.size;

              health?.addModifier(label, mod);
              room.send("selfHurt", {
                modifier: {
                  label,
                  value: mod.value,
                  applyMethod: mod.applyMethod,
                },
              });
            }
          }
        }
      },
    );
  }

  public removeWorld(worldId: string) {
    const simWorld = this.worlds.get(worldId);
    if (simWorld) {
      this.destroyEntities(worldId);

      // Cleanly shut down the engine world to free memory and stop updates
      simWorld.engineWorld.stop();
      simWorld.engineWorld.destroy();
      this.worlds.delete(worldId);
      this.worldManager.removeWorld(worldId);
    }
  }

  public getWorld(worldId: string): SimWorld | undefined {
    return this.worlds.get(worldId);
  }

  /**
   * Populates a world with generated gameplay objects (Chests, Doors, etc.)
   */
  public spawnGameplayObjects(
    worldId: string,
    objects: GameplayObject[],
  ): void {
    const world = this.worlds.get(worldId);
    if (!world) return;

    for (const obj of objects || []) {
      // Calculate the center pixel position of the object
      const pixelX =
        (obj.position.x + (obj.footprint?.width ?? 1) / 2) * TILE_WIDTH;
      const pixelY =
        (obj.position.y + (obj.footprint?.height ?? 1) / 2) * TILE_HEIGHT;

      const entity = this.createEntity(
        worldId,
        `${obj.kind}_${obj.id}`,
        "obj_" + obj.id.toString(),
      );
      if (!entity) continue;

      world.entities.set(obj.id.toString(), entity);
      entity.addComponent(new TransformComponent(pixelX, pixelY));

      if (obj.kind === "Door") {
        entity.addComponent(new InteractableComponent("Door", obj.id));
        entity.addComponent(
          new DoorComponent(obj.initialState === "OPEN", obj.orientation),
        );

        // If the door starts CLOSED, we must mark its tiles as solid in the physics grid
        if (obj.initialState === "CLOSED") {
          const w = obj.footprint?.width ?? 1;
          const h = obj.footprint?.height ?? 1;
          for (let dx = 0; dx < w; dx++) {
            for (let dy = 0; dy < h; dy++) {
              // world.worldMap.setSolid(obj.position.x + dx, obj.position.y + dy, true);
            }
          }
        }
      } else if (
        ["Chest", "Ritual", "Closet", "SpawnArea"].includes(obj.kind)
      ) {
        entity.addComponent(new InteractableComponent(obj.kind, obj.id));
      }
    }
  }

  /**
   * Generic method to create ANY entity in a specific world.
   */
  public spawnCount = 0;
  public createEntity(
    worldId: string,
    name: string = "Entity",
    networkId: string = name,
  ): Entity | undefined {
    this.spawnCount++;
    const world = this.worlds.get(worldId);

    if (!world) return;

    const e = world.scene.createEntity(name);

    e.addComponent(
      new RandomComponent(
        new PRNG(PRNG.hashString((this.getWorld(worldId)?.id ?? "") + e.name)),
      ),
    );

    this.registerNetworkEntity(worldId, networkId, e);
    return e;
  }

  public createPlayerEntity(
    worldId: string,
    name: string,
    x: number,
    y: number,
  ): Entity | undefined {
    const world = this.worlds.get(worldId);

    const e = this.createEntity(worldId, "Player_" + name, "player_" + name);
    if (!e) return;
    e.addComponent(new TransformComponent(x, y, true));
    e.addComponent(new VelocityComponent(0, 0));
    e.addComponent(
      new ColliderComponent(2, DEFAULT_PLAYER_COLLISIONS, true, true),
    );
    e.addComponent(new PlayerComponent());
    e.addComponent(new SightComponent(120, 360, 0));
    e.addComponent(new StatusEffectComponent());

    // Attributes
    e.addComponent(
      new AttributeComponent({
        health: 100,
        speed: 75,
        sightRange: 120,
        sightAngle: 360,
      }),
    );
    world?.playerEntities.set(name, e);

    return e;
  }

  public createBulletEntity(
    worldId: string,
    name: string = "Unnamed",
    behavior: IBulletBehavior,
    seed: number,
  ): Bullet | undefined {
    const e = this.createEntity(worldId, "Bullet_" + name, "bullet_" + seed);

    if (!e) return;
    e.addComponent(new ColliderComponent(2, DEFAULT_BULLET_COLLISIONS));
    e.addComponent(new BulletComponent(behavior));
    e.addComponent(new AttributeComponent({ damage: 2, speed: 80 }));

    const rng = new PRNG(PRNG.hashString(e.name) ^ seed);
    console.log(e.name, PRNG.hashString(e.name) ^ seed);
    behavior.init(e, rng);

    return e;
  }

  /**
   * Generic method to destroy ANY entity in a specific world.
   */
  public destroyEntity(worldId: string, entity: Entity) {
    const world = this.worlds.get(worldId);
    if (!world) return;

    world.scene.destroyEntities([entity]);
    const networkId = entity.getComponent(NetworkIdentityComponent)?.networkId;
    if (networkId) world.networkEntities.delete(networkId);
  }

  /**
   * Generic method to destroy ANY entities in a specific world.
   */
  public destroyEntities(worldId: string, entities?: Array<Entity>) {
    const world = this.worlds.get(worldId);
    if (!world) return;
    if (!entities) {
      entities = [];
      for (const ent of world.networkEntities.values()) {
        entities.push(ent);
      }
    }

    world.scene.destroyEntities(entities);
    for (const entity of entities) {
      const networkId = entity.getComponent(
        NetworkIdentityComponent,
      )?.networkId;
      if (networkId) world.networkEntities.delete(networkId);
    }
  }

  public removePlayer(worldId: string, sessionId: string) {
    const world = this.worlds.get(worldId);
    if (!world) return;

    const entity = world.playerEntities.get(sessionId);
    if (entity) {
      this.destroyEntity(worldId, entity);
      world.playerEntities.delete(sessionId);
    }
  }

  public setPlayerInput(
    worldId: string,
    sessionId: string,
    moveX: number,
    moveY: number,
  ) {
    const world = this.worlds.get(worldId);
    if (!world) return;
    const entity = world.playerEntities.get(sessionId);
    if (!entity) return;
    const vel = entity.getComponent(VelocityComponent);
    const attrs = entity.getComponent(AttributeComponent);
    if (vel && attrs) {
      const speed = attrs.attributes.get("speed")?.current ?? 75;
      vel.vx = moveX * speed;
      vel.vy = moveY * speed;
    }
  }

  public tick(dt: number) {
    // 6. Pass deltaTime to custom systems that need it
    for (const world of this.worlds.values()) {
      for (const system of world.scene.systems as unknown as IEntitySystem[]) {
        system.setDeltaTime?.(dt);
      }
    }

    // 7. Update the WorldManager instead of Core.setScene/Core.update
    // This updates all active worlds and their scenes in isolation.
    this.worldManager.updateAll();
  }

  public registerNetworkEntity(
    worldId: string,
    networkId: string,
    entity: Entity,
  ) {
    const world = this.worlds.get(worldId);
    if (!world) return;

    entity.addComponent(new NetworkIdentityComponent(networkId));

    world.networkEntities.set(networkId, entity);
  }

  public getNetworkEntity(
    worldId: string,
    networkId: string,
  ): Entity | undefined {
    return this.worlds.get(worldId)?.networkEntities.get(networkId);
  }
}

/**
 * Helper function to find the exact point before a collision occurs using Binary Search.
 */
export function resolveAxisCollision(
  worldMap: WorldMap,
  startPos: number,
  endPos: number,
  otherPos: number,
  radius: number,
  isXAxis: boolean,
): { coord: number; collided: boolean } {
  const checkCollision = (pos: number) =>
    isXAxis
      ? worldMap.checkCircleCollision(pos, otherPos, radius)
      : worldMap.checkCircleCollision(otherPos, pos, radius);

  if (!checkCollision(endPos)) return { coord: endPos, collided: false };
  if (checkCollision(startPos)) return { coord: endPos, collided: false }; // Escape if somehow stuck

  let valid = startPos;
  let invalid = endPos;

  for (let i = 0; i < 8; i++) {
    const mid = (valid + invalid) / 2;
    if (checkCollision(mid)) {
      invalid = mid;
    } else {
      valid = mid;
    }
  }
  return { coord: valid, collided: true };
}
