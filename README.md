# Garmin Workout Builder

A sleek web application to create custom workout files (.FIT format) for Garmin watches. Features Strava integration for intelligent workout recommendations based on your training load.

## Features

- **Custom Workout Creation** - Build Zone 2, Interval, Tempo, LSD, or fully custom workouts
- **Direct Garmin Sync** - Automatically detects connected Garmin device and saves workouts
- **Strava Integration** - Analyzes your training data to suggest optimal workouts
- **Smart Recommendations** - AI-powered suggestions based on training load and recovery
- **Heart Rate Zones** - Automatically calculates zones based on your max HR
- **Beautiful UI** - Modern dark theme with glass-morphism design

## Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher)
- A Garmin watch that connects via USB
- (Optional) Strava account for training insights

## Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/turbodaly/garmin-workout-builder.git
   cd garmin-workout-builder
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment** (optional - for Strava integration)
   ```bash
   cp .env.example .env
   ```
   Then edit `.env` with your Strava API credentials (see [Strava Setup](#strava-setup))

4. **Start the server**
   ```bash
   npm start
   ```

5. **Open in browser**
   ```
   http://localhost:3000
   ```

## Usage

### Creating a Workout

1. Connect your Garmin watch via USB
2. Open http://localhost:3000
3. Verify "Garmin Connected" status shows green
4. Select a workout type (Zone 2, Intervals, Tempo, LSD, or Custom)
5. Configure duration, intervals, and target zones
6. Click "Generate & Send to Garmin"
7. Safely eject your Garmin device
8. The workout will appear under Training > Workouts on your watch

### Workout Types

| Type | Description | HR Zone |
|------|-------------|---------|
| **Zone 2 Endurance** | Aerobic base building, fat burning | 60-70% |
| **Interval Training** | High intensity repeats with recovery | 80-95% |
| **Tempo Run** | Sustained threshold effort | 75-85% |
| **Long Slow Distance** | Extended easy effort | 55-65% |
| **Custom** | Build your own with any zone | Custom |

## Strava Setup

To enable training insights and smart recommendations:

1. Go to [Strava API Settings](https://www.strava.com/settings/api)

2. Create a new application:
   - **Application Name:** Garmin Workout Builder
   - **Category:** Training
   - **Website:** http://localhost:3000
   - **Authorization Callback Domain:** localhost

3. Copy your credentials to `.env`:
   ```
   STRAVA_CLIENT_ID=your_client_id
   STRAVA_CLIENT_SECRET=your_client_secret
   ```

4. Restart the server and click "Connect Strava" in the app

5. Authorize the app when redirected to Strava

Once connected, you'll see:
- Weekly training stats
- Training load comparison
- AI-powered workout recommendations
- Recent activity history

## Project Structure

```
garmin-workout-builder/
├── index.html          # Main UI
├── server.mjs          # Node.js backend server
├── create_workout.mjs  # CLI workout generator
├── package.json        # Dependencies
├── .env.example        # Environment template
└── README.md           # Documentation
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/status` | GET | Check Garmin and Strava connection status |
| `/api/generate` | POST | Generate and save workout to Garmin |
| `/api/strava/auth` | GET | Initiate Strava OAuth flow |
| `/api/strava/callback` | GET | Handle Strava OAuth callback |
| `/api/strava/activities` | GET | Fetch training insights |

## Technologies

- **Frontend:** HTML, Tailwind CSS, Vanilla JavaScript
- **Backend:** Node.js (native HTTP server)
- **FIT Files:** [@garmin/fitsdk](https://www.npmjs.com/package/@garmin/fitsdk)
- **API:** Strava API v3

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT License - feel free to use this project for personal or commercial purposes.

## Acknowledgments

- [Garmin FIT SDK](https://github.com/garmin/fit-javascript-sdk) for FIT file generation
- [Strava API](https://developers.strava.com/) for training data
- Design inspired by modern fitness applications
