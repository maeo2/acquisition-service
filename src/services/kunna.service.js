/*async function getFeatures() {

    // TODO 1: Obtener los datos desde KUNNA.

    // TODO 2: Procesar los datos recibidos.

    // TODO 3: Construir el vector de siete features.

    // TODO 4: Devolver el vector.

    const error = new Error(
        'KUNNA service is not implemented'
    );

    error.code = 'NOT_IMPLEMENTED';

    throw error;
}

module.exports = {
    getFeatures
};
*/


const KUNNA_URL = process.env.KUNNA_URL;
const TOKEN = process.env.TOKEN;
const ALIAS = process.env.KUNNA_ALIAS;

// TODO 1 (parte A): Calcular el rango temporal.
// Si son las 23:00 o más predecimos mañana, si no, hoy.
function getTimeRange() {
    const now = new Date();

    const predictionDate = new Date(now);
    if (now.getHours() >= 23) {
        predictionDate.setDate(predictionDate.getDate() + 1);
    }
    predictionDate.setHours(0, 0, 0, 0);

    // timeEnd es el final exclusivo del intervalo (coincide con predictionDate)
    const timeEnd = new Date(predictionDate);

    // timeStart = 3 días antes de timeEnd
    const timeStart = new Date(timeEnd);
    timeStart.setDate(timeStart.getDate() - 3);

    return { timeStart, timeEnd, predictionDate };
}


// TODO 1 (parte B): Obtener los datos desde KUNNA con fetch.
async function fetchKunna(timeStart, timeEnd) {
    const response = await fetch(KUNNA_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(20000),
        headers: {
            'Content-Type': 'application/json',
            'x-token-open-api': TOKEN
        },
        body: JSON.stringify({
            time_range: {
                start: timeStart.toISOString(),
                end: timeEnd.toISOString()
            },
            // Un registro por día: suma del consumo de 1440 minutos
            aggregation: {
                operations: 'sum',
                interval_minutes: 1440,
                group_by: 'device_id'
            },
            filters: [
                { field: 'magnitude', values: ['electricityfacility'] },
                { field: 'device_id', values: [ALIAS] }
            ],
            export_format: 'json'
        })
    });

    if (!response.ok) {
        throw new Error(`KUNNA_BAD_STATUS:${response.status}`);
    }

    return response.json();
}

// TODO 2: Procesar los datos recibidos.
function processMeasurements(data) {
    // Extraer los registros de la respuesta.
    const records = data?.data?.records;
    if (!Array.isArray(records)) {
        throw new Error('KUNNA_INVALID_RESULT');
    }

    // Transformar los registros (conservamos el timestamp completo para MongoDB).
    const measurements = records.map(r => ({
        timestamp: r.timestamp,
        date: r.timestamp.slice(0, 10),
        consumption: r.value
    }));

    // Ordenar cronológicamente, del más reciente al más antiguo.
    measurements.sort((a, b) => b.date.localeCompare(a.date));

    // Validar que tenemos los tres días necesarios.
    if (measurements.length < 3) {
        throw new Error('KUNNA_NOT_ENOUGH_DATA');
    }

    // Validar que los consumos son números válidos.
    if (measurements.slice(0, 3).some(m => !Number.isFinite(m.consumption))) {
        throw new Error('KUNNA_INVALID_CONSUMPTION');
    }

    // Devolver las medidas procesadas (las 3 más recientes).
    return measurements.slice(0, 3);
}

// TODO 3: Construir el vector de siete features.
function buildFeatures(measurements, predictionDate) {
    return [
        measurements[0].consumption,          // 0: consumo_t
        measurements[1].consumption,          // 1: consumo_t-1
        measurements[2].consumption,          // 2: consumo_t-2
        predictionDate.getHours(),            // 3: hora (0-23)
        (predictionDate.getDay() + 6) % 7,    // 4: día de la semana (JS domingo=0 -> Pandas lunes=0)
        predictionDate.getMonth() + 1,        // 5: mes (JS 0-11 -> 1-12)
        predictionDate.getDate()              // 6: día del mes (1-31)
    ];
}


async function acquireSample() {
    const timeRange = getTimeRange();

    // TODO 1: Obtener los datos desde KUNNA.
    const data = await fetchKunna(timeRange.timeStart, timeRange.timeEnd);

    // TODO 2: Procesar los datos recibidos.
    const measurements = processMeasurements(data);

    // TODO 3: Construir el vector de siete features.
    const features = buildFeatures(measurements, timeRange.predictionDate);

    // TODO 4: Devolver la muestra completa para persistirla.
    return {
        source: 'KUNNA',
        deviceId: ALIAS,
        magnitude: 'electricityfacility',
        metric: 'kWh',
        timeStart: timeRange.timeStart,
        timeEnd: timeRange.timeEnd,
        predictionDate: timeRange.predictionDate,
        measurements: measurements.map(m => ({
            timestamp: m.timestamp,
            consumption: m.consumption
        })),
        features: features,
        featureCount: features.length
    };
}

module.exports = {
    acquireSample
};