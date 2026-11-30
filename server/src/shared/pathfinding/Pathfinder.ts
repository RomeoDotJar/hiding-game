// shared/simulation/pathfinding.ts
import { WorldMap } from "../world/WorldMap.js";
import { TILE_WIDTH, TILE_HEIGHT } from "../world/MapGeometry.js";
import { Entity } from "@esengine/ecs-framework";

interface AStarNode {
  x: number;
  y: number;
  g: number; // Cost from start
  h: number; // Heuristic cost to end
  f: number; // Total cost
  parent: AStarNode | null;
}

export class Pathfinder {
  /**
   * Finds a path using A*.
   * @param startX Starting pixel X
   * @param startY Starting pixel Y
   * @param endX Target pixel X
   * @param endY Target pixel Y
   * @param worldMap The WorldMap instance
   * @param entityRadius The physical radius of the entity (in pixels). 
   * @returns An array of tile waypoints {x, y}, or an empty array if no path exists.
   */
  public static findPath(
    startX: number, 
    startY: number, 
    endX: number, 
    endY: number, 
    worldMap: WorldMap,
    entityRadius: number = 2
  ): { x: number, y: number }[] {
    
    // 1. Convert pixel coordinates to tile coordinates
    const startTileX = Math.floor(startX / TILE_WIDTH);
    const startTileY = Math.floor(startY / TILE_HEIGHT);
    const endTileX = Math.floor(endX / TILE_WIDTH);
    const endTileY = Math.floor(endY / TILE_HEIGHT);

    // 2. Helper to check if a tile is valid for THIS entity's size
    const isTileWalkable = (tx: number, ty: number) => {
      // Convert tile to center pixel
      const px = tx * TILE_WIDTH + (TILE_WIDTH / 2);
      const py = ty * TILE_HEIGHT + (TILE_HEIGHT / 2);
      // Check if a circle of entityRadius at this tile center hits any walls
      return !worldMap.checkCircleCollision(px, py, entityRadius);
    };

    // 3. Validate start and end points
    if (!isTileWalkable(startTileX, startTileY)) {
      // Note: If the start is invalid, the entity might be stuck in a wall. 
      // We return empty, but the AI/Movement system should ideally handle this.
      return []; 
    }
    if (!isTileWalkable(endTileX, endTileY)) {
      return []; // Target is unreachable (e.g., inside a wall)
    }

    const openList: AStarNode[] = [];
    const closedList = new Set<string>();

    const startNode: AStarNode = {
      x: startTileX, 
      y: startTileY, 
      g: 0, 
      h: 0, 
      f: 0, 
      parent: null
    };
    
    // Manhattan distance heuristic
    startNode.h = Math.abs(startTileX - endTileX) + Math.abs(startTileY - endTileY);
    startNode.f = startNode.h;
    openList.push(startNode);

    while (openList.length > 0) {
      // Find node with lowest f cost
      let lowestIndex = 0;
      for (let i = 1; i < openList.length; i++) {
        if (openList[i].f < openList[lowestIndex].f) {
          lowestIndex = i;
        }
      }
      const currentNode = openList[lowestIndex];

      // Goal reached: Reconstruct path
      if (currentNode.x === endTileX && currentNode.y === endTileY) {
        const path: { x: number, y: number }[] = [];
        let curr: AStarNode | null = currentNode;
        while (curr !== null) {
          path.unshift({ x: curr.x, y: curr.y });
          curr = curr.parent;
        }
        return path;
      }

      // Process current node
      openList.splice(lowestIndex, 1);
      closedList.add(`${currentNode.x},${currentNode.y}`);

      // 4-way cardinal neighbors (up, down, left, right)
      const neighbors = [
        { x: currentNode.x + 1, y: currentNode.y },
        { x: currentNode.x - 1, y: currentNode.y },
        { x: currentNode.x, y: currentNode.y + 1 },
        { x: currentNode.x, y: currentNode.y - 1 }
      ];

      for (const neighbor of neighbors) {
        // 🚀 SIZE-AWARE CHECK: Does this neighbor fit the entity?
        if (!isTileWalkable(neighbor.x, neighbor.y)) continue;
        if (closedList.has(`${neighbor.x},${neighbor.y}`)) continue;

        // Cost of moving to this neighbor. 
        // You can modify this to add terrain costs later (e.g., mud, open rooms)
        const moveCost = 1;
        const gCost = currentNode.g + moveCost;
        
        const hCost = Math.abs(neighbor.x - endTileX) + Math.abs(neighbor.y - endTileY);
        const fCost = gCost + hCost;

        // Check if this neighbor is already in the open list
        const existingNode = openList.find(n => n.x === neighbor.x && n.y === neighbor.y);
        
        if (existingNode) {
          if (gCost < existingNode.g) {
            existingNode.g = gCost;
            existingNode.f = fCost;
            existingNode.parent = currentNode;
          }
        } else {
          openList.push({
            x: neighbor.x,
            y: neighbor.y,
            g: gCost,
            h: hCost,
            f: fCost,
            parent: currentNode
          });
        }
      }
    }
    
    // No path found
    return []; 
  }
}