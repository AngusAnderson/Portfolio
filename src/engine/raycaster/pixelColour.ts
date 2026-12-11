import { TILESIZE } from "../../settings";

import {
    ATMOSPHERE,
    fogAmount,
} from "./atmosphere";

import type { Colour } from "./atmosphere";

const quantise = (value: number): number =>
    Math.max(
        0,
        Math.min(255, Math.round(value / 4) * 4)
    );

/**
 * Writes the shaded colour of a world sample straight into an ImageData
 * buffer. Mirrors shadeColour's maths and its 4-step palette quantisation so
 * the output matches the canvas fill it replaces, without building a string
 * or issuing a draw call per pixel.
 */
export function shadeRGB(
    colour: Colour,
    distance: number,
    light: number = 1
): number {
    const illumination =
        ATMOSPHERE.ambient *
        light *
        (
            0.65 +
            0.35 /
            (
                1 +
                Math.max(0, distance) /
                (TILESIZE * 8)
            )
        );

    const fog = fogAmount(distance);
    const clear = 1 - fog;

    return (
        (
            quantise(
                colour[0] * illumination * clear +
                ATMOSPHERE.fog[0] * fog
            ) << 16
        ) |
        (
            quantise(
                colour[1] * illumination * clear +
                ATMOSPHERE.fog[1] * fog
            ) << 8
        ) |
        quantise(
            colour[2] * illumination * clear +
            ATMOSPHERE.fog[2] * fog
        )
    );
}
