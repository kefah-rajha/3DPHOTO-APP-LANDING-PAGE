// ==========================================
// 1. WebGL Shaders (Cinematic Rendering)
// ==========================================
// The vertex shader calculates the 3D position and lighting normals
const vertexShader = `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vUv = uv;
    vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
    vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;

// The fragment shader controls the visual effects (fade, vignette, lighting)
const fragmentShader = `
  uniform sampler2D uMap;
  uniform vec3 uCameraPosition;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  
  void main() {
    // Read texture color
    vec4 tex = texture2D(uMap, vUv);
    
    // Calculate lighting falloff based on viewing angle
    vec3 viewDir = normalize(uCameraPosition - vWorldPosition);
    float facing = max(dot(-normalize(vWorldNormal), viewDir), 0.0);
    float falloff = smoothstep(-0.2, 0.5, facing) * 0.45 + 0.42;
    
    // Apply lighting and increase brightness
    vec3 baseColor = mix(vec3(1.0), tex.rgb * falloff, 0.975) * 1.25;
    vec3 finalColor = baseColor;

    // Diagonal fade effect calculation (higher on the left, lower on the right)
    // 0.05 is the fade height on the right side (vUv.x = 1.0)
    // 0.00 is the fade height on the left side (vUv.x = 0.0)
    float fadeHeight = mix(0.05, 0.00, vUv.x);
    float fadeProgress = smoothstep(0.0, fadeHeight, vUv.y);
    
    // Smooth transition from transparent (bottom) to opaque
    float bottomFade = mix(0.0, 1.0, fadeProgress); 
    
    // Final alpha combines image transparency with the bottom fade
    float finalAlpha = tex.a * bottomFade;

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

// ==========================================
// 2. Global Configuration & Appearance Controls
// ==========================================
// This object acts as a central control panel for tweaking the layout,
// camera settings, shapes, and background lines.
const CONFIG = {
    // -- Carousel Geometry & Layout --
    totalImages: 5,               // Total number of slides/images
    tilesPerRevolution: 5,        // Number of images that fit in a full 360 circle
    radiusX: 9.5,                 // Horizontal radius of the elliptical path (Width)
    radiusZ: 3.5,                 // Depth radius of the elliptical path (3D Depth)
    tileHeightRatio: 0.7,         // Aspect ratio of each tile
    tileGap: 0.1,                 // Spacing gap between tiles (0 to 1)
    tileSegments: 32,             // Resolution/smoothness of the curved tiles
    
    // -- Camera & Animation --
    cameraZ: 9.0,                 // Camera distance from the scene
    cameraSmoothing: 0.05,        // Smoothing factor for rotation animation (lower = smoother/slower)

    // -- Background Organic Lines (Hoops) --
    bgLines: {
        numHoops: 18,             // Number of wavy background lines
        segmentsPerHoop: 160,     // Resolution of each line
        opacity: 0.70,            // Transparency of the lines
        tubeRadius: 0.09,         // Thickness of the lines
        tubeRadialSegments: 6,    // 3D resolution of the line geometry
    },
    
    // -- Background Ambient Glow Colors --
    bgColors: {
        saturation: 1,            // Color saturation (0.0 grayscale to 1.0 full color)
        lightness: 0.7,           // Lightness (0.1 dark to 0.5+ bright)
        transitionSpeed: 0.02     // Speed of color blending when switching slides
    }
};

// ==========================================
// 3. Application Data (Images & Content)
// ==========================================
const myImages = [
    { id: 1, url: "https://drive.google.com/file/d/1yyVBkVkNPuv4JHHnRsnA6_F4vvMa763u/view", title: "ApeChurch", desc: "Action RPG & Strategy Adventure" },
    { id: 2, url: "2.jpeg", title: "Ape City", desc: "Sandbox World Builder Simulation" },
    { id: 3, url: "3.png", title: "Ape Arena", desc: "High Stakes Multiplayer Combat" },
    { id: 4, url: "4.jpeg", title: "Ape Voyage", desc: "Cooperative Open World Survival" },
    { id: 5, url: "5.png", title: "Ape Citadel", desc: "Tactical Tower Defense & Conquer" }        
];

// Empty array that will be populated with average colors extracted from each image
const imageColors = new Array(CONFIG.totalImages); 
const currentBgColor = new THREE.Color("#020202");

// ==========================================
// 4. Three.js Scene Setup
// ==========================================
const container = document.getElementById('photo3d');
const angleStep = (Math.PI * 2) / CONFIG.tilesPerRevolution; // Angle per slide

const scene = new THREE.Scene();

// Setup Camera
const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
camera.position.z = CONFIG.cameraZ;

// Setup Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(container.clientWidth, container.clientHeight);
container.appendChild(renderer.domElement);

// ==========================================
// 5. Image Color Extraction System
// ==========================================
// This function analyzes an image and returns its average color
// to be used as the ambient background glow.
function calculateAverageColor(imgElement) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = imgElement.naturalWidth || imgElement.width;
    canvas.height = imgElement.naturalHeight || imgElement.height;
    ctx.drawImage(imgElement, 0, 0);

    try {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data; 

        let r = 0, g = 0, b = 0, count = 0;

        // Sample pixels to calculate average color
        for (let i = 0; i < data.length; i += 16) { // step by 16 for better performance
            r += data[i];     
            g += data[i + 1]; 
            b += data[i + 2]; 
            count++;
        }

        r = Math.floor(r / count);
        g = Math.floor(g / count);
        b = Math.floor(b / count);

        const color = new THREE.Color(r / 255, g / 255, b / 255);

        // Apply manual saturation/lightness constraints from CONFIG
        const hsl = {};
        color.getHSL(hsl);
        color.setHSL(hsl.h, CONFIG.bgColors.saturation, CONFIG.bgColors.lightness); 

        return color;

    } catch (error) {
        // Fallback in case of Cross-Origin (CORS) issues
        console.error("CORS Error: Please run the project using a local server.", error);
        return new THREE.Color("#ff0000"); 
    }
}

