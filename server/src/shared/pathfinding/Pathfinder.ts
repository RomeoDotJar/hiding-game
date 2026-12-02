// shared/simulation/pathfinding.ts
import { WorldMap } from "../world/WorldMap.js";
import { TILE_WIDTH, TILE_HEIGHT } from "../world/MapGeometry.js";

interface AStarNode {
  x: number;
  y: number;
  g: number; // Cost from start
  h: number; // Heuristic cost to end
  f: number; // Total cost
  parent: AStarNode | null;
}

export class Pathfinder {
  private static readonly HEURISTIC_WEIGHT = 1.5;
  private static readonly MAX_NODES_TO_EXPAND = 2500;

  /**
   * Finds a path using Weighted A* with diagonal movement, a node limit,
   * and String Pulling (Line-of-Sight smoothing).
   */
  public static findPath(
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    worldMap: WorldMap,
    entityRadius: number = 2,
  ): { x: number; y: number }[] {
    
    // 1. Convert pixel coordinates to tile coordinates
    const startTileX = Math.floor(startX / TILE_WIDTH);
    const startTileY = Math.floor(startY / TILE_HEIGHT);
    const endTileX = Math.floor(endX / TILE_WIDTH);
    const endTileY = Math.floor(endY / TILE_HEIGHT);

    // 2. Helper to check if a tile is valid for THIS entity's size
    const isTileWalkable = (tx: number, ty: number) => {
      const px = tx * TILE_WIDTH + TILE_WIDTH / 2;
      const py = ty * TILE_HEIGHT + TILE_HEIGHT / 2;
      return !worldMap.checkCircleCollision(px, py, entityRadius);
    };

    // 3. Validate start and end points
    if (!isTileWalkable(startTileX, startTileY)) return [];
    if (!isTileWalkable(endTileX, endTileY)) return [];

    const openList: AStarNode[] = [];
    const closedList = new Set<string>();

    const startNode: AStarNode = {
      x: startTileX,
      y: startTileY,
      g: 0,
      h: 0,
      f: 0,
      parent: null,
    };

    // 4. Weighted Octile Heuristic
    const getHeuristic = (x: number, y: number) => {
      const dx = Math.abs(x - endTileX);
      const dy = Math.abs(y - endTileY);
      // Octile distance assumes diagonal moves cost sqrt(2) and cardinal moves cost 1
      const octileDistance = (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
      // Multiply by weight to make the search greedier (faster)
      return octileDistance * this.HEURISTIC_WEIGHT;
    };

    startNode.h = getHeuristic(startTileX, startTileY);
    startNode.f = startNode.h;
    openList.push(startNode);

    let nodesExpanded = 0;
    let finalNode: AStarNode | null = null;

    while (openList.length > 0) {
      // 5. Node Expansion Limit
      if (++nodesExpanded > this.MAX_NODES_TO_EXPAND) {
        // We hit the limit. Instead of failing, find the node in the openList
        // closest to the goal and return a partial path towards it.
        let bestNode = openList[0];
        for (let i = 1; i < openList.length; i++) {
          if (openList[i].h < bestNode.h) {
            bestNode = openList[i];
          }
        }
        finalNode = bestNode;
        break;
      }

      // Find node with lowest f cost
      let lowestIndex = 0;
      for (let i = 1; i < openList.length; i++) {
        if (openList[i].f < openList[lowestIndex].f) {
          lowestIndex = i;
        }
      }
      const currentNode = openList[lowestIndex];

      // Goal reached
      if (currentNode.x === endTileX && currentNode.y === endTileY) {
        finalNode = currentNode;
        break;
      }

      // Process current node
      openList.splice(lowestIndex, 1);
      closedList.add(`${currentNode.x},${currentNode.y}`);

      // 6. 8-way neighbors (Cardinal + Diagonal)
      const neighbors = [
        { x: currentNode.x + 1, y: currentNode.y, cost: 1 },
        { x: currentNode.x - 1, y: currentNode.y, cost: 1 },
        { x: currentNode.x, y: currentNode.y + 1, cost: 1 },
        { x: currentNode.x, y: currentNode.y - 1, cost: 1 },
        { x: currentNode.x + 1, y: currentNode.y + 1, cost: 1 },
        { x: currentNode.x + 1, y: currentNode.y - 1, cost: 1 },
        { x: currentNode.x - 1, y: currentNode.y + 1, cost: 1 },
        { x: currentNode.x - 1, y: currentNode.y - 1, cost: 1 },
      ];

      for (const neighbor of neighbors) {
        if (!isTileWalkable(neighbor.x, neighbor.y)) continue;
        if (closedList.has(`${neighbor.x},${neighbor.y}`)) continue;

        // 7. Corner Cutting Prevention
        // If moving diagonally, ensure both adjacent cardinal tiles are open
        if (neighbor.cost === Math.SQRT2) {
          const dx = neighbor.x - currentNode.x;
          const dy = neighbor.y - currentNode.y;
          if (
            !isTileWalkable(currentNode.x + dx, currentNode.y) ||
            !isTileWalkable(currentNode.x, currentNode.y + dy)
          ) {
            continue; // Cannot cut the corner
          }
        }

        const gCost = currentNode.g + neighbor.cost;
        const hCost = getHeuristic(neighbor.x, neighbor.y);
        const fCost = gCost + hCost;

        const existingNode = openList.find(
          (n) => n.x === neighbor.x && n.y === neighbor.y,
        );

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
            parent: currentNode,
          });
        }
      }
    }

    // If no path was found and no partial path exists
    if (!finalNode) return [];

    // 8. Reconstruct the raw jagged A* path
    const rawPath: { x: number; y: number }[] = [];
    let curr: AStarNode | null = finalNode;
    while (curr !== null) {
      rawPath.unshift({ x: curr.x, y: curr.y });
      curr = curr.parent;
    }

    // 9. String Pulling (Path Smoothing)
    return rawPath; // this.stringPull(rawPath, worldMap);
  }

  /**
   * Removes unnecessary waypoints by checking line-of-sight (raycasting) 
   * between non-adjacent nodes.
   */
  private static stringPull(
    rawPath: { x: number; y: number }[],
    worldMap: WorldMap
  ): { x: number; y: number }[] {
    if (rawPath.length <= 2) return rawPath;

    const smoothedPath: { x: number; y: number }[] = [];
    let currentIndex = 0;
    smoothedPath.push(rawPath[0]); // Always keep the start

    while (currentIndex < rawPath.length - 1) {
      let furthestVisibleIndex = currentIndex + 1;

      // Look ahead to find the farthest node we can walk to in a straight line
      for (let i = currentIndex + 2; i < rawPath.length; i++) {
        const startTile = rawPath[currentIndex];
        const targetTile = rawPath[i];

        // Convert tile coords to pixel coords for the raycast (centers)
        const startPx = startTile.x + 0.5;
        const startPy = startTile.y + 0.5;
        const targetPx = targetTile.x + 0.5;
        const targetPy = targetTile.y + 0.5;

        // Check if the straight line is clear (using the world's raycast)
        const hit = worldMap.raycast(startPx, startPy, targetPx, targetPy);

        if (hit === null) {
          furthestVisibleIndex = i;
        } else {
          // We hit a wall, so we can't look any further
          break;
        }
      }

      // Add the furthest visible node to our smoothed path
      smoothedPath.push(rawPath[furthestVisibleIndex]);
      currentIndex = furthestVisibleIndex;
    }

    return smoothedPath;
  }
}