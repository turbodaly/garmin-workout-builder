import { Encoder, Profile } from '@garmin/fitsdk';
import fs from 'fs';

// User stats
const MAX_HR = 180;
const ZONE2_LOW = Math.round(MAX_HR * 0.60);  // 108 bpm
const ZONE2_HIGH = Math.round(MAX_HR * 0.70); // 126 bpm

// Workout structure (35 min total)
const WARMUP_DURATION_SEC = 5 * 60;      // 5 minutes
const MAIN_DURATION_SEC = 25 * 60;       // 25 minutes zone 2
const COOLDOWN_DURATION_SEC = 5 * 60;    // 5 minutes

console.log(`Creating Zone 2 Treadmill Workout`);
console.log(`Zone 2 HR Range: ${ZONE2_LOW}-${ZONE2_HIGH} bpm`);
console.log(`Total duration: 35 minutes`);

// Create encoder
const encoder = new Encoder();

// FIT timestamp is seconds since UTC 00:00 Dec 31 1989
const FIT_EPOCH = Date.UTC(1989, 11, 31, 0, 0, 0) / 1000;
const fitTimestamp = Math.floor(Date.now() / 1000) - FIT_EPOCH;

// File ID message (mesgNum 0)
encoder.onMesg(0, {
    mesgNum: 0,
    type: 5,  // workout file type
    manufacturer: 1,  // Garmin
    product: 0,
    serialNumber: Date.now() % 0xFFFFFFFF,
    timeCreated: fitTimestamp,
});

// Workout message (mesgNum 26)
encoder.onMesg(26, {
    mesgNum: 26,
    sport: 1,  // running
    subSport: 1,  // treadmill
    numValidSteps: 3,
    wktName: 'Zone 2 Treadmill 35min',
});

// Workout Step 1: Warmup - 5 minutes, open target
encoder.onMesg(27, {
    mesgNum: 27,
    messageIndex: 0,
    wktStepName: 'Warmup',
    durationType: 0,  // time
    durationValue: WARMUP_DURATION_SEC * 1000,  // milliseconds
    targetType: 2,  // open
    intensity: 2,  // warmup
});

// Workout Step 2: Main Zone 2 - 25 minutes at Zone 2 HR
encoder.onMesg(27, {
    mesgNum: 27,
    messageIndex: 1,
    wktStepName: 'Zone 2 Run',
    durationType: 0,  // time
    durationValue: MAIN_DURATION_SEC * 1000,  // milliseconds
    targetType: 1,  // heartRate
    targetValue: 0,  // custom range
    customTargetValueLow: ZONE2_LOW + 100,  // FIT adds 100 to HR values
    customTargetValueHigh: ZONE2_HIGH + 100,
    intensity: 0,  // active
});

// Workout Step 3: Cooldown - 5 minutes, open target
encoder.onMesg(27, {
    mesgNum: 27,
    messageIndex: 2,
    wktStepName: 'Cooldown',
    durationType: 0,  // time
    durationValue: COOLDOWN_DURATION_SEC * 1000,  // milliseconds
    targetType: 2,  // open
    intensity: 3,  // cooldown
});

// Close and get the data
const fitData = encoder.close();

// Write to Garmin device
const outputPath = 'D:/GARMIN/NewFiles/Zone2_Treadmill_35min.fit';
fs.writeFileSync(outputPath, Buffer.from(fitData));

console.log(`\nWorkout saved to: ${outputPath}`);
console.log('\nWorkout Structure:');
console.log('  1. Warmup: 5 minutes (easy pace)');
console.log(`  2. Zone 2: 25 minutes (HR: ${ZONE2_LOW}-${ZONE2_HIGH} bpm)`);
console.log('  3. Cooldown: 5 minutes (easy pace)');
console.log('\nSafely eject your Garmin device and the workout will sync!');