// ==========================================
// 6. Generative Background Organic Lines
// ==========================================
const linesContainer = new THREE.Group();
scene.add(linesContainer);

const tubeMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: CONFIG.bgLines.opacity,
});

// Generate multiple wavy hoops
for (let j = 0; j < CONFIG.bgLines.numHoops; j++) {
    const hoopPoints = [];
    const baseRadius = 3.5 + j * 1.5; 

    for (let i = 0; i <= CONFIG.bgLines.segmentsPerHoop; i++) {
        const angle = (i / CONFIG.bgLines.segmentsPerHoop) * Math.PI * 2;
        
        // Combine multiple sine waves for an organic shape
        const wave1 = Math.sin(angle * 3 + j * 0.5) * 1.2;
        const wave2 = Math.cos(angle * 5 - j * 0.3) * 0.6;
        const wave3 = Math.sin(angle * 2 + j) * 0.4;
        
        const r = baseRadius + wave1 + wave2 + wave3;
        
        const x = Math.cos(angle) * r * 1.5; 
        const y = Math.sin(angle) * r;
        const z = 0; 
        
        hoopPoints.push(new THREE.Vector3(x, y, z));
    }

    const curve = new THREE.CatmullRomCurve3(hoopPoints);
    curve.closed = true;

    const tubeGeometry = new THREE.TubeGeometry(
        curve,
        CONFIG.bgLines.segmentsPerHoop,
        CONFIG.bgLines.tubeRadius, 
        CONFIG.bgLines.tubeRadialSegments,
        true 
    );
    
    tubeGeometry.userData = { curve: curve }; // Store curve for animation later

    const tubeMesh = new THREE.Mesh(tubeGeometry, tubeMaterial);
    linesContainer.add(tubeMesh);
}

// Position the organic lines in the background
linesContainer.position.y = 1.0; 
linesContainer.position.z = -10.5; 

// Mouse tracking for interactive background lines
const mouse = new THREE.Vector2();
const targetMouse = new THREE.Vector2();

window.addEventListener('mousemove', (event) => {
    targetMouse.x = (event.clientX / container.clientWidth) * 2 - 1;
    targetMouse.y = -(event.clientY / container.clientHeight) * 2 + 1;
});

// ==========================================
// 7. Carousel Geometry & Texture Loading
// ==========================================
const textureLoader = new THREE.TextureLoader();

// Load textures and extract average color for each image
const textures = myImages.map((image, index) => {
    return textureLoader.load(image.url, (loadedTexture) => {
        loadedTexture.minFilter = THREE.LinearMipmapLinearFilter;
        loadedTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

        const imgEl = loadedTexture.image; 
        if (imgEl) {
            const avgColor = calculateAverageColor(imgEl);
            imageColors[index] = avgColor;
        }
    });
});

const cameraPositionUniform = { value: new THREE.Vector3(0, 0, CONFIG.cameraZ) };
const carousel = new THREE.Group();
scene.add(carousel);

// Base carousel rotation and position adjustments
carousel.rotation.z = 0.12; 
carousel.position.z = -1.2;

