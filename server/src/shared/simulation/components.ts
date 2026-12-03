import { Component, ECSComponent } from "@esengine/ecs-framework";
import { CollisionLayer, DEFAULT_COLLISIONS } from "./collisionLayers.js";
import { Attribute } from "./attributes/Attribute.js";
import type { IStatusEffect } from "./effects/IStatusEffect.js";
import { IBulletBehavior } from "./entities/bullets/IBulletBehavior.js";
import { PathGoal } from "../pathfinding/PathGoal.js";
import { PRNG } from "../PRNG.js";

@ECSComponent("TransformComponent")
export class TransformComponent extends Component {
  constructor(
    public x: number = 0,
    public y: number = 0,
    public alwaysOnTop: boolean = false,
  ) {
    super();
  }

  public distanceToSqr(x: number, y: number) {
    return Math.pow(this.x - x, 2) + Math.pow(this.y - y, 2);
  }

  public distanceTo(x: number, y: number) {
    return Math.sqrt(this.distanceToSqr(x, y));
  }

  public distanceToTransform(t: TransformComponent) {
    return this.distanceTo(t.x, t.y);
  }
}

@ECSComponent("VelocityComponent")
export class VelocityComponent extends Component {
  constructor(
    public vx: number = 0,
    public vy: number = 0,
  ) {
    super();
  }

  public lengthSqr() {
    return this.vx * this.vx + this.vy * this.vy;
  }

  public length() {
    return Math.sqrt(this.lengthSqr());
  }

  public normalized(factor: number = 1) {
    const l = this.length();
    return new VelocityComponent(
      (factor * this.vx) / l,
      (factor * this.vy) / l,
    );
  }

  public copyFrom(comp: VelocityComponent) {
    this.vx = comp.vx;
    this.vy = comp.vy;
  }
}

@ECSComponent("ColliderComponent")
export class ColliderComponent extends Component {
  constructor(
    public radius: number = 2,
    public layer: CollisionLayer = DEFAULT_COLLISIONS,
    public canCollide: boolean = true,
    public castShadow: boolean = false,
  ) {
    super();
  }
}

@ECSComponent("InteractableComponent")
export class InteractableComponent extends Component {
  constructor(
    public type: "Chest" | "Ritual" | "Closet" | "Door" | "SpawnArea",
    public id: number,
  ) {
    super();
  }
}

@ECSComponent("DoorComponent")
export class DoorComponent extends Component {
  constructor(
    public isOpen: boolean,
    public orientation: "NORTH" | "EAST" | "SOUTH" | "WEST",
  ) {
    super();
  }
}

@ECSComponent("StatusEffectComponent")
export class StatusEffectComponent extends Component {
  public effects: Map<string, IStatusEffect> = new Map();
  inflictCount = 0;

  public addEffect(attrComp: AttributeComponent, effect: IStatusEffect) {
    while (this.effects.get(effect.name+this.inflictCount))
      this.inflictCount++;
    const name = effect.name+this.inflictCount;
    this.effects.set(name, effect);
    
    effect.inflict(attrComp, effect.potency);
  }

  public deleteEffect(attrComp: AttributeComponent, name: string) {
    this.effects.get(name)?.expire(attrComp);
    this.effects.delete(name);
  }

  public getEffectByLabel(label: string): IStatusEffect | undefined {
    for (const effect of this.effects.values()) {
      if (effect.label === label)
        return effect;
    }
  }
}

@ECSComponent("AttributeComponent")
export class AttributeComponent extends Component {
  public attributes: Map<string, Attribute> = new Map();

  constructor(initialAttributes: Record<string, number>) {
    super();
    for (const [key, value] of Object.entries(initialAttributes)) {
      this.attributes.set(key, new Attribute(value));
    }
  }
}

@ECSComponent("SightComponent")
export class SightComponent extends Component {
  constructor(
    public range: number = 80, // In pixels
    public angle: number = 90, // In degrees
    public direction: number = 0, // In radians
    public seenEntityIds: string[] = [],
  ) {
    super();
  }
}

// Tags to identify entity types
@ECSComponent("PlayerComponent")
export class PlayerComponent extends Component {
  constructor(public isHidden: boolean = false) {
    super();
  }
}

@ECSComponent("MonsterComponent")
export class MonsterComponent extends Component {
  constructor(
    public state: "PATROL" | "CAUTIOUS" | "CHASE" | "ATTACK" = "PATROL",
    public targetEntityId: string | null = null,
    public lastKnownPlayerPos: { x: number; y: number } | null = null,

    public power: number = 1, // Rises as the round goes on
    public tension: number = 0, // Rises as the round goes on but drops whenever a chase is started
    public frustration: number = 0, // Rises as chases go on but drops whenever damage is dealt successfully
    public awareness: number = 0, // Rises as a player is being seen

    public maxStamina: number = 12, // Depletes at a rate of 1/sec during chases, refills passively
    public stamina: number = maxStamina, // Depletes at a rate of 1/sec during chases, refills passively

    public currentGoal: PathGoal | null = null,
  ) {
    super();
  }
}

@ECSComponent("PathfindingComponent")
export class PathfindingComponent extends Component {
  public path: { x: number; y: number }[] = [];
  public pathIndex: number = 0;
  public repathTimer: number = 0;
  public stuck: boolean = false;

  constructor() {
    super();
  }
}

@ECSComponent("RandomComponent")
export class RandomComponent extends Component {
  constructor(public rng: PRNG) {
    super();
  }
}

@ECSComponent("BulletComponent")
export class BulletComponent extends Component {
  constructor(
    public behavior: IBulletBehavior,
    public lifetime: number = 3,
  ) {
    super();
  }
}

@ECSComponent("NetworkIdentityComponent")
export class NetworkIdentityComponent extends Component {
  constructor(public networkId: string) {
    super();
  }
}
