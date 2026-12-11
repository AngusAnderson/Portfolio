import type { Ramp, SuspendedPlatform } from "../map";
import type { CameraState, SurfaceHit } from "./types";

let bestDistance = 0;
let bestX = 0;
let bestY = 0;
let bestIsTop = false;
let bestFound = false;

function considerRampHit(
	distance: number,
	isTop: boolean,
	ramp: Ramp,
	camera: CameraState,
	directionX: number,
	directionY: number,
	directionZ: number,
	cornerHeight: number,
	slopeX: number,
	slopeY: number,
	minX: number,
	maxX: number,
	minY: number,
	maxY: number
): void {
	const epsilon = 0.000001;

	if (
		!Number.isFinite(distance) ||
		distance <= epsilon
	) {
		return;
	}

	const x = camera.x + directionX * distance;
	const y = camera.y + directionY * distance;

	if (
		x < minX - epsilon ||
		x > maxX + epsilon ||
		y < minY - epsilon ||
		y > maxY + epsilon
	) {
		return;
	}

	if (!isTop) {
		const z =
			camera.cameraHeight + directionZ * distance;

		const surfaceHeight =
			cornerHeight +
			slopeX * (x - ramp.x) +
			slopeY * (y - ramp.y);

		if (
			z < -epsilon ||
			z > surfaceHeight + epsilon
		) {
			return;
		}
	}

	if (!bestFound || distance < bestDistance) {
		bestFound = true;
		bestDistance = distance;
		bestX = x;
		bestY = y;
		bestIsTop = isTop;
	}
}

export function intersectRamp(
	ramp: Ramp,
	directionX: number,
	directionY: number,
	directionZ: number,
	camera: CameraState
): SurfaceHit | null {
	const epsilon = 0.000001;

	if (ramp.width <= 0 || ramp.depth <= 0) {
		return null;
	}

	const rise = ramp.endHeight - ramp.startHeight;

	let slopeX = 0;
	let slopeY = 0;
	let cornerHeight = ramp.startHeight;

	switch (ramp.direction) {
		case "north":
			slopeY = -rise / ramp.depth;
			cornerHeight = ramp.endHeight;
			break;

		case "south":
			slopeY = rise / ramp.depth;
			break;

		case "east":
			slopeX = rise / ramp.width;
			break;

		case "west":
			slopeX = -rise / ramp.width;
			cornerHeight = ramp.endHeight;
			break;
	}

	const minX = ramp.x;
	const maxX = ramp.x + ramp.width;
	const minY = ramp.y;
	const maxY = ramp.y + ramp.depth;

	bestFound = false;

	const denominator =
		directionZ -
		slopeX * directionX -
		slopeY * directionY;

	if (Math.abs(denominator) > epsilon) {
		const heightAtCameraXY =
			cornerHeight +
			slopeX * (camera.x - ramp.x) +
			slopeY * (camera.y - ramp.y);

		const distance =
			(heightAtCameraXY - camera.cameraHeight) /
			denominator;

		considerRampHit(
			distance,
			true,
			ramp,
			camera,
			directionX,
			directionY,
			directionZ,
			cornerHeight,
			slopeX,
			slopeY,
			minX,
			maxX,
			minY,
			maxY
		);
	}

	if (Math.abs(directionX) > epsilon) {
		considerRampHit(
			(minX - camera.x) / directionX,
			false,
			ramp,
			camera,
			directionX,
			directionY,
			directionZ,
			cornerHeight,
			slopeX,
			slopeY,
			minX,
			maxX,
			minY,
			maxY
		);

		considerRampHit(
			(maxX - camera.x) / directionX,
			false,
			ramp,
			camera,
			directionX,
			directionY,
			directionZ,
			cornerHeight,
			slopeX,
			slopeY,
			minX,
			maxX,
			minY,
			maxY
		);
	}

	if (Math.abs(directionY) > epsilon) {
		considerRampHit(
			(minY - camera.y) / directionY,
			false,
			ramp,
			camera,
			directionX,
			directionY,
			directionZ,
			cornerHeight,
			slopeX,
			slopeY,
			minX,
			maxX,
			minY,
			maxY
		);

		considerRampHit(
			(maxY - camera.y) / directionY,
			false,
			ramp,
			camera,
			directionX,
			directionY,
			directionZ,
			cornerHeight,
			slopeX,
			slopeY,
			minX,
			maxX,
			minY,
			maxY
		);
	}

	if (!bestFound) {
		return null;
	}

	return {
		distance: bestDistance,
		x: bestX,
		y: bestY,
		isTop: bestIsTop,
	};
}

export function intersectSuspendedPlatform(
	platform: SuspendedPlatform,
	directionX: number,
	directionY: number,
	directionZ: number,
	camera: CameraState
): SurfaceHit | null {
	const epsilon = 0.000001;

	if (
		platform.width <= 0 ||
		platform.depth <= 0 ||
		platform.topHeight <= platform.bottomHeight
	) {
		return null;
	}

	let entryDistance = -Infinity;
	let exitDistance = Infinity;

	// X axis
	if (Math.abs(directionX) < epsilon) {
		if (
			camera.x < platform.x ||
			camera.x > platform.x + platform.width
		) {
			return null;
		}
	} else {
		const first = (platform.x - camera.x) / directionX;
		const second =
			(platform.x + platform.width - camera.x) /
			directionX;

		entryDistance = Math.max(
			entryDistance,
			Math.min(first, second)
		);
		exitDistance = Math.min(
			exitDistance,
			Math.max(first, second)
		);

		if (entryDistance > exitDistance) {
			return null;
		}
	}

	// Y axis
	if (Math.abs(directionY) < epsilon) {
		if (
			camera.y < platform.y ||
			camera.y > platform.y + platform.depth
		) {
			return null;
		}
	} else {
		const first = (platform.y - camera.y) / directionY;
		const second =
			(platform.y + platform.depth - camera.y) /
			directionY;

		entryDistance = Math.max(
			entryDistance,
			Math.min(first, second)
		);
		exitDistance = Math.min(
			exitDistance,
			Math.max(first, second)
		);

		if (entryDistance > exitDistance) {
			return null;
		}
	}

	// Z axis
	if (Math.abs(directionZ) < epsilon) {
		if (
			camera.cameraHeight < platform.bottomHeight ||
			camera.cameraHeight > platform.topHeight
		) {
			return null;
		}
	} else {
		const first =
			(platform.bottomHeight - camera.cameraHeight) /
			directionZ;
		const second =
			(platform.topHeight - camera.cameraHeight) /
			directionZ;

		entryDistance = Math.max(
			entryDistance,
			Math.min(first, second)
		);
		exitDistance = Math.min(
			exitDistance,
			Math.max(first, second)
		);

		if (entryDistance > exitDistance) {
			return null;
		}
	}

	if (exitDistance <= epsilon) {
		return null;
	}

	const distance = entryDistance > epsilon
		? entryDistance
		: exitDistance;

	if (!Number.isFinite(distance)) {
		return null;
	}

	const hitZ =
		camera.cameraHeight + directionZ * distance;

	return {
		distance,
		x: camera.x + directionX * distance,
		y: camera.y + directionY * distance,
		isTop:
			Math.abs(hitZ - platform.topHeight) < 0.001,
	};
}
