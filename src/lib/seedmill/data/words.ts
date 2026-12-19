/** Word lists that do not depend on the locale. All assembled for SeedMill from generic parts. */

export const LOREM = (
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua " +
  "enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in " +
  "reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa " +
  "qui officia deserunt mollit anim id est laborum at vero eos accusamus iusto odio dignissimos ducimus blanditiis praesentium " +
  "deleniti atque corrupti quos dolores quas molestias excepturi obcaecati similique mollitia animi harum quidem rerum facilis " +
  "expedita distinctio nam libero tempore cum soluta nobis eligendi optio cumque nihil impedit quo minus quod maxime placeat"
).split(" ");

export const COMPANY_A = ["Bright", "North", "Silver", "Blue", "Iron", "Green", "Red", "Clear", "Swift", "Stone", "Cedar", "Amber", "Copper", "Lumen", "Vertex", "Harbor", "Summit", "Nimbus", "Quill", "Ember", "Tidal", "Alder", "Pixel", "Orbit"];
export const COMPANY_B = ["field", "wave", "works", "forge", "path", "line", "peak", "gate", "leaf", "crest", "spark", "bridge", "loop", "stack", "mill", "port"];
export const COMPANY_C = ["Labs", "Systems", "Logistics", "Foods", "Partners", "Studio", "Supply", "Media", "Robotics", "Energy", "Health", "Analytics", "Software", "Trading", "Consulting", "Outfitters"];

export const JOB_LEVELS = ["Junior", "Senior", "Lead", "Principal", "Associate"];
export const JOB_TITLES = [
  "Software Engineer", "Data Analyst", "Product Manager", "UX Designer", "Account Executive", "Marketing Specialist", "Financial Analyst",
  "Operations Manager", "Customer Support Agent", "QA Engineer", "DevOps Engineer", "HR Generalist", "Sales Representative", "Content Writer",
  "Project Manager", "Business Analyst", "Security Engineer", "Data Scientist", "Office Administrator", "Recruiter", "Accountant",
  "Technical Writer", "Solutions Architect", "Research Scientist", "Graphic Designer", "Supply Chain Planner", "Legal Counsel",
  "IT Technician", "Community Manager", "Procurement Officer",
];

export const PRODUCT_ADJECTIVES = ["Compact", "Ergonomic", "Wireless", "Portable", "Classic", "Modular", "Eco", "Premium", "Slim", "Rugged", "Smart", "Foldable", "Insulated", "Handmade", "Recycled", "Everyday"];
export const PRODUCT_MATERIALS = ["Bamboo", "Steel", "Cotton", "Ceramic", "Oak", "Linen", "Glass", "Leather", "Cork", "Aluminium", "Wool", "Granite"];
export const PRODUCT_NOUNS = ["Lamp", "Backpack", "Water Bottle", "Notebook", "Desk", "Chair", "Keyboard", "Mug", "Headphones", "Wallet", "Planter", "Speaker", "Blanket", "Cutting Board", "Phone Stand", "Jacket", "Clock", "Tray"];

export const COLOR_NAMES = [
  "Red", "Crimson", "Coral", "Salmon", "Orange", "Amber", "Gold", "Yellow", "Lime", "Olive", "Green", "Emerald", "Mint", "Teal", "Turquoise",
  "Cyan", "Sky Blue", "Blue", "Navy", "Indigo", "Violet", "Purple", "Lavender", "Magenta", "Pink", "Rose", "Maroon", "Brown", "Tan", "Beige",
  "Ivory", "White", "Silver", "Grey", "Charcoal", "Black",
];

export const URL_SUBDOMAINS = ["www", "app", "shop", "blog", "docs", "api", "cdn", "static", "news", "help"];
export const URL_SEGMENTS = ["products", "articles", "users", "orders", "reports", "posts", "category", "search", "account", "downloads", "events", "gallery", "pricing", "about", "team", "archive"];
export const RESERVED_DOMAINS = ["example.com", "example.org", "example.net"];

export const FILE_WORDS = ["report", "invoice", "summary", "draft", "notes", "backup", "export", "photo", "scan", "budget", "plan", "minutes", "contract", "manual", "dataset", "chart", "logo", "banner", "config", "readme", "schedule", "proposal", "receipt", "archive"];
export const FILE_EXTENSIONS: Record<string, string[]> = {
  document: ["pdf", "docx", "txt", "md", "odt", "rtf"],
  image: ["png", "jpg", "svg", "webp", "gif"],
  data: ["csv", "json", "xml", "xlsx", "parquet", "yaml"],
  code: ["ts", "js", "py", "go", "rs", "sql", "sh"],
  archive: ["zip", "tar.gz", "7z"],
};

/** `{v}` is replaced with a browser major version, `{os}` with an OS minor version. */
export const USER_AGENTS: { template: string; v: [number, number]; os?: [number, number] }[] = [
  { template: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36", v: [120, 142] },
  { template: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36", v: [120, 142] },
  { template: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36", v: [120, 142] },
  { template: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36 Edg/{v}.0.0.0", v: [120, 142] },
  { template: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:{v}.0) Gecko/20100101 Firefox/{v}.0", v: [115, 144] },
  { template: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:{v}.0) Gecko/20100101 Firefox/{v}.0", v: [115, 144] },
  { template: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:{v}.0) Gecko/20100101 Firefox/{v}.0", v: [115, 144] },
  { template: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{v}.{os} Safari/605.1.15", v: [16, 18], os: [0, 5] },
  { template: "Mozilla/5.0 (iPhone; CPU iPhone OS {v}_{os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{v}.{os} Mobile/15E148 Safari/604.1", v: [16, 18], os: [0, 5] },
  { template: "Mozilla/5.0 (iPad; CPU OS {v}_{os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{v}.{os} Mobile/15E148 Safari/604.1", v: [16, 18], os: [0, 5] },
  { template: "Mozilla/5.0 (Linux; Android {os}; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Mobile Safari/537.36", v: [120, 142], os: [11, 15] },
];

export const CURRENCIES: Record<string, { symbol: string; decimals: number }> = {
  USD: { symbol: "$", decimals: 2 },
  EUR: { symbol: "€", decimals: 2 },
  GBP: { symbol: "£", decimals: 2 },
  AUD: { symbol: "A$", decimals: 2 },
  CAD: { symbol: "C$", decimals: 2 },
  CHF: { symbol: "CHF ", decimals: 2 },
  JPY: { symbol: "¥", decimals: 0 },
  INR: { symbol: "₹", decimals: 2 },
  BRL: { symbol: "R$", decimals: 2 },
  MXN: { symbol: "MX$", decimals: 2 },
};
