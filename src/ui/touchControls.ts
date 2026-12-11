import type { Player } from "../engine/player";

import "./touch.css";

export type TouchMode = "portfolio" | "survival";

export type TouchControlsOptions = {
    player: Player;
    onInteract: () => void;
    onPause: () => void;
    onFire: (held: boolean) => void;
    onReload: () => void;
    onSwitchWeapon: () => void;
};

export type TouchControls = {
    readonly enabled: boolean;
    setMode: (mode: TouchMode) => void;
};

const STICK_RADIUS = 54;
const LOOK_SCALE = 1.6;

export const prefersTouchControls = (): boolean => {
    if (typeof window === "undefined") {
        return false;
    }

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const touchPoints =
        navigator.maxTouchPoints > 0 ||
        "ontouchstart" in window;

    return coarse && touchPoints;
};

const button = (
    label: string,
    action: string,
    extraClass = ""
): HTMLButtonElement => {
    const element = document.createElement("button");

    element.type = "button";
    element.className =
        `touch-button ${extraClass}`.trim();
    element.dataset.action = action;
    element.textContent = label;
    element.setAttribute("aria-label", label);

    return element;
};

const createElement = (
    tag: string,
    className: string
): HTMLElement => {
    const element = document.createElement(tag);

    element.className = className;

    return element;
};

export const createTouchControls = (
    options: TouchControlsOptions
): TouchControls => {
    if (!prefersTouchControls()) {
        return {
            enabled: false,
            setMode: () => undefined,
        };
    }

    const root = createElement("div", "touch-ui");

    const look = createElement("div", "touch-look");

    const stick = createElement("div", "touch-stick");
    const knob = createElement("div", "touch-stick__knob");
    stick.append(knob);

    const actions = createElement("div", "touch-actions");

    const fireButton = button("FIRE", "fire", "touch-button--fire");
    const reloadButton = button("RELOAD", "reload");
    const switchButton = button("SWAP", "swap");

    const survivalRow = createElement(
        "div",
        "touch-actions__row touch-actions__row--survival"
    );
    survivalRow.append(reloadButton, switchButton);

    const utilityRow = createElement(
        "div",
        "touch-actions__row"
    );
    const interactButton = button("USE", "interact");
    const jumpButton = button("JUMP", "jump");
    utilityRow.append(interactButton, jumpButton);

    actions.append(survivalRow, utilityRow, fireButton);

    const pauseButton = button("II", "pause", "touch-button--pause");
    pauseButton.setAttribute("aria-label", "Pause");

    root.append(look, stick, actions, pauseButton);
    document.body.append(root);

    document.body.dataset.touch = "true";

    let mode: TouchMode = "portfolio";
    let stickPointer: number | null = null;
    let lookPointer: number | null = null;
    let lookX = 0;
    let lookY = 0;
    let fireHeld = false;

    const setMode = (next: TouchMode): void => {
        if (mode === next) {
            return;
        }

        mode = next;
        root.dataset.mode = mode;

        if (mode !== "survival") {
            fireHeld = false;
            options.onFire(false);
        }
    };

    root.dataset.mode = mode;

    const resetStick = (): void => {
        stickPointer = null;
        knob.style.transform = "translate(-50%, -50%)";
        options.player.setMoveInput(0, 0);
    };

    const releaseFire = (): void => {
        if (!fireHeld) {
            return;
        }

        fireHeld = false;
        options.onFire(false);
    };

    stick.addEventListener("pointerdown", event => {
        if (stickPointer !== null) {
            return;
        }

        event.preventDefault();

        stickPointer = event.pointerId;
        stick.setPointerCapture(event.pointerId);
    });

    stick.addEventListener("pointermove", event => {
        if (event.pointerId !== stickPointer) {
            return;
        }

        const bounds = stick.getBoundingClientRect();
        const centreX = bounds.left + bounds.width / 2;
        const centreY = bounds.top + bounds.height / 2;

        let dx = event.clientX - centreX;
        let dy = event.clientY - centreY;

        const distance = Math.hypot(dx, dy);

        if (distance > STICK_RADIUS) {
            dx = dx / distance * STICK_RADIUS;
            dy = dy / distance * STICK_RADIUS;
        }

        knob.style.transform =
            `translate(calc(-50% + ${dx}px), ` +
            `calc(-50% + ${dy}px))`;

        options.player.setMoveInput(
            -dy / STICK_RADIUS,
            dx / STICK_RADIUS
        );
    });

    const endStick = (event: PointerEvent): void => {
        if (event.pointerId !== stickPointer) {
            return;
        }

        resetStick();
    };

    stick.addEventListener("pointerup", endStick);
    stick.addEventListener("pointercancel", endStick);

    look.addEventListener("pointerdown", event => {
        if (lookPointer !== null) {
            return;
        }

        event.preventDefault();

        lookPointer = event.pointerId;
        lookX = event.clientX;
        lookY = event.clientY;
        look.setPointerCapture(event.pointerId);
    });

    look.addEventListener("pointermove", event => {
        if (event.pointerId !== lookPointer) {
            return;
        }

        const dx = event.clientX - lookX;
        const dy = event.clientY - lookY;

        lookX = event.clientX;
        lookY = event.clientY;

        options.player.look(dx * LOOK_SCALE, dy * LOOK_SCALE);
    });

    const endLook = (event: PointerEvent): void => {
        if (event.pointerId === lookPointer) {
            lookPointer = null;
        }
    };

    look.addEventListener("pointerup", endLook);
    look.addEventListener("pointercancel", endLook);

    pauseButton.addEventListener("click", () => {
        resetStick();
        releaseFire();
        options.onPause();
    });

    interactButton.addEventListener("click", () => {
        options.onInteract();
    });

    jumpButton.addEventListener("click", () => {
        options.player.jump();
    });

    reloadButton.addEventListener("click", () => {
        options.onReload();
    });

    switchButton.addEventListener("click", () => {
        options.onSwitchWeapon();
    });

    fireButton.addEventListener("pointerdown", event => {
        event.preventDefault();

        fireButton.setPointerCapture(event.pointerId);

        fireHeld = true;
        options.onFire(true);
    });

    fireButton.addEventListener("pointerup", () => {
        releaseFire();
    });

    fireButton.addEventListener("pointercancel", () => {
        releaseFire();
    });

    window.addEventListener("blur", () => {
        resetStick();
        releaseFire();
    });

    return {
        enabled: true,
        setMode,
    };
};
