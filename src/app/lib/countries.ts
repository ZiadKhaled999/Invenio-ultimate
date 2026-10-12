/**
 * Single source of truth for the country list used by the content-region
 * picker (settings + onboarding). Every country maps to exactly one of the
 * seven supported content regions, so selecting any country — not just a
 * pre-listed few — always resolves to a savable region.
 */

export interface CountryData {
  name: string;
  lat: number;
  lng: number;
  /** ISO 3166-1 alpha-2 code (drives the flag emoji). */
  iso: string;
}

export const CONTENT_REGIONS = [
  'Global / Standard',
  'Middle East & North Africa (RTL)',
  'Japan (Asia)',
  'Germany, Austria & Switzerland',
  'Spain & Latin America',
  'Brazil & Portugal',
  'France, Canada & Belgium',
] as const;

export type ContentRegion = (typeof CONTENT_REGIONS)[number];

/** Representative country shown when a region is already saved. */
export const REGION_TO_COUNTRY: Record<ContentRegion, string> = {
  'Global / Standard': 'United States',
  'Middle East & North Africa (RTL)': 'Saudi Arabia',
  'Japan (Asia)': 'Japan',
  'Germany, Austria & Switzerland': 'Germany',
  'Spain & Latin America': 'Spain',
  'Brazil & Portugal': 'Brazil',
  'France, Canada & Belgium': 'France',
};

