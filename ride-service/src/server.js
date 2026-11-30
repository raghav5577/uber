//load env
try {
    process.loadEnvFile('../.env');
} catch (_) { }

const app = require('./app');
const migrate = require('./config/migrate');
const { resumeMatching } = require('./services/rideService');

const PORT = process.env.PORT || 3001;
process.on('unhandledRejection', (err) => {
    console.error('[ride-service] unhandledRejetion:', err);
});

async function start() {
    try {
        await migrate();

        app.listen(PORT, () => {
            console.log(`[ride-service] listening on :${PORT}`);
            async function recoverOffers() {
                try {
                    await resumeMatching();
                } catch (err) {
                    console.error('[ride-service] offer recovery failed:', err.message);
                } finally {
                    setTimeout(recoverOffers, 15000).unref();
                }
            }
            recoverOffers();
        });
    }
    catch (err) {
        console.error('[ride-service] startup failed:', err.message);
        process.exit(1);
    }
}

start();
