export class FlightController {
    constructor(specs) {
        this.specs = specs;
        this.position = { longitude: 0, latitude: 0, height: 0 };
        this.velocity = { x: 0, y: 0, z: 0 };
        this.orientation = { heading: 0, pitch: 0, roll: 0 };
        this.angularVelocity = { x: 0, y: 0, z: 0 };
        this.throttle = 0.3;
        this.targetThrottle = 0.3;
        this.forces = { x: 0, y: 0, z: 0 };
        this.torque = { x: 0, y: 0, z: 0 };
        
        this.G = 6.67430e-11;
        this.EARTH_MASS = 5.972e24;
        this.EARTH_RADIUS = 6371000;
        this.DEG2RAD = Math.PI / 180;
        this.RAD2DEG = 180 / Math.PI;
        this.airDensity = 1.225;
        this.windVelocity = { x: 0, y: 0, z: 0 };
        
        this.ecefToLocal = this._identityMatrix();
        this.localToEcef = this._identityMatrix();
    }
    
    _identityMatrix() {
        return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    }
    
    _multiplyMatrixVector(m, v) {
        return {
            x: m[0]*v.x + m[4]*v.y + m[8]*v.z,
            y: m[1]*v.x + m[5]*v.y + m[9]*v.z,
            z: m[2]*v.x + m[6]*v.y + m[10]*v.z
        };
    }
    
