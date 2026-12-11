import { FOV, RES, TILESIZE, NUM_RAYS, WINDOW_HEIGHT, WINDOW_WIDTH } from "../../../settings";
import { ATMOSPHERE } from "../atmosphere";
import { getRockTexture } from "../wallRenderer";
import type { WallTexture } from "../textures";
import type { CameraState } from "../types";
import type { GameMap, Ramp, SuspendedPlatform } from "../../map";
import { ESTATE_MASONRY } from "../../map/levels/estate";
import { isGalleryRoof } from "../../architecture/galleryStructure";

import { WORLD_FRAGMENT_SHADER, WORLD_VERTEX_SHADER } from "./worldShader";

const MAX_LISTED_SURFACES = 24;
const MAX_ESTATE_RECTS = 16;
const CASTLE_RECT = [4.96, 1.96, 26.04, 21.04] as const;

/**
 * GPU renderer for the world geometry: ground plane, wall columns and the
 * ramp / suspended-platform surfaces.
 *
 * It owns an offscreen WebGL 2 canvas the same size as the game canvas. The
 * raycaster blits that canvas once per frame, so the per-pixel work that used
 * to dominate the frame moves onto the GPU in a single draw call while the
 * rest of the pipeline (sprites, rain, overlays) keeps drawing to the 2D
 * canvas exactly as before.
 */
export class WebGLWorld {
    private readonly target: HTMLCanvasElement | null = null;
    private readonly gl: WebGL2RenderingContext | null = null;
    private program: WebGLProgram | null = null;
    private readonly locations = new Map<string, WebGLUniformLocation | null>();
    private vao: WebGLVertexArrayObject | null = null;
    private mapTexture: WebGLTexture | null = null;
    private mapSource: number[][] | null = null;
    private stoneTexture: WebGLTexture | null = null;
    private rockTexture: WebGLTexture | null = null;
    private stoneSource: HTMLImageElement | null = null;
    private lost = false;
    private readonly estateRects = new Float32Array(MAX_ESTATE_RECTS * 4);
    private rampBox = new Float32Array(MAX_LISTED_SURFACES * 4);
    private rampPlane = new Float32Array(MAX_LISTED_SURFACES * 4);
    private platformBox = new Float32Array(MAX_LISTED_SURFACES * 4);
    private platformSpan = new Float32Array(MAX_LISTED_SURFACES * 4);

    constructor() {
        const target = document.createElement("canvas");
        target.width = WINDOW_WIDTH;
        target.height = WINDOW_HEIGHT;
        this.target = target;

        const gl = target.getContext("webgl2", {
            alpha: true,
            antialias: false,
            depth: false,
            stencil: false,
            premultipliedAlpha: false,
            preserveDrawingBuffer: false,
            powerPreference: "high-performance",
        });

        if (!gl) {
            return;
        }

        this.gl = gl;
        target.addEventListener("webglcontextlost", event => {
            event.preventDefault();
            this.lost = true;
            console.warn("World renderer lost its WebGL context; falling back to canvas.");
        });
        this.buildProgram(gl);
        this.buildTextures(gl);

        ESTATE_MASONRY.forEach((wall, index) => {
            if (index >= MAX_ESTATE_RECTS) return;
            const offset = index * 4;
            this.estateRects[offset] = wall.x;
            this.estateRects[offset + 1] = wall.y;
            this.estateRects[offset + 2] = wall.width;
            this.estateRects[offset + 3] = wall.depth;
        });
    }

    public get available(): boolean {
        return this.gl !== null && this.program !== null && !this.lost;
    }

    public get canvas(): HTMLCanvasElement | null {
        return this.available ? this.target : null;
    }

    private buildProgram(gl: WebGL2RenderingContext): void {
        const vertex = this.compile(gl, gl.VERTEX_SHADER, WORLD_VERTEX_SHADER);
        const fragment = this.compile(gl, gl.FRAGMENT_SHADER, WORLD_FRAGMENT_SHADER);

        if (!vertex || !fragment) return;

        const program = gl.createProgram();
        if (!program) return;

        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.error("World shader link failed:", gl.getProgramInfoLog(program));
            gl.deleteProgram(program);
            return;
        }

        this.program = program;
        this.vao = gl.createVertexArray();

