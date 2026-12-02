import { Entity, Scene } from "@esengine/ecs-framework";
import { IBulletBehavior } from "./IBulletBehavior.js";
import {
  AttributeComponent,
  TransformComponent,
  VelocityComponent,
} from "../../components.js";
import { PRNG } from "../../../PRNG.js";

export class LinearBehavior implements IBulletBehavior {
  private time = 0;

  constructor(public target: Entity) {}

  init(entity: Entity, rng: PRNG = new PRNG(0)) {
    const attrs = entity.getComponent(AttributeComponent);
    if (!attrs) return;

    const t = entity.getOrCreateComponent(TransformComponent);
    const vel = entity.getOrCreateComponent(VelocityComponent);

    const t_target = this.target.getComponent(TransformComponent);
    const vel_target = this.target.getComponent(VelocityComponent);

    if (!t_target || !vel_target) return;

    const angle = rng.next() * Math.PI * 2;
    const speed = attrs.attributes.get("speed")!.current;

    t.x = t_target.x + vel_target.vx / 3 - (Math.cos(angle) * speed) / 2;
    t.y = t_target.y + vel_target.vy / 3 + (Math.sin(angle) * speed) / 2;
    t.alwaysOnTop = true;

    const deltaX = t_target.x + vel_target.vx / 1.75 - t.x;
    const deltaY = t_target.y + vel_target.vy / 1.75 - t.y;

    vel.vx = deltaX;
    vel.vy = deltaY;
    vel.copyFrom(vel.normalized());
  }

  tick(entity: Entity, _: Scene, dt: number) {
    this.time += dt;
    const vel = entity.getComponent(VelocityComponent);
    const attrs = entity.getComponent(AttributeComponent)?.attributes;
    if (!vel || !attrs) return;

    const norm = vel.normalized(attrs.get("speed")!.current);

    vel.vx = norm.vx;
    vel.vy = norm.vy;
  }
}
