import { Entity } from "@esengine/ecs-framework";
import { IBulletBehavior } from "../bullets/IBulletBehavior";

export interface BulletSpawnConfig {
    target: Entity; 
    createdAt: number;
    entityId: number;
    
    behavior?: IBulletBehavior;
}