/**
 * GLSL sources for the GPU world renderer.
 *
 * The fragment shader reproduces the CPU renderer's output for the ground
 * plane, the wall columns and the ramp / suspended-platform surfaces. It is
 * driven by the same camera state the canvas path uses, keeps the same
 * column quantisation so the retro pixel widths survive, and mirrors the
 * shading, fog and palette quantisation maths so the two paths agree.
 */

export const WORLD_VERTEX_SHADER = `#version 300 es
void main() {
    vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const WORLD_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

out vec4 outColour;

uniform vec2 uResolution;
uniform vec3 uCamera;        // x, y, camera height
uniform float uAngle;
uniform float uHorizon;
uniform float uProjection;
uniform float uTileSize;
uniform float uRes;          // pixels per raycast column
uniform float uNumRays;
uniform float uTanHalfFov;
uniform float uAmbient;
uniform vec3 uFogColour;
uniform float uFogStart;
uniform float uFogEnd;

uniform sampler2D uMap;
uniform ivec2 uMapSize;
uniform int uMaxSteps;

uniform sampler2D uStone;
uniform sampler2D uRock;
uniform ivec2 uStoneSize;
uniform float uStoneReady;
uniform vec4 uCastleRect;                 // minX, minY, maxX, maxY in tiles
uniform vec4 uEstateRects[16];
uniform int uEstateCount;

uniform float uUseSurfaces;
uniform vec4 uRampBox[24];                // minX, minY, maxX, maxY
uniform vec4 uRampPlane[24];              // corner height, slope X, slope Y, unused
uniform int uRampCount;
uniform vec4 uPlatformBox[24];            // x, y, width, depth
uniform vec4 uPlatformSpan[24];           // bottom height, top height, roof flag, unused
uniform int uPlatformCount;

const float EPSILON = 0.000001;
const float BIG = 1.0e30;

struct Surf {
    float dist;
    float x;
    float y;
    float isTop;
    float roof;
    float found;
};

float hashNoise(int xi, int yi, int seed) {
    uint v = (uint(xi) * 374761393u) ^ (uint(yi) * 668265263u) ^ (uint(seed) * 1442695041u);
    v = (v ^ (v >> 13u)) * 1274126177u;
    return float(v ^ (v >> 16u)) / 4294967295.0;
}

float noise(float x, float y, int seed) {
    return hashNoise(int(x), int(y), seed);
}

float fogAmount(float distance) {
    float t = clamp((distance - uFogStart) / (uFogEnd - uFogStart), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

float quantise(float value) {
    return clamp(floor(value * 0.25 + 0.5) * 4.0, 0.0, 255.0);
}

vec3 varyColour(vec3 colour, float amount) {
    return clamp(colour + vec3(amount), vec3(0.0), vec3(255.0));
}

vec3 mixColour(vec3 a, vec3 b, float amount) {
    return a + (b - a) * clamp(amount, 0.0, 1.0);
}

vec3 shade(vec3 colour, float distance, float light) {
    float illumination = uAmbient * light *
        (0.65 + 0.35 / (1.0 + max(0.0, distance) / (uTileSize * 8.0)));
    float fog = fogAmount(distance);
    float clear = 1.0 - fog;
    return vec3(
        quantise(colour.r * illumination * clear + uFogColour.r * fog),
        quantise(colour.g * illumination * clear + uFogColour.g * fog),
        quantise(colour.b * illumination * clear + uFogColour.b * fog)
    );
}

float approachCentre(float y) {
    if (y <= 22.0) return 15.5;
    float t = clamp((y - 22.0) / 17.0, 0.0, 1.0);
    return 15.5 + 6.0 * t * t * (3.0 - 2.0 * t);
}

vec3 pavingColour(float x, float y, float interior) {
    float width = interior > 0.5 ? 0.6 : 0.85;
    float depth = interior > 0.5 ? 0.45 : 0.62;
    float row = floor(y / depth);
    float shiftedX = x + mod(row, 2.0) * width * 0.5;
    float column = floor(shiftedX / width);
    float lx = fract(shiftedX / width);
    float ly = fract(y / depth);
    float seed = hashNoise(int(column), int(row), 7);
    float fine = noise(floor(x * 48.0), floor(y * 48.0), 11);
    float broad = noise(floor(x * 2.0), floor(y * 2.0), 17);
    float edge = min(min(lx, 1.0 - lx), min(ly, 1.0 - ly));
    if (edge < 0.008 + hashNoise(int(column), int(row), 29) * 0.007) {
        return interior > 0.5 ? vec3(37.0, 39.0, 36.0) : vec3(35.0, 40.0, 32.0);
    }
    vec3 base;
    if (interior > 0.5) {
        base = seed < 0.35
            ? vec3(85.0, 88.0, 81.0)
            : seed < 0.72 ? vec3(105.0, 105.0, 93.0) : vec3(118.0, 115.0, 100.0);
    } else {
        base = seed < 0.25
            ? vec3(77.0, 86.0, 80.0)
            : seed < 0.55
                ? vec3(104.0, 102.0, 86.0)
                : seed < 0.8 ? vec3(91.0, 95.0, 89.0) : vec3(117.0, 112.0, 96.0);
    }
    base = varyColour(base, (fine - 0.5) * 7.0 + (broad - 0.5) * 10.0);
    base = mixColour(base * 0.75, base, clamp(edge / 0.055, 0.0, 1.0));
    float crack = 0.2 + hashNoise(int(column), int(row), 43) * 0.6 +
        (ly - 0.5) * (hashNoise(int(column), int(row), 47) - 0.5) * 0.55;
    if (hashNoise(int(column), int(row), 41) > 0.8 && ly > 0.12 && ly < 0.9 &&
        abs(lx - crack) < 0.006) {
        base = mixColour(base, vec3(37.0, 42.0, 33.0), 0.65);
    }
    if (interior < 0.5 && edge < 0.07 && seed > 0.53 && fine > 0.4) {
        base = mixColour(base, vec3(48.0, 65.0, 35.0), (1.0 - edge / 0.07) * 0.55);
    }
    return base;
}

vec3 galleryColour(float tileX, float tileY) {
    float x = tileX - 11.0;
    float y = tileY - 4.0;
    float edge = min(min(x, 9.0 - x), min(y, 5.0 - y));
    float grain = noise(floor(tileX * 64.0), floor(tileY * 64.0), 61);
    float wear = noise(floor(tileX * 5.0), floor(tileY * 5.0), 67);
    if (edge < 0.16) return varyColour(vec3(48.0, 53.0, 51.0), (grain - 0.5) * 7.0);
    if (edge < 0.19 || (edge > 0.39 && edge < 0.42)) {
        return varyColour(vec3(145.0, 123.0, 73.0), (grain - 0.5) * 12.0);
    }
    if (edge < 0.42) {
        float section = floor((abs(x - 4.5) + abs(y - 2.5)) * 3.0);
        return varyColour(
            mod(section, 2.0) == 0.0 ? vec3(71.0, 79.0, 72.0) : vec3(91.0, 95.0, 82.0),
            (grain - 0.5) * 6.0
        );
    }
    float cx = x - 4.5;
    float cy = y - 2.5;
    float radius = length(vec2(cx, cy));
    if (radius < 0.8) {
        if (radius > 0.72 || (radius > 0.59 && radius < 0.63)) {
            return varyColour(vec3(153.0, 131.0, 80.0), (grain - 0.5) * 10.0);
        }
        if (radius > 0.63) return varyColour(vec3(48.0, 59.0, 56.0), (grain - 0.5) * 5.0);
        float diamond = abs(cx) + abs(cy);
        if (abs(cx) < 0.065 || abs(cy) < 0.065 || (diamond > 0.35 && diamond < 0.4)) {
            return varyColour(vec3(143.0, 122.0, 76.0), (grain - 0.5) * 9.0);
        }
        return varyColour(vec3(111.0, 119.0, 103.0), (grain - 0.5) * 7.0);
    }
    float rx = (cx + cy) / 1.41421356237;
    float ry = (cy - cx) / 1.41421356237;
    float column = floor(rx / 0.72);
    float row = floor(ry / 0.72);
    float lx = fract(rx / 0.72);
    float ly = fract(ry / 0.72);
    if (min(min(lx, 1.0 - lx), min(ly, 1.0 - ly)) < 0.009) return vec3(62.0, 66.0, 58.0);
    float light = mod(column + row, 2.0) == 0.0 ? 1.0 : 0.0;
    vec3 base = varyColour(
        light > 0.5 ? vec3(176.0, 171.0, 147.0) : vec3(59.0, 72.0, 68.0),
        (hashNoise(int(column), int(row), 71) - 0.5) * 15.0 + (grain - 0.5) * 5.0
    );
    float vein = sin(rx * 14.0 + ry * 6.0 + sin(ry * 11.0) * 0.65);
    if (abs(vein) > 0.975) {
        base = mixColour(base, light > 0.5 ? vec3(108.0, 116.0, 101.0) : vec3(102.0, 115.0, 105.0), 0.22);
    }
    if (wear > 0.76) base = mixColour(base, vec3(104.0, 104.0, 85.0), 0.1);
    return base;
}

vec3 countrysideColour(float x, float y) {
    float patchNoise = noise(floor(x * 3.0), floor(y * 3.0), 79);
    float detail = noise(floor(x * 32.0), floor(y * 32.0), 83);
    float fine = noise(floor(x * 64.0), floor(y * 64.0), 89);
    float distance = abs(x - approachCentre(y));
    float width = 1.05 + sin(y * 6.7) * 0.08 + sin(y * 13.1) * 0.035;
    float amount = y >= 20.0 ? clamp((width - distance) / 0.28, 0.0, 1.0) : 0.0;
    vec3 grass = patchNoise < 0.25
        ? vec3(40.0, 47.0, 29.0)
        : patchNoise < 0.65 ? vec3(38.0, 54.0, 33.0) : vec3(49.0, 59.0, 35.0);
    grass = varyColour(grass, (detail - 0.5) * 12.0 + (fine - 0.5) * 4.0);
    vec3 base = mixColour(
        grass,
        vec3(68.0 + detail * 12.0, 59.0 + detail * 10.0, 43.0 + detail * 8.0),
        amount
    );
    if (amount > 0.75 && fine > 0.975) base = mixColour(base, vec3(111.0, 113.0, 98.0), 0.55);
    if (amount < 0.2 && patchNoise < 0.12) base = mixColour(base, vec3(61.0, 54.0, 37.0), 0.35);
    return base;
}

vec3 sampleGroundColour(float worldX, float worldY, float isTop) {
    if (isTop < 0.5) return vec3(67.0, 69.0, 61.0);
    float x = worldX / uTileSize;
    float y = worldY / uTileSize;
    if (x >= 11.0 && x < 20.0 && y >= 4.0 && y < 9.0) return galleryColour(x, y);
    if ((x >= 7.0 && x < 9.0 && y >= 6.0 && y < 9.0) ||
        (x >= 22.0 && x < 24.0 && y >= 6.0 && y < 9.0)) {
        return pavingColour(x, y, 1.0);
    }
    if (x >= 14.0 && x < 17.0 && y >= 9.0 && y < 16.0) return pavingColour(x, y, 1.0);
    if (x >= 5.0 && x < 26.0 && y >= 2.0 && y < 21.0) return pavingColour(x, y, 0.0);
    return countrysideColour(x, y);
}

vec3 sampleRoofColour(float x, float y, float isTop) {
    float tx = x / uTileSize;
    float ty = y / uTileSize;
    if (isTop > 0.5) {
        float row = floor(ty * 4.0);
        float u = tx * 4.0 + mod(row, 2.0) * 0.5;
        bool joint = u - floor(u) < 0.035 || ty * 4.0 - row < 0.035;
        float variation = sin(floor(u) * 7.1 + row * 3.7) * 5.0;
        return joint
            ? vec3(34.0, 40.0, 40.0)
            : vec3(64.0 + variation, 71.0 + variation, 72.0 + variation);
    }
    float u = tx * 5.0;
    bool seam = min(u - floor(u), 1.0 - (u - floor(u))) < 0.025;
    if (seam) return vec3(42.0, 33.0, 24.0);
    float grain = sin(tx * 108.0 + sin(ty * 8.0) * 1.4) * 4.0;
    return vec3(91.0 + grain, 70.0 + grain, 46.0 + grain);
}

void considerRampHit(
    inout Surf best,
    float distance,
    float isTop,
    vec3 dir,
    vec4 boxRange,
    vec4 plane
) {
    if (!(distance > EPSILON)) return;
    float x = uCamera.x + dir.x * distance;
    float y = uCamera.y + dir.y * distance;
    if (x < boxRange.x - EPSILON || x > boxRange.z + EPSILON ||
        y < boxRange.y - EPSILON || y > boxRange.w + EPSILON) {
        return;
    }
    if (isTop < 0.5) {
        float z = uCamera.z + dir.z * distance;
        float surfaceHeight = plane.x + plane.y * (x - boxRange.x) + plane.z * (y - boxRange.y);
        if (z < -EPSILON || z > surfaceHeight + EPSILON) return;
    }
    if (best.found < 0.5 || distance < best.dist) {
        best.found = 1.0;
        best.dist = distance;
        best.x = x;
        best.y = y;
        best.isTop = isTop;
        best.roof = 0.0;
    }
}

void intersectRamp(inout Surf best, int index, vec3 dir) {
    vec4 boxRange = uRampBox[index];
    vec4 plane = uRampPlane[index];
    if (boxRange.z - boxRange.x <= 0.0 || boxRange.w - boxRange.y <= 0.0) return;

    float denominator = dir.z - plane.y * dir.x - plane.z * dir.y;
    if (abs(denominator) > EPSILON) {
        float heightAtCamera = plane.x +
            plane.y * (uCamera.x - boxRange.x) +
            plane.z * (uCamera.y - boxRange.y);
        considerRampHit(best, (heightAtCamera - uCamera.z) / denominator, 1.0, dir, boxRange, plane);
    }
    if (abs(dir.x) > EPSILON) {
        considerRampHit(best, (boxRange.x - uCamera.x) / dir.x, 0.0, dir, boxRange, plane);
        considerRampHit(best, (boxRange.z - uCamera.x) / dir.x, 0.0, dir, boxRange, plane);
    }
    if (abs(dir.y) > EPSILON) {
        considerRampHit(best, (boxRange.y - uCamera.y) / dir.y, 0.0, dir, boxRange, plane);
        considerRampHit(best, (boxRange.w - uCamera.y) / dir.y, 0.0, dir, boxRange, plane);
    }
}

void intersectPlatform(inout Surf best, int index, vec3 dir) {
    vec4 boxRange = uPlatformBox[index];
    vec4 span = uPlatformSpan[index];
    float width = boxRange.z;
    float depth = boxRange.w;
    if (width <= 0.0 || depth <= 0.0 || span.y <= span.x) return;

    float entry = -BIG;
    float exitD = BIG;

    if (abs(dir.x) < EPSILON) {
        if (uCamera.x < boxRange.x || uCamera.x > boxRange.x + width) return;
    } else {
        float first = (boxRange.x - uCamera.x) / dir.x;
        float second = (boxRange.x + width - uCamera.x) / dir.x;
        entry = max(entry, min(first, second));
        exitD = min(exitD, max(first, second));
        if (entry > exitD) return;
    }

    if (abs(dir.y) < EPSILON) {
        if (uCamera.y < boxRange.y || uCamera.y > boxRange.y + depth) return;
    } else {
        float first = (boxRange.y - uCamera.y) / dir.y;
        float second = (boxRange.y + depth - uCamera.y) / dir.y;
        entry = max(entry, min(first, second));
        exitD = min(exitD, max(first, second));
        if (entry > exitD) return;
    }

    if (abs(dir.z) < EPSILON) {
        if (uCamera.z < span.x || uCamera.z > span.y) return;
    } else {
        float first = (span.x - uCamera.z) / dir.z;
        float second = (span.y - uCamera.z) / dir.z;
        entry = max(entry, min(first, second));
        exitD = min(exitD, max(first, second));
        if (entry > exitD) return;
    }

    if (exitD <= EPSILON) return;

    float distance = entry > EPSILON ? entry : exitD;
    if (!(distance < BIG)) return;

    float hitZ = uCamera.z + dir.z * distance;
    if (best.found < 0.5 || distance < best.dist) {
        best.found = 1.0;
        best.dist = distance;
        best.x = uCamera.x + dir.x * distance;
        best.y = uCamera.y + dir.y * distance;
        best.isTop = abs(hitZ - span.y) < 0.001 ? 1.0 : 0.0;
        best.roof = span.z;
    }
}

bool isMasonry(float tileX, float tileY) {
    if (tileX >= uCastleRect.x - 0.04 && tileX <= uCastleRect.z + 0.04 &&
        tileY >= uCastleRect.y - 0.04 && tileY <= uCastleRect.w + 0.04) {
        return true;
    }
    for (int i = 0; i < 16; i++) {
        if (i >= uEstateCount) break;
        vec4 wall = uEstateRects[i];
        if (tileX >= wall.x - 0.04 && tileX <= wall.x + wall.z + 0.04 &&
            tileY >= wall.y - 0.04 && tileY <= wall.y + wall.w + 0.04) {
            return true;
        }
    }
    return false;
}

vec3 sampleWallTexture(float texU, float texV, bool masonry, vec3 fallbackColour) {
    if (masonry) {
        if (uStoneReady < 0.5) return fallbackColour;
        int x = clamp(int(floor(texU * float(uStoneSize.x))), 0, uStoneSize.x - 1);
        int y = clamp(int(floor(texV * float(uStoneSize.y))), 0, uStoneSize.y - 1);
        return texelFetch(uStone, ivec2(x, y), 0).rgb * 255.0;
    }
    int x = clamp(int(floor(texU * 64.0)), 0, 63);
    int y = clamp(int(floor(texV * 64.0)), 0, 63);
    return texelFetch(uRock, ivec2(x, y), 0).rgb * 255.0;
}

void main() {
    float screenX = gl_FragCoord.x;
    float screenY = uResolution.y - gl_FragCoord.y;
    int column = int(floor(screenX / uRes));
    float cameraX = 2.0 * ((float(column) + 0.5) / uNumRays) - 1.0;
    float rayOffset = atan(cameraX * uTanHalfFov);
    float rayAngle = uAngle + rayOffset;
    float correction = cos(rayOffset);
    float forwardX = cos(uAngle);
    float forwardY = sin(uAngle);
    vec2 dirXY = vec2(
        forwardX - forwardY * cameraX * uTanHalfFov,
        forwardY + forwardX * cameraX * uTanHalfFov
    );
    float dz = (uHorizon - screenY) / uProjection;

    // ---- Walls -----------------------------------------------------------
    float wallDist = BIG;
    vec3 wallColour = vec3(0.0);
    float wallCovered = 0.0;

    {
        float rayDirX = cos(rayAngle);
        float rayDirY = sin(rayAngle);
        if (abs(rayDirX) < 0.00000001) rayDirX = 0.0;
        if (abs(rayDirY) < 0.00000001) rayDirY = 0.0;

        int mapColumn = int(floor(uCamera.x / uTileSize));
        int mapRow = int(floor(uCamera.y / uTileSize));
        int stepX = rayDirX < 0.0 ? -1 : 1;
        int stepY = rayDirY < 0.0 ? -1 : 1;
        float deltaX = rayDirX == 0.0 ? BIG : uTileSize / abs(rayDirX);
        float deltaY = rayDirY == 0.0 ? BIG : uTileSize / abs(rayDirY);
        float boundaryX = rayDirX < 0.0
            ? float(mapColumn) * uTileSize
            : float(mapColumn + 1) * uTileSize;
        float boundaryY = rayDirY < 0.0
            ? float(mapRow) * uTileSize
            : float(mapRow + 1) * uTileSize;
        float sideX = rayDirX == 0.0 ? BIG : (boundaryX - uCamera.x) / rayDirX;
        float sideY = rayDirY == 0.0 ? BIG : (boundaryY - uCamera.y) / rayDirY;
        float entry = 0.0;
        bool verticalSide = false;

        for (int step = 0; step < 64; step++) {
            if (step >= uMaxSteps) break;
            if (mapRow < 0 || mapRow >= uMapSize.y ||
                mapColumn < 0 || mapColumn >= uMapSize.x) break;

            float exitDistance = min(sideX, sideY);
            float tileValue = texelFetch(uMap, ivec2(mapColumn, mapRow), 0).r;

            if (tileValue > 0.0 && entry > 0.0) {
                float distance = max(entry * correction, 0.001);
                float height = tileValue * uTileSize;
                float z = uCamera.z + dz * distance;
                float hitX = uCamera.x + dirXY.x * distance;
                float hitY = uCamera.y + dirXY.y * distance;
                float wallCoordinate = verticalSide
                    ? uCamera.y + rayDirY * entry
                    : uCamera.x + rayDirX * entry;
                float positionInTile = mod(mod(wallCoordinate, uTileSize) + uTileSize, uTileSize);
                float texU = positionInTile / uTileSize;
                if ((verticalSide && rayDirX > 0.0) || (!verticalSide && rayDirY < 0.0)) {
                    texU = 1.0 - texU;
                }
                bool masonry = isMasonry(hitX / uTileSize, hitY / uTileSize);
                float sideShade = verticalSide ? 1.0 : 0.79;
                float brightness = uAmbient *
                    (0.65 + 0.35 / (1.0 + distance / (uTileSize * 8.0)));
                float fog = fogAmount(distance);
                vec3 fallback = shade(
                    masonry ? vec3(88.0, 93.0, 82.0) : vec3(66.0, 82.0, 57.0),
                    distance,
                    0.9
                );

                if (z >= 0.0 && z <= height) {
                    float base = floor(z / uTileSize) * uTileSize;
                    float span = min(uTileSize, height - base);
                    float topZ = min(base + uTileSize, height);
                    float texV = span > EPSILON ? (topZ - z) / span : 0.0;
                    float damp = base < uTileSize ? 0.76 : 1.0;
                    vec3 texel = sampleWallTexture(texU, clamp(texV, 0.0, 1.0), masonry, fallback);
                    float dark = clamp(1.0 - brightness * sideShade * damp, 0.0, 1.0);
                    vec3 colour = mix(texel, vec3(0.0), dark);
                    if (fog > 0.0) colour = mix(colour, uFogColour, fog);
                    wallColour = colour;
                    wallDist = distance;
                    wallCovered = 1.0;
                    break;
                }

                if (uCamera.z > height) {
                    float topDistance = (height - uCamera.z) / dz;
                    float entryDistance = max(entry * correction, 0.001);
                    float exitCorrected = max(exitDistance * correction, 0.001);
                    if (topDistance >= entryDistance && topDistance <= exitCorrected) {
                        wallColour = shade(
                            masonry ? vec3(88.0, 93.0, 82.0) : vec3(66.0, 82.0, 57.0),
                            distance,
                            0.9
                        );
                        wallDist = distance;
                        wallCovered = 1.0;
                        break;
                    }
                }
            }

            if (sideX < sideY) {
                entry = sideX;
                sideX += deltaX;
                mapColumn += stepX;
                verticalSide = true;
            } else {
                entry = sideY;
                sideY += deltaY;
                mapRow += stepY;
                verticalSide = false;
            }
        }
    }

    // ---- Surfaces --------------------------------------------------------
    float surfaceCovered = 0.0;
    vec3 surfaceColour = vec3(0.0);
    float surfaceDist = BIG;

    if (uUseSurfaces > 0.5 && uRampCount + uPlatformCount > 0) {
        vec3 dir = vec3(dirXY.x, dirXY.y, dz);
        Surf best;
        best.dist = 0.0;
        best.x = 0.0;
        best.y = 0.0;
        best.isTop = 0.0;
        best.roof = 0.0;
        best.found = 0.0;
        for (int i = 0; i < 24; i++) {
            if (i >= uPlatformCount) break;
            intersectPlatform(best, i, dir);
        }
        for (int i = 0; i < 24; i++) {
            if (i >= uRampCount) break;
            intersectRamp(best, i, dir);
        }
        if (best.found > 0.5 && (!(wallCovered > 0.5) || best.dist < wallDist)) {
            float roof = best.roof;
            vec3 colour = roof > 0.5
                ? sampleRoofColour(best.x, best.y, best.isTop)
                : sampleGroundColour(best.x, best.y, best.isTop);
            float light = best.isTop > 0.5 ? 1.0 : (roof > 0.5 ? 0.95 : 0.75);
            surfaceColour = shade(colour, best.dist, light);
            surfaceDist = best.dist;
            surfaceCovered = 1.0;
        }
    }

    // ---- Composite -------------------------------------------------------
    vec3 colour;
    float alpha = 1.0;

    if (surfaceCovered > 0.5) {
        colour = surfaceColour;
    } else if (wallCovered > 0.5) {
        colour = wallColour;
    } else {
        float firstY = max(0.0, floor(uHorizon) + 1.0);
        if (screenY < firstY) {
            alpha = 0.0;
            colour = vec3(0.0);
        } else {
            float block = firstY + 2.0 * floor((screenY - firstY) * 0.5);
            float sampleY = block + 1.0;
            float depth = uCamera.z * uProjection / (sampleY - uHorizon);
            float worldX = uCamera.x + dirXY.x * depth;
            float worldY = uCamera.y + dirXY.y * depth;
            colour = shade(sampleGroundColour(worldX, worldY, 1.0), depth, 1.0);
        }
    }

    outColour = vec4(colour / 255.0, alpha);
}
`;
