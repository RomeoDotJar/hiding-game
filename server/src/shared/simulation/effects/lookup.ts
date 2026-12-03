import { BaseEffect } from "./BaseEffect.js";
import { MotionEffect } from "./MotionEffect.js";
import { SlownessEffect } from "./SlownessEffect.js";
import { SpeedEffect } from "./SpeedEffect.js";

export type EffectConstructor = new (potency: number, duration: number, label?: string) => BaseEffect;

export const nameTable = new Map<string, EffectConstructor>();

for (const effectType of [SlownessEffect, SpeedEffect, MotionEffect]) {
    nameTable.set(effectType.name, effectType);
}

export function effectFromName(name: string) {
    const effect = nameTable.get(name);
    if (!effect)
        throw new Error("bad effect name dumbass");
    return effect;
}