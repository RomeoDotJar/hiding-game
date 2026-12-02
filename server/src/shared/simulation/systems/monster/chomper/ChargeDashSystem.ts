import { EntitySystem, Matcher, Entity } from "@esengine/ecs-framework";
import {
  RandomComponent,
  SightComponent,
  TransformComponent,
  VelocityComponent,
} from "../../../components.js";
import { ChargeDashComponent } from "../../../entities/monsters/chomper/components.js";
import { IEntitySystem } from "../../IEntitySystem.js";

export class ChargeDashSystem extends EntitySystem implements IEntitySystem {
  public dt: number = 0;
  constructor() {
    super(
      Matcher.all(ChargeDashComponent, TransformComponent, VelocityComponent),
    );
  }

  public setDeltaTime(newDt: number) {
    this.dt = newDt;
  }

  protected process(entities: readonly Entity[]): void {
    for (const monster of entities) {
      const dash = monster.getComponent(ChargeDashComponent)!;
      const vel = monster.getComponent(VelocityComponent)!;
      const sight = monster.getComponent(SightComponent);

      if (dash.state === "READY") {
        dash.intervalTimer -= this.dt;
        if (dash.intervalTimer <= 0 && Math.random() < this.dt / 10) {
          dash.state = "WINDUP";
          dash.windupTimer = dash.windup;
          vel.vx = 0;
          vel.vy = 0;
        }
      } else if (dash.state === "WINDUP") {
        dash.windupTimer -= this.dt;
        if (dash.windupTimer <= 0) {
          dash.state = "DASHING";
          dash.dashTimer = dash.dash;
          const angle = sight ? sight.direction : 0;
          dash.dashDirection = { x: Math.cos(angle), y: Math.sin(angle) };
        }
      } else if (dash.state === "DASHING") {
        dash.dashTimer -= this.dt;
        vel.vx = dash.dashDirection.x * dash.dashSpeed; // 6 tiles/sec
        vel.vy = dash.dashDirection.y * dash.dashSpeed;

        if (dash.dashTimer <= 0) {
          dash.state = "READY";
          dash.intervalTimer = dash.interval;
          vel.vx = 0;
          vel.vy = 0;
        }
      }
    }
  }
}
