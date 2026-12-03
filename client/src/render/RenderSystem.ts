import { EntitySystem, Matcher, Entity } from "@esengine/ecs-framework";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { TILEMAP_UPSCALE } from "../shared/constants.js";
import {
  BulletComponent,
  MonsterComponent,
  PlayerComponent,
  SightComponent,
  TransformComponent,
} from "../shared/simulation/components.js";
import { TILE_HEIGHT, TILE_WIDTH } from "../shared/world/MapGeometry.js";
import { Pathfinder } from "../shared/pathfinding/Pathfinder.js";
import { WorldMap } from "../shared/world/WorldMap.js";

export class RenderSystem extends EntitySystem {
  public container: Container | undefined;
  public containerTop: Container | undefined;
  public debugContainer: Container | undefined;
  public sprites: Map<Entity, Graphics> = new Map();
  public debugSprites: Map<Entity, Graphics> = new Map();

  constructor(private worldMap: WorldMap) {
    super(Matcher.all(TransformComponent));
  }

  public setStage(
    stage: Container,
    stageTop?: Container,
    stageDebug?: Container,
  ) {
    this.container = stage;
    this.containerTop = stageTop;
    this.debugContainer = stageDebug;
  }

  protected process(entities: readonly Entity[]): void {
    if (!this.container) return;

    for (const entity of entities) {
      let sprite = this.sprites.get(entity);
      let debugSprite = this.debugSprites.get(entity);
      const transform = entity.getComponent(TransformComponent)!;
      const sight = entity.getComponent(SightComponent);

      // 1. Create sprite if it doesn't exist
      if (!sprite) {
        // const spriteTexture = entity.getComponent(SpriteTextureComponent);

        const player = entity.getComponent(PlayerComponent);
        const bullet = entity.getComponent(BulletComponent);
        const monster = entity.getComponent(MonsterComponent);

        sprite = new Graphics();

        if (player) {
          const style = new TextStyle({
            fontFamily: "Consolas,Arial",
            fontSize: 12,
            fill: 0xffffff,
            stroke: { color: 0x000000, width: 2 },
          });

          const label = new Text({
            text: entity.name.split("_")[1].substring(0, 4) || "",
            style,
          });
          label.resolution = 2;

          label.anchor.set(0.5, 1);
          label.y = -12;

          const rotator = new Graphics();
          rotator.rect(0, -1, 40, 2).fill(0xffff00);
          rotator.label = "Rotator";

          sprite.addChild(rotator);
          sprite.addChild(label);
          sprite.rect(-7, -7, 14, 14).fill(0x00ff00);

          if (this.debugContainer) {
            debugSprite = new Graphics();
            debugSprite.rect(-6, -6, 12, 12).fill(0xffff00);
            debugSprite.alpha = 0.5;
          }
        } else if (bullet) {
          sprite.circle(0, 0, 8).fill(0xffaaaa);
        } else if (monster && entity.name) {
          if (entity.name.startsWith("Chomper")) {
            const rotator = new Graphics();
            rotator.rect(0, -1, 40, 2).fill(0xffff00);
            rotator.label = "Rotator";

            const liner = new Graphics();
            liner.rect(0, -1, 1, 2).fill(0x0000ff);
            liner.label = "DebugLiner";
            sprite.addChild(liner);

            rotator.poly([9, -6, 12, -9, 15, -6, 12, -3]).fill(0x000000);
            rotator.poly([9, 6, 12, 9, 15, 6, 12, 3]).fill(0x000000);
            sprite.addChild(rotator);

            sprite.rect(-32, -32, 64, 64).fill(0xddff00);

            if (this.debugContainer) {
              debugSprite = new Graphics();
              debugSprite.rect(-31, -31, 62, 62).fill(0xffdd00);
              debugSprite.alpha = 0.5;
            }
          }
        } else {
          sprite.rect(-4, -4, 8, 8).fill(0xffffff); // Default fallback
        }

        if (transform.alwaysOnTop && this.containerTop) {
          this.containerTop.addChild(sprite);
        } else this.container.addChild(sprite);

        this.sprites.set(entity, sprite);
        if (debugSprite) {
          this.debugContainer?.addChild(debugSprite);
          this.debugSprites.set(entity, debugSprite);
        }
      }

      // 2. Sync Position
      sprite.x = transform.x * TILEMAP_UPSCALE;
      sprite.y = transform.y * TILEMAP_UPSCALE;

      if (sight) {
        const rotator = sprite.getChildByLabel("Rotator");
        if (rotator) {
          rotator.rotation = sight.direction;
        }
      }

      const monster = entity.getComponent(MonsterComponent);
      if (monster && entity.name && entity.name.startsWith("Chomper")) {
        const liner = sprite.getChildByLabel("DebugLiner");
        if (liner) {
          const target = monster.currentGoal?.getCurrentTarget();
          if (target) {
            const targetOrig = { x: target.x, y: target.y };
            target.x *= TILE_WIDTH * TILEMAP_UPSCALE;
            target.y *= TILE_HEIGHT * TILEMAP_UPSCALE;

            const delX = target.x - sprite.x;
            const delY = target.y - sprite.y;

            liner.rotation = Math.atan2(delY, delX);
            liner.scale.x = Math.sqrt(delX * delX + delY * delY);

            const arr: { x: number; y: number }[] = Pathfinder.findPath(
              transform.x,
              transform.y,
              targetOrig.x * TILE_WIDTH,
              targetOrig.y * TILE_HEIGHT,
              this.worldMap,
              1,
            );

            const layer = new Graphics();
            for (const point of arr) {
              point.x *= TILE_WIDTH * TILEMAP_UPSCALE;
              point.y *= TILE_HEIGHT * TILEMAP_UPSCALE;
              layer.addChild(
                new Graphics()
                  .rect(point.x - 2, point.y - 2, 4, 4)
                  .fill(0xffffff),
              );
            }
            this.containerTop?.addChild(layer);
            setTimeout(() => layer.destroy({ children: true }), 50);
          }
        }
      }
    }

    for (const [entity, sprite] of this.sprites) {
      if (!entities.includes(entity)) {
        sprite.destroy();
        this.debugSprites.get(entity)?.destroy();
        this.sprites.delete(entity);
        this.debugSprites.delete(entity);
      }
    }
  }

  public onDestroy(): void {
    super.onDestroy();

    for (const [entity, sprite] of this.sprites) {
      sprite.destroy();
      this.sprites.delete(entity);
    }
    for (const [entity, sprite] of this.debugSprites) {
      sprite.destroy();
      this.debugSprites.delete(entity);
    }
  }
}
