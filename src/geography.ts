// Exchange locations, not issuer domiciles. Numeric IDs match Natural Earth (ISO 3166-1).
export const continents = {
  Europa: [12, 49],
  'Nord America': [-99, 39],
  'Sud America': [-57, -20],
  Asia: [103, 31],
  Africa: [21, 4],
  Oceania: [150, -30],
} satisfies Record<string, [number, number]>

type Place = {
  id: string
  name: string
  city: string
  point: [number, number]
  continent: keyof typeof continents
  region: string
  mics: string[]
}
function area(
  continent: Place['continent'],
  region: string,
  entries: [string, string, string, number, number, string][],
): Place[] {
  return entries.map(([id, name, city, lon, lat, mics]) => ({
    id,
    name,
    city,
    point: [lon, lat],
    continent,
    region,
    mics: mics.split(' '),
  }))
}
export const places = [
  ...area('Europa', 'Europa meridionale', [
    ['380', 'Italia', 'Milano', 9.19, 45.46, 'XMIL ETLX'],
    ['724', 'Spagna', 'Madrid', -3.7, 40.42, 'XMAD'],
    ['620', 'Portogallo', 'Lisbona', -9.14, 38.72, 'XLIS'],
    ['300', 'Grecia', 'Atene', 23.73, 37.98, 'ASEX'],
  ]),
  ...area('Europa', 'Europa occidentale', [
    ['826', 'Regno Unito', 'Londra', -0.13, 51.51, 'XLON AQXE'],
    ['250', 'Francia', 'Parigi', 2.35, 48.86, 'XPAR'],
    ['372', 'Irlanda', 'Dublino', -6.26, 53.35, 'XDUB'],
    ['056', 'Belgio', 'Bruxelles', 4.35, 50.85, 'XBRU'],
    ['528', 'Paesi Bassi', 'Amsterdam', 4.9, 52.37, 'XAMS'],
  ]),
  ...area('Europa', 'Europa centrale', [
    ['276', 'Germania', 'Francoforte', 8.68, 50.11, 'XETR XFRA XBER XDUS XHAM XHAN XMUN XSTU'],
    ['756', 'Svizzera', 'Zurigo', 8.54, 47.38, 'XSWX'],
    ['040', 'Austria', 'Vienna', 16.37, 48.21, 'XWBO'],
    ['616', 'Polonia', 'Varsavia', 21.01, 52.23, 'XWAR'],
    ['203', 'Cechia', 'Praga', 14.42, 50.08, 'XPRA'],
    ['348', 'Ungheria', 'Budapest', 19.04, 47.5, 'XBUD'],
  ]),
  ...area('Europa', 'Paesi nordici', [
    ['752', 'Svezia', 'Stoccolma', 18.07, 59.33, 'XSTO XSAT'],
    ['578', 'Norvegia', 'Oslo', 10.75, 59.91, 'XOSL'],
    ['208', 'Danimarca', 'Copenaghen', 12.57, 55.68, 'XCSE'],
    ['246', 'Finlandia', 'Helsinki', 24.94, 60.17, 'XHEL'],
    ['352', 'Islanda', 'Reykjavík', -21.94, 64.15, 'XICE'],
  ]),
  ...area('Europa', 'Baltico', [
    ['233', 'Estonia', 'Tallinn', 24.75, 59.44, 'XTAL'],
    ['428', 'Lettonia', 'Riga', 24.11, 56.95, 'XRIS'],
    ['440', 'Lituania', 'Vilnius', 25.28, 54.69, 'XLIT'],
  ]),
  ...area('Europa', 'Europa orientale', [['643', 'Russia', 'Mosca', 37.62, 55.75, 'MISX']]),
  ...area('Nord America', 'Nord America', [
    ['840', 'Stati Uniti', 'New York', -74, 40.71, 'XNYS XNAS XASE ARCX BATS OTCM'],
    ['124', 'Canada', 'Toronto', -79.38, 43.65, 'XTSE XTSX XCNQ NEOE'],
    ['484', 'Messico', 'Città del Messico', -99.13, 19.43, 'XMEX'],
  ]),
  ...area('Sud America', 'Sud America', [
    ['076', 'Brasile', 'San Paolo', -46.63, -23.55, 'BVMF'],
    ['032', 'Argentina', 'Buenos Aires', -58.38, -34.6, 'XBUE'],
    ['152', 'Cile', 'Santiago', -70.67, -33.45, 'XSGO'],
    ['170', 'Colombia', 'Bogotá', -74.07, 4.71, 'XBOG'],
    ['862', 'Venezuela', 'Caracas', -66.9, 10.48, 'BVCA'],
  ]),
  ...area('Asia', 'Asia orientale', [
    ['392', 'Giappone', 'Tokyo', 139.69, 35.68, 'XJPX XFKA XSAP'],
    ['156', 'Cina', 'Shanghai', 121.47, 31.23, 'XSHG XSHE'],
    ['344', 'Hong Kong', 'Hong Kong', 114.17, 22.32, 'XHKG'],
    ['158', 'Taiwan', 'Taipei', 121.56, 25.03, 'XTAI ROCO'],
    ['410', 'Corea del Sud', 'Seul', 126.98, 37.57, 'XKRX XKOS'],
  ]),
  ...area('Asia', 'Sud-est asiatico', [
    ['702', 'Singapore', 'Singapore', 103.82, 1.35, 'XSES'],
    ['360', 'Indonesia', 'Giacarta', 106.85, -6.21, 'XIDX'],
    ['458', 'Malaysia', 'Kuala Lumpur', 101.69, 3.14, 'XKLS'],
    ['764', 'Thailandia', 'Bangkok', 100.5, 13.76, 'XBKK'],
  ]),
  ...area('Asia', 'Asia meridionale', [
    ['356', 'India', 'Mumbai', 72.88, 19.08, 'XBOM XNSE'],
    ['144', 'Sri Lanka', 'Colombo', 79.86, 6.93, 'XCOL'],
  ]),
  ...area('Asia', 'Asia occidentale', [
    ['792', 'Turchia', 'Istanbul', 28.98, 41.01, 'XIST'],
    ['376', 'Israele', 'Tel Aviv', 34.78, 32.09, 'XTAE'],
    ['784', 'Emirati Arabi Uniti', 'Dubai', 55.27, 25.2, 'XDFM'],
    ['682', 'Arabia Saudita', 'Riyad', 46.68, 24.71, 'XSAU'],
    ['414', 'Kuwait', 'Kuwait', 47.98, 29.38, 'XKUW'],
    ['634', 'Qatar', 'Doha', 51.53, 25.29, 'DSMD'],
  ]),
  ...area('Africa', 'Africa', [
    ['710', 'Sudafrica', 'Johannesburg', 28.05, -26.2, 'XJSE'],
    ['818', 'Egitto', 'Il Cairo', 31.24, 30.04, 'XCAI'],
    ['404', 'Kenya', 'Nairobi', 36.82, -1.29, 'XNAI'],
  ]),
  ...area('Oceania', 'Oceania', [
    ['036', 'Australia', 'Sydney', 151.21, -33.87, 'XASX'],
    ['554', 'Nuova Zelanda', 'Wellington', 174.78, -41.29, 'XNZE'],
  ]),
]
export const areas = Object.keys(continents) as Place['continent'][]
export const byMic = new Map(places.flatMap((place) => place.mics.map((mic) => [mic, place] as const)))
export function inArea(scope: string) {
  return places.filter((p) => [p.id, p.continent, p.region].includes(scope))
}

// These are aliases for the venue entered in the local archive, never an inferred issuer country.
const localCodes = new Map(
  Object.entries({
    BIT: 'XMIL',
    MI: 'XMIL',
    EPA: 'XPAR',
    PA: 'XPAR',
    AMS: 'XAMS',
    AS: 'XAMS',
    BME: 'XMAD',
    MC: 'XMAD',
    ETR: 'XETR',
    XETRA: 'XETR',
    FRA: 'XFRA',
    F: 'XFRA',
    BR: 'XBRU',
    LS: 'XLIS',
    NASDAQ: 'XNAS',
    NYSE: 'XNYS',
  }),
)
export function listingPlace(exchange: string) {
  return exchange === 'US' ? byMic.get('XNYS') : byMic.get(localCodes.get(exchange) ?? exchange)
}
