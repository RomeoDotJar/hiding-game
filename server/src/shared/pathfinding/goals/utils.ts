import { WorldMap } from "../../world/WorldMap";

// Helper: Find a walkable tile near a target position
export function findClosestWalkableTile(worldMap: WorldMap, tx: number, ty: number, radius: number = 1): { x: number, y: number } {
    // BFS to find the nearest walkable tile
    const queue = [{ x: tx, y: ty }];
    const visited = new Set<string>([`${tx},${ty}`]);
    const directions = [
        { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
        { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 }
    ];

    while (queue.length > 0) {
        const current = queue.shift()!;

        for (const dir of directions) {
            const nx = Math.floor(current.x + dir.x);
            const ny = Math.floor(current.y + dir.y);
            const key = `${nx},${ny}`;

            if (visited.has(key)) continue;
            visited.add(key);

            let isAir = true;
            for (let x = -radius; x <= radius; x++) {
                for (let y = -radius; y <= radius; y++) {
                    if (worldMap.isSolid(nx + x, ny + y)) {
                        isAir = false;
                        break;
                    }
                }
                if (!isAir)
                    break;
            }
            if (isAir && !worldMap.isSolid(nx, ny)) {
                return { x: nx, y: ny };
            }

            // Keep searching outwards
            queue.push({ x: nx, y: ny });
        }
    }

    return { x: 0, y: 0 }; // Entire map is solid (should never happen)
}