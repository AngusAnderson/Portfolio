import {
    FOV,
    NUM_RAYS,
    RES,
} from "../../settings";

import type { CameraState } from "./types";

import { sampleGroundColour } from "./atmosphere";
import { shadeRGB } from "./pixelColour";

const ROW_STEP = 2;

let groundLayer: ImageData | null = null;
let groundWidth = 0;
let groundHeight = 0;

export function renderGround(
    context: CanvasRenderingContext2D,
    camera: CameraState
): void {
    if (camera.cameraHeight <= 0) {
        return;
    }

    const width = context.canvas.width;
    const height = context.canvas.height;

    if (
        !groundLayer ||
        groundWidth !== width ||
        groundHeight !== height
    ) {
        groundLayer = context.createImageData(
            width,
            height
        );

        groundWidth = width;
        groundHeight = height;
    }

    const data = groundLayer.data;

    const forwardX = Math.cos(camera.rotationAngle);
    const forwardY = Math.sin(camera.rotationAngle);

    const rightX = -forwardY;
    const rightY = forwardX;

    const halfFovTangent = Math.tan(FOV / 2);

    const firstY = Math.max(
        0,
        Math.floor(camera.horizonY) + 1
    );

    for (
        let screenY = firstY;
        screenY < height;
        screenY += ROW_STEP
    ) {
        const sampleY = screenY + ROW_STEP / 2;

        const depth =
            camera.cameraHeight *
            camera.projectionDistance /
            (sampleY - camera.horizonY);

        if (
            !Number.isFinite(depth) ||
            depth <= 0
        ) {
            continue;
        }

        const rows = Math.min(
            ROW_STEP,
            height - screenY
        );

        for (
            let column = 0;
            column < NUM_RAYS;
            column++
        ) {
            const screenX = column * RES;

            if (screenX >= width) {
                break;
            }

            const cameraX =
                2 * ((column + 0.5) / NUM_RAYS) - 1;

            const directionX =
                forwardX +
                rightX * cameraX * halfFovTangent;

            const directionY =
                forwardY +
                rightY * cameraX * halfFovTangent;

            const worldX =
                camera.x + directionX * depth;

            const worldY =
                camera.y + directionY * depth;

            const colour = sampleGroundColour(
                worldX,
                worldY
            );

            const span = Math.min(
                RES,
                width - screenX
            );

            const rgb = shadeRGB(colour, depth);
            const red = (rgb >> 16) & 255;
            const green = (rgb >> 8) & 255;
            const blue = rgb & 255;

            let offset =
                (screenY * width + screenX) * 4;

            for (
                let row = 0;
                row < rows;
                row++
            ) {
                for (
                    let pixel = 0;
                    pixel < span;
                    pixel++
                ) {
                    data[offset] = red;
                    data[offset + 1] = green;
                    data[offset + 2] = blue;
                    data[offset + 3] = 255;

                    offset += 4;
                }

                offset += (width - span) * 4;
            }
        }
    }

    context.putImageData(
        groundLayer,
        0,
        0,
        0,
        firstY,
        width,
        height - firstY
    );
}
