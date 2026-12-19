import type { LocaleId } from "../types";

/**
 * Locale data, written for SeedMill. Given names and family names are common, generic ones;
 * towns and streets are assembled from generic parts; phone numbers only use ranges that
 * regulators have set aside for fiction, so no generated number can belong to a real person.
 */
export interface LocaleData {
  id: LocaleId;
  label: string;
  country: { name: string; alpha2: string; alpha3: string; dial: string };
  firstNames: string[];
  lastNames: string[];
  /** Town names are built as prefix + suffix. */
  cityPrefixes: string[];
  citySuffixes: string[];
  streetNames: string[];
  streetTypes: string[];
  /** Placeholders: {n} house number, {name}, {type}. */
  streetFormat: string;
  regions: { name: string; code: string }[];
  /** `#` is a digit, `A` a letter, anything else is literal. */
  postalMask: string;
  companySuffixes: string[];
  /**
   * Phone masks inside a range reserved for fiction. `#` is a digit, `N` a digit from 2 to 9.
   * `national` and `international` are index-aligned.
   */
  phone: { national: string[]; international: string[]; note: string };
}

const US_STATES: [string, string][] = [
  ["Alabama", "AL"], ["Alaska", "AK"], ["Arizona", "AZ"], ["Arkansas", "AR"], ["California", "CA"], ["Colorado", "CO"],
  ["Connecticut", "CT"], ["Delaware", "DE"], ["Florida", "FL"], ["Georgia", "GA"], ["Hawaii", "HI"], ["Idaho", "ID"],
  ["Illinois", "IL"], ["Indiana", "IN"], ["Iowa", "IA"], ["Kansas", "KS"], ["Kentucky", "KY"], ["Louisiana", "LA"],
  ["Maine", "ME"], ["Maryland", "MD"], ["Massachusetts", "MA"], ["Michigan", "MI"], ["Minnesota", "MN"], ["Mississippi", "MS"],
  ["Missouri", "MO"], ["Montana", "MT"], ["Nebraska", "NE"], ["Nevada", "NV"], ["New Hampshire", "NH"], ["New Jersey", "NJ"],
  ["New Mexico", "NM"], ["New York", "NY"], ["North Carolina", "NC"], ["North Dakota", "ND"], ["Ohio", "OH"], ["Oklahoma", "OK"],
  ["Oregon", "OR"], ["Pennsylvania", "PA"], ["Rhode Island", "RI"], ["South Carolina", "SC"], ["South Dakota", "SD"], ["Tennessee", "TN"],
  ["Texas", "TX"], ["Utah", "UT"], ["Vermont", "VT"], ["Virginia", "VA"], ["Washington", "WA"], ["West Virginia", "WV"],
  ["Wisconsin", "WI"], ["Wyoming", "WY"],
];

const regions = (pairs: [string, string][]) => pairs.map(([name, code]) => ({ name, code }));

const US_FALLBACK_NOTE = "No range is reserved for fiction in this country, so numbers use the North American 555-01xx block.";

