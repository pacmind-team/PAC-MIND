
let selectedDifficulty = "medium";

const homeScreen = document.getElementById("home-screen");

// ==========================================
// CREATE ADDITIONAL SCREENS
// ==========================================

const screenContainer = document.createElement("div");

screenContainer.innerHTML = `

<!-- DIFFICULTY SCREEN -->

<section id="difficulty-screen" class="sub-screen" hidden>

    <div class="arcade-panel difficulty-panel">

        <div class="panel-icon">🎮</div>

        <h2 class="panel-title">SELECT DIFFICULTY</h2>

        <p class="panel-subtitle">
            CHOOSE YOUR CHALLENGE
        </p>

        <div class="difficulty-grid">

            <button class="difficulty-card easy"
                    data-difficulty="easy">

                <span class="difficulty-stars">★</span>
                <strong>EASY</strong>
                <small>Relaxed Play</small>

            </button>

            <button class="difficulty-card medium selected"
                    data-difficulty="medium">

                <span class="difficulty-stars">★★</span>
                <strong>MEDIUM</strong>
                <small>Balanced Challenge</small>

            </button>

            <button class="difficulty-card hard"
                    data-difficulty="hard">

                <span class="difficulty-stars">★★★</span>
                <strong>HARD</strong>
                <small>Intense Challenge</small>

            </button>

        </div>

        <div class="panel-actions">

            <button id="start-game-btn" class="primary-btn">
                ▶ START GAME
            </button>

            <button class="secondary-btn home-btn">
                ← BACK TO HOME
            </button>

        </div>

    </div>

</section>


<!-- HOW IT WORKS SCREEN -->

<section id="instructions-screen" class="sub-screen" hidden>

    <div class="arcade-panel">

        <div class="panel-icon">🕹️</div>

        <h2 class="panel-title">HOW IT WORKS</h2>

        <p class="panel-subtitle">
            OUTSMART THE MAZE
        </p>

        <div class="info-card">

            <h3>01 — MOVE</h3>

            <div class="keyboard">

                <div><kbd>↑</kbd></div>

                <div>
                    <kbd>←</kbd>
                    <kbd>↓</kbd>
                    <kbd>→</kbd>
                </div>

            </div>

            <p>Use the arrow keys or WASD to move.</p>

        </div>

        <div class="info-card">

            <h3>02 — COLLECT & SURVIVE</h3>

            <p>
                Collect every dot, avoid the four ghosts
                and protect your three lives.
            </p>

        </div>

        <div class="info-card">

            <h3>03 — OUTSMART THE AI</h3>

            <p>
                The AI predicts your next move at junctions.
                Change your strategy to escape the ghosts.
            </p>

        </div>

        <div class="info-card">

            <h3>04 — PAUSE</h3>

            <p>Press ESC to pause during gameplay.</p>

        </div>

        <button class="secondary-btn home-btn">
            ← BACK TO HOME
        </button>

    </div>

</section>


<!-- ABOUT SCREEN -->

<section id="about-screen" class="sub-screen" hidden>

    <div class="arcade-panel">

        <div class="panel-icon">🧠</div>

        <h2 class="panel-title">
            ABOUT PAC-MIND
        </h2>

        <p class="panel-subtitle">
            THE MAZE LEARNS YOU.
        </p>

        <p class="about-description">
            PAC-MIND reimagines the classic arcade
            experience as a 3D game with intelligent
            opponents that predict player movement.
        </p>

        <div class="info-card">

            <h3>INTEL OPENVINO</h3>

            <p>
                Designed to use on-device AI inference
                to predict the player's next direction.
            </p>

        </div>

        <div class="info-card">

            <h3>JAVASCRIPT FALLBACK</h3>

            <p>
                Designed to keep gameplay running using
                local prediction logic when the AI
                backend is unavailable.
            </p>

        </div>

        <div class="tech-tags">

            <span>THREE.JS</span>
            <span>OPENVINO</span>
            <span>JAVASCRIPT</span>
            <span>FASTAPI</span>

        </div>

        <p class="panel-subtitle">
            GAME FOR GOOD 2026
        </p>

        <button class="secondary-btn home-btn">
            ← BACK TO HOME
        </button>

    </div>

</section>


<!-- TEMPORARY GAME SCREEN -->

<section id="game-screen" class="sub-screen" hidden>

    <div class="arcade-panel">

        <div class="panel-icon">🎮</div>

        <h2 class="panel-title">READY TO PLAY</h2>

        <p id="game-difficulty"></p>

        <p class="panel-subtitle">
            GAME ENGINE INTEGRATION PENDING
        </p>

        <button class="secondary-btn home-btn">
            ← BACK TO HOME
        </button>

    </div>

</section>


<!-- PAUSE SCREEN -->

<section id="pause-screen" class="sub-screen" hidden>

    <div class="arcade-panel">

        <div class="panel-icon">⏸</div>

        <h2 class="panel-title">GAME PAUSED</h2>

        <div class="panel-actions">

            <button id="resume-btn" class="primary-btn">
                ▶ RESUME
            </button>

            <button id="restart-btn" class="secondary-btn">
                ↻ RESTART
            </button>

            <button class="secondary-btn home-btn">
                HOME
            </button>

        </div>

    </div>

</section>


<!-- GAME OVER SCREEN -->

<section id="game-over-screen" class="sub-screen" hidden>

    <div class="arcade-panel danger-panel">

        <div class="panel-icon">👻</div>

        <h2 class="panel-title">GAME OVER</h2>

        <p>FINAL SCORE</p>

        <div id="final-score" class="result-score">0</div>

        <div class="panel-actions">

            <button id="retry-btn" class="primary-btn">
                ↻ PLAY AGAIN
            </button>

            <button class="secondary-btn home-btn">
                HOME
            </button>

        </div>

    </div>

</section>


<!-- VICTORY SCREEN -->

<section id="victory-screen" class="sub-screen" hidden>

    <div class="arcade-panel victory-panel">

        <div class="panel-icon">🏆</div>

        <h2 class="panel-title">YOU WIN!</h2>

        <p>YOU OUTSMARTED THE MAZE</p>

        <div id="victory-score" class="result-score">0</div>

        <div class="panel-actions">

            <button id="replay-btn" class="primary-btn">
                ▶ PLAY AGAIN
            </button>

            <button class="secondary-btn home-btn">
                HOME
            </button>

        </div>

    </div>

</section>

`;

