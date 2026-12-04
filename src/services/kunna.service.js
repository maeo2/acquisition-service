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


const KUNNA_URL = 'https://api.kunna.io/openapi/measurements/query/data';
const TOKEN = process.env.KUNNA_TOKEN;
const ALIAS = '6339566';

const DIA_MS = 24 * 60 * 60 * 1000;

// TODO 1 (parte A): Calcular el rango temporal.
// Si son las 23:00 o más predecimos mañana, si no, hoy.
function getTimeRange() {
    const now = new Date();

    const predictionDate = new Date(now);
    if (now.getHours() >= 23) {
        predictionDate.setDate(predictionDate.getDate() + 1);
    }
    predictionDate.setHours(0, 0, 0, 0);

    const timeEnd = new Date(predictionDate.getTime() - DIA_MS); // target date - 1
    const timeStart = new Date(timeEnd.getTime() - 3 * DIA_MS);  // time_end - 3

    return { timeStart, timeEnd, predictionDate };
}

// TODO 1 (parte B): Obtener los datos desde KUNNA con fetch.
async function fetchKunna(timeStart, timeEnd) {
    const response = await fetch(KUNNA_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-token-open-api': TOKEN
        },
        body: JSON.stringify({
            time_range: {
                start: timeStart.toISOString(),
                end: timeEnd.toISOString()
            },
            filters: [
                { field: 'magnitude', values: ['electricityfacility'] },
                { field: 'device_id', values: [ALIAS] }
            ],
            options: { limit: 4000 }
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

    // Transformar los registros.
    const measurements = records.map(r => ({
        date: r.timestamp.slice(0, 10),
        consumption: r.value
    }));

    // Ordenar cronológicamente, del más reciente al más antiguo.
    measurements.sort((a, b) => b.date.localeCompare(a.date));

    // Validar que tenemos los tres días necesarios.
    if (measurements.length < 3) {
        throw new Error('KUNNA_NOT_ENOUGH_DATA');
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

async function getFeatures() {
    const timeRange = getTimeRange();

    // TODO 1: Obtener los datos desde KUNNA.
    const data = await fetchKunna(timeRange.timeStart, timeRange.timeEnd);

    // TODO 2: Procesar los datos recibidos.
    const measurements = processMeasurements(data);

    // TODO 3: Construir el vector de siete features.
    const features = buildFeatures(measurements, timeRange.predictionDate);

    // TODO 4: Devolver el vector.
    return features;
}

module.exports = {
    getFeatures
};