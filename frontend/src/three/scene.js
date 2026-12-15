
import * as THREE from "three";
import { createPacman, createGhost } from "./renderer.js";

// ==========================================
// SCENE AND CAMERA
// ==========================================

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    100
);

camera.position.set(0, 5, 18);
camera.lookAt(0, 1, 0);

// ==========================================
// RENDERER
// ==========================================

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true
});

renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2)
);

renderer.setSize(
    window.innerWidth,
    window.innerHeight
);

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;

document.getElementById("game-canvas")
    .appendChild(renderer.domElement);

// ==========================================
// LIGHTING
// ==========================================

scene.add(
    new THREE.AmbientLight(0xffffff, 1.5)
);

const mainLight = new THREE.DirectionalLight(
    0xffffff, 3
);

mainLight.position.set(-3, 8, 8);
scene.add(mainLight);

const purpleLight = new THREE.PointLight(
    0xa855f7, 70, 30
);

purpleLight.position.set(-6, 3, 2);
scene.add(purpleLight);

const blueLight = new THREE.PointLight(
    0x0066ff, 70, 30
);

blueLight.position.set(6, 3, 2);
scene.add(blueLight);

// ==========================================
// GOLDEN PAC-MAN
// ==========================================

const pacman = createPacman(2.1);

pacman.position.set(-9, 0, 0);
pacman.rotation.set(0, Math.PI, 0);

scene.add(pacman);

// ==========================================
// FOUR COLOURFUL GHOSTS
// ==========================================

const ghostColors = [
    0xff2056,
    0x00dfff,
    0xff70cc,
    0xff9200
];

const ghosts = ghostColors.map((color, index) => {

    const ghost = createGhost(color, 0.58);

    ghost.position.set(
        7.5 + (index % 2) * 1.65,
        -0.4,
        Math.floor(index / 2) * -1.6
    );

    scene.add(ghost);

    return ghost;
});

// ==========================================
// FLOATING PARTICLES
// ==========================================

const particleCount = 180;

const positions = new Float32Array(
    particleCount * 3
);

for (let i = 0; i < particleCount; i++) {

    positions[i * 3] =
        (Math.random() - 0.5) * 28;

    positions[i * 3 + 1] =
        (Math.random() - 0.5) * 14;

    positions[i * 3 + 2] =
        (Math.random() - 0.5) * 12;
}

const particleGeometry =
    new THREE.BufferGeometry();

particleGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3)
);

const particles = new THREE.Points(
    particleGeometry,

    new THREE.PointsMaterial({
        color: 0xa855f7,
        size: 0.045,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    })
);

scene.add(particles);

// ==========================================
// RESPONSIVE LAYOUT
// ==========================================

function resize() {

    const width = window.innerWidth;
    const height = window.innerHeight;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);

    const halfWidth =
        camera.position.length() *
        Math.tan(THREE.MathUtils.degToRad(22.5)) *
        camera.aspect;

    const compact = width < 700;

    const scale = Math.min(
        1,
        halfWidth / 13
    );

    pacman.visible = !compact;

    pacman.scale.setScalar(scale);

    pacman.position.x = -halfWidth * 0.72;

    ghosts.forEach((ghost, index) => {

        ghost.visible = !compact;

        ghost.scale.setScalar(scale);

        ghost.position.x =
            halfWidth * 0.58 +
            (index % 2) * 1.65 * scale;

        ghost.position.z =
            Math.floor(index / 2) * -1.6;
    });
}

window.addEventListener("resize", resize);

resize();

// ==========================================
// ANIMATION
// ==========================================

function animate(time = 0) {

    requestAnimationFrame(animate);

    const t = time * 0.001;

    // Pac-Man floating animation

    pacman.position.y =
        Math.sin(t * 1.6) * 0.18;

    // Preserve corrected facing direction

    pacman.rotation.set(0, Math.PI, 0);

    // Ghost floating animation

    ghosts.forEach((ghost, index) => {

        ghost.position.y =
            -0.4 +
            Math.sin(t * 2 + index) * 0.2;

        ghost.rotation.y =
            Math.sin(t + index) * 0.15;
    });

    // Slowly moving background particles

    particles.rotation.y = t * 0.025;

    renderer.render(scene, camera);
}

animate();

export { scene, camera, renderer };
