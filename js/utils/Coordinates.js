export class Coordinates {
    static WGS84_A = 6378137.0;
    static WGS84_B = 6356752.314245;
    static WGS84_E2 = 1 - (Coordinates.WGS84_B**2) / (Coordinates.WGS84_A**2);
    
    static geodeticToEcef(lat, lon, h) {
        const sinLat = Math.sin(lat), cosLat = Math.cos(lat);
        const sinLon = Math.sin(lon), cosLon = Math.cos(lon);
        const N = Coordinates.WGS84_A / Math.sqrt(1 - Coordinates.WGS84_E2 * sinLat**2);
        return {
            x: (N + h) * cosLat * cosLon,
            y: (N + h) * cosLat * sinLon,
            z: (N * (1 - Coordinates.WGS84_E2) + h) * sinLat
        };
    }
    
    static distance(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
        return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    }
}
