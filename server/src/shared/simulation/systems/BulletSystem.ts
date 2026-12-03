import { EntitySystem, Matcher, Entity } from "@esengine/ecs-framework";
import {
  TransformComponent,
  ColliderComponent,
  BulletComponent,
} from "../components.js";

export class BulletSystem extends EntitySystem {
  public dt: number = 0;

  // We use a callback so the system doesn't need to know about Colyseus or UI
  constructor(
    // private onHit?: (bullet: Entity, target: Entity, damage: number) => void,
  ) {
    super(Matcher.all(TransformComponent, ColliderComponent, BulletComponent));
  }

  protected process(bullets: readonly Entity[]): void {
    // Query all potential targets in the scene (players, and eventually monsters)
    // const targets = this.scene?.queryAll(
    //   TransformComponent,
    //   ColliderComponent,
    //   PlayerComponent,
    // );

    for (const bullet of bullets) {
      // const bTransform = bullet.getComponent(TransformComponent)!;
      // const bCollider = bullet.getComponent(ColliderComponent)!;
      const bComp = bullet.getComponent(BulletComponent)!;

      bComp.behavior.tick(bullet, this.scene!, this.dt);

      // 1. Tick Lifetime
      bComp.lifetime -= this.dt;
      if (bComp.lifetime <= 0) {
        this.scene?.destroyEntities([bullet]);
        continue;
      }

      // 2. Check Collisions
      // let hasHit = false;
      // for (const target of targets?.entities || []) {
      //   const tTransform = target.getComponent(TransformComponent)!;
      //   const tCollider = target.getComponent(ColliderComponent)!;
      //   const tAttribute = target.getComponent(AttributeComponent)!;

      //   const dx = tTransform.x - bTransform.x;
      //   const dy = tTransform.y - bTransform.y;
      //   const distance = Math.sqrt(dx * dx + dy * dy);

      //   // Circle vs Circle collision
      //   if (distance < tCollider.radius + bCollider.radius) {
      //     // Trigger the callback
      //     this.onHit?.(
      //       bullet,
      //       target,
      //       tAttribute.attributes.get("damage")?.current ?? 1,
      //     );
      //     hasHit = true;
      //     break; // Bullet can only hit one target
      //   }
      // }

      // // 3. Destroy if it hit something
      // if (hasHit) {
      //   this.scene?.destroyEntities([bullet]);
      // }
    }
  }
}
