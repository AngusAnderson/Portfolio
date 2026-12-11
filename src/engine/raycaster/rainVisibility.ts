import { FOV, NUM_RAYS } from "../../settings";

import type { GameMap } from "../map";

import {
	intersectRamp,
	intersectSuspendedPlatform,
} from "./intersections";

import type {
	CameraState,
	WallSegment,
} from "./types";

const directionCacheX = new Float64Array(1024);
const directionCacheY = new Float64Array(1024);

let directionCacheAngle = Number.NaN;
let directionCacheRays = -1;

function ensureDirections(camera: CameraState): void {
	if (
		directionCacheAngle === camera.rotationAngle &&
		directionCacheRays === NUM_RAYS
	) {
		return;
	}

	directionCacheAngle = camera.rotationAngle;
	directionCacheRays = NUM_RAYS;

	const forwardX = Math.cos(camera.rotationAngle);
	const forwardY = Math.sin(camera.rotationAngle);

	const rightX = -forwardY;
	const rightY = forwardX;

	const tangent = Math.tan(FOV / 2);

	for (let column = 0; column < NUM_RAYS; column++) {
		const cameraX =
			2 * ((column + 0.5) / NUM_RAYS) - 1;

		const horizontalOffset = cameraX * tangent;

		directionCacheX[column] =
			forwardX + rightX * horizontalOffset;

		directionCacheY[column] =
			forwardY + rightY * horizontalOffset;
	}
}

export function getRainSceneDepth(
	column: number,
	screenY: number,
	map: GameMap,
	columns: WallSegment[][],
	camera: CameraState
): number {
	ensureDirections(camera);

	const directionX = directionCacheX[column]!;
	const directionY = directionCacheY[column]!;

	const directionZ =
		(camera.horizonY - (screenY + 0.5)) /
		camera.projectionDistance;

	let nearestDepth = Infinity;

	if (directionZ < -0.000001 && camera.cameraHeight > 0) {
		nearestDepth =
			-camera.cameraHeight / directionZ;
	}

	for (const wall of columns[column] ?? []) {
		let near = wall.entryDistance;
		let far = wall.exitDistance;

		if (Math.abs(directionZ) < 0.000001) {
			if (
				camera.cameraHeight < 0 ||
				camera.cameraHeight > wall.height
			) {
				continue;
			}
		} else {
			const depthAtBottom =
				-camera.cameraHeight / directionZ;

			const depthAtTop =
				(wall.height - camera.cameraHeight) /
				directionZ;

			near = Math.max(
				near,
				Math.min(depthAtBottom, depthAtTop)
			);

			far = Math.min(
				far,
				Math.max(depthAtBottom, depthAtTop)
			);
		}

		if (
			far >= near &&
			far > 0.001
		) {
			nearestDepth = Math.min(
				nearestDepth,
				Math.max(near, 0.001)
			);
		}
	}

	for (const platform of map.suspendedPlatforms) {
		const hit = intersectSuspendedPlatform(
			platform,
			directionX,
			directionY,
			directionZ,
			camera
		);

		if (hit && hit.distance > 0.001) {
			nearestDepth = Math.min(
				nearestDepth,
				hit.distance
			);
		}
	}

	for (const ramp of map.ramps) {
		const hit = intersectRamp(
			ramp,
			directionX,
			directionY,
			directionZ,
			camera
		);

		if (hit && hit.distance > 0.001) {
			nearestDepth = Math.min(
				nearestDepth,
				hit.distance
			);
		}
	}

	return nearestDepth;
}