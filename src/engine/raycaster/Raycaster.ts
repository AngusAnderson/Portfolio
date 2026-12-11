import {
    FOV,
    NUM_RAYS,
    RES,
    WINDOW_HEIGHT,
} from "../../settings";

import type { GameMap } from "../map";
import type { Player } from "../player";

import {
    createCameraState,
    getHorizonY,
} from "./camera";

import { castColumn } from "./castColumn";
import { renderGround } from "./groundRenderer";
import { renderWalls } from "./wallRenderer";
import { renderSurfaces } from "./surfaceRenderer";
import { WallTexture } from "./textures";
import { getRainSceneDepth } from "./rainVisibility";
import { WebGLWorld } from "./webgl/WebGLWorld";

import type {
    WallSegment,
    CameraState,
} from "./types";

export class Raycaster {
    private readonly player: Player;
    private readonly map: GameMap;

    private columns: WallSegment[][] = [];

    private readonly wallTexture: WallTexture;
    private readonly projectionDistance = 415;

    private rainCamera: CameraState | null = null;

    private rainDepths =
        new Float64Array(NUM_RAYS * WINDOW_HEIGHT);

    private rainDepthFrame =
        new Uint32Array(NUM_RAYS * WINDOW_HEIGHT);

    private rainFrame = 0;

    /**
     * GPU path for the world geometry. It draws into its own canvas which is
     * blitted once per frame; if WebGL 2 is unavailable the canvas renderers
     * below take over so the game still runs.
     */
    private readonly gpu: WebGLWorld | null =
        typeof location !== "undefined" &&
        !new URLSearchParams(location.search).has("cpu-world")
            ? new WebGLWorld()
            : null;

    constructor(player: Player, map: GameMap) {
        this.player = player;
        this.map = map;

        this.wallTexture = new WallTexture(
            `${import.meta.env.BASE_URL}assets/textures/castle-stone.png`
        );
    }

    public castAllRays(): void {
        this.columns = [];

        const camera = createCameraState(
            this.player,
            this.projectionDistance
        );

        this.rainCamera = camera;

        this.rainFrame++;

        if (
            this.rainDepths.length !==
            NUM_RAYS * WINDOW_HEIGHT
        ) {
            this.rainDepths =
                new Float64Array(NUM_RAYS * WINDOW_HEIGHT);

            this.rainDepthFrame =
                new Uint32Array(NUM_RAYS * WINDOW_HEIGHT);

            this.rainFrame = 1;
        }

        const halfFovTangent = Math.tan(FOV / 2);

        for (
            let column = 0;
            column < NUM_RAYS;
            column++
        ) {
            const cameraX =
                2 * ((column + 0.5) / NUM_RAYS) - 1;

            const rayOffset = Math.atan(
                cameraX * halfFovTangent
            );

            const rayAngle =
                camera.rotationAngle + rayOffset;

            const correction = Math.cos(rayOffset);

            this.columns.push(
                castColumn(
                    this.map,
                    camera,
                    rayAngle,
                    correction
                )
            );
        }
    }

    public render(
        context: CanvasRenderingContext2D
    ): void {
        const camera = this.getWorldCamera();

        context.save();

        context.imageSmoothingEnabled = false;
        context.globalAlpha = 1;
        context.globalCompositeOperation = "source-over";

        if (this.gpu && this.gpu.render(camera, this.map, this.wallTexture)) {
            const world = this.gpu.canvas;

            if (world) {
                context.drawImage(world, 0, 0);
            }

            context.restore();

            return;
        }

        renderGround(
            context,
            camera
        );

        renderWalls(
            context,
            this.columns,
            camera,
            this.wallTexture
        );

        renderSurfaces(
            context,
            this.map,
            this.columns,
            camera
        );

        context.restore();
    }

    public get horizonY(): number {
        return getHorizonY(
            this.player.pitch,
            this.projectionDistance
        );
    }

    public getRainCamera(): CameraState {
        return this.rainCamera ?? createCameraState(
            this.player,
            this.projectionDistance
        );
    }

    public getWorldCamera(): CameraState {
        return this.getRainCamera();
    }

    public isRainVisibleAt(
        screenX: number,
        screenY: number,
        rainDepth: number
    ): boolean {
        if (
            !Number.isFinite(screenX) ||
            !Number.isFinite(screenY) ||
            !Number.isFinite(rainDepth) ||
            rainDepth <= 0
        ) {
            return false;
        }

        const column = Math.floor(screenX / RES);
        const row = Math.floor(screenY);

        if (
            column < 0 ||
            column >= NUM_RAYS ||
            row < 0 ||
            row >= WINDOW_HEIGHT
        ) {
            return false;
        }

        const key = row * NUM_RAYS + column;

        let sceneDepth: number;

        if (this.rainDepthFrame[key] === this.rainFrame) {
            sceneDepth = this.rainDepths[key]!;
        } else {
            sceneDepth = getRainSceneDepth(
                column,
                row,
                this.map,
                this.columns,
                this.getRainCamera()
            );

            this.rainDepths[key] = sceneDepth;
            this.rainDepthFrame[key] = this.rainFrame;
        }

        return rainDepth < sceneDepth - 0.01;
    }

    public isWorldPointVisible(
        screenX: number,
        screenY: number,
        depth: number
    ): boolean {
        return this.isRainVisibleAt(
            screenX,
            screenY,
            depth
        );
    }
}