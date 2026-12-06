import { FlightController } from './flight/FlightController.js';
import { InputHandler } from './flight/InputHandler.js';
import { CameraController } from './flight/CameraController.js';
import { HUD } from './ui/HUD.js';

let viewer, scene, camera, clock;
let flightController, inputHandler, cameraController, hud;
let aircraftEntity;
let isCrashed = false;

const AIRCRAFT_SPECS = {
    mass: 1500, wingArea: 16, wingSpan: 10, maxThrust: 50000,
    stallSpeed: 28, cruiseSpeed: 65, maxSpeed: 120, serviceCeiling: 4000,
    CD0: 0.025, CLmax: 1.5, aspectRatio: 6.25,
    stabilityPitch: 8, stabilityRoll: 5, stabilityYaw: 3,
    pitchPower: 12000, rollPower: 10000, yawPower: 3000
};

const START_POSITION = { longitude: 31.2357, latitude: 30.0444, height: 1200 };

async function init() {
    try {
        Cesium.Ion.defaultAccessToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6Il9tbGE1YkdIMEtacUVXVFgiLCJqdGkiOiI1OWUyOWRlYi1hNmIxLTQ2OWYtYTllNC1kN2EzOTkyOTMxYTkiLCJpZCI6NTYzNjU1LCJzdWIiOiJhc2hvdXIiLCJpc3MiOiJodHRwczovL2FwaS5jZXNpdW0uY29tIiwiYXVkIjoiZmx5IiwiaWF0IjoxNzk2NTY5MzQyfQ.FgyLJp5CvDp5KTByA0stvN6qdmr5DN3LXto99CsboME';

        setupControlsPanel();

        viewer = new Cesium.Viewer('cesiumContainer', {
            terrainProvider: new Cesium.EllipsoidTerrainProvider(),
            imageryProvider: false,
            skyBox: false,
            skyAtmosphere: false,
            fog: false,
            fullscreenButton: false, vrButton: false, geocoder: false,
            homeButton: false, sceneModePicker: false, navigationHelpButton: false,
            animation: false, timeline: false, infoBox: false,
            selectionIndicator: false, navigationInstructionsInitiallyVisible: false,
            requestRenderMode: true, maximumRenderTimeChange: 0,
            baseLayerPicker: false,
        });

        scene = viewer.scene;
        camera = scene.camera;
        clock = viewer.clock;
        clock.clockRange = Cesium.ClockRange.LOOP_STOP;
        clock.multiplier = 1;
        clock.shouldAnimate = true;

        if (scene.globe) {
            scene.globe.enableLighting = false;
        }

        const initialPos = Cesium.Cartesian3.fromDegrees(START_POSITION.longitude, START_POSITION.latitude, START_POSITION.height);
        camera.setView({
            destination: initialPos,
            orientation: { heading: 0, pitch: -Math.PI / 4, roll: 0 }
        });

        scene.globe.depthTestAgainstTerrain = false;

        console.log('🌍 Cesium initialized');

        initOsmBuildings();
        initializeFlightSystems();
        viewer.clock.onTick.addEventListener(onTick);

        setTimeout(() => {
            const loading = document.getElementById('loading');
            if (loading) loading.style.display = 'none';
        }, 800);

    } catch (e) {
        console.error('Init error:', e);
        const loading = document.getElementById('loading');
        if (loading) loading.innerHTML = '<div style="color:#ff3366; font-family: monospace;">فشل في التحميل - افتح F12</div>';
    }
}

function setupControlsPanel() {
    try {
        const toggle = document.getElementById('controlsToggle');
        const panel = document.getElementById('controlsPanel');
        if (toggle && panel) {
            toggle.addEventListener('click', () => panel.classList.toggle('open'));
            document.addEventListener('click', (e) => {
                if (!panel.contains(e.target) && !toggle.contains(e.target)) panel.classList.remove('open');
            });
        }
    } catch (e) { console.error('Controls panel error:', e); }
}

function initializeFlightSystems() {
    try {
        createAircraftEntity();
        flightController = new FlightController(AIRCRAFT_SPECS);
        flightController.setPosition(START_POSITION);
        inputHandler = new InputHandler();
        inputHandler.onThrottleChange = (v) => flightController.setThrottle(v);
        cameraController = new CameraController(camera, flightController, inputHandler);
        hud = new HUD();
        cameraController.setMode('chase');
        isCrashed = false;
        console.log('✈️ Flight systems ready!');
    } catch (e) { console.error('Flight systems error:', e); }
}

function createAircraftEntity() {
    try {
        aircraftEntity = viewer.entities.add({
            name: 'Player Aircraft',
            position: Cesium.Cartesian3.fromDegrees(START_POSITION.longitude, START_POSITION.latitude, START_POSITION.height),
            model: {
                uri: 'https://raw.githubusercontent.com/CesiumGS/cesium/master/Apps/SampleData/models/CesiumAir/Cesium_Air.gltf',
                minimumPixelSize: 64, maximumScale: 2000, runAnimations: false
            }
        });
    } catch (e) { console.error('Aircraft error:', e); }
}

function initOsmBuildings() {
    try {
        const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('OSM Buildings timeout')), 10000)
        );
        Promise.race([Cesium.createOsmBuildingsAsync(), timeoutPromise])
            .then(() => console.log('🏢 OSM Buildings loaded'))
            .catch(e => console.warn('OSM Buildings skipped:', e.message));
    } catch (e) {
        console.warn('OSM Buildings init error:', e.message);
    }
}

function resetFlight() {
    try {
        flightController.setPosition(START_POSITION);
        flightController.setVelocity({ x: 0, y: 0, z: 0 });
        isCrashed = false;
        cameraController.setMode('chase');
        console.log('🔄 Reset');
    } catch (e) { console.error('Reset error:', e); }
}

function handleCrash() {
    isCrashed = true;
    console.log('💥 Crash!');
    const posEl = document.getElementById('position');
    if (posEl) { posEl.textContent = 'CRASHED! Press R to reset'; posEl.className = 'value danger'; }
    setTimeout(() => { if (isCrashed) resetFlight(); }, 3000);
}

function onTick() {
    try {
        const dt = Math.min(clock.deltaTime, 1/30);
        if (!isCrashed) {
            flightController.update(dt, inputHandler.getInputState());
            if (flightController.checkGroundCollision(0)) handleCrash();
        }
        updateAircraftEntity(clock.currentTime);
        cameraController.update(dt);
        hud.update(flightController.getFlightData(), cameraController, isCrashed);
        viewer.scene.requestRender();
    } catch (e) { console.error('Tick error:', e); }
}

function updateAircraftEntity(julianDate) {
    try {
        const pos = flightController.getPositionCartographic();
        const orient = flightController.getOrientation();
        aircraftEntity.position = Cesium.Cartesian3.fromRadians(pos.longitude, pos.latitude, pos.height);
        const hpr = new Cesium.HeadingPitchRoll(orient.heading, orient.pitch, orient.roll);
        aircraftEntity.orientation = Cesium.Transforms.headingPitchRollQuaternion(
            aircraftEntity.position.getValue(julianDate), hpr
        );
    } catch (e) { console.error('Aircraft update error:', e); }
}

init().catch(console.error);

window.flightSim = {
    getFlightController: () => flightController,
    getViewer: () => viewer,
    reset: resetFlight,
};