export const LOCALES: Record<LocaleId, LocaleData> = {
  "en-US": {
    id: "en-US",
    label: "English (United States)",
    country: { name: "United States", alpha2: "US", alpha3: "USA", dial: "+1" },
    firstNames: ["Ava", "Liam", "Mia", "Noah", "Zoe", "Ethan", "Lily", "Mason", "Nora", "Lucas", "Ella", "Owen", "Ruby", "Caleb", "Hazel", "Isaac", "Ivy", "Wyatt", "Clara", "Jonah", "Maya", "Eli", "Stella", "Felix", "Naomi", "Miles", "Tessa", "Silas", "Audrey", "Jude", "Fiona", "Reid", "Daphne", "Grant", "Willa", "Dean", "Paige", "Cole", "June", "Theo", "Marisol", "Andre", "Priya", "Kenji", "Amara", "Mateo", "Leilani", "Darius"],
    lastNames: ["Carter", "Hayes", "Brooks", "Sullivan", "Reyes", "Foster", "Bennett", "Morales", "Griffin", "Hale", "Pruitt", "Whitaker", "Nguyen", "Okafor", "Delgado", "Lindqvist", "Marsh", "Holloway", "Barlow", "Tanaka", "Winslow", "Ortega", "Fairchild", "Mercer", "O'Neill", "Castellan", "Abernathy", "Rowe", "Stanton", "Vance", "Kimura", "Daugherty", "Eastman", "Pemberton", "Quill", "Ashby", "Lockhart", "Thorne", "Underhill", "Vasquez", "Yates", "Zeller", "Ibarra", "Calloway", "Draper", "Ellery", "Novak", "Sato"],
    cityPrefixes: ["Oak", "Maple", "Cedar", "River", "Lake", "Spring", "Fair", "Green", "Clear", "Stone", "Mill", "Pine", "Ash", "Elm", "Glen", "Rose", "Silver", "Brook", "North", "West", "East", "Bright", "Wood", "Fox"],
    citySuffixes: ["field", "ville", "ton", "burg", "wood", "dale", "port", "view", "haven", "ridge", "brook", "ford", "mont", "side"],
    streetNames: ["Maple", "Oak", "Cedar", "Pine", "Elm", "Birch", "Willow", "Lake", "Hill", "Park", "Sunset", "River", "Meadow", "Orchard", "Church", "Mill", "Spruce", "Walnut", "Chestnut", "Highland"],
    streetTypes: ["Street", "Avenue", "Road", "Lane", "Drive", "Court", "Way", "Boulevard"],
    streetFormat: "{n} {name} {type}",
    regions: regions(US_STATES),
    postalMask: "#####",
    companySuffixes: ["Inc.", "LLC", "Co.", "Group"],
    phone: {
      national: ["(N##) 555-01##"],
      international: ["+1 N## 555 01##"],
      note: "Uses the 555-0100 to 555-0199 block, which North American carriers keep for fiction.",
    },
  },
  "en-GB": {
    id: "en-GB",
    label: "English (United Kingdom)",
    country: { name: "United Kingdom", alpha2: "GB", alpha3: "GBR", dial: "+44" },
    firstNames: ["Olivia", "Oliver", "Amelia", "Harry", "Isla", "George", "Freya", "Arthur", "Poppy", "Alfie", "Evie", "Archie", "Imogen", "Rupert", "Niamh", "Callum", "Bronwen", "Dylan", "Elsie", "Hamish", "Tilly", "Angus", "Maisie", "Ewan", "Beatrice", "Hugo", "Cerys", "Toby", "Harriet", "Jasper", "Orla", "Finley", "Matilda", "Rory", "Phoebe", "Lewis", "Anika", "Kwame", "Zara", "Idris", "Saoirse", "Tariq", "Georgina", "Barnaby", "Flora", "Gethin", "Priti", "Nigel"],
    lastNames: ["Ashworth", "Blackwood", "Cartwright", "Davies", "Ellwood", "Fletcher", "Greaves", "Hartley", "Ingram", "Jessop", "Kirkby", "Langley", "Merriweather", "Norcott", "Oakes", "Pritchard", "Quigley", "Rushworth", "Sedgwick", "Thackeray", "Upton", "Vickers", "Wainwright", "Yardley", "O'Brien", "MacLeod", "Llewellyn", "Fitzroy", "Abara", "Chaudhry", "Okonkwo", "Penhaligon", "Trevelyan", "Babington", "Crowther", "Dunmore", "Eccleston", "Fairweather", "Goodall", "Hathersage", "Kettlewell", "Lambourne", "Marchbanks", "Netherby", "Pickering", "Ramsbottom", "Stanhope", "Whitlock"],
    cityPrefixes: ["Ash", "Black", "Brad", "Bright", "Elm", "Fair", "Green", "Hazel", "High", "King", "Long", "Marsh", "Mill", "New", "North", "Oak", "Red", "Stan", "Thorn", "Wel", "West", "Whit", "Wood", "Wyn"],
    citySuffixes: ["ford", "ham", "ton", "bury", "field", "wick", "mouth", "stead", "ley", "bridge", "worth", "combe", "by", "dale"],
    streetNames: ["High", "Church", "Mill", "Station", "Victoria", "Park", "Green", "Manor", "Kings", "Queens", "Orchard", "Meadow", "School", "Chapel", "Bridge", "Abbey", "Foundry", "Rectory"],
    streetTypes: ["Street", "Road", "Lane", "Close", "Way", "Avenue", "Gardens", "Crescent"],
    streetFormat: "{n} {name} {type}",
    regions: regions([
      ["Kent", "KEN"], ["Essex", "ESS"], ["Devon", "DEV"], ["Cornwall", "CON"], ["Norfolk", "NFK"], ["Suffolk", "SFK"], ["Surrey", "SRY"],
      ["Hampshire", "HAM"], ["Dorset", "DOR"], ["Somerset", "SOM"], ["Lancashire", "LAN"], ["Cumbria", "CMA"], ["Derbyshire", "DBY"],
      ["North Yorkshire", "NYK"], ["West Yorkshire", "WYK"], ["Greater Manchester", "GTM"], ["Greater London", "LND"], ["Fife", "FIF"],
      ["Highland", "HLD"], ["Gwynedd", "GWN"], ["Powys", "POW"], ["County Antrim", "ANT"],
    ]),
    postalMask: "AA# #AA",
    companySuffixes: ["Ltd", "PLC", "& Co", "Group"],
    phone: {
      national: ["01632 960###", "07700 900###"],
      international: ["+44 1632 960###", "+44 7700 900###"],
      note: "Uses 01632 960xxx and 07700 900xxx, which Ofcom reserves for TV and radio drama.",
    },
  },
  "en-AU": {
    id: "en-AU",
    label: "English (Australia)",
    country: { name: "Australia", alpha2: "AU", alpha3: "AUS", dial: "+61" },
    firstNames: ["Charlotte", "Jack", "Matilda", "Lachlan", "Sienna", "Cooper", "Evie", "Hamish", "Indi", "Xavier", "Willow", "Angus", "Zara", "Flynn", "Ruby", "Declan", "Kirra", "Jarrah", "Tahlia", "Bodhi", "Maddison", "Riley", "Imogen", "Archer", "Bronte", "Kai", "Adelaide", "Banjo", "Harper", "Darcy", "Mila", "Fletcher", "Georgia", "Heath", "Isla", "Jett", "Kiara", "Lenny", "Marlee", "Nash", "Olive", "Paddy", "Quinn", "Remy", "Skye", "Tate", "Linh", "Dimitri"],
    lastNames: ["Anderson", "Baxter", "Callaghan", "Dalton", "Everett", "Fitzgerald", "Gallagher", "Hargreaves", "Irwin", "Jarvis", "Kelleher", "Lawson", "McAllister", "Nolan", "O'Connor", "Paterson", "Quayle", "Riordan", "Sheridan", "Tully", "Underwood", "Vaughan", "Whitlam", "Yeo", "Papadakis", "Nguyen", "Marino", "Kowalski", "Tran", "Brennan", "Coulter", "Dempsey", "Eastwood", "Farrow", "Gilmour", "Hollis", "Kinsella", "Lonergan", "Maddox", "Northey", "Prentice", "Rafferty", "Stroud", "Tennant", "Wakefield", "Bowditch", "Cassar", "Durack"],
    cityPrefixes: ["Wattle", "Gum", "Banksia", "Coral", "Sandy", "Red", "Blue", "Emu", "Iron", "Gold", "Sunny", "Clear", "Rocky", "Salt", "Windy", "Stony", "Long", "Kookaburra", "Lyrebird", "Bottlebrush"],
    citySuffixes: [" Creek", " Bay", " Hills", " Flat", " Downs", " Springs", " Heads", " Vale", " Ridge", " Point"],
    streetNames: ["Wattle", "Banksia", "Acacia", "Jacaranda", "Eucalypt", "Station", "Church", "Beach", "Park", "Railway", "Mill", "Ocean", "Bridge", "Orchard", "School", "Waratah", "Grevillea", "Hilltop"],
    streetTypes: ["Street", "Road", "Avenue", "Parade", "Close", "Crescent", "Drive", "Lane"],
    streetFormat: "{n} {name} {type}",
    regions: regions([
      ["New South Wales", "NSW"], ["Victoria", "VIC"], ["Queensland", "QLD"], ["Western Australia", "WA"], ["South Australia", "SA"],
      ["Tasmania", "TAS"], ["Australian Capital Territory", "ACT"], ["Northern Territory", "NT"],
    ]),
    postalMask: "####",
    companySuffixes: ["Pty Ltd", "Group", "& Co", "Holdings"],
    phone: {
      national: ["(02) 5550 ####", "(03) 5550 ####", "(07) 5550 ####", "(08) 5550 ####"],
      international: ["+61 2 5550 ####", "+61 3 5550 ####", "+61 7 5550 ####", "+61 8 5550 ####"],
      note: "Uses the 5550 xxxx ranges that the ACMA sets aside for fiction.",
    },
  },
  "de-DE": {
    id: "de-DE",
    label: "Deutsch (Deutschland)",
    country: { name: "Deutschland", alpha2: "DE", alpha3: "DEU", dial: "+49" },
    firstNames: ["Anna", "Lukas", "Lena", "Jonas", "Mia", "Felix", "Emma", "Paul", "Hannah", "Maximilian", "Lea", "Leon", "Sophie", "Finn", "Marie", "Moritz", "Johanna", "Jakob", "Clara", "Niklas", "Greta", "Tobias", "Frieda", "Matthias", "Ida", "Stefan", "Charlotte", "Florian", "Luisa", "Benedikt", "Katharina", "Sebastian", "Helene", "Julius", "Annika", "Henrik", "Carla", "Oskar", "Nele", "Till", "Merle", "Anton", "Ronja", "Emre", "Aylin", "Milan", "Jule", "Günther"],
    lastNames: ["Müller", "Schneider", "Fischer", "Weber", "Wagner", "Becker", "Hoffmann", "Schäfer", "Koch", "Bauer", "Richter", "Klein", "Wolf", "Neumann", "Schwarz", "Zimmermann", "Braun", "Krüger", "Hartmann", "Lange", "Werner", "Krause", "Lehmann", "Köhler", "Maier", "Jung", "Vogel", "Friedrich", "Keller", "Günther", "Berger", "Winkler", "Lorenz", "Baumann", "Albrecht", "Sommer", "Brandt", "Haas", "Schreiber", "Graf", "Dietrich", "Kühn", "Pohl", "Engel", "Busch", "Seidel", "Yilmaz", "Nowak"],
    cityPrefixes: ["Alten", "Neu", "Ober", "Unter", "Wald", "Berg", "Stein", "Linden", "Eichen", "Birken", "Rosen", "Sonnen", "Schön", "Grün", "Weiß", "Hoch", "Kirch", "Mühl", "Wiesen", "Brunn"],
    citySuffixes: ["bach", "berg", "burg", "dorf", "feld", "hausen", "heim", "stadt", "tal", "walde", "au", "furt", "kirchen", "hofen"],
    streetNames: ["Ahorn", "Birken", "Linden", "Eichen", "Garten", "Schul", "Kirch", "Bahnhof", "Wiesen", "Berg", "Rosen", "Mühlen", "Wald", "Feld", "Tal", "Brunnen", "Markt", "Post"],
    streetTypes: ["straße", "weg", "allee", "gasse", "platz"],
    streetFormat: "{name}{type} {n}",
    regions: regions([
      ["Baden-Württemberg", "BW"], ["Bayern", "BY"], ["Berlin", "BE"], ["Brandenburg", "BB"], ["Bremen", "HB"], ["Hamburg", "HH"],
      ["Hessen", "HE"], ["Mecklenburg-Vorpommern", "MV"], ["Niedersachsen", "NI"], ["Nordrhein-Westfalen", "NW"], ["Rheinland-Pfalz", "RP"],
      ["Saarland", "SL"], ["Sachsen", "SN"], ["Sachsen-Anhalt", "ST"], ["Schleswig-Holstein", "SH"], ["Thüringen", "TH"],
    ]),
    postalMask: "#####",
    companySuffixes: ["GmbH", "AG", "KG", "GmbH & Co. KG"],
    phone: {
      national: ["030 23125 ###", "069 90009 ###", "040 66969 ###", "0221 4710 ###", "089 99998 ###"],
      international: ["+49 30 23125 ###", "+49 69 90009 ###", "+49 40 66969 ###", "+49 221 4710 ###", "+49 89 99998 ###"],
      note: "Uses the number blocks that the Bundesnetzagentur keeps free for film and television.",
    },
  },
  "fr-FR": {
    id: "fr-FR",
    label: "Français (France)",
    country: { name: "France", alpha2: "FR", alpha3: "FRA", dial: "+33" },
    firstNames: ["Emma", "Lucas", "Chloé", "Hugo", "Léa", "Louis", "Manon", "Jules", "Camille", "Nathan", "Inès", "Théo", "Jade", "Arthur", "Louise", "Raphaël", "Zoé", "Gabriel", "Alice", "Maël", "Juliette", "Baptiste", "Margaux", "Clément", "Élise", "Antoine", "Océane", "Mathis", "Capucine", "Rémi", "Anaïs", "Quentin", "Solène", "Thibault", "Maëlle", "Étienne", "Clémence", "Corentin", "Apolline", "Gaspard", "Noémie", "Yanis", "Salomé", "Loïc", "Aurélie", "Cédric", "Fatou", "Karim"],
    lastNames: ["Martin", "Bernard", "Dubois", "Durand", "Moreau", "Laurent", "Lefebvre", "Michel", "Garcia", "Roux", "Fournier", "Girard", "Bonnet", "Dupont", "Lambert", "Fontaine", "Rousseau", "Vincent", "Muller", "Faure", "Mercier", "Blanc", "Guérin", "Boyer", "Garnier", "Chevalier", "François", "Legrand", "Gauthier", "Perrin", "Robin", "Clément", "Morin", "Masson", "Marchand", "Lemaire", "Noël", "Meunier", "Brunet", "Giraud", "Joly", "Rivière", "Lucas", "Brun", "Gaillard", "D'Aubigné", "Le Goff", "Benali"],
    cityPrefixes: ["Beau", "Belle", "Clair", "Mont", "Val", "Roche", "Ville", "Haute", "Bois", "Pont", "Château", "Font", "Grand", "Neuf"],
    citySuffixes: ["mont", "val", "ville", "fort", "lieu", "bourg", "roche", "clair", "rive", "champ"],
    streetNames: ["des Lilas", "de la Gare", "du Moulin", "des Écoles", "de l'Église", "du Château", "des Acacias", "de la Fontaine", "des Tilleuls", "du Stade", "de la Mairie", "des Vignes", "du Pont", "des Roses", "du Lavoir", "de la Forêt"],
    streetTypes: ["rue", "avenue", "boulevard", "allée", "chemin", "impasse", "place"],
    streetFormat: "{n} {type} {name}",
    regions: regions([
      ["Auvergne-Rhône-Alpes", "ARA"], ["Bourgogne-Franche-Comté", "BFC"], ["Bretagne", "BRE"], ["Centre-Val de Loire", "CVL"], ["Corse", "COR"],
      ["Grand Est", "GES"], ["Hauts-de-France", "HDF"], ["Île-de-France", "IDF"], ["Normandie", "NOR"], ["Nouvelle-Aquitaine", "NAQ"],
      ["Occitanie", "OCC"], ["Pays de la Loire", "PDL"], ["Provence-Alpes-Côte d'Azur", "PAC"],
    ]),
    postalMask: "#####",
    companySuffixes: ["SARL", "SAS", "SA", "& Fils"],
    phone: {
      national: ["01 99 00 ## ##", "02 61 91 ## ##", "03 53 01 ## ##", "04 65 71 ## ##", "05 36 49 ## ##", "06 39 98 ## ##"],
      international: ["+33 1 99 00 ## ##", "+33 2 61 91 ## ##", "+33 3 53 01 ## ##", "+33 4 65 71 ## ##", "+33 5 36 49 ## ##", "+33 6 39 98 ## ##"],
      note: "Uses the number blocks that ARCEP reserves for audiovisual works.",
    },
  },
  "es-ES": {
    id: "es-ES",
    label: "Español (España)",
    country: { name: "España", alpha2: "ES", alpha3: "ESP", dial: "+34" },
    firstNames: ["Lucía", "Hugo", "Sofía", "Martín", "María", "Daniel", "Paula", "Pablo", "Valeria", "Alejandro", "Julia", "Álvaro", "Emma", "Adrián", "Carla", "Mario", "Alba", "Diego", "Noa", "Javier", "Irene", "Sergio", "Claudia", "Marcos", "Elena", "Iván", "Marta", "Rubén", "Nerea", "Óscar", "Aitana", "Gonzalo", "Rocío", "Iker", "Laia", "Unai", "Ainhoa", "Jordi", "Montserrat", "Ignacio", "Pilar", "Rafael", "Carmen", "Andrés", "Inés", "Tomás", "Candela", "Nicolás"],
    lastNames: ["García", "Fernández", "González", "Rodríguez", "López", "Martínez", "Sánchez", "Pérez", "Gómez", "Martín", "Jiménez", "Ruiz", "Hernández", "Díaz", "Moreno", "Muñoz", "Álvarez", "Romero", "Alonso", "Gutiérrez", "Navarro", "Torres", "Domínguez", "Vázquez", "Ramos", "Gil", "Ramírez", "Serrano", "Blanco", "Molina", "Morales", "Suárez", "Ortega", "Delgado", "Castro", "Ortiz", "Rubio", "Marín", "Sanz", "Iglesias", "Núñez", "Medina", "Garrido", "Cortés", "Castillo", "Santos", "Lozano", "Etxeberria"],
    cityPrefixes: ["Villa", "Alba", "Monte", "Río", "Puente", "Torre", "Valle", "Fuente", "Campo", "Castro", "Pozo", "Peña", "Sierra", "Costa"],
    citySuffixes: ["nueva", "verde", "blanca", "hermosa", "alta", "rubia", "clara", "luenga", "mayor", "franca", "real", "dorada"],
    streetNames: ["Mayor", "del Sol", "de la Luna", "Real", "Nueva", "de la Fuente", "del Río", "de los Olivos", "del Carmen", "de la Paz", "del Prado", "de las Flores", "Ancha", "del Molino", "de la Estación", "del Mercado"],
    streetTypes: ["Calle", "Avenida", "Plaza", "Paseo", "Camino"],
    streetFormat: "{type} {name}, {n}",
    regions: regions([
      ["Andalucía", "AN"], ["Aragón", "AR"], ["Asturias", "AS"], ["Islas Baleares", "IB"], ["Canarias", "CN"], ["Cantabria", "CB"],
      ["Castilla-La Mancha", "CM"], ["Castilla y León", "CL"], ["Cataluña", "CT"], ["Extremadura", "EX"], ["Galicia", "GA"],
      ["La Rioja", "RI"], ["Comunidad de Madrid", "MD"], ["Región de Murcia", "MC"], ["Navarra", "NC"], ["País Vasco", "PV"],
      ["Comunidad Valenciana", "VC"],
    ]),
    postalMask: "#####",
    companySuffixes: ["S.L.", "S.A.", "e Hijos", "Grupo"],
    phone: {
      national: ["(N##) 555-01##"],
      international: ["+1 N## 555 01##"],
      note: US_FALLBACK_NOTE,
    },
  },
};