        const names = [
            "uResolution", "uCamera", "uAngle", "uHorizon", "uProjection",
            "uTileSize", "uRes", "uNumRays", "uTanHalfFov", "uAmbient",
            "uFogColour", "uFogStart", "uFogEnd", "uMap", "uMapSize",
            "uMaxSteps", "uStone", "uRock", "uStoneSize", "uStoneReady",
            "uCastleRect", "uEstateRects", "uEstateCount", "uUseSurfaces",
            "uRampBox", "uRampPlane", "uRampCount", "uPlatformBox",
            "uPlatformSpan", "uPlatformCount",
        ];

        for (const name of names) {
            this.locations.set(name, gl.getUniformLocation(program, name));
        }
    }

    private compile(
        gl: WebGL2RenderingContext,
        type: number,
        source: string
    ): WebGLShader | null {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error("World shader compile failed:", gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    private buildTextures(gl: WebGL2RenderingContext): void {
        const rock = getRockTexture();
        this.rockTexture = this.uploadCanvas(gl, rock);

        const stone = gl.createTexture();
        if (!stone) return;
        gl.bindTexture(gl.TEXTURE_2D, stone);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
            gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
            new Uint8Array([0, 0, 0, 255])
        );
        this.stoneTexture = stone;
    }

    private uploadCanvas(
        gl: WebGL2RenderingContext,
        source: HTMLCanvasElement
    ): WebGLTexture | null {
        const texture = gl.createTexture();
        if (!texture) return null;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        return texture;
    }

    private refreshStone(
        gl: WebGL2RenderingContext,
        texture: WallTexture
    ): boolean {
        const image = texture.image;
        if (!texture.loaded || image.naturalWidth === 0) return false;
        if (this.stoneSource === image) return true;

        gl.bindTexture(gl.TEXTURE_2D, this.stoneTexture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        this.stoneSource = image;
        return true;
    }

    private refreshMap(gl: WebGL2RenderingContext, map: GameMap): void {
        if (this.mapSource === map.grid && this.mapTexture) return;

        const rows = map.grid.length;
        const columns = map.grid[0]?.length ?? 0;
        const data = new Float32Array(rows * columns);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                data[row * columns + column] = map.grid[row]?.[column] ?? 0;
            }
        }

        if (!this.mapTexture) {
            const texture = gl.createTexture();
            if (!texture) return;
            this.mapTexture = texture;
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }

        gl.bindTexture(gl.TEXTURE_2D, this.mapTexture);
        gl.texImage2D(
            gl.TEXTURE_2D, 0, gl.R32F, columns, rows, 0, gl.RED, gl.FLOAT, data
        );
        this.mapSource = map.grid;
    }

    private fillRamp(ramp: Ramp, index: number): void {
        const offset = index * 4;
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

        this.rampBox[offset] = ramp.x;
        this.rampBox[offset + 1] = ramp.y;
        this.rampBox[offset + 2] = ramp.x + ramp.width;
        this.rampBox[offset + 3] = ramp.y + ramp.depth;

        this.rampPlane[offset] = cornerHeight;
        this.rampPlane[offset + 1] = slopeX;
        this.rampPlane[offset + 2] = slopeY;
        this.rampPlane[offset + 3] = 0;
    }

    private fillPlatform(platform: SuspendedPlatform, index: number): void {
        const offset = index * 4;
        this.platformBox[offset] = platform.x;
        this.platformBox[offset + 1] = platform.y;
        this.platformBox[offset + 2] = platform.width;
        this.platformBox[offset + 3] = platform.depth;

        this.platformSpan[offset] = platform.bottomHeight;
        this.platformSpan[offset + 1] = platform.topHeight;
        this.platformSpan[offset + 2] = isGalleryRoof(platform) ? 1 : 0;
        this.platformSpan[offset + 3] = 0;
    }

    /**
     * Draws one frame of world geometry. Returns false when the GPU path
     * cannot represent the scene, so the caller can fall back to the canvas
     * renderer.
     */
    public render(camera: CameraState, map: GameMap, texture: WallTexture): boolean {
        const gl = this.gl;
        const program = this.program;

        if (!gl || !program || !this.target || this.lost) return false;

        if (
            map.ramps.length > MAX_LISTED_SURFACES ||
            map.suspendedPlatforms.length > MAX_LISTED_SURFACES
        ) {
            return false;
        }

        this.refreshMap(gl, map);
        const stoneReady = this.refreshStone(gl, texture);

        gl.viewport(0, 0, this.target.width, this.target.height);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program);
        gl.bindVertexArray(this.vao);

        const uniform1f = (name: string, value: number): void => {
            const location = this.locations.get(name);
            if (location) gl.uniform1f(location, value);
        };
        const uniform1i = (name: string, value: number): void => {
            const location = this.locations.get(name);
            if (location) gl.uniform1i(location, value);
        };

        const resolution = this.locations.get("uResolution");
        if (resolution) gl.uniform2f(resolution, this.target.width, this.target.height);

        const cameraUniform = this.locations.get("uCamera");
        if (cameraUniform) gl.uniform3f(cameraUniform, camera.x, camera.y, camera.cameraHeight);

        uniform1f("uAngle", camera.rotationAngle);
        uniform1f("uHorizon", camera.horizonY);
        uniform1f("uProjection", camera.projectionDistance);
        uniform1f("uTileSize", TILESIZE);
        uniform1f("uRes", RES);
        uniform1f("uNumRays", NUM_RAYS);
        uniform1f("uTanHalfFov", Math.tan(FOV / 2));
        uniform1f("uAmbient", ATMOSPHERE.ambient);
        uniform1f("uFogStart", ATMOSPHERE.fogStart);
        uniform1f("uFogEnd", ATMOSPHERE.fogEnd);
        uniform1f("uStoneReady", stoneReady ? 1 : 0);

        const fog = this.locations.get("uFogColour");
        if (fog) {
            gl.uniform3f(fog, ATMOSPHERE.fog[0], ATMOSPHERE.fog[1], ATMOSPHERE.fog[2]);
        }

        const mapSize = this.locations.get("uMapSize");
        if (mapSize) gl.uniform2i(mapSize, map.grid[0]?.length ?? 0, map.grid.length);
        uniform1i("uMaxSteps", (map.grid.length) + (map.grid[0]?.length ?? 0) + 4);

        const castle = this.locations.get("uCastleRect");
        if (castle) gl.uniform4f(castle, CASTLE_RECT[0], CASTLE_RECT[1], CASTLE_RECT[2], CASTLE_RECT[3]);

        const estate = this.locations.get("uEstateRects");
        if (estate) gl.uniform4fv(estate, this.estateRects);
        uniform1i("uEstateCount", Math.min(ESTATE_MASONRY.length, MAX_ESTATE_RECTS));

        const stoneSize = this.locations.get("uStoneSize");
        if (stoneSize) {
            gl.uniform2i(
                stoneSize,
                this.stoneSource?.naturalWidth ?? 1,
                this.stoneSource?.naturalHeight ?? 1
            );
        }

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.mapTexture);
        uniform1i("uMap", 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.stoneTexture);
        uniform1i("uStone", 1);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.rockTexture);
        uniform1i("uRock", 2);

        const rampCount = Math.min(map.ramps.length, MAX_LISTED_SURFACES);
        const platformCount = Math.min(map.suspendedPlatforms.length, MAX_LISTED_SURFACES);

        for (let index = 0; index < rampCount; index++) {
            const ramp = map.ramps[index];
            if (ramp) this.fillRamp(ramp, index);
        }
        for (let index = 0; index < platformCount; index++) {
            const platform = map.suspendedPlatforms[index];
            if (platform) this.fillPlatform(platform, index);
        }

        const rampBox = this.locations.get("uRampBox");
        if (rampBox) gl.uniform4fv(rampBox, this.rampBox);
        const rampPlane = this.locations.get("uRampPlane");
        if (rampPlane) gl.uniform4fv(rampPlane, this.rampPlane);
        uniform1i("uRampCount", rampCount);
        const platformBox = this.locations.get("uPlatformBox");
        if (platformBox) gl.uniform4fv(platformBox, this.platformBox);
        const platformSpan = this.locations.get("uPlatformSpan");
        if (platformSpan) gl.uniform4fv(platformSpan, this.platformSpan);
        uniform1i("uPlatformCount", platformCount);
        uniform1f("uUseSurfaces", rampCount + platformCount > 0 ? 1 : 0);

        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);

        return true;
    }
}
