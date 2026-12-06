export class InputHandler {
    constructor() {
        this.keys = {};
        this.mouse = { x: 0, y: 0, dx: 0, dy: 0, rightDown: false };
        this.gamepad = null;
        this.targetThrottle = 0.3;
        this.onThrottleChange = null;
        this.airBrake = false;
        
        this.bindEvents();
    }
    
    bindEvents() {
        window.addEventListener('keydown', (e) => {
            this.keys[e.code] = true;
            this.handleKeyPress(e.code);
        });
        window.addEventListener('keyup', (e) => this.keys[e.code] = false);
        
        document.addEventListener('mousedown', (e) => {
            if (e.button === 2) {
                e.preventDefault();
                this.mouse.rightDown = true;
                document.body.style.cursor = 'none';
                document.getElementById('crosshair').classList.add('active');
            }
        });
        document.addEventListener('mouseup', (e) => {
            if (e.button === 2) {
                this.mouse.rightDown = false;
                document.body.style.cursor = '';
                document.getElementById('crosshair').classList.remove('active');
                this.mouse.dx = 0; this.mouse.dy = 0;
            }
        });
        document.addEventListener('mousemove', (e) => {
            if (this.mouse.rightDown) {
                this.mouse.dx = e.movementX * 0.002;
                this.mouse.dy = e.movementY * 0.002;
            }
        });
        document.addEventListener('contextmenu', (e) => e.preventDefault());
        
        document.addEventListener('wheel', (e) => {
            if (this.mouse.rightDown) {
                e.preventDefault();
                this.adjustThrottle(e.deltaY > 0 ? -0.05 : 0.05);
            }
        }, { passive: false });
        
        window.addEventListener('gamepadconnected', (e) => {
            this.gamepad = e.gamepad;
            console.log('🎮 Gamepad:', e.gamepad.id);
        });
        window.addEventListener('gamepaddisconnected', () => this.gamepad = null);
    }
    
    handleKeyPress(code) {
        switch (code) {
            case 'KeyC': window.dispatchEvent(new CustomEvent('cameraCycle')); break;
            case 'KeyR': window.flightSim?.reset?.(); break;
            case 'Equal': case 'NumpadAdd': this.adjustTimeScale(0.5); break;
            case 'Minus': case 'NumpadSubtract': this.adjustTimeScale(-0.5); break;
            case 'Space': this.airBrake = true; break;
        }
    }
    
    getInputState() {
        let pitch = 0, roll = 0, yaw = 0;
        
        if (this.keys['KeyW'] || this.keys['ArrowUp']) pitch -= 1;
        if (this.keys['KeyS'] || this.keys['ArrowDown']) pitch += 1;
        if (this.keys['KeyA'] || this.keys['ArrowLeft']) roll -= 1;
        if (this.keys['KeyD'] || this.keys['ArrowRight']) roll += 1;
        if (this.keys['KeyQ']) yaw -= 1;
        if (this.keys['KeyE']) yaw += 1;
        
        if (this.keys['ShiftLeft'] || this.keys['ShiftRight']) this.adjustThrottle(0.01);
        if (this.keys['ControlLeft'] || this.keys['ControlRight']) this.adjustThrottle(-0.01);
        
        if (this.mouse.rightDown) {
            pitch -= this.mouse.dy * 50;
            roll += this.mouse.dx * 50;
            this.mouse.dx *= 0.9; this.mouse.dy *= 0.9;
        }
        
        this.pollGamepad();
        if (this.gamepad) {
            const gp = this.gamepad;
            pitch -= gp.axes[1] || 0;
            roll += gp.axes[0] || 0;
            yaw += gp.axes[2] || 0;
            const throttleAxis = gp.axes[5] || 0;
            this.targetThrottle = (throttleAxis + 1) / 2;
            if (this.onThrottleChange) this.onThrottleChange(this.targetThrottle);
        }
        
        return {
            pitch: Math.max(-1, Math.min(1, pitch)),
            roll: Math.max(-1, Math.min(1, roll)),
            yaw: Math.max(-1, Math.min(1, yaw))
        };
    }
    
    adjustThrottle(delta) {
        this.targetThrottle = Math.max(0, Math.min(1, this.targetThrottle + delta));
        if (this.onThrottleChange) this.onThrottleChange(this.targetThrottle);
    }
    
    pollGamepad() {
        if (this.gamepad) this.gamepad = navigator.getGamepads()[this.gamepad.index];
    }
    
    adjustTimeScale(delta) {
        const viewer = window.flightSim?.getViewer();
        if (viewer) viewer.clock.multiplier = Math.max(0.1, Math.min(10, viewer.clock.multiplier + delta));
    }
}
