import "./style.css";

import { Game } from "./app/Game";
import { installStatsOverlay } from "./ui/statsOverlay";

installStatsOverlay();

const game = new Game();

game.start();
