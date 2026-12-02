import { Entity, EntitySystem, Matcher } from "@esengine/ecs-framework";
import {
  TransformComponent,
  VelocityComponent,
  ColliderComponent,
  SightComponent,
  RandomComponent,
} from "../components.js";
import { WorldMap } from "../../world/WorldMap.js";
import { resolveAxisCollision } from "../SimulationEngine.js";
import { CollisionLayer } from "../collisionLayers.js";
import { ChargeDashComponent } from "../entities/monsters/chomper/components.js";
import { IEntitySystem } from "./IEntitySystem.js";

export class MovementSystem extends EntitySystem implements IEntitySystem {
  private worldMap: WorldMap;
  public dt: number = 1;

  constructor(worldMap: WorldMap) {
    // This system runs on entities that have Transform, Velocity, and Collider
    super(
      Matcher.all(TransformComponent, VelocityComponent, ColliderComponent),
    );
    this.worldMap = worldMap;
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

      // 1. Calculate the intended new position
      const nextX = transform.x + velocity.vx * dt;
      const nextY = transform.y + velocity.vy * dt;

      if (velocity.lengthSqr() > 1) {
        const sight = entity.getComponent(SightComponent);
        if (sight) {
          sight.direction = Math.atan2(velocity.vy, velocity.vx);
        }
      }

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
