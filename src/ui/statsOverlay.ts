/**
 * Optional frame-time readout for profiling. Opt in with ?stats in the URL,
 * e.g. http://localhost:5173/?stats — nothing renders for normal visits.
 */
export function installStatsOverlay(): void {
    const params = new URLSearchParams(
        window.location.search
    );

    if (!params.has("stats")) {
        return;
    }

    const panel = document.createElement("div");

    panel.setAttribute("aria-hidden", "true");

    Object.assign(panel.style, {
        position: "fixed",
        top: "8px",
        left: "8px",
        zIndex: "2147483647",
        padding: "6px 10px",
        border: "1px solid rgba(255, 255, 255, 0.25)",
        background: "rgba(0, 0, 0, 0.7)",
        color: "#d6ffd6",
        font: "12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace",
        letterSpacing: "0.04em",
        whiteSpace: "nowrap",
        pointerEvents: "none",
    });

    document.body.append(panel);

    const sampleMs = 500;

    let last = performance.now();
    let windowStart = last;
    let frames = 0;
    let total = 0;
    let worst = 0;

    const tick = (now: number): void => {
        const delta = now - last;

        last = now;

        if (delta > 0 && delta < 1000) {
            frames += 1;
            total += delta;
            worst = Math.max(worst, delta);
        }

        const elapsed = now - windowStart;

        if (elapsed >= sampleMs) {
            const seconds = elapsed / 1000;
            const fps = frames / seconds;
            const average = frames > 0 ? total / frames : 0;

            panel.textContent =
                `${fps.toFixed(0)} FPS · ` +
                `${average.toFixed(1)} ms avg · ` +
                `${worst.toFixed(1)} ms worst`;

            frames = 0;
            total = 0;
            worst = 0;
            windowStart = now;
        }

        requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
}