// Compute dimensions for the curved tiles based on CONFIG
const baseRadius = (CONFIG.radiusX + CONFIG.radiusZ) / 2;
const fullArcWidth = (2 * Math.PI * baseRadius) / CONFIG.tilesPerRevolution;
const arcWidth = fullArcWidth * (1 - CONFIG.tileGap); 
const tileHeight = arcWidth * CONFIG.tileHeightRatio;
const tileAngle = arcWidth / baseRadius; 
const segments = CONFIG.tileSegments;

// Create curved meshes for each slide
textures.forEach((texture, index) => {
    const positions = [];
    const uvCoords = [];
    const indices = [];

    // Build curved geometry grid
    for (let row = 0; row <= 1; row++) {
        for (let col = 0; col <= segments; col++) {
            const colProgress = col / segments - 0.5;
            const localAngle = colProgress * tileAngle;
            const globalAngle = (index * angleStep) + localAngle;

            const x = Math.sin(globalAngle) * CONFIG.radiusX;
            const z = Math.cos(globalAngle) * CONFIG.radiusZ;
            const y = (row - 0.5) * tileHeight;

            positions.push(x, y, z);
            uvCoords.push(col / segments, row);
        }
    }

    // Connect vertices to form triangles
    for (let row = 0; row < 1; row++) {
        for (let col = 0; col < segments; col++) {
            const a = row * (segments + 1) + col;
            const b = row * (segments + 1) + col + 1;
            const c = (row + 1) * (segments + 1) + col;
            const d = (row + 1) * (segments + 1) + col + 1;
            indices.push(a, b, c);
            indices.push(b, d, c);
        }
    }

    // Apply geometry buffers
    const customGeometry = new THREE.BufferGeometry();
    customGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    customGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvCoords, 2));
    customGeometry.setIndex(indices);
    customGeometry.computeVertexNormals();

    const material = new THREE.ShaderMaterial({
        vertexShader: vertexShader,
        fragmentShader: fragmentShader,
        uniforms: {
            uMap: { value: texture },
            uCameraPosition: cameraPositionUniform
        },
        side: THREE.DoubleSide,
        transparent: true,
    });

    const mesh = new THREE.Mesh(customGeometry, material);
    carousel.add(mesh);
});

// ==========================================
// 8. Navigation & Controls (Prev/Next Buttons)
// ==========================================
let targetRotation = 0;      
let currentRotation = 0;     
let autoAdvanceTimer = 0;    
const DASH_INTERVAL = 300;   // Frames before auto-advancing
let currentActiveIndex = -1; // Keep track of current visible slide

// Snap to nearest slide position
function getSnappedRotation() {
    return Math.round(targetRotation / angleStep) * angleStep;
}

const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');

// Next button interaction
if (nextBtn) {
    nextBtn.addEventListener('click', () => {
        targetRotation = getSnappedRotation() - angleStep; 
        autoAdvanceTimer = 0;        
    });
}

// Previous button interaction
if (prevBtn) {
    prevBtn.addEventListener('click', () => {
        targetRotation = getSnappedRotation() + angleStep; 
        autoAdvanceTimer = 0;
    });
}

// ==========================================
// 9. Thumbnail Gallery Initialization
// ==========================================
const thumbnailsContainer = document.getElementById('thumbnailsContainer');
const thumbnailElements = [];

if (thumbnailsContainer) {
    myImages.forEach((img, index) => {
        // Create thumbnail DOM element
        const thumb = document.createElement('div');
        thumb.className = 'thumbnail';
        thumb.style.backgroundImage = `url(${img.url})`;
        
        // Add click event to navigate to the specific slide
        thumb.addEventListener('click', () => {
            let currentSnapped = Math.round(-targetRotation / angleStep);
            let currentMod = currentSnapped % CONFIG.totalImages;
            if (currentMod < 0) currentMod += CONFIG.totalImages;
            
            let diff = index - currentMod;
            
            // Calculate shortest path for rotation direction
            if (diff > CONFIG.totalImages / 2) diff -= CONFIG.totalImages;
            if (diff < -CONFIG.totalImages / 2) diff += CONFIG.totalImages;
            
            targetRotation = -(currentSnapped + diff) * angleStep;
            autoAdvanceTimer = 0;
        });
        
        thumbnailsContainer.appendChild(thumb);
        thumbnailElements.push(thumb); // Store reference for UI updates
    });
}