export const LOCALE_IDS = Object.keys(LOCALES) as LocaleId[];

export function isLocaleId(value: unknown): value is LocaleId {
  return typeof value === "string" && Object.hasOwn(LOCALES, value);
}

/** Countries for the "random country" option. */
export const COUNTRIES: { name: string; alpha2: string; alpha3: string }[] = [
  ["Argentina", "AR", "ARG"], ["Australia", "AU", "AUS"], ["Austria", "AT", "AUT"], ["Belgium", "BE", "BEL"], ["Brazil", "BR", "BRA"],
  ["Canada", "CA", "CAN"], ["Chile", "CL", "CHL"], ["Colombia", "CO", "COL"], ["Czechia", "CZ", "CZE"], ["Denmark", "DK", "DNK"],
  ["Egypt", "EG", "EGY"], ["Finland", "FI", "FIN"], ["France", "FR", "FRA"], ["Germany", "DE", "DEU"], ["Ghana", "GH", "GHA"],
  ["Greece", "GR", "GRC"], ["India", "IN", "IND"], ["Indonesia", "ID", "IDN"], ["Ireland", "IE", "IRL"], ["Italy", "IT", "ITA"],
  ["Japan", "JP", "JPN"], ["Kenya", "KE", "KEN"], ["Malaysia", "MY", "MYS"], ["Mexico", "MX", "MEX"], ["Morocco", "MA", "MAR"],
  ["Netherlands", "NL", "NLD"], ["New Zealand", "NZ", "NZL"], ["Nigeria", "NG", "NGA"], ["Norway", "NO", "NOR"], ["Peru", "PE", "PER"],
  ["Philippines", "PH", "PHL"], ["Poland", "PL", "POL"], ["Portugal", "PT", "PRT"], ["Singapore", "SG", "SGP"], ["South Africa", "ZA", "ZAF"],
  ["South Korea", "KR", "KOR"], ["Spain", "ES", "ESP"], ["Sweden", "SE", "SWE"], ["Switzerland", "CH", "CHE"], ["Thailand", "TH", "THA"],
  ["Turkey", "TR", "TUR"], ["United Kingdom", "GB", "GBR"], ["United States", "US", "USA"], ["Vietnam", "VN", "VNM"],
].map(([name, alpha2, alpha3]) => ({ name, alpha2, alpha3 }));
