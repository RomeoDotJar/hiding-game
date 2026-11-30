import { Component, ECSComponent } from "@esengine/ecs-framework";

@ECSComponent("TickMovementComponent")
export class TickMovementComponent extends Component {
  public timer: number = 0;
  public tickRate = 16 / 3; // 8/3 times per second
  public tickDistance = 16; // 2 tiles (16 pixels)

  constructor() {
    super();
  }
}

@ECSComponent("ChargeDashComponent")
export class ChargeDashComponent extends Component {
  public state: "READY" | "WINDUP" | "DASHING" = "READY";
  public intervalTimer: number = 10.0;
  public interval: number = 10.0;
  public activationsPerInterval: number = 1;
  public windupTimer: number = 0;
  public windup: number = 1.167;
  public dashTimer: number = 3;
  public dash: number = 3;
  public dashDirection: { x: number; y: number } = { x: 0, y: 0 };
  public dashSpeed: number = 120;

  constructor() {
    super();
  }
}
