
import * as THREE from "three";

import {
    createPacman,
    createGhost
} from "./renderer.js";

import * as Game from "../game/gameLogic.js";

import {
    createGameAIAdapter
} from "../ai/gameAIAdapter.mjs";

import {
    pauseGame as showPauseScreen,
    showGameOver,
    showVictory
} from "../ui/screens.js";

// ==========================================
// GAME VARIABLES
// ==========================================

const aiAdapter = createGameAIAdapter();

let active = false;
let paused = false;
let lastTime = 0;
let lastJunction = null;
let lastPrediction = null;
let predictionPending = false;
let session = 0;
let previousLives = 3;
let respawning = false;
let respawnTimer = null;

let scene;
let camera;
let renderer;
let pacman;

const ghostMeshes = new Map();
const dotMeshes = new Map();

const CELL_SIZE = 1;

// ==========================================
// GAMEPLAY CONTAINER
// ==========================================

const gameView = document.createElement("div");

gameView.id = "three-game-view";
gameView.style.display = "none";

gameView.innerHTML = `
    <div class="play-hud">

        <div class="play-stat">
            <span>SCORE</span>
            <strong id="play-score">0</strong>
        </div>

        <div class="play-stat">
            <span>LIVES</span>
            <strong id="play-lives">♥ ♥ ♥</strong>
        </div>

        <div class="play-stat">
            <span>DIFFICULTY</span>
            <strong id="play-difficulty">MEDIUM</strong>
        </div>

        <button id="play-pause">
            Ⅱ PAUSE
        </button>

    </div>

    <div id="play-renderer"></div>

    <div class="play-ai-panel">

        <div class="play-ai-title">
            INTEL OPENVINO · AI PREDICTION
        </div>

        <div class="play-ai-stats">

            <div>
                <span>STATUS</span>
                <strong id="play-ai-status">
                    Waiting
                </strong>
            </div>

            <div>
                <span>DEVICE</span>
                <strong id="play-device">--</strong>
            </div>

            <div>
                <span>LATENCY</span>
                <strong id="play-latency">--</strong>
            </div>

            <div>
                <span>PREDICTION</span>
                <strong id="play-prediction">--</strong>
            </div>

        </div>

    </div>

    <div class="play-controls">
        ARROW KEYS / WASD TO MOVE · ESC TO PAUSE
    </div>
`;

document.body.appendChild(gameView);

const lifeLostOverlay = document.createElement("div");

lifeLostOverlay.id = "life-lost-overlay";
lifeLostOverlay.style.display = "none";

gameView.appendChild(lifeLostOverlay);

function showLifeLost(lives) {

    respawning = true;

    Game.pauseGame();

    pacman.visible = false;

    lifeLostOverlay.innerHTML = `
        <div class="life-lost-content">

            <h1>LIFE LOST!</h1>

            <div class="remaining-hearts">
                ${"♥ ".repeat(lives)}
                ${"♡ ".repeat(3 - lives)}
            </div>

            <p>${lives} LIVES REMAINING</p>

            <h2>GET READY!</h2>

        </div>
    `;

    lifeLostOverlay.style.display = "flex";

    renderer.render(scene, camera);

    const currentSession = session;

    respawnTimer = setTimeout(() => {

        if (!active || currentSession !== session) {
            return;
        }

        const state = Game.getGameState();

        pacman.position.copy(
            worldPosition(
                state.player.row,
                state.player.col,
                0.42
            )
        );

        state.ghosts.forEach(ghost => {

            const mesh = ghostMeshes.get(ghost.id);

            if (mesh) {
                mesh.position.copy(
                    worldPosition(
                        ghost.row,
                        ghost.col,
                        0.36
                    )
                );
            }

        });

        pacman.visible = true;

        lifeLostOverlay.style.display = "none";

        respawning = false;

        lastTime = performance.now();

        Game.resumeGame();

    }, 1000);
}


const renderContainer =
    document.getElementById("play-renderer");

// ==========================================
// COORDINATE CONVERSION
// ==========================================

