import { ComponentType, Entity, EntitySystem, Matcher } from "@esengine/ecs-framework";
import {
  TransformComponent,
  VelocityComponent,
  ColliderComponent,
  SightComponent,
  RandomComponent,
  BulletComponent,
  PlayerComponent,
  MonsterComponent,
} from "../components.js";
import { WorldMap } from "../../world/WorldMap.js";
import { resolveAxisCollision } from "../SimulationEngine.js";
import { CollisionLayer } from "../collisionLayers.js";
import { ChargeDashComponent } from "../entities/monsters/chomper/components.js";
import { IEntitySystem } from "./IEntitySystem.js";

export class MovementSystem extends EntitySystem implements IEntitySystem {
  public dt: number = 1;
  private callback: (toucher: Entity, touched: Entity, dt: number) => void = () => {};

  constructor(
    private worldMap: WorldMap,
    private networkEntities?: Map<string, Entity>,
  ) {
    super(
      Matcher.all(TransformComponent, VelocityComponent, ColliderComponent),
    );
  }

  public setCallback(callback: (toucher: Entity, touched: Entity, dt: number) => void) {
    this.callback = callback;
  }

  public setNetworkEntities(networkEntities: Map<string, Entity>) {
    this.networkEntities = networkEntities;
  }

  public setDeltaTime(newDt: number) {
    this.dt = newDt;
  }

  protected process(entities: readonly Entity[]): void {
    for (const entity of entities) {
      const transform = entity.getComponent(TransformComponent)!;
      const velocity = entity.getComponent(VelocityComponent)!;
      const collider = entity.getComponent(ColliderComponent)!;

      // Note: The 'dt' is stored in the system or passed via a static context.
      // For simplicity, we'll use a static delta time on the scene, or update it manually.
      // We'll define a custom property for dt that we set before processing.
      const dt = this.dt || 0;
      
      // ENTITY COLLISION
      if (
        collider.canCollide && this.networkEntities
      ) {
        for (const candidate of this.networkEntities.values()) {
          const t = candidate.getComponent(TransformComponent);
          const c = candidate.getComponent(ColliderComponent);
          if (!c || !t)
            continue;

          const checks = [
            {layer: CollisionLayer.Bullet, component: BulletComponent},
            {layer: CollisionLayer.Monster, component: MonsterComponent},
            {layer: CollisionLayer.Player, component: PlayerComponent},
          ];

          for (const check of checks) {
            if (collider.layer & check.layer) {
              const comp = candidate.getComponent(check.component as ComponentType);
              if (comp) {
                const s = collider.radius + c.radius;
                if (((transform.x<t.x && transform.x+s >= t.x) || (transform.x>t.x && transform.x-s <= t.x)) &&
                  ((transform.y<t.y && transform.y+s >= t.y) || (transform.y>t.y && transform.y-s <= t.y))
                ) {
                  this.callback(candidate, entity, dt); // TOUCHED CANDIDATE
                  break;
                }
              }
            }
          }
        }
      }

      // 1. Calculate the intended new position
      const nextX = transform.x + velocity.vx * dt;
      const nextY = transform.y + velocity.vy * dt;

      if (velocity.lengthSqr() > 1) {
        const sight = entity.getComponent(SightComponent);
        if (sight) {
          sight.direction = Math.atan2(velocity.vy, velocity.vx);
        }
      }

      // MAP COLLISION
      if (
        collider.canCollide &&
        collider.layer & CollisionLayer.Wall &&
        this.worldMap
      ) {
        let collided = false;

        // 1. Resolve X-axis movement
        const resultX = resolveAxisCollision(
          this.worldMap,
          transform.x,
          nextX,
          transform.y,
          collider.radius,
          true,
        );
        transform.x = resultX.coord;
        collided = collided || resultX.collided;

        // 2. Resolve Y-axis movement (using the newly resolved X position)
        const resultY = resolveAxisCollision(
          this.worldMap,
          transform.y,
          nextY,
          transform.x,
          collider.radius,
          false,
        );
        transform.y = resultY.coord;
        collided = collided || resultY.collided;

        const dash = entity.getComponent(ChargeDashComponent);
        if (dash) {
          if (dash.state === "DASHING") {
            if (resultX.collided) {
              dash.dashDirection.x *= -1;
            }
            if (resultY.collided) {
              dash.dashDirection.y *= -1;
            }
            if (collided) {
              const random = entity.getComponent(RandomComponent);
              if (random) {
                let angle = Math.atan2(
                  dash.dashDirection.y,
                  dash.dashDirection.x,
                );
                angle += 0.5 - random.rng.next();
                dash.dashDirection = { x: Math.cos(angle), y: Math.sin(angle) };
              }
            }
          }
        }
      } else {
        // Fallback if no map is loaded yet
        transform.x = nextX;
        transform.y = nextY;
      }
    }
  }
}