document.body.appendChild(screenContainer);


// ==========================================
// SCREEN NAVIGATION
// ==========================================

let currentScreen = "home-screen";

export function showScreen(screenId) {

    const target = document.getElementById(screenId);

    if (!target) return;

    homeScreen.style.display = "none";

    document.querySelectorAll(".sub-screen")
        .forEach(screen => {
            screen.hidden = true;
        });

    if (screenId === "home-screen") {
        homeScreen.style.removeProperty("display");
    } else {
        target.hidden = false;
    }

    currentScreen = screenId;
}


// ==========================================
// DIFFICULTY SELECTION
// ==========================================

document.querySelectorAll(".difficulty-card")
    .forEach(card => {

        card.addEventListener("click", () => {

            document.querySelectorAll(".difficulty-card")
                .forEach(item => {
                    item.classList.remove("selected");
                });

            card.classList.add("selected");

            selectedDifficulty = card.dataset.difficulty;

        });

    });

export function getDifficulty() {
    return selectedDifficulty;
}


// ==========================================
// START GAME
// ==========================================

export function startGame() {

    document.getElementById("game-difficulty")
        .textContent =
        "Difficulty: " + selectedDifficulty.toUpperCase();

    showScreen("game-screen");

    // Integration event for Member 1's game engine

    window.dispatchEvent(
        new CustomEvent("pacmind:start", {
            detail: {
                difficulty: selectedDifficulty
            }
        })
    );

}


// ==========================================
// HOME SCREEN BUTTONS
// ==========================================

document.getElementById("play-btn")
    .addEventListener("click", startGame);

document.getElementById("difficulty-btn")
    .addEventListener("click", () => {
        showScreen("difficulty-screen");
    });

document.getElementById("instructions-btn")
    .addEventListener("click", () => {
        showScreen("instructions-screen");
    });

document.getElementById("about-btn")
    .addEventListener("click", () => {
        showScreen("about-screen");
    });

document.getElementById("start-game-btn")
    .addEventListener("click", startGame);


// ==========================================
// BACK TO HOME
// ==========================================

document.querySelectorAll(".home-btn")
    .forEach(button => {

        button.addEventListener("click", () => {

            window.dispatchEvent(
                new Event("pacmind:stop")
            );

            showScreen("home-screen");

        });

    });


// ==========================================
// PAUSE AND RESUME
// ==========================================

export function pauseGame() {

    showScreen("pause-screen");

    window.dispatchEvent(
        new Event("pacmind:pause")
    );

}

export function resumeGame() {

    showScreen("game-screen");

    window.dispatchEvent(
        new Event("pacmind:resume")
    );

}

document.getElementById("resume-btn")
    .addEventListener("click", resumeGame);

document.getElementById("restart-btn")
    .addEventListener("click", startGame);

document.addEventListener("keydown", event => {

    if (event.key !== "Escape") return;

    if (currentScreen === "game-screen") {
        pauseGame();
    } else if (currentScreen === "pause-screen") {
        resumeGame();
    } else if (currentScreen !== "home-screen") {
        showScreen("home-screen");
    }

});


// ==========================================
// GAME OVER AND VICTORY
// ==========================================

export function showGameOver(score = 0) {

    document.getElementById("final-score")
        .textContent = score.toLocaleString();

    showScreen("game-over-screen");

}

export function showVictory(score = 0) {

    document.getElementById("victory-score")
        .textContent = score.toLocaleString();

    showScreen("victory-screen");

}

document.getElementById("retry-btn")
    .addEventListener("click", startGame);

document.getElementById("replay-btn")
    .addEventListener("click", startGame);

console.log("PAC-MIND UI initialized successfully");
