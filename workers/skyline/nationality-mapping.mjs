// Canonical nationality normalization. This never guesses a Skyline UI value.
// ISO 3166-1 alpha-3 codes are internal identifiers, not provider dropdown values.
// This is an initial reviewed alias set, not a complete world-country catalogue; unknown labels fail closed.
const entries = [
  ["AFG", ["afghanistan", "afghane", "afghan", "afganistan"]],
  ["ALB", ["albanie", "albanaise", "albania", "arnavutluk"]],
  ["DZA", ["algérie", "algerie", "algérienne", "algerienne", "algeria", "cezayir"]],
  ["DEU", ["allemagne", "allemande", "germany", "almanya"]],
  ["AGO", ["angola", "angolaise"]],
  ["BEN", ["bénin", "benin", "béninoise", "beninoise"]],
  ["BFA", ["burkina faso", "burkinabè", "burkinabe"]],
  ["BDI", ["burundi", "burundaise"]],
  ["CMR", ["cm", "cameroun", "camerounaise", "cameroon", "kamerun"]],
  ["CAN", ["canada", "canadienne", "kanada"]],
  ["CAF", ["république centrafricaine", "republique centrafricaine", "centrafricaine", "central african republic", "orta afrika cumhuriyeti"]],
  ["CHN", ["chine", "chinoise", "china", "çin", "cin"]],
  ["COM", ["comores", "comorienne", "comoros", "komorlar"]],
  ["COG", ["cg", "cog", "congo", "congo-brazzaville", "congo brazzaville", "république du congo", "republique du congo", "republic of the congo", "congolaise (congo-brazzaville)", "congolaise (congo brazzaville)"]],
  ["COD", ["cd", "cod", "république démocratique du congo", "republique democratique du congo", "rdc", "congolaise (rdc)", "democratic republic of the congo", "kongo demokratik cumhuriyeti"]],
  ["CIV", ["côte d’ivoire", "côte d'ivoire", "cote d'ivoire", "ivoirienne", "ivory coast", "fildişi sahili", "fildisi sahili"]],
  ["DJI", ["djibouti", "djiboutienne", "cibuti"]],
  ["EGY", ["égypte", "egypte", "égyptienne", "egypt", "mısır", "misir"]],
  ["ERI", ["érythrée", "erythree", "érythréenne", "eritrean", "eritrea", "eritre"]],
  ["ETH", ["éthiopie", "ethiopie", "éthiopienne", "ethiopia", "etiopya"]],
  ["FRA", ["france", "française", "francaise", "fransa"]],
  ["GAB", ["gabon", "gabonaise"]],
  ["GMB", ["gambie", "gambienne", "gambia", "gambiya"]],
  ["GHA", ["ghana", "ghanéenne", "ghaneenne", "gana"]],
  ["GIN", ["guinée", "guinee", "guinéenne", "guineenne", "guinea", "gine"]],
  ["GNB", ["guinée-bissau", "guinee-bissau", "guinea-bissau", "gine-bissau"]],
  ["GNQ", ["guinée équatoriale", "guinee equatoriale", "equatorial guinea", "ekvator ginesi"]],
  ["KEN", ["kenya", "kényane", "kenyane"]],
  ["LBR", ["libéria", "liberia", "libérienne", "liberienne", "liberya"]],
  ["LBY", ["libye", "libyenne", "libya"]],
  ["MDG", ["madagascar", "malgache", "madagaskar"]],
  ["MWI", ["malawi", "malawienne", "malavi"]],
  ["MLI", ["mali", "malienne"]],
  ["MAR", ["maroc", "marocaine", "morocco", "fas"]],
  ["MUS", ["maurice", "mauricienne", "mauritius"]],
  ["MRT", ["mauritanie", "mauritanienne", "mauritania", "moritanya"]],
  ["MOZ", ["mozambique", "mozambicaine", "mozambik"]],
  ["NER", ["ne", "ner", "niger", "nigerien", "nigérienne", "nigerienne", "nijer"]],
  ["NGA", ["ng", "nga", "nigeria", "nigerian", "nigériane", "nigeriane", "nijerya"]],
  ["UGA", ["ouganda", "ougandaise", "uganda"]],
  ["RWA", ["rwanda", "rwandaise", "ruanda"]],
  ["SEN", ["sénégal", "senegal", "sénégalaise", "senegalaise"]],
  ["SYC", ["seychelles", "seychelloise"]],
  ["SLE", ["sierra leone", "sierra-léonaise", "sierra-leonaise"]],
  ["SOM", ["somalie", "somalienne", "somalia", "somali"]],
  ["SDN", ["soudan", "soudanaise", "sudan"]],
  ["ZAF", ["afrique du sud", "sud-africaine", "sud africaine", "south africa", "güney afrika", "guney afrika"]],
  ["SSD", ["soudan du sud", "sud-soudanaise", "south sudan", "güney sudan"]],
  ["TZA", ["tanzanie", "tanzanienne", "tanzania", "tanzanya"]],
  ["TCD", ["tchad", "tchadienne", "chad", "çad", "cad"]],
  ["TGO", ["togo", "togolaise"]],
  ["TUN", ["tunisie", "tunisienne", "tunisia", "tunus"]],
  ["TUR", ["turquie", "turque", "türkiye", "turkiye", "turkey"]],
  ["ZMB", ["zambie", "zambienne", "zambia", "zambiya"]],
  ["ZWE", ["zimbabwe", "zimbabwéenne", "zimbabweenne", "zimbabve"]],
];
const index = new Map();
for (const [iso3, aliases] of entries) {
  for (const alias of aliases) {
    const key = normalize(alias);
    const existing = index.get(key);
    if (existing && existing !== iso3) throw Error("ambiguous_nationality_alias");
    index.set(key, iso3);
  }
}
function normalize(value) {
  return typeof value === "string"
    ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[’']/g, "'").replace(/[()]/g, " ")
        .replace(/[\s_-]+/g, " ").trim().toLocaleLowerCase("en")
    : "";
}
export function resolveNationalityCode(value) {
  const key = normalize(value);
  const iso3 = key ? index.get(key) : undefined;
  return iso3 ? { status: "resolved", iso3 } : { status: "unmapped" };
}
export function resolveSkylineNationality(value, providerMapping = {}) {
  const canonical = resolveNationalityCode(value);
  if (canonical.status !== "resolved") return { status: "unmapped", iso3: null, providerValue: null };
  const providerValue = providerMapping?.[canonical.iso3];
  if (typeof providerValue !== "string" || !providerValue.trim() || providerValue !== providerValue.trim()) {
    return { status: "provider_mapping_unverified", iso3: canonical.iso3, providerValue: null };
  }
  return { status: "mapped", iso3: canonical.iso3, providerValue };
}
