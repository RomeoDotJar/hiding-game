import { Player } from "../schema/MyRoomState";
import { resolveAxisCollision } from "../simulation/SimulationEngine";
import { WorldMap } from "../world/WorldMap";
import type { MoveInput } from "./MoveInput";

export function applyInput(
  player: Player,
  cmd: MoveInput,
  dt: number,
  worldMap?: (() => WorldMap | undefined) | undefined,
  radius: number = 2,
) {
  const speed = 75;

  // Store velocity in units per second (NOT units per tick!)
  player.vx = cmd.moveX * speed;
  player.vy = cmd.moveY * speed;

  const nextX = player.x + player.vx * dt;
  const nextY = player.y + player.vy * dt;

  if (worldMap && worldMap()) {
    const resultX = resolveAxisCollision(
      worldMap()!,
      player.x,
      nextX,
      player.y,
      radius,
      true,
    );
    player.x = resultX.coord;

    const resultY = resolveAxisCollision(
      worldMap()!,
      player.y,
      nextY,
      player.x,
      radius,
      false,
    );
    player.y = resultY.coord;
  } else {
    // Fallback if no map is loaded yet
    player.x = nextX;
    player.y = nextY;
  }
}
