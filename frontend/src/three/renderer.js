
import * as THREE from "three";

// ==========================================
// 3D PAC-MAN
// ==========================================

export function createPacman(radius = 1.5) {
    const pacman = new THREE.Group();

    const mouthAngle = Math.PI / 4.5;
    const segments = 64;
    const rings = 48;

    const vertices = [];
    const normals = [];
    const indices = [];

    // GOLDEN SPHERICAL BODY

    for (let i = 0; i <= rings; i++) {
        const theta = Math.PI * i / rings;

        for (let j = 0; j <= segments; j++) {
            const phi =
                mouthAngle +
                (Math.PI * 2 - mouthAngle * 2)
                * j / segments;

            const x = Math.sin(theta) * Math.cos(phi);
            const y = Math.sin(theta) * Math.sin(phi);
            const z = Math.cos(theta);

            vertices.push(
                radius * x,
                radius * y,
                radius * z
            );

            normals.push(x, y, z);
        }
    }

    // Outward-facing triangles

    for (let i = 0; i < rings; i++) {
        for (let j = 0; j < segments; j++) {
            const a = i * (segments + 1) + j;
            const b = a + segments + 1;

            indices.push(a, b, a + 1);
            indices.push(b, b + 1, a + 1);
        }
    }

    const bodyGeometry = new THREE.BufferGeometry();

    bodyGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(vertices, 3)
    );

    bodyGeometry.setAttribute(
        "normal",
        new THREE.Float32BufferAttribute(normals, 3)
    );

    bodyGeometry.setIndex(indices);

    const goldMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xffc400,
        metalness: 0.05,
        roughness: 0.28,
        clearcoat: 0.8,
        clearcoatRoughness: 0.2,
        emissive: 0xff8800,
        emissiveIntensity: 0.03
    });

    const body = new THREE.Mesh(
        bodyGeometry,
        goldMaterial
    );

    pacman.add(body);

    // ======================================
    // DARK MOUTH INTERIOR
    // ======================================

    const mouthMaterial = new THREE.MeshStandardMaterial({
        color: 0x381000,
        roughness: 0.9,
        side: THREE.DoubleSide
    });

    for (const side of [-1, 1]) {
        const points = [0, 0, 0];
        const faces = [];

        for (let i = 0; i <= segments; i++) {
            const theta = Math.PI * i / segments;

            points.push(
                radius * Math.sin(theta)
                    * Math.cos(mouthAngle),

                side * radius * Math.sin(theta)
                    * Math.sin(mouthAngle),

                radius * Math.cos(theta)
            );

            if (i < segments) {
                faces.push(0, i + 1, i + 2);
            }
        }

        const mouthGeometry = new THREE.BufferGeometry();

        mouthGeometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(points, 3)
        );

        mouthGeometry.setIndex(faces);
        mouthGeometry.computeVertexNormals();

        const mouth = new THREE.Mesh(
            mouthGeometry,
            mouthMaterial
        );

        pacman.add(mouth);
    }

    // ======================================
    // FRIENDLY ROUNDED BLACK EYES
    // ======================================

    const eyeMaterial = new THREE.MeshPhysicalMaterial({
        color: 0x050505,
        roughness: 0.15,
        clearcoat: 1
    });

    for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(
            new THREE.SphereGeometry(
                radius * 0.105,
                32,
                24
            ),
            eyeMaterial
        );

        eye.position.set(
            radius * 0.12,
            radius * 0.65,
            side * radius * 0.76
        );

        eye.scale.set(0.85, 1.15, 0.65);

        pacman.add(eye);
    }

    // ======================================
    // FIX PAC-MAN FACING DIRECTION
    // ======================================

    pacman.rotation.y = Math.PI;

    // Parent group prevents scene.js from
    // overwriting the model's internal rotation.

    const character = new THREE.Group();

    character.add(pacman);

    return character;
}


// ==========================================
// COLOURFUL 3D GHOSTS
// ==========================================

export function createGhost(color, size = 0.65) {
    const ghost = new THREE.Group();

    const material = new THREE.MeshStandardMaterial({
        color,
        metalness: 0.15,
        roughness: 0.22,
        emissive: color,
        emissiveIntensity: 0.18
    });

    // ======================================
    // ROUNDED GHOST HEAD
    // ======================================

    const head = new THREE.Mesh(
        new THREE.SphereGeometry(
            size,
            32,
            24,
            0,
            Math.PI * 2,
            0,
            Math.PI / 2
        ),
        material
    );

    head.position.y = size * 0.65;

    ghost.add(head);

    // ======================================
    // GHOST BODY
    // ======================================

    const body = new THREE.Mesh(
        new THREE.CylinderGeometry(
            size,
            size,
            size * 1.1,
            32
        ),
        material
    );

    body.position.y = size * 0.1;

    ghost.add(body);

    // ======================================
    // ROUNDED GHOST FEET
    // ======================================

    for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;

        const foot = new THREE.Mesh(
            new THREE.SphereGeometry(
                size * 0.29,
                16,
                16
            ),
            material
        );

        foot.position.set(
            Math.cos(angle) * size * 0.72,
            -size * 0.43,
            Math.sin(angle) * size * 0.72
        );

        ghost.add(foot);
    }

    // ======================================
    // WHITE EYES AND DARK PUPILS
    // ======================================

    for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(
            new THREE.SphereGeometry(
                size * 0.23,
                24,
                24
            ),
            new THREE.MeshStandardMaterial({
                color: 0xffffff
            })
        );

        eye.scale.y = 1.3;

        eye.position.set(
            side * size * 0.34,
            size * 0.7,
            size * 0.85
        );

        ghost.add(eye);

        const pupil = new THREE.Mesh(
            new THREE.SphereGeometry(
                size * 0.11,
                20,
                20
            ),
            new THREE.MeshStandardMaterial({
                color: 0x07162f
            })
        );

        pupil.position.set(
            side * size * 0.34 + size * 0.04,
            size * 0.7,
            size * 1.05
        );

        ghost.add(pupil);
    }

    return ghost;
}