const RAW = `Afghanistan|33.9|67.7|AF
Albania|41.2|20.2|AL
Algeria|28.0|1.7|DZ
Andorra|42.5|1.6|AD
Angola|-11.2|17.9|AO
Antigua and Barbuda|17.1|-61.8|AG
Argentina|-38.4|-63.6|AR
Armenia|40.1|45.0|AM
Australia|-25.3|133.8|AU
Austria|47.5|14.6|AT
Azerbaijan|40.1|47.6|AZ
Bahamas|25.0|-77.4|BS
Bahrain|26.1|50.6|BH
Bangladesh|23.7|90.4|BD
Barbados|13.2|-59.5|BB
Belarus|53.7|27.9|BY
Belgium|50.5|4.5|BE
Belize|17.2|-88.5|BZ
Benin|9.3|2.3|BJ
Bhutan|27.5|90.4|BT
Bolivia|-16.3|-63.6|BO
Bosnia and Herzegovina|43.9|17.7|BA
Botswana|-22.3|24.7|BW
Brazil|-14.2|-51.9|BR
Brunei|4.5|114.7|BN
Bulgaria|42.7|25.5|BG
Burkina Faso|12.2|-1.6|BF
Burundi|-3.4|29.9|BI
Cabo Verde|16.0|-24.0|CV
Cambodia|12.6|104.9|KH
Cameroon|7.4|12.4|CM
Canada|56.1|-106.3|CA
Central African Republic|6.6|20.9|CF
Chad|15.5|18.7|TD
Chile|-35.7|-71.5|CL
China|35.9|104.2|CN
Colombia|4.6|-74.3|CO
Comoros|-11.9|43.9|KM
Congo (Brazzaville)|-0.2|15.8|CG
Congo (Kinshasa)|-4.0|21.8|CD
Costa Rica|9.7|-83.8|CR
Croatia|45.1|15.2|HR
Cuba|21.5|-77.8|CU
Cyprus|35.1|33.4|CY
Czechia|49.8|15.5|CZ
Denmark|56.3|9.5|DK
Djibouti|11.8|42.6|DJ
Dominica|15.4|-61.4|DM
Dominican Republic|18.7|-70.2|DO
Ecuador|-1.8|-78.2|EC
Egypt|26.8|30.8|EG
El Salvador|13.8|-88.9|SV
Equatorial Guinea|1.7|10.3|GQ
Eritrea|15.2|39.8|ER
Estonia|58.6|25.0|EE
Eswatini|-26.5|31.5|SZ
Ethiopia|9.1|40.5|ET
Fiji|-17.7|178.1|FJ
Finland|61.9|25.7|FI
France|46.2|2.2|FR
Gabon|-0.8|11.6|GA
Gambia|13.4|-15.3|GM
Georgia|42.3|43.4|GE
Germany|51.2|10.5|DE
Ghana|7.9|-1.0|GH
Greece|39.1|21.8|GR
Grenada|12.1|-61.7|GD
Guatemala|15.8|-90.2|GT
Guinea|9.9|-9.7|GN
Guinea-Bissau|11.8|-15.2|GW
Guyana|4.9|-58.9|GY
Haiti|18.9|-72.3|HT
Honduras|15.2|-86.2|HN
Hungary|47.2|19.5|HU
Iceland|64.9|-19.0|IS
India|20.6|78.9|IN
Indonesia|-0.8|113.9|ID
Iran|32.4|53.7|IR
Iraq|33.2|43.7|IQ
Ireland|53.4|-8.2|IE
Israel|31.0|34.9|IL
Italy|41.9|12.6|IT
Ivory Coast|7.5|-5.5|CI
Jamaica|18.1|-77.3|JM
Japan|36.2|138.3|JP
Jordan|30.6|36.2|JO
Kazakhstan|48.0|66.9|KZ
Kenya|-0.0|37.9|KE
Kiribati|1.9|-157.4|KI
Kosovo|42.6|20.9|XK
Kuwait|29.3|47.5|KW
Kyrgyzstan|41.2|74.8|KG
Laos|19.9|102.5|LA
Latvia|56.9|24.6|LV
Lebanon|33.9|35.9|LB
Lesotho|-29.6|28.2|LS
Liberia|6.4|-9.4|LR
Libya|26.3|17.2|LY
Liechtenstein|47.2|9.6|LI
Lithuania|55.2|23.9|LT
Luxembourg|49.8|6.1|LU
Madagascar|-18.8|46.9|MG
Malawi|-13.3|34.3|MW
Malaysia|4.2|102.0|MY
Maldives|3.2|73.2|MV
Mali|17.6|-4.0|ML
Malta|35.9|14.4|MT
Marshall Islands|7.1|171.2|MH
Mauritania|21.0|-10.9|MR
Mauritius|-20.3|57.6|MU
Mexico|23.6|-102.6|MX
Micronesia|7.4|150.6|FM
Moldova|47.4|28.4|MD
Monaco|43.7|7.4|MC
Mongolia|46.9|103.8|MN
Montenegro|42.7|19.4|ME
Morocco|31.8|-7.1|MA
Mozambique|-18.7|35.5|MZ
Myanmar|21.9|95.9|MM
Namibia|-22.96|18.5|NA
Nauru|-0.5|166.9|NR
Nepal|28.4|84.1|NP
Netherlands|52.1|5.3|NL
New Zealand|-40.9|174.9|NZ
Nicaragua|12.9|-85.2|NI
Niger|17.6|8.1|NE
Nigeria|9.1|8.7|NG
North Korea|40.3|127.5|KP
North Macedonia|41.6|21.7|MK
Norway|60.5|8.5|NO
Oman|21.5|55.9|OM
Pakistan|30.4|69.3|PK
Palau|7.5|134.6|PW
Palestine|31.9|35.2|PS
Panama|8.5|-80.8|PA
Papua New Guinea|-6.3|143.96|PG
Paraguay|-23.4|-58.4|PY
Peru|-9.2|-75.0|PE
Philippines|12.9|121.8|PH
Poland|51.9|19.1|PL
Portugal|39.4|-8.2|PT
Qatar|25.4|51.2|QA
Romania|45.9|24.97|RO
Russia|61.5|105.3|RU
Rwanda|-1.9|29.9|RW
Saint Kitts and Nevis|17.4|-62.8|KN
Saint Lucia|13.9|-60.98|LC
Saint Vincent and the Grenadines|12.98|-61.3|VC
Samoa|-13.8|-172.1|WS
San Marino|43.9|12.5|SM
Sao Tome and Principe|0.2|6.6|ST
Saudi Arabia|23.9|45.1|SA
Senegal|14.5|-14.5|SN
Serbia|44.0|21.0|RS
Seychelles|-4.7|55.5|SC
Sierra Leone|8.5|-11.8|SL
Singapore|1.35|103.8|SG
Slovakia|48.7|19.7|SK
Slovenia|46.15|14.995|SI
Solomon Islands|-9.6|160.2|SB
Somalia|5.2|46.2|SO
South Africa|-30.6|22.9|ZA
South Korea|35.9|127.8|KR
South Sudan|6.9|31.3|SS
Spain|40.5|-3.7|ES
Sri Lanka|7.9|80.8|LK
Sudan|12.9|30.2|SD
Suriname|3.9|-56.0|SR
Sweden|60.1|18.6|SE
Switzerland|46.8|8.2|CH
Syria|34.8|39.0|SY
Taiwan|23.7|121.0|TW
Tajikistan|38.9|71.3|TJ
Tanzania|-6.4|34.9|TZ
Thailand|15.9|100.99|TH
Timor-Leste|-8.9|125.7|TL
Togo|8.6|0.8|TG
Tonga|-21.2|-175.2|TO
Trinidad and Tobago|10.7|-61.2|TT
Tunisia|33.9|9.5|TN
Turkey|38.96|35.2|TR
Turkmenistan|38.97|59.6|TM
Tuvalu|-7.1|177.6|TV
Uganda|1.4|32.3|UG
Ukraine|48.4|31.2|UA
United Arab Emirates|23.4|53.8|AE
United Kingdom|55.4|-3.4|GB
United States|37.1|-95.7|US
Uruguay|-32.5|-55.8|UY
Uzbekistan|41.4|64.6|UZ
Vanuatu|-15.4|166.96|VU
Vatican City|41.9|12.45|VA
Venezuela|6.4|-66.6|VE
Vietnam|14.1|108.3|VN
Yemen|15.6|48.5|YE
Zambia|-13.1|27.8|ZM
Zimbabwe|-19.0|29.2|ZW`;