function worldPosition(row, col, y = 0) {

    return new THREE.Vector3(
        (col - 9) * CELL_SIZE,
        y,
        (row - 9) * CELL_SIZE
    );
}

// ==========================================
// INITIALIZE THREE.JS
// ==========================================

function initializeScene() {

    scene = new THREE.Scene();

    scene.background =
        new THREE.Color(0x050311);

    camera = new THREE.PerspectiveCamera(
        45,
        1,
        0.1,
        150
    );

    camera.position.set(0, 23, 13);
camera.lookAt(0, 0, 0);
camera.zoom = 1.25;
camera.updateProjectionMatrix();

    renderer = new THREE.WebGLRenderer({
        antialias: true
    });

    renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, 2)
    );

    renderer.toneMapping =
        THREE.ACESFilmicToneMapping;

    renderer.toneMappingExposure = 1.4;

    renderContainer.appendChild(
        renderer.domElement
    );

    scene.add(
        new THREE.AmbientLight(0xffffff, 2)
    );

    const mainLight =
        new THREE.DirectionalLight(0xffffff, 3);

    mainLight.position.set(-5, 15, 8);

    scene.add(mainLight);

    const purpleLight =
        new THREE.PointLight(0xa855f7, 100, 40);

    purpleLight.position.set(-10, 5, 0);

    scene.add(purpleLight);

    const blueLight =
        new THREE.PointLight(0x0066ff, 100, 40);

    blueLight.position.set(10, 5, 0);

    scene.add(blueLight);

    resize();
}

// ==========================================
// BUILD REAL GAME MAZE
// ==========================================

function buildMaze(state) {

    const floor = new THREE.Mesh(

        new THREE.PlaneGeometry(19.5, 19.5),

        new THREE.MeshStandardMaterial({
            color: 0x080b20,
            roughness: 0.7,
            metalness: 0.3
        })

    );

    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.06;

    scene.add(floor);

    const wallGeometry =
        new THREE.BoxGeometry(0.96, 0.65, 0.96);

    const wallMaterial =
        new THREE.MeshStandardMaterial({

            color: 0x1238aa,
            emissive: 0x0033ff,
            emissiveIntensity: 0.45,
            metalness: 0.5,
            roughness: 0.3

        });

    const edgeGeometry =
        new THREE.EdgesGeometry(wallGeometry);

    const edgeMaterial =
        new THREE.LineBasicMaterial({
            color: 0x329dff
        });

    state.maze.forEach((row, r) => {

        row.forEach((cell, c) => {

            if (cell !== 1) return;

            const wall = new THREE.Mesh(
                wallGeometry,
                wallMaterial
            );

            wall.position.copy(
                worldPosition(r, c, 0.325)
            );

            const edges = new THREE.LineSegments(
                edgeGeometry,
                edgeMaterial
            );

            wall.add(edges);

            scene.add(wall);

        });

    });

}

// ==========================================
// BUILD COLLECTIBLE DOTS
// ==========================================

function buildDots(state) {

    dotMeshes.clear();

    const geometry =
        new THREE.SphereGeometry(0.12, 12, 12);

    const material =
        new THREE.MeshStandardMaterial({

            color: 0xffdd55,
            emissive: 0xffaa00,
            emissiveIntensity: 1.5

        });

    state.dots.forEach(dot => {

        const mesh = new THREE.Mesh(
            geometry,
            material
        );

        mesh.position.copy(
            worldPosition(dot.row, dot.col, 0.13)
        );

        scene.add(mesh);

        dotMeshes.set(
            `${dot.row},${dot.col}`,
            mesh
        );

    });

}

// ==========================================
// CREATE CHARACTERS
// ==========================================

function buildCharacters(state) {

    ghostMeshes.clear();

    pacman = createPacman(0.39);

    pacman.position.copy(

        worldPosition(
            state.player.row,
            state.player.col,
            0.42
        )

    );

    scene.add(pacman);

    state.ghosts.forEach(ghost => {

        const mesh = createGhost(
            new THREE.Color(ghost.color).getHex(),
            0.32
        );

        mesh.position.copy(

            worldPosition(
                ghost.row,
                ghost.col,
                0.36
            )

        );

        scene.add(mesh);

        ghostMeshes.set(ghost.id, mesh);

    });

}

