import type { PlayerState } from "./types";

const clamp = (value: number, min: number, max: number): number =>
	Math.max(min, Math.min(max, value));

export class PlayerInput {
	private pressedKeys = new Set<string>();
	private jumpQueued = false;
	private analogForward = 0;
	private analogStrafe = 0;

	public setAnalogMovement(
		forward: number,
		strafe: number
	): void {
		this.analogForward = clamp(forward, -1, 1);
		this.analogStrafe = clamp(strafe, -1, 1);
	}

	public requestJump(player: PlayerState): void {
		if (player.grounded) {
			this.jumpQueued = true;
		}
	}

	public handleKeyDown(
		event: KeyboardEvent,
		player: PlayerState
	): void {
		if (
			event.code === "Space" ||
			event.code.startsWith("Arrow")
		) {
			event.preventDefault();
		}

		if (
			event.code === "Space" &&
			!this.pressedKeys.has("Space") &&
			player.grounded
		) {
			this.requestJump(player);
		}

		this.pressedKeys.add(event.code);
	}

	public handleKeyUp(event: KeyboardEvent): void {
		this.pressedKeys.delete(event.code);
	}

	public consumeJumpRequest(): boolean {
		const requested = this.jumpQueued;

		this.jumpQueued = false;

		return requested;
	}

	public applyMovementDirections(player: PlayerState): void {
		player.turnDirection = 0;
		player.moveDirection = 0;
		player.strafeDirection = 0;

		if (
			this.pressedKeys.has("ArrowRight") ||
			this.pressedKeys.has("KeyD")
		) {
			player.strafeDirection = 1;
		}

		if (
			this.pressedKeys.has("ArrowLeft") ||
			this.pressedKeys.has("KeyA")
		) {
			player.strafeDirection = -1;
		}

		if (
			this.pressedKeys.has("ArrowUp") ||
			this.pressedKeys.has("KeyW")
		) {
			player.moveDirection = 1;
		}

		if (
			this.pressedKeys.has("ArrowDown") ||
			this.pressedKeys.has("KeyS")
		) {
			player.moveDirection = -1;
		}

		if (this.analogStrafe !== 0) {
			player.strafeDirection = clamp(
				player.strafeDirection + this.analogStrafe,
				-1,
				1
			);
		}

		if (this.analogForward !== 0) {
			player.moveDirection = clamp(
				player.moveDirection + this.analogForward,
				-1,
				1
			);
		}
	}

	public handleMouseMove(
		event: MouseEvent,
		player: PlayerState
	): void {
		this.applyLook(
			player,
			event.movementX,
			event.movementY
		);
	}

	public applyLook(
		player: PlayerState,
		deltaX: number,
		deltaY: number
	): void {
		player.rotationAngle +=
			deltaX * player.mouseSensitivity;

		const fullTurn = Math.PI * 2;

		player.rotationAngle =
			((player.rotationAngle % fullTurn) + fullTurn) %
			fullTurn;

		player.pitch -=
			deltaY * player.pitchSensitivity;

		player.pitch = Math.max(
			-player.maxPitch,
			Math.min(player.maxPitch, player.pitch)
		);
	}
}