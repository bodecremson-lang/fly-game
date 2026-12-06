export class CameraController {
    constructor(camera, flightController, inputHandler) {
        this.camera = camera;
        this.flightController = flightController;
        this.inputHandler = inputHandler;
        this.mode = 'chase';
        this.modes = ['chase', 'cockpit', 'free', 'topdown', 'tower'];
        this.modeIndex = 0;
        this.chaseDistance = 80;
        this.chaseHeight = 15;
        this.chaseDamping = 0.08;
        this.towerPosition = null;
        this.freeCameraPos = null;
        this.freeCameraHeading = 0;
        this.freeCameraPitch = -Math.PI / 6;
        this.bindEvents();
    }
    
    bindEvents() {
        window.addEventListener('cameraCycle', () => this.cycleMode());
        document.addEventListener('keydown', (e) => { if (e.code === 'KeyC') this.cycleMode(); });
    }
    
    cycleMode() {
        this.modeIndex = (this.modeIndex + 1) % this.modes.length;
        this.mode = this.modes[this.modeIndex];
        console.log(`📷 Camera: ${this.mode}`);
        
        if (this.mode === 'free') {
            const fc = this.flightController;
            const pos = fc.getPositionCartographic();
            this.freeCameraPos = {
                longitude: pos.longitude,
                latitude: pos.latitude,
                height: pos.height + 100
            };
            this.freeCameraHeading = fc.getOrientation().heading;
            this.freeCameraPitch = -Math.PI / 6;
        }
        if (this.mode === 'tower') this.setTowerPosition();
    }
    
    setMode(mode) { if (this.modes.includes(mode)) { this.mode = mode; this.modeIndex = this.modes.indexOf(mode); } }
    
    update(dt) {
        try {
            const fc = this.flightController;
            const pos = fc.getPositionCartographic();
            const orient = fc.getOrientation();
            const data = fc.getFlightData();
            const cartesian = Cesium.Cartesian3.fromRadians(pos.longitude, pos.latitude, pos.height);
            
            switch (this.mode) {
                case 'chase': this.updateChase(cartesian, orient, data, dt); break;
                case 'cockpit': this.updateCockpit(cartesian, orient, dt); break;
                case 'free': this.updateFree(dt); break;
                case 'topdown': this.updateTopDown(cartesian, orient, dt); break;
                case 'tower': this.updateTower(cartesian, dt); break;
            }
        } catch (e) {
            console.error('Camera update error:', e);
        }
    }
    
    updateChase(cartesian, orient, data, dt) {
        try {
            const q = this._eulerToQuat(orient.pitch, orient.heading, orient.roll);
            const forward = this._quatRotate(q, { x: 0, y: 0, z: -1 });
            const up = this._quatRotate(q, { x: 0, y: 1, z: 0 });
            
            const speedRatio = Math.min(1, data.groundspeed / 300);
            const dynamicDist = this.chaseDistance + speedRatio * this.chaseDistance * 0.5;
            
            const targetPos = {
                x: cartesian.x + forward.x * -dynamicDist + up.x * this.chaseHeight,
                y: cartesian.y + forward.y * -dynamicDist + up.y * this.chaseHeight,
                z: cartesian.z + forward.z * -dynamicDist + up.z * this.chaseHeight
            };
            
            this.camera.position.x += (targetPos.x - this.camera.position.x) * this.chaseDamping;
            this.camera.position.y += (targetPos.y - this.camera.position.y) * this.chaseDamping;
            this.camera.position.z += (targetPos.z - this.camera.position.z) * this.chaseDamping;
            
            const lookTarget = {
                x: cartesian.x + forward.x * 200 + up.x * this.chaseHeight * 0.5,
                y: cartesian.y + forward.y * 200 + up.y * this.chaseHeight * 0.5,
                z: cartesian.z + forward.z * 200 + up.z * this.chaseHeight * 0.5
            };
            
            const viewHeading = Math.atan2(lookTarget.y - this.camera.position.y, lookTarget.x - this.camera.position.x);
            const dx = lookTarget.x - this.camera.position.x;
            const dy = lookTarget.y - this.camera.position.y;
            const dz = lookTarget.z - this.camera.position.z;
            const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
            const viewPitch = -Math.asin(Math.max(-1, Math.min(1, dz / dist)));
            
            this.camera.setView({
                destination: new Cesium.Cartesian3(
                    this.camera.position.x,
                    this.camera.position.y,
                    this.camera.position.z
                ),
                orientation: {
                    heading: viewHeading,
                    pitch: viewPitch,
                    roll: orient.roll * 0.3
                }
            });
        } catch (e) {
            console.error('Camera chase error:', e);
        }
    }
    
    updateCockpit(cartesian, orient, dt) {
        try {
            const q = this._eulerToQuat(orient.pitch, orient.heading, orient.roll);
            const forward = this._quatRotate(q, { x: 0, y: 0, z: 1 });
            const up = this._quatRotate(q, { x: 0, y: 1, z: 0 });
            
            const cockpitPos = {
                x: cartesian.x + forward.x * 3 + up.x * 1.5,
                y: cartesian.y + forward.y * 3 + up.y * 1.5,
                z: cartesian.z + forward.z * 3 + up.z * 1.5
            };
            
            this.camera.setView({
                destination: new Cesium.Cartesian3(cockpitPos.x, cockpitPos.y, cockpitPos.z),
                orientation: {
                    heading: orient.heading,
                    pitch: orient.pitch,
                    roll: orient.roll
                }
            });
        } catch (e) {
            console.error('Camera cockpit error:', e);
        }
    }
    
    updateFree(dt) {
        try {
            const speed = 120 * dt;
            const R = 6371000;
            
            if (this.inputHandler.mouse.rightDown) {
                this.freeCameraHeading += this.inputHandler.mouse.dx * 2;
                this.freeCameraPitch -= this.inputHandler.mouse.dy * 2;
                this.freeCameraPitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.freeCameraPitch));
            }
            
            const h = this.freeCameraHeading;
            const p = this.freeCameraPitch;
            const forwardEast = Math.sin(h) * Math.cos(p);
            const forwardNorth = Math.cos(h) * Math.cos(p);
            const forwardUp = Math.sin(p);
            const rightEast = Math.cos(h);
            const rightNorth = -Math.sin(h);
            
            let dEast = 0, dNorth = 0, dUp = 0;
            
            const keys = this.inputHandler.keys;
            if (keys['KeyW']) {
                dEast += forwardEast * speed;
                dNorth += forwardNorth * speed;
                dUp += forwardUp * speed;
            }
            if (keys['KeyS']) {
                dEast -= forwardEast * speed;
                dNorth -= forwardNorth * speed;
                dUp -= forwardUp * speed;
            }
            if (keys['KeyA']) {
                dEast -= rightEast * speed;
                dNorth -= rightNorth * speed;
            }
            if (keys['KeyD']) {
                dEast += rightEast * speed;
                dNorth += rightNorth * speed;
            }
            
            if (this.freeCameraPos && (dEast !== 0 || dNorth !== 0 || dUp !== 0)) {
                const lat = this.freeCameraPos.latitude;
                this.freeCameraPos.latitude += dNorth / R;
                this.freeCameraPos.longitude += dEast / (R * Math.cos(lat));
                this.freeCameraPos.height = Math.max(10, this.freeCameraPos.height + dUp);
            }
            
            if (this.freeCameraPos) {
                const cartesian = Cesium.Cartesian3.fromRadians(
                    this.freeCameraPos.longitude,
                    this.freeCameraPos.latitude,
                    this.freeCameraPos.height
                );
                this.camera.setView({
                    destination: cartesian,
                    orientation: {
                        heading: this.freeCameraHeading,
                        pitch: this.freeCameraPitch,
                        roll: 0
                    }
                });
            }
        } catch (e) {
            console.error('Camera free error:', e);
        }
    }
    
    updateTopDown(cartesian, orient, dt) {
        try {
            this.camera.setView({
                destination: new Cesium.Cartesian3(cartesian.x, cartesian.y, cartesian.z + 500),
                orientation: {
                    heading: orient.heading,
                    pitch: -Math.PI / 2,
                    roll: 0
                }
            });
        } catch (e) {
            console.error('Camera topdown error:', e);
        }
    }
    
    setTowerPosition() {
        try {
            const pos = this.flightController.getPositionCartographic();
            this.towerPosition = Cesium.Cartesian3.fromRadians(
                pos.longitude, pos.latitude, pos.height + 50
            );
        } catch (e) {
            console.error('Camera tower setup error:', e);
        }
    }
    
    updateTower(cartesian, dt) {
        try {
            if (!this.towerPosition) this.setTowerPosition();
            const heading = Math.atan2(cartesian.y - this.towerPosition.y, cartesian.x - this.towerPosition.x);
            this.camera.setView({
                destination: this.towerPosition,
                orientation: {
                    heading: heading,
                    pitch: -Math.PI / 6,
                    roll: 0
                }
            });
        } catch (e) {
            console.error('Camera tower error:', e);
        }
    }
    
    _eulerToQuat(pitch, heading, roll) {
        try {
            const cr = Math.cos(roll * 0.5), sr = Math.sin(roll * 0.5);
            const cp = Math.cos(pitch * 0.5), sp = Math.sin(pitch * 0.5);
            const cy = Math.cos(heading * 0.5), sy = Math.sin(heading * 0.5);
            return {
                w: cr*cp*cy + sr*sp*sy,
                x: sr*cp*cy - cr*sp*sy,
                y: cr*sp*cy + sr*cp*sy,
                z: cr*cp*sy - sr*sp*cy
            };
        } catch (e) {
            console.error('Quaternion error:', e);
            return { w: 1, x: 0, y: 0, z: 0 };
        }
    }
    
    _quatRotate(q, v) {
        try {
            const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
            const tx = 2 * (qy * v.z - qz * v.y);
            const ty = 2 * (qz * v.x - qx * v.z);
            const tz = 2 * (qx * v.y - qy * v.x);
            return { 
                x: v.x + qw * tx + qy * tz - qz * ty, 
                y: v.y + qw * ty + qz * tx - qx * tz, 
                z: v.z + qw * tz + qx * ty - qy * tx 
            };
        } catch (e) {
            console.error('Quat rotate error:', e);
            return v;
        }
    }
}