// ==========================================
// UPDATE CHARACTER POSITIONS
// ==========================================

function updateCharacters(state, delta) {

    const smoothing =
        1 - Math.exp(-delta * 0.025);

    const playerTarget = worldPosition(

        state.player.row,
        state.player.col,
        0.42

    );

    pacman.position.lerp(
        playerTarget,
        smoothing
    );

    const rotations = {
    RIGHT: Math.PI,
    LEFT: 0,
    UP: -Math.PI / 2,
    DOWN: Math.PI / 2
};

    pacman.rotation.y =
        rotations[state.player.direction] ?? 0;

    state.ghosts.forEach(ghost => {

        const mesh = ghostMeshes.get(ghost.id);

        if (!mesh) return;

        const target = worldPosition(

            ghost.row,
            ghost.col,
            0.36

        );

        mesh.position.lerp(
            target,
            smoothing
        );

    });

}

// ==========================================
// REMOVE COLLECTED DOTS
// ==========================================

function updateDots(state) {

    const remaining = new Set(

        state.dots.map(
            dot => `${dot.row},${dot.col}`
        )

    );

    for (const [key, mesh] of dotMeshes) {

        if (!remaining.has(key)) {

            scene.remove(mesh);
            dotMeshes.delete(key);

        }

    }

}

// ==========================================
// UPDATE HUD
// ==========================================

function updateHUD(state) {

    document.getElementById(
        "play-score"
    ).textContent = state.score;

    document.getElementById(
        "play-lives"
    ).textContent = "♥ ".repeat(state.lives);

    document.getElementById(
        "play-difficulty"
    ).textContent =

        state.difficulty === "NORMAL"
            ? "MEDIUM"
            : state.difficulty;

    const prediction = lastPrediction;

    document.getElementById(
        "play-ai-status"
    ).textContent = prediction

        ? prediction.source === "OPENVINO"
            ? "OpenVINO Active"
            : "JS Fallback"

        : "Waiting";

    document.getElementById(
        "play-device"
    ).textContent = prediction?.device ?? "--";

    document.getElementById(
        "play-latency"
    ).textContent = prediction

        ? `${prediction.latencyMs.toFixed(2)} ms`
        : "--";

    document.getElementById(
        "play-prediction"
    ).textContent =

        prediction?.predictedDirection ?? "--";

}

// ==========================================
// AI PREDICTION
// ==========================================

async function updateAI(state) {

    if (predictionPending || !active || paused) {
        return;
    }

    const input = Game.getAIInput();

    if (!input) return;

    if (input.junctionId === lastJunction) {
        return;
    }

    lastJunction = input.junctionId;

    predictionPending = true;

    const currentSession = session;

    try {

        await aiAdapter.updateEnginePrediction(

            prediction => {

                if (
                    currentSession !== session ||
                    !active ||
                    paused
                ) return;

                const accepted =
                    Game.setAIPrediction(prediction);

                if (accepted) {
                    lastPrediction = prediction;
                }

            },

            input,
            state

        );

    } catch (error) {

        console.warn("AI prediction:", error);

    } finally {

        if (currentSession === session) {
            predictionPending = false;
        }

    }

}

// ==========================================
// GAME LOOP
// ==========================================

function animate(time) {

    requestAnimationFrame(animate);

    const delta = lastTime

        ? Math.min(time - lastTime, 100)
        : 0;

    lastTime = time;

    if (!active || paused || respawning || !renderer) return;

    Game.updateGame(delta);

    const state = Game.getGameState();
    if (state.lives < previousLives) {

    previousLives = state.lives;

    updateHUD(state);

    if (state.lives > 0) {

        showLifeLost(state.lives);

        return;
    }
}

    updateCharacters(state, delta);
    updateDots(state);
    updateHUD(state);

    renderer.render(scene, camera);

    if (state.status === "GAME_OVER") {

        stopGameplay();

        showGameOver(state.score);

        return;

    }

    if (state.status === "WON") {

        stopGameplay();

        showVictory(state.score);

        return;

    }

    updateAI(state);

}

