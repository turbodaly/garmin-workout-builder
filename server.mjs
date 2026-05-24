import { Encoder } from '@garmin/fitsdk';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

// Load environment variables
function loadEnv() {
    const envPath = path.join(__dirname, '.env');
    const env = {};
    if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8');
        content.split('\n').forEach(line => {
            const [key, ...vals] = line.split('=');
            if (key && vals.length) env[key.trim()] = vals.join('=').trim();
        });
    }
    return env;
}

function saveEnv(env) {
    const envPath = path.join(__dirname, '.env');
    const content = Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n');
    fs.writeFileSync(envPath, content);
}

let ENV = loadEnv();

// Strava API helpers
const STRAVA_AUTH_URL = 'https://www.strava.com/oauth/authorize';
const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
const STRAVA_API_BASE = 'https://www.strava.com/api/v3';

function httpsRequest(url, options = {}, postData = null) {
    return new Promise((resolve, reject) => {
        const req = https.request(url, options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch {
                    resolve(data);
                }
            });
        });
        req.on('error', reject);
        if (postData) req.write(postData);
        req.end();
    });
}

async function stravaRequest(endpoint) {
    ENV = loadEnv();
    const url = `${STRAVA_API_BASE}${endpoint}`;
    return httpsRequest(url, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${ENV.STRAVA_ACCESS_TOKEN}` }
    });
}

async function refreshStravaToken() {
    ENV = loadEnv();
    const params = new URLSearchParams({
        client_id: ENV.STRAVA_CLIENT_ID,
        client_secret: ENV.STRAVA_CLIENT_SECRET,
        grant_type: 'refresh_token',
        refresh_token: ENV.STRAVA_REFRESH_TOKEN
    });

    const result = await httpsRequest(STRAVA_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    }, params.toString());

    if (result.access_token) {
        ENV.STRAVA_ACCESS_TOKEN = result.access_token;
        ENV.STRAVA_REFRESH_TOKEN = result.refresh_token;
        saveEnv(ENV);
        return true;
    }
    return false;
}

async function exchangeStravaCode(code) {
    ENV = loadEnv();
    const params = new URLSearchParams({
        client_id: ENV.STRAVA_CLIENT_ID,
        client_secret: ENV.STRAVA_CLIENT_SECRET,
        code: code,
        grant_type: 'authorization_code'
    });

    const result = await httpsRequest(STRAVA_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    }, params.toString());

    if (result.access_token) {
        ENV.STRAVA_ACCESS_TOKEN = result.access_token;
        ENV.STRAVA_REFRESH_TOKEN = result.refresh_token;
        saveEnv(ENV);
        return { success: true, athlete: result.athlete };
    }
    return { success: false, error: result.message };
}

// Analyze training data
function analyzeTraining(activities) {
    const now = Date.now();
    const weekMs = 7 * 24 * 60 * 60 * 1000;

    const thisWeek = activities.filter(a => (now - new Date(a.start_date).getTime()) < weekMs);
    const lastWeek = activities.filter(a => {
        const age = now - new Date(a.start_date).getTime();
        return age >= weekMs && age < weekMs * 2;
    });

    const sumDuration = (acts) => acts.reduce((s, a) => s + (a.moving_time || 0), 0);
    const sumDistance = (acts) => acts.reduce((s, a) => s + (a.distance || 0), 0);
    const avgHR = (acts) => {
        const withHR = acts.filter(a => a.average_heartrate);
        if (!withHR.length) return null;
        return Math.round(withHR.reduce((s, a) => s + a.average_heartrate, 0) / withHR.length);
    };

    const thisWeekDuration = sumDuration(thisWeek);
    const lastWeekDuration = sumDuration(lastWeek);
    const loadChange = lastWeekDuration ? ((thisWeekDuration - lastWeekDuration) / lastWeekDuration * 100) : 0;

    // Determine training status
    let status = 'balanced';
    let suggestion = 'zone2';
    let message = '';

    const recentRuns = thisWeek.filter(a => a.type === 'Run');
    const lastActivity = activities[0];
    const hoursSinceLastActivity = lastActivity
        ? (now - new Date(lastActivity.start_date).getTime()) / (1000 * 60 * 60)
        : 999;

    if (loadChange > 30) {
        status = 'high_load';
        suggestion = 'lsd';
        message = 'Training load increased significantly. Consider an easy session for recovery.';
    } else if (loadChange < -20 && lastWeekDuration > 0) {
        status = 'low_load';
        suggestion = 'intervals';
        message = 'Training load is down. Good time for a harder session if feeling fresh.';
    } else if (hoursSinceLastActivity > 72) {
        status = 'rested';
        suggestion = 'tempo';
        message = "Well rested! You could push a tempo or interval session.";
    } else if (hoursSinceLastActivity < 24) {
        status = 'recent';
        suggestion = 'zone2';
        message = 'Recent activity detected. Zone 2 recommended for active recovery.';
    } else {
        message = 'Training load looks balanced. Zone 2 maintains your aerobic base.';
    }

    return {
        thisWeek: {
            activities: thisWeek.length,
            duration: Math.round(thisWeekDuration / 60),
            distance: Math.round(sumDistance(thisWeek) / 1000 * 10) / 10,
            avgHR: avgHR(thisWeek)
        },
        lastWeek: {
            activities: lastWeek.length,
            duration: Math.round(lastWeekDuration / 60),
            distance: Math.round(sumDistance(lastWeek) / 1000 * 10) / 10,
            avgHR: avgHR(lastWeek)
        },
        loadChange: Math.round(loadChange),
        status,
        suggestion,
        message,
        hoursSinceLastActivity: Math.round(hoursSinceLastActivity),
        recentActivities: activities.slice(0, 5).map(a => ({
            name: a.name,
            type: a.type,
            date: a.start_date,
            duration: Math.round(a.moving_time / 60),
            distance: Math.round(a.distance / 1000 * 10) / 10,
            avgHR: a.average_heartrate,
            maxHR: a.max_heartrate
        }))
    };
}

// Find Garmin device on any drive letter
function findGarminDrive() {
    const drives = ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
    for (const drive of drives) {
        const garminPath = `${drive}:/GARMIN`;
        try {
            if (fs.existsSync(garminPath)) {
                return drive;
            }
        } catch {}
    }
    return null;
}

function isGarminConnected() {
    return findGarminDrive() !== null;
}

function getGarminNewFilesPath() {
    const drive = findGarminDrive();
    return drive ? `${drive}:/GARMIN/NewFiles` : null;
}

// HR Zones calculation
function getZones(maxHR) {
    return {
        1: { low: Math.round(maxHR * 0.50), high: Math.round(maxHR * 0.60) },
        2: { low: Math.round(maxHR * 0.60), high: Math.round(maxHR * 0.70) },
        3: { low: Math.round(maxHR * 0.70), high: Math.round(maxHR * 0.80) },
        4: { low: Math.round(maxHR * 0.80), high: Math.round(maxHR * 0.90) },
        5: { low: Math.round(maxHR * 0.90), high: maxHR }
    };
}

const activityMap = {
    treadmill: { sport: 1, subSport: 1 },
    outdoor_run: { sport: 1, subSport: 0 },
    indoor_bike: { sport: 2, subSport: 6 },
    outdoor_bike: { sport: 2, subSport: 0 }
};

function generateWorkout(config) {
    const { type, activity, maxHR, duration, name, workInterval, restInterval, repeats, targetZone } = config;
    const zones = getZones(maxHR);
    const activityInfo = activityMap[activity] || activityMap.treadmill;

    const encoder = new Encoder();
    const FIT_EPOCH = Date.UTC(1989, 11, 31, 0, 0, 0) / 1000;
    const fitTimestamp = Math.floor(Date.now() / 1000) - FIT_EPOCH;

    let steps = [];
    let workoutName = name;

    switch (type) {
        case 'zone2':
            workoutName = workoutName || `Zone2_${duration}min`;
            steps = [
                { name: 'Warmup', duration: 5, intensity: 2, targetType: 2 },
                { name: 'Zone 2', duration: duration - 10, intensity: 0, targetType: 1, zone: 2 },
                { name: 'Cooldown', duration: 5, intensity: 3, targetType: 2 }
            ];
            break;
        case 'intervals':
            workoutName = workoutName || `Intervals_${repeats}x${workInterval}`;
            steps = [{ name: 'Warmup', duration: 5, intensity: 2, targetType: 2 }];
            for (let i = 0; i < repeats; i++) {
                steps.push({ name: `Hard ${i + 1}`, duration: workInterval, intensity: 5, targetType: 1, zone: 4 });
                if (i < repeats - 1) {
                    steps.push({ name: 'Recovery', duration: restInterval, intensity: 4, targetType: 1, zone: 1 });
                }
            }
            steps.push({ name: 'Cooldown', duration: 5, intensity: 3, targetType: 2 });
            break;
        case 'tempo':
            const tempoTime = Math.max(duration - 15, 10);
            workoutName = workoutName || `Tempo_${tempoTime}min`;
            steps = [
                { name: 'Warmup', duration: 10, intensity: 2, targetType: 2 },
                { name: 'Tempo', duration: tempoTime, intensity: 0, targetType: 1, zone: 3 },
                { name: 'Cooldown', duration: 5, intensity: 3, targetType: 2 }
            ];
            break;
        case 'lsd':
            workoutName = workoutName || `LSD_${duration}min`;
            steps = [
                { name: 'Warmup', duration: 5, intensity: 2, targetType: 2 },
                { name: 'Easy Run', duration: duration - 10, intensity: 0, targetType: 1, zone: 1 },
                { name: 'Cooldown', duration: 5, intensity: 3, targetType: 2 }
            ];
            break;
        case 'custom':
            workoutName = workoutName || `Custom_Z${targetZone}_${duration}min`;
            steps = [
                { name: 'Warmup', duration: 5, intensity: 2, targetType: 2 },
                { name: `Zone ${targetZone}`, duration: duration - 10, intensity: 0, targetType: 1, zone: targetZone },
                { name: 'Cooldown', duration: 5, intensity: 3, targetType: 2 }
            ];
            break;
    }

    encoder.onMesg(0, {
        mesgNum: 0, type: 5, manufacturer: 1, product: 0,
        serialNumber: Date.now() % 0xFFFFFFFF, timeCreated: fitTimestamp,
    });

    encoder.onMesg(26, {
        mesgNum: 26, sport: activityInfo.sport, subSport: activityInfo.subSport,
        numValidSteps: steps.length, wktName: workoutName,
    });

    steps.forEach((step, index) => {
        const stepData = {
            mesgNum: 27, messageIndex: index, wktStepName: step.name,
            durationType: 0, durationValue: step.duration * 60 * 1000,
            targetType: step.targetType, intensity: step.intensity,
        };
        if (step.zone && step.targetType === 1) {
            const z = zones[step.zone];
            stepData.targetValue = 0;
            stepData.customTargetValueLow = z.low + 100;
            stepData.customTargetValueHigh = z.high + 100;
        }
        encoder.onMesg(27, stepData);
    });

    const fitData = encoder.close();
    const filename = `${workoutName.replace(/\s+/g, '_')}.fit`;
    const garminPath = getGarminNewFilesPath();

    if (!garminPath) throw new Error('Garmin device not found');

    const outputPath = path.join(garminPath, filename);
    fs.writeFileSync(outputPath, Buffer.from(fitData));

    return { success: true, filename, path: outputPath };
}

const mimeTypes = {
    '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    // API Routes
    if (url.pathname === '/api/status') {
        ENV = loadEnv();
        // Check if Strava token actually works by testing activities endpoint
        let stravaConnected = false;
        if (ENV.STRAVA_ACCESS_TOKEN) {
            try {
                const test = await stravaRequest('/athlete/activities?per_page=1');
                stravaConnected = Array.isArray(test);
            } catch {
                stravaConnected = false;
            }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            garminConnected: isGarminConnected(),
            stravaConnected
        }));
        return;
    }

    if (url.pathname === '/api/generate' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const config = JSON.parse(body);
                if (!isGarminConnected()) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, error: 'Garmin device not connected' }));
                    return;
                }
                const result = generateWorkout(config);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(result));
            } catch (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: err.message }));
            }
        });
        return;
    }

    // Strava OAuth
    if (url.pathname === '/api/strava/auth') {
        ENV = loadEnv();
        const authUrl = `${STRAVA_AUTH_URL}?client_id=${ENV.STRAVA_CLIENT_ID}&redirect_uri=http://localhost:${PORT}/api/strava/callback&response_type=code&scope=read,activity:read_all,profile:read_all`;
        res.writeHead(302, { 'Location': authUrl });
        res.end();
        return;
    }

    if (url.pathname === '/api/strava/callback') {
        const code = url.searchParams.get('code');
        if (code) {
            const result = await exchangeStravaCode(code);
            if (result.success) {
                res.writeHead(302, { 'Location': '/?strava=connected' });
            } else {
                res.writeHead(302, { 'Location': '/?strava=error' });
            }
        } else {
            res.writeHead(302, { 'Location': '/?strava=error' });
        }
        res.end();
        return;
    }

    if (url.pathname === '/api/strava/athlete') {
        try {
            let data = await stravaRequest('/athlete');
            if (data.message === 'Authorization Error') {
                await refreshStravaToken();
                data = await stravaRequest('/athlete');
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(data));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }

    if (url.pathname === '/api/strava/activities') {
        try {
            let data = await stravaRequest('/athlete/activities?per_page=50');
            if (data.message === 'Authorization Error') {
                await refreshStravaToken();
                data = await stravaRequest('/athlete/activities?per_page=50');
            }
            if (Array.isArray(data)) {
                const analysis = analyzeTraining(data);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(analysis));
            } else {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: data.message || 'Failed to fetch activities' }));
            }
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }

    // Serve static files
    let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
    filePath = path.join(__dirname, filePath);

    try {
        const content = fs.readFileSync(filePath);
        const ext = path.extname(filePath);
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
        res.end(content);
    } catch {
        res.writeHead(404);
        res.end('Not found');
    }
});

server.listen(PORT, () => {
    ENV = loadEnv();
    console.log('');
    console.log('  ╔═══════════════════════════════════════════════════╗');
    console.log('  ║                                                   ║');
    console.log('  ║   🏃 Garmin Workout Builder                       ║');
    console.log('  ║                                                   ║');
    console.log(`  ║   Running at: http://localhost:${PORT}              ║`);
    console.log('  ║                                                   ║');
    console.log(`  ║   Garmin: ${isGarminConnected() ? '✓ Connected' : '✗ Not found'}                          ║`);
    console.log(`  ║   Strava: ${ENV.STRAVA_ACCESS_TOKEN ? '✓ Connected' : '○ Click to connect'}                ║`);
    console.log('  ║                                                   ║');
    console.log('  ╚═══════════════════════════════════════════════════╝');
    console.log('');
});
