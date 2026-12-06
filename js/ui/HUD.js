export class HUD {
    constructor() {
        this.els = {
            airspeed: document.getElementById('airspeed'),
            groundspeed: document.getElementById('groundspeed'),
            altitude: document.getElementById('altitude'),
            vs: document.getElementById('vs'),
            heading: document.getElementById('heading'),
            throttleFill: document.getElementById('throttleFill'),
            throttleVal: document.getElementById('throttleVal'),
            gforce: document.getElementById('gforce'),
            aoa: document.getElementById('aoa'),
            position: document.getElementById('position'),
            attitudeInner: document.getElementById('attitudeInner'),
            rollIndicator: document.getElementById('rollIndicator'),
            compassRose: document.getElementById('compassRose'),
            pitchLadder: document.getElementById('pitchLadder'),
            cameraMode: document.getElementById('cameraMode'),
        };
        this.lastVs = 0;
        this.compassTickWidth = 40;
        
        this.createPitchLadder();
        this.createRollScale();
        this.createCompassRose();
    }
    
    createPitchLadder() {
        const ladder = this.els.pitchLadder;
        if (!ladder) return;
        for (let pitch = -90; pitch <= 90; pitch += 5) {
            if (pitch === 0) continue;
            const mark = document.createElement('div');
            mark.className = 'pitch-mark' + (pitch % 10 === 0 ? ' major' : '');
            mark.dataset.val = pitch > 0 ? `+${pitch}` : pitch;
            mark.style.top = `calc(50% + ${pitch * 2}px)`;
            ladder.appendChild(mark);
        }
    }
    
    createRollScale() {
        const scale = document.getElementById('rollScale');
        if (!scale) return;
        const angles = [-60, -30, -15, 0, 15, 30, 60];
        angles.forEach((angle, i) => {
            const tick = document.createElement('div');
            tick.className = 'roll-tick' + ([-60, -30, 30, 60].includes(angle) ? ' major' : '');
            tick.style.transform = `translateX(-50%) rotate(${angle}deg) translateY(-80px)`;
            scale.appendChild(tick);
        });
    }
    
    createCompassRose() {
        const rose = this.els.compassRose;
        if (!rose) return;
        for (let h = 0; h < 360; h += 5) {
            const tick = document.createElement('div');
            tick.className = 'compass-tick' + (h % 30 === 0 ? ' major' : '');
            if (h % 30 === 0) {
                const dir = h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : '';
                tick.textContent = String(h === 0 ? 360 : h).padStart(3, '0');
                tick.dataset.dir = dir;
            }
            rose.appendChild(tick);
        }
    }
    
    update(data, cameraController, isCrashed = false) {
        this.updateDigital(data, isCrashed);
        this.updateAttitude(data);
        this.updateCompass(data);
        this.updateThrottle(data);
        this.updateCameraMode(cameraController);
    }
    
    updateDigital(d, isCrashed = false) {
        this.set('airspeed', Math.round(d.airspeed / 1.852));
        this.set('groundspeed', Math.round(d.groundspeed / 1.852));
        this.set('altitude', Math.round(d.altitude));
        
        this.lastVs = this.lastVs * 0.9 + d.verticalSpeed * 0.1;
        this.set('vs', (this.lastVs >= 0 ? '+' : '') + Math.round(this.lastVs));
        this.setClass('vs', Math.abs(this.lastVs) > 2000 ? 'warning' : '');
        
        this.set('heading', String(Math.round(d.heading)).padStart(3, '0'));
        
        this.set('gforce', d.gForce.toFixed(1));
        this.setClass('gforce', d.gForce > 4 ? 'danger' : d.gForce > 3 ? 'warning' : '');
        
        this.set('aoa', d.aoa.toFixed(1));
        this.setClass('aoa', Math.abs(d.aoa) > 12 ? 'danger' : Math.abs(d.aoa) > 10 ? 'warning' : '');
        
        if (isCrashed) {
            this.els.position.textContent = 'CRASHED! Press R to reset';
            this.setClass('position', 'danger');
        } else {
            this.els.position.textContent = `N ${Math.abs(d.position.lat).toFixed(4)}° ${d.position.lat>=0?'N':'S'}  E ${Math.abs(d.position.lon).toFixed(4)}° ${d.position.lon>=0?'E':'W'}`;
            this.setClass('position', '');
        }
    }
    
    updateAttitude(d) {
        this.els.attitudeInner.style.transform = `rotate(${d.roll}deg)`;
        this.els.rollIndicator.style.transform = `rotate(${d.roll}deg)`;
        const pitchOffset = Math.max(-160, Math.min(160, d.pitch * 2));
        this.els.pitchLadder.style.transform = `translateY(${pitchOffset}px)`;
    }
    
    updateCompass(d) {
        const offset = -d.heading * (this.compassTickWidth / 5);
        this.els.compassRose.style.transform = `translateX(${offset}px)`;
    }
    
    updateThrottle(d) {
        const pct = d.throttle * 100;
        this.els.throttleFill.style.height = `${pct}%`;
        this.set('throttleVal', Math.round(pct) + '%');
    }
    
    updateCameraMode(cameraController) {
        if (this.els.cameraMode && cameraController) {
            const modeNames = {
                'chase': 'CHASE',
                'cockpit': 'COCKPIT',
                'free': 'FREE',
                'topdown': 'TOP-DOWN',
                'tower': 'TOWER'
            };
            this.els.cameraMode.textContent = modeNames[cameraController.mode] || cameraController.mode.toUpperCase();
        }
    }
    
    set(id, val) { if (this.els[id]) this.els[id].textContent = val; }
    setClass(id, cls) { if (this.els[id]) this.els[id].className = 'value' + (cls ? ' ' + cls : ''); }
}