// ==========================================
// CLEAN UP OLD GAME
// ==========================================

function disposeScene() {

    if (!scene) return;

    const geometries = new Set();
    const materials = new Set();

    scene.traverse(object => {

        if (object.geometry) {
            geometries.add(object.geometry);
        }

        if (object.material) {

            const list = Array.isArray(object.material)
                ? object.material
                : [object.material];

            list.forEach(material => {
                materials.add(material);
            });

        }

    });

    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());

    if (renderer) {

        renderer.dispose();
        renderer.domElement.remove();

    }

    scene = null;
    renderer = null;

}

// ==========================================
// START GAMEPLAY
// ==========================================

function startGameplay(difficulty = "medium") {

    session++;

    active = false;
    paused = false;

    lastJunction = null;
    lastPrediction = null;
    predictionPending = false;

    disposeScene();

    Game.initializeGame();
    clearTimeout(respawnTimer);

previousLives = Game.getGameState().lives;

respawning = false;

lifeLostOverlay.style.display = "none";

    const difficultyMap = {

        easy: "EASY",
        medium: "NORMAL",
        normal: "NORMAL",
        hard: "HARD"

    };

    Game.setDifficulty(

        difficultyMap[
            String(difficulty).toLowerCase()
        ] ?? "NORMAL"

    );

    gameView.style.display = "flex";

    initializeScene();

    const state = Game.getGameState();

    buildMaze(state);
    buildDots(state);
    buildCharacters(state);

    updateHUD(state);

    Game.startGame();

    active = true;

    lastTime = performance.now();

    console.log("PAC-MIND gameplay started");

}

// ==========================================
// PAUSE / RESUME / STOP
// ==========================================

function pauseGameplay() {

    if (!active || paused) return;

    paused = true;

    Game.pauseGame();

    gameView.style.display = "none";

}

function resumeGameplay() {

    if (!active) return;

    Game.resumeGame();

    paused = false;

    lastJunction = null;

    lastTime = performance.now();

    gameView.style.display = "flex";

    resize();

}

function stopGameplay() {
    clearTimeout(respawnTimer);

respawning = false;

lifeLostOverlay.style.display = "none";

    active = false;
    paused = false;

    session++;

    predictionPending = false;

    gameView.style.display = "none";

}

// ==========================================
// KEYBOARD CONTROLS
// ==========================================

window.addEventListener("keydown", event => {

    if (!active || paused || respawning) return;

    const key = event.key.toLowerCase();

    const movementKeys = [

        "arrowup",
        "arrowdown",
        "arrowleft",
        "arrowright",
        "w",
        "a",
        "s",
        "d"

    ];

    if (movementKeys.includes(key)) {

        event.preventDefault();

        Game.movePlayer(key);

    }

    if (key === "escape") {

        event.preventDefault();

        showPauseScreen();

    }

});

document.getElementById(
    "play-pause"
).addEventListener("click", () => {

    showPauseScreen();

});

// ==========================================
// RESPONSIVE CAMERA
// ==========================================

function resize() {

    if (!renderer || !camera) return;

    const width = renderContainer.clientWidth;
    const height = renderContainer.clientHeight;

    if (!width || !height) return;

    camera.aspect = width / height;

    camera.fov = camera.aspect < 1
        ? 60
        : 45;

    camera.updateProjectionMatrix();

    renderer.setSize(width, height);

}

window.addEventListener("resize", resize);

// ==========================================
// CONNECT MENU EVENTS
// ==========================================

window.addEventListener("pacmind:start", event => {

    startGameplay(
        event.detail?.difficulty ?? "medium"
    );

});

window.addEventListener(
    "pacmind:pause",
    pauseGameplay
);

window.addEventListener(
    "pacmind:resume",
    resumeGameplay
);

window.addEventListener(
    "pacmind:stop",
    stopGameplay
);

requestAnimationFrame(animate);

console.log("PAC-MIND gameplay renderer ready");
