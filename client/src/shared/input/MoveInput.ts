import { schema, t, type SchemaType } from "@colyseus/schema";

export enum ButtonState {
  UP = 0,
  DOWN = 1,
  HELD = 2,
}

// Define the input schema (flat primitives only)
export const MoveInput = schema({
  moveX: t.int8<-1 | 0 | 1>(), // -1 = left, 1 = right
  moveY: t.int8<-1 | 0 | 1>(), // -1 = up, 1 = down
  interact: t.int8<ButtonState.UP | ButtonState.DOWN | ButtonState.HELD>(), // Interact action
  secondary: t.int8<ButtonState.UP | ButtonState.DOWN | ButtonState.HELD>(), // Interact action
  menu: t.int8<ButtonState.UP | ButtonState.DOWN | ButtonState.HELD>(), // Interact action
});

export type MoveInput = SchemaType<typeof MoveInput>;