    _multiplyMatrixMatrix(a, b) {
        const r = new Array(16);
        for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 4; j++) {
                r[i + j*4] = a[i]*b[j*4] + a[i+4]*b[j*4+1] + a[i+8]*b[j*4+2] + a[i+12]*b[j*4+3];
            }
        }
        return r;
    }
    
    _transposeMatrix(m) {
        return [m[0],m[4],m[8],m[12], m[1],m[5],m[9],m[13], m[2],m[6],m[10],m[14], m[3],m[7],m[11],m[15]];
    }
    
    setPosition({ longitude, latitude, height }) {
        this.position.longitude = longitude * this.DEG2RAD;
        this.position.latitude = latitude * this.DEG2RAD;
        this.position.height = height;
        this.updateTransformMatrices();
    }
    
    setVelocity(ecefVelocity) {
        this.velocity = { ...ecefVelocity };
    }
    
    setThrottle(value) {
        this.targetThrottle = Math.max(0, Math.min(1, value));
    }
    
    updateTransformMatrices() {
        const cosLat = Math.cos(this.position.latitude);
        const sinLat = Math.sin(this.position.latitude);
        const cosLon = Math.cos(this.position.longitude);
        const sinLon = Math.sin(this.position.longitude);
        
        this.localToEcef = [
            -sinLon, -sinLat*cosLon, cosLat*cosLon, 0,
            cosLon, -sinLat*sinLon, cosLat*sinLon, 0,
            0, cosLat, sinLat, 0,
            0, 0, 0, 1
        ];
        this.ecefToLocal = this._transposeMatrix(this.localToEcef);
    }
    
    update(dt, input) {
        this.throttle += (this.targetThrottle - this.throttle) * Math.min(dt * 2, 1);
        this.updateAtmosphere();
        this.calculateForces(input);
        this.integratePhysics(dt);
        this.updateTransformMatrices();
    }
    
    updateAtmosphere() {
        const h = this.position.height;
        if (h <= 11000) {
            const T = 288.15 - 0.0065 * h;
            const p = 101325 * Math.pow(T / 288.15, 5.255);
            this.airDensity = p / (287.05 * T);
        } else if (h <= 20000) {
            const T = 216.65;
            const p = 22632 * Math.exp(-0.0001577 * (h - 11000));
            this.airDensity = p / (287.05 * T);
        } else {
            this.airDensity = 0.088;
        }
    }
    
    calculateForces(input) {
        const velLocal = this.getLocalVelocity();
        const airspeed = Math.sqrt(velLocal.x**2 + velLocal.y**2 + velLocal.z**2);
        
        if (airspeed < 0.1) {
            this.forces = { x: 0, y: 0, z: 0 };
            this.torque = { x: 0, y: 0, z: 0 };
            return;
        }
        
        const aoa = Math.atan2(-velLocal.y, velLocal.z);
        const sideslip = Math.atan2(velLocal.x, velLocal.z);
        const q = 0.5 * this.airDensity * airspeed * airspeed;
        const S = this.specs.wingArea;
        const b = this.specs.wingSpan;
        const c = S / b;
        
        const CL = this.getCL(aoa);
        const CD = this.specs.CD0 + (CL * CL) / (Math.PI * this.specs.aspectRatio);
        
        const lift = q * S * CL;
        const drag = q * S * CD;
        const thrust = this.specs.maxThrust * this.throttle;
        
        const forward = { x: 0, y: 0, z: 1 };
        const up = { x: 0, y: 1, z: 0 };
        const right = { x: 1, y: 0, z: 0 };
        
        const velDir = this._normalize(velLocal);
        const liftDir = this._normalize(this._cross(velDir, right));
        
        this.forces = { x: 0, y: 0, z: 0 };
        this._addScaled(this.forces, liftDir, lift);
        this._addScaled(this.forces, forward, thrust);
        this._addScaled(this.forces, velDir, -drag);
        
        this.forces = this._multiplyMatrixVector(this.localToEcef, this.forces);
        
        const posEcef = this._cartographicToEcef(this.position);
        const gravityDir = this._normalize({ x: -posEcef.x, y: -posEcef.y, z: -posEcef.z });
        this._addScaled(this.forces, gravityDir, -this.specs.mass * 9.81);
        
        this.calculateTorque(q, S, b, c, aoa, sideslip, input, airspeed);
    }
    
    getCL(aoa) {
        const aoaDeg = aoa * this.RAD2DEG;
        const stallAoA = 16;
        if (Math.abs(aoaDeg) < stallAoA) {
            return this.specs.CLmax * Math.sin(2 * aoa);
        } else {
            const factor = Math.max(0.1, 1 - (Math.abs(aoaDeg) - stallAoA) / 40);
            return this.specs.CLmax * Math.sin(2 * aoa) * factor;
        }
    }
    
    calculateTorque(q, S, b, c, aoa, sideslip, input, airspeed) {
        const pitchControl = (input.pitch || 0) * this.specs.pitchPower;
        const rollControl = (input.roll || 0) * this.specs.rollPower;
        const yawControl = (input.yaw || 0) * this.specs.yawPower;
        
        const sasPitch = -this.angularVelocity.y * this.specs.stabilityPitch * q * S * c;
        const sasRoll = -this.angularVelocity.z * this.specs.stabilityRoll * q * S * b;
        const sasYaw = -this.angularVelocity.x * this.specs.stabilityYaw * q * S * b;
        
        const dampingPitch = -this.angularVelocity.y * airspeed * 50;
        const dampingRoll = -this.angularVelocity.z * airspeed * 40;
        const dampingYaw = -this.angularVelocity.x * airspeed * 20;
        
        const propWashYaw = this.throttle * this.specs.maxThrust * 0.001;
        
        this.torque = {
            x: pitchControl + sasPitch + dampingPitch,
            y: yawControl + sasYaw + dampingYaw + propWashYaw,
            z: rollControl + sasRoll + dampingRoll
        };
    }
    
    integratePhysics(dt) {
        const accel = { 
            x: this.forces.x / this.specs.mass,
            y: this.forces.y / this.specs.mass,
            z: this.forces.z / this.specs.mass
        };
        
        this.velocity.x += accel.x * dt;
        this.velocity.y += accel.y * dt;
        this.velocity.z += accel.z * dt;
        
        const posEcef = this._cartographicToEcef(this.position);
        posEcef.x += this.velocity.x * dt;
        posEcef.y += this.velocity.y * dt;
        posEcef.z += this.velocity.z * dt;
        
        this._ecefToCartographic(posEcef);
        this.updateOrientation(dt);
    }
    
    _cartographicToEcef(pos) {
        const cosLat = Math.cos(pos.latitude);
        const sinLat = Math.sin(pos.latitude);
        const cosLon = Math.cos(pos.longitude);
        const sinLon = Math.sin(pos.longitude);
        const R = this.EARTH_RADIUS + pos.height;
        return {
            x: R * cosLat * cosLon,
            y: R * cosLat * sinLon,
            z: R * sinLat
        };
    }
    
    _ecefToCartographic(ecef) {
        const lon = Math.atan2(ecef.y, ecef.x);
        const p = Math.sqrt(ecef.x**2 + ecef.y**2);
        let lat = Math.atan2(ecef.z, p * 0.9933);
        let h = 0;
        for (let i = 0; i < 5; i++) {
            const sinLat = Math.sin(lat);
            const N = this.EARTH_RADIUS / Math.sqrt(1 - (1 - (this.EARTH_RADIUS/6356752.314245)**2) * sinLat * sinLat);
            h = p / Math.cos(lat) - N;
            lat = Math.atan2(ecef.z, p * (1 - (1 - (this.EARTH_RADIUS/6356752.314245)**2) * N / (N + h)));
        }
        this.position.longitude = lon;
        this.position.latitude = lat;
        this.position.height = Math.max(0, h);
    }
    
    updateOrientation(dt) {
        const Ixx = this.specs.mass * this.specs.wingSpan**2 / 12;
        const Iyy = this.specs.mass * (this.specs.wingSpan**2 + 100) / 12;
        const Izz = Ixx;
        
        const alpha = {
            x: this.torque.x / Ixx,
            y: this.torque.y / Iyy,
            z: this.torque.z / Izz
        };
        
        this.angularVelocity.x += alpha.x * dt;
        this.angularVelocity.y += alpha.y * dt;
        this.angularVelocity.z += alpha.z * dt;
        
        const qw = 1;
        const qx = this.angularVelocity.x * dt * 0.5;
        const qy = this.angularVelocity.y * dt * 0.5;
        const qz = this.angularVelocity.z * dt * 0.5;
        const qlen = Math.sqrt(qw*qw + qx*qx + qy*qy + qz*qz);
        
        const cr = Math.cos(this.orientation.roll * 0.5);
        const sr = Math.sin(this.orientation.roll * 0.5);
        const cp = Math.cos(this.orientation.pitch * 0.5);
        const sp = Math.sin(this.orientation.pitch * 0.5);
        const cy = Math.cos(this.orientation.heading * 0.5);
        const sy = Math.sin(this.orientation.heading * 0.5);
        
        let cw = cr * cp * cy + sr * sp * sy;
        let cx = sr * cp * cy - cr * sp * sy;
        let cy2 = cr * sp * cy + sr * cp * sy;
        let cz = cr * cp * sy - sr * sp * cy;
        
        const nw = cw*qw - cx*qx - cy2*qy - cz*qz;
        const nx = cw*qx + cx*qw + cy2*qz - cz*qy;
        const ny = cw*qy - cx*qz + cy2*qw + cz*qx;
        const nz = cw*qz + cx*qy - cy2*qx + cz*qw;
        
        this.orientation.roll = Math.atan2(2*(nw*nx + ny*nz), 1 - 2*(nx*nx + ny*ny));
        this.orientation.pitch = Math.asin(2*(nw*ny - nz*nx));
        this.orientation.heading = Math.atan2(2*(nw*nz + nx*ny), 1 - 2*(ny*ny + nz*nz));
        
        this.orientation.heading = (this.orientation.heading + 2*Math.PI) % (2*Math.PI);
    }
    
    getLocalVelocity() {
        return this._multiplyMatrixVector(this.ecefToLocal, this.velocity);
    }
    
    getFlightData() {
        const velLocal = this.getLocalVelocity();
        const airspeed = Math.sqrt(velLocal.x**2 + velLocal.y**2 + velLocal.z**2);
        const groundspeed = Math.sqrt(this.velocity.x**2 + this.velocity.y**2 + this.velocity.z**2);
        const verticalSpeed = velLocal.y;
        const forceMag = Math.sqrt(this.forces.x**2 + this.forces.y**2 + this.forces.z**2);
        
        return {
            airspeed: airspeed * 3.6,
            groundspeed: groundspeed * 3.6,
            verticalSpeed: verticalSpeed * 60 * 3.28084,
            altitude: this.position.height * 3.28084,
            heading: this.orientation.heading * this.RAD2DEG,
            pitch: this.orientation.pitch * this.RAD2DEG,
            roll: this.orientation.roll * this.RAD2DEG,
            throttle: this.throttle,
            gForce: forceMag / (this.specs.mass * 9.81),
            aoa: Math.atan2(-velLocal.y, velLocal.z) * this.RAD2DEG,
            position: {
                lat: this.position.latitude * this.RAD2DEG,
                lon: this.position.longitude * this.RAD2DEG
            }
        };
    }
    
    getPositionCartographic() {
        return {
            longitude: this.position.longitude,
            latitude: this.position.latitude,
            height: this.position.height
        };
    }
    
    getOrientation() {
        return {
            heading: this.orientation.heading,
            pitch: this.orientation.pitch,
            roll: this.orientation.roll
        };
    }
    
    checkGroundCollision(groundHeight) {
        const heightAboveGround = this.position.height - groundHeight;
        return heightAboveGround < 5;
    }
    
    _normalize(v) { const l = Math.sqrt(v.x**2+v.y**2+v.z**2); return l>0?{x:v.x/l,y:v.y/l,z:v.z/l}:{x:0,y:0,z:0}; }
    _cross(a, b) { return { x: a.y*b.z - a.z*b.y, y: a.z*b.x - a.x*b.z, z: a.x*b.y - a.y*b.x }; }
    _addScaled(target, source, scale) { target.x += source.x*scale; target.y += source.y*scale; target.z += source.z*scale; }
}
