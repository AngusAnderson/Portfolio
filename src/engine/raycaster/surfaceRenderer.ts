import { FOV, NUM_RAYS, RES } from "../../settings";
import type { GameMap } from "../map";
import { intersectRamp, intersectSuspendedPlatform } from "./intersections";
import { wallBlocksSurface } from "./visibility";
import { sampleGroundColour } from "./atmosphere";
import { shadeRGB } from "./pixelColour";
import { isGalleryRoof, sampleRoofColour } from "../architecture/galleryStructure";
import type { SuspendedPlatform } from "../map";
import type { CameraState, SurfaceHit, WallSegment } from "./types";

const EMPTY_COLUMN: WallSegment[] = [];

let roofSource: readonly SuspendedPlatform[] | null = null;
let roofCache: ReadonlySet<SuspendedPlatform> = new Set();

function roofsFor(
    platforms: readonly SuspendedPlatform[]
): ReadonlySet<SuspendedPlatform> {
    if (roofSource !== platforms) {
        roofSource = platforms;
        roofCache = new Set(platforms.filter(isGalleryRoof));
    }

    return roofCache;
}

let layerCanvas: HTMLCanvasElement | null = null;
let layerContext: CanvasRenderingContext2D | null = null;
let layerImage: ImageData | null = null;
let layerWidth = 0;
let layerHeight = 0;

function ensureLayer(
    context: CanvasRenderingContext2D
): ImageData | null {
    const width = context.canvas.width;
    const height = context.canvas.height;

    if (
        !layerImage ||
        layerWidth !== width ||
        layerHeight !== height
    ) {
        const canvas = document.createElement("canvas");

        canvas.width = width;
        canvas.height = height;

        const layer = canvas.getContext("2d");

        if (!layer) {
            return null;
        }

        layerCanvas = canvas;
        layerContext = layer;
        layerImage = layer.createImageData(width, height);
        layerWidth = width;
        layerHeight = height;
    }

    return layerImage;
}

export function renderSurfaces(
    context: CanvasRenderingContext2D, map: GameMap,
    columns: WallSegment[][], camera: CameraState
): void {
    if (map.ramps.length === 0 && map.suspendedPlatforms.length === 0) return;

    const image = ensureLayer(context);

    if (!image || !layerCanvas || !layerContext) return;

    const width = layerWidth;
    const height = layerHeight;
    const data = image.data;

    data.fill(0);

    const fx = Math.cos(camera.rotationAngle);
    const fy = Math.sin(camera.rotationAngle);
    const tangent = Math.tan(FOV / 2);
    const roofs = roofsFor(map.suspendedPlatforms);

    for (let column = 0; column < NUM_RAYS; column++) {
        const cameraX = 2 * ((column + 0.5) / NUM_RAYS) - 1;
        const dx = fx - fy * cameraX * tangent;
        const dy = fy + fx * cameraX * tangent;
        const walls = columns[column] ?? EMPTY_COLUMN;
        const screenX = column * RES;
        const span = Math.min(RES, width - screenX);

        for (let screenY = 0; screenY < height; screenY++) {
            const dz = (camera.horizonY - (screenY + 0.5)) / camera.projectionDistance;
            let nearest: SurfaceHit | null = null;
            let roofHit = false;
            for (const platform of map.suspendedPlatforms) {
                const hit = intersectSuspendedPlatform(platform, dx, dy, dz, camera);
                if (hit && (!nearest || hit.distance < nearest.distance)) {
                    nearest = hit;
                    roofHit = roofs.has(platform);
                }
            }
            for (const ramp of map.ramps) {
                const hit = intersectRamp(ramp, dx, dy, dz, camera);
                if (hit && (!nearest || hit.distance < nearest.distance)) {
                    nearest = hit;
                    roofHit = false;
                }
            }
            if (!nearest || wallBlocksSurface(walls, nearest.distance, dz, camera.cameraHeight)) continue;
            const colour = roofHit
                ? sampleRoofColour(nearest.x, nearest.y, nearest.isTop)
                : sampleGroundColour(nearest.x, nearest.y, nearest.isTop);
            const rgb = shadeRGB(
                colour,
                nearest.distance,
                nearest.isTop ? 1 : roofHit ? 0.95 : 0.75
            );
            const red = (rgb >> 16) & 255;
            const green = (rgb >> 8) & 255;
            const blue = rgb & 255;

            let offset = (screenY * width + screenX) * 4;

            for (let pixel = 0; pixel < span; pixel++) {
                data[offset] = red;
                data[offset + 1] = green;
                data[offset + 2] = blue;
                data[offset + 3] = 255;

                offset += 4;
            }
        }
    }

    layerContext.putImageData(image, 0, 0);

    context.save();
    context.imageSmoothingEnabled = false;
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    context.drawImage(layerCanvas, 0, 0);
    context.restore();
}