export const COUNTRIES: CountryData[] = RAW.split('\n').map((line) => {
  const [name, lat, lng, iso] = line.split('|');
  return { name, lat: Number(lat), lng: Number(lng), iso };
});

const MENA = [
  'Algeria', 'Bahrain', 'Djibouti', 'Egypt', 'Iraq', 'Jordan', 'Kuwait',
  'Lebanon', 'Libya', 'Morocco', 'Oman', 'Palestine', 'Qatar', 'Saudi Arabia',
  'Sudan', 'Syria', 'Tunisia', 'United Arab Emirates', 'Yemen',
];

const ASIA_PACIFIC = [
  'Bangladesh', 'Bhutan', 'Brunei', 'Cambodia', 'China', 'India', 'Indonesia',
  'Japan', 'Kazakhstan', 'Kyrgyzstan', 'Laos', 'Malaysia', 'Maldives',
  'Mongolia', 'Myanmar', 'Nepal', 'North Korea', 'Pakistan', 'Philippines',
  'Singapore', 'South Korea', 'Sri Lanka', 'Taiwan', 'Tajikistan',
  'Thailand', 'Timor-Leste', 'Turkmenistan', 'Uzbekistan', 'Vietnam',
];

const DACH = ['Austria', 'Germany', 'Liechtenstein', 'Switzerland'];

const IBERIA_LATAM = [
  'Argentina', 'Belize', 'Bolivia', 'Chile', 'Colombia', 'Costa Rica', 'Cuba',
  'Dominican Republic', 'Ecuador', 'El Salvador', 'Equatorial Guinea',
  'Guatemala', 'Honduras', 'Mexico', 'Nicaragua', 'Panama', 'Paraguay',
  'Peru', 'Spain', 'Uruguay', 'Venezuela',
];

const LUSOPHONE = [
  'Angola', 'Brazil', 'Cabo Verde', 'Guinea-Bissau', 'Mozambique', 'Portugal',
  'Sao Tome and Principe', 'Timor-Leste',
];

const FRANCOPHONE = ['Belgium', 'Canada', 'France'];

const COUNTRY_TO_REGION: Record<string, ContentRegion> = {};
for (const name of MENA) COUNTRY_TO_REGION[name] = 'Middle East & North Africa (RTL)';
for (const name of ASIA_PACIFIC) COUNTRY_TO_REGION[name] = 'Japan (Asia)';
for (const name of DACH) COUNTRY_TO_REGION[name] = 'Germany, Austria & Switzerland';
for (const name of IBERIA_LATAM) COUNTRY_TO_REGION[name] = 'Spain & Latin America';
for (const name of LUSOPHONE) COUNTRY_TO_REGION[name] = 'Brazil & Portugal';
for (const name of FRANCOPHONE) COUNTRY_TO_REGION[name] = 'France, Canada & Belgium';

/** Resolve any country to one of the seven supported content regions. */
export function regionOfCountry(name: string): ContentRegion {
  return COUNTRY_TO_REGION[name] ?? 'Global / Standard';
}

/** Look up a country entry by name. */
export function findCountry(name: string): CountryData | undefined {
  return COUNTRIES.find((c) => c.name === name);
}

/** Representative country for a saved region (falls back to the US). */
export function representativeCountry(region: string): CountryData {
  const name = REGION_TO_COUNTRY[region as ContentRegion] ?? REGION_TO_COUNTRY['Global / Standard'];
  return findCountry(name) ?? COUNTRIES[0];
}

/** ISO alpha-2 -> regional-indicator flag emoji (e.g. 'JP' -> 🇯🇵). */
export function flagEmoji(iso: string): string {
  if (!iso || iso.length !== 2) return '🏳️';
  return String.fromCodePoint(
    ...iso
      .toUpperCase()
      .split('')
      .map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)
  );
}

/** Flag emoji for a country name. */
export function countryFlag(name: string): string {
  const country = findCountry(name);
  return country ? flagEmoji(country.iso) : '🏳️';
}