// ==========================================
// 10. Main Animation Render Loop
// ==========================================
function animate() {
    requestAnimationFrame(animate);

    // Auto-advance logic
    autoAdvanceTimer++;
    if (autoAdvanceTimer >= DASH_INTERVAL) {
        targetRotation = getSnappedRotation() - angleStep; 
        autoAdvanceTimer = 0;
    } else {
        targetRotation -= 0.0003; // Constant slow drift
    }

    // Determine currently active slide index
    let activeIndex = Math.round(-targetRotation / angleStep) % CONFIG.totalImages;
    if (activeIndex < 0) activeIndex += CONFIG.totalImages;
    
    // UI Update: Run only when the active slide changes
    if (activeIndex !== currentActiveIndex) {
        currentActiveIndex = activeIndex;
        const gameTitleEl = document.getElementById('gameTitle');
        const gameDescEl = document.getElementById('gameDesc');
        
        if (gameTitleEl && gameDescEl && myImages[activeIndex]) {
            // Remove active classes to trigger exit animation
            gameTitleEl.classList.remove('active');
            gameDescEl.classList.remove('active');
            
            // Force browser reflow to restart CSS slide-up animations
            void gameTitleEl.offsetWidth;
            
            // Update text content
            gameTitleEl.textContent = myImages[activeIndex].title;
            gameDescEl.textContent = myImages[activeIndex].desc;
            
            // Re-add active classes to trigger enter animation
            gameTitleEl.classList.add('active');
            gameDescEl.classList.add('active');
            
            // Highlight the active thumbnail
            thumbnailElements.forEach((el, i) => {
                if (i === activeIndex) {
                    el.classList.add('active');
                } else {
                    el.classList.remove('active');
                }
            });
        }
    }
    
    // Dynamic Ambient Glow: Smoothly transition CSS root color based on image
    if (imageColors[activeIndex]) {
        currentBgColor.lerp(imageColors[activeIndex], CONFIG.bgColors.transitionSpeed);
        document.body.style.setProperty('--bg-glow', '#' + currentBgColor.getHexString());
    }

    // Apply easing to carousel rotation
    currentRotation += (targetRotation - currentRotation) * CONFIG.cameraSmoothing;

    // Background Organic Lines Animation (Waving effect)
    mouse.x += (targetMouse.x - mouse.x) * 0.05; 
    mouse.y += (targetMouse.y - mouse.y) * 0.05; 
    const time = Date.now() * 0.0005; 

    linesContainer.children.forEach((tubeMesh, j) => {
        const curve = tubeMesh.geometry.userData.curve;
        const baseRadius = 3.5 + j * 1.5;

        // Dynamically alter curve points based on time and mouse movement
        curve.points.forEach((point, i) => {
            const angle = (i / CONFIG.bgLines.segmentsPerHoop) * Math.PI * 2;
            
            const waveOffset = Math.sin(angle * 4 + time + mouse.x * 2) * 0.3;
            const waveOffset2 = Math.cos(angle * 3 + time + mouse.y * 2) * 0.3;
            
            const wave1 = Math.sin(angle * 3 + j * 0.5) * 1.2;
            const wave2 = Math.cos(angle * 5 - j * 0.3) * 0.6;
            const wave3 = Math.sin(angle * 2 + j) * 0.4;
            const r = baseRadius + wave1 + wave2 + wave3;

            point.x = Math.cos(angle) * r * 1.5 + waveOffset2;
            point.y = Math.sin(angle) * r + waveOffset;
        });

        // Rebuild geometry to apply new wavy positions
        const newTubeGeometry = new THREE.TubeGeometry(
            curve,
            CONFIG.bgLines.segmentsPerHoop,
            CONFIG.bgLines.tubeRadius, 
            CONFIG.bgLines.tubeRadialSegments,
            true
        );
        
        tubeMesh.geometry.dispose(); 
        tubeMesh.geometry = newTubeGeometry;
        tubeMesh.geometry.userData = { curve: curve }; 
    });

    // Carousel Tiles Position Update (based on currentRotation)
    carousel.children.forEach((mesh, index) => {
        const positions = mesh.geometry.attributes.position.array;
        let i = 0; 
        for (let row = 0; row <= 1; row++) {
            for (let col = 0; col <= segments; col++) {
                const colProgress = col / segments - 0.5;
                const localAngle = colProgress * tileAngle;
                const globalAngle = (index * angleStep) + localAngle + currentRotation;
                positions[i++] = Math.sin(globalAngle) * CONFIG.radiusX; 
                positions[i++] = (row - 0.5) * tileHeight;               
                positions[i++] = Math.cos(globalAngle) * CONFIG.radiusZ; 
            }
        }
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
    });

    // Render the final scene
    cameraPositionUniform.value.copy(camera.position);
    renderer.render(scene, camera);
}
animate();

// ==========================================
// 11. Window Resize Handler
// ==========================================
window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
});