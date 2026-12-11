export const TILESIZE = 32;

// Dimensions of the map
export const ROWS = 10;
export const COLS = 15;

export const WINDOW_WIDTH = COLS * TILESIZE;
export const WINDOW_HEIGHT = ROWS * TILESIZE;

export const FOV = 60 * (Math.PI / 180);

/**
 * Pixels covered by each raycast column. Lower values cast more rays per
 * frame, which looks sharper and costs more CPU.
 */
export const RENDER_QUALITY_RES = {
    performance: 4,
    balanced: 3,
    sharp: 2,
} as const;

export type RenderQuality = keyof typeof RENDER_QUALITY_RES;

export const DEFAULT_RENDER_QUALITY: RenderQuality = "performance";

/**
 * Live bindings: importers see the current values, so changing the quality
 * takes effect on the next frame without rebuilding the renderers.
 */
export let RES: number = RENDER_QUALITY_RES[DEFAULT_RENDER_QUALITY];
export let NUM_RAYS: number = Math.floor(WINDOW_WIDTH / RES);

export function setRenderQuality(quality: RenderQuality): void {
    RES = RENDER_QUALITY_RES[quality];
    NUM_RAYS = Math.floor(WINDOW_WIDTH / RES);
}

export function isRenderQuality(
    value: unknown
): value is RenderQuality {
    return (
        typeof value === "string" &&
        Object.prototype.hasOwnProperty.call(
            RENDER_QUALITY_RES,
            value
        )
    );
}
