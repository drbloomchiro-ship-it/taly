export const knownBattleCategories = [
  "Singing / Vocals",
  "Dancing",
  "Music (Instruments & Bands)",
  "Magic / Illusion",
  "Comedy / Stand-Up",
  "Cooking",
  "Drinks",
  "Variety Acts",
  "Acrobats / Circus / Aerial",
  "Fitness / Strength / Stunts",
  "Acting / Skits",
  "Visual Arts",
  "Fashion / Style",
  "Animal Acts",
];

const defaultBattleCategory = "Variety Acts";

const openCategoryValues = new Set(["", "open", "unknown", "uncategorized", "general"]);

const categoryAliases = {
  dance: "Dancing",
  "salsa dancing": "Dancing",
  "hip-hop dancing": "Dancing",
  "hip hop dancing": "Dancing",
  ballet: "Dancing",
  "tap dancing": "Dancing",
  dancing: "Dancing",
  food: "Cooking",
  cakes: "Cooking",
  cake: "Cooking",
  pizza: "Cooking",
  pasta: "Cooking",
  barbecue: "Cooking",
  cooking: "Cooking",
  coffee: "Drinks",
  drinks: "Drinks",
  drink: "Drinks",
  fitness: "Fitness / Strength / Stunts",
  skateboarding: "Fitness / Strength / Stunts",
  skating: "Fitness / Strength / Stunts",
  surfing: "Fitness / Strength / Stunts",
  yoga: "Fitness / Strength / Stunts",
  basketball: "Fitness / Strength / Stunts",
  soccer: "Fitness / Strength / Stunts",
  boxing: "Fitness / Strength / Stunts",
  running: "Fitness / Strength / Stunts",
  aerial: "Acrobats / Circus / Aerial",
  gymnastics: "Acrobats / Circus / Aerial",
  acrobats: "Acrobats / Circus / Aerial",
  circus: "Acrobats / Circus / Aerial",
  performance: "Variety Acts",
  rap: "Singing / Vocals",
  singing: "Singing / Vocals",
  vocals: "Singing / Vocals",
  guitar: "Music (Instruments & Bands)",
  piano: "Music (Instruments & Bands)",
  violin: "Music (Instruments & Bands)",
  sax: "Music (Instruments & Bands)",
  saxophone: "Music (Instruments & Bands)",
  drums: "Music (Instruments & Bands)",
  instrumental: "Music (Instruments & Bands)",
  magic: "Magic / Illusion",
  illusion: "Magic / Illusion",
  comedy: "Comedy / Stand-Up",
  jokes: "Comedy / Stand-Up",
  style: "Fashion / Style",
  fashion: "Fashion / Style",
  acting: "Acting / Skits",
  skits: "Acting / Skits",
  painting: "Visual Arts",
  art: "Visual Arts",
  animals: "Animal Acts",
  pets: "Animal Acts",
};

const categoryPatterns = [
  {
    category: "Dancing",
    pattern:
      /\b(street|dance|dancing|choreo|choreography|groove|glow|step|afterglow|velvet|flow|salsa|bachata|merengue|hip hop|hip-hop|hiphop|ballet|pointe|tap dancing|breakdance|breakdancing)\b/,
  },
  {
    category: "Singing / Vocals",
    pattern:
      /\b(sing|singing|singer|vocal|vocals|karaoke|song cover|cover song|rap|rapper|rapping|cypher|bars|verse|choir|a cappella|acapella)\b/,
  },
  {
    category: "Music (Instruments & Bands)",
    pattern:
      /\b(music|instrument|instruments|instrumental|band|bands|guitar|guitarist|piano|pianist|keyboard|acoustic|violin|violins|violinist|fiddle|fiddler|sax|saxophone|saxophonist|drums|drum|drumming|percussion)\b/,
  },
  {
    category: "Magic / Illusion",
    pattern: /\b(magic|magician|illusion|illusionist|card trick|sleight|levitation|mind reading)\b/,
  },
  {
    category: "Comedy / Stand-Up",
    pattern: /\b(comedy|comedian|funny|laugh|joke|jokes|standup|stand-up|stand up|punchline)\b/,
  },
  {
    category: "Acrobats / Circus / Aerial",
    pattern:
      /\b(aerial|aerialist|silks|lyra|trapeze|circus|acrobat|acrobatics|gymnastics|cartwheel|handstand|backbend|backflip|frontflip|tumble|tumbling)\b/,
  },
  {
    category: "Fitness / Strength / Stunts",
    pattern:
      /\b(fitness|workout|gym|training|skate|skating|skateboard|skateboarding|boarding|kickflip|ollie|surf|surfing|surfboard|wave|waves|yoga|yogi|asana|vinyasa|running|sprint|basketball|hoops|soccer|football|futbol|boxing|tennis|pickleball|baseball|softball|volleyball|lift|lifting|strength|stunt|stunts)\b/,
  },
  {
    category: "Acting / Skits",
    pattern: /\b(acting|actor|actress|monologue|scene|skit|sketch|improv|roleplay|role play|dramatic)\b/,
  },
  {
    category: "Visual Arts",
    pattern: /\b(paint|painting|painter|draw|drawing|sketch|illustration|speed art|speedart|canvas|mural|sculpt|sculpture)\b/,
  },
  {
    category: "Fashion / Style",
    pattern: /\b(style|glam|sneaker|sneakers|fashion|fit check|fitcheck|outfit|outfits|makeup|beauty)\b/,
  },
  {
    category: "Animal Acts",
    pattern: /\b(animal|animals|pet|pets|dog|dogs|cat|cats|horse|horses|bird|birds|trick dog|trained animal)\b/,
  },
  {
    category: "Cooking",
    pattern:
      /\b(food|plate|grill|chef|dish|cook|cooking|recipe|kitchen|bake|baking|cake|cakes|cupcake|frosting|icing|dessert|pastry|pizza|pasta|spaghetti|ravioli|noodles|bbq|barbecue|brisket|ribs)\b/,
  },
  {
    category: "Drinks",
    pattern:
      /\b(drink|drinks|cocktail|cocktails|mocktail|smoothie|juice|coffee|coffeemaking|espresso|latte|barista|brew|brewing|cafe|creamer|cold brew|cappuccino|tea|matcha)\b/,
  },
  {
    category: "Variety Acts",
    pattern:
      /\b(variety|unique|unusual|talent|talents|performance)\b/,
  },
];

function normalizeBattleCategory(value = "") {
  const normalized = String(value || "").trim();

  if (!normalized || openCategoryValues.has(normalized.toLowerCase())) {
    return "";
  }

  return (
    knownBattleCategories.find((category) => category.toLowerCase() === normalized.toLowerCase()) ||
    categoryAliases[normalized.toLowerCase()] ||
    normalized
  );
}

function getBattleMetadata(battle) {
  return battle?.battle_metadata && typeof battle.battle_metadata === "object" ? battle.battle_metadata : {};
}

function getBattleContender(battle, metadata, side) {
  const localContender = side === "B" ? battle?.contenderB : battle?.contenderA;
  const metadataContender = side === "B" ? metadata?.contenderB : metadata?.contenderA;

  return localContender && typeof localContender === "object"
    ? localContender
    : metadataContender && typeof metadataContender === "object"
      ? metadataContender
      : {};
}

function findFirstCategory(values = []) {
  for (const value of values) {
    const category = normalizeBattleCategory(value);

    if (category) {
      return category;
    }
  }

  return "";
}

export function inferBattleCategoryFromText({ title = "", hashtags = [] } = {}) {
  const haystack = [title, ...(Array.isArray(hashtags) ? hashtags : [hashtags])]
    .join(" ")
    .toLowerCase();
  const match = categoryPatterns.find(({ pattern }) => pattern.test(haystack));

  return match?.category || defaultBattleCategory;
}

function getStoredBattleCategory(battle, metadata) {
  return findFirstCategory([
    battle?.matchedCategory,
    metadata?.matchedCategory,
    battle?.category,
  ]);
}

function getScannedBattleCategory(battle, metadata, contenderA, contenderB) {
  return findFirstCategory([
    battle?.videoScan?.categoryHint,
    metadata?.videoScan?.categoryHint,
    battle?.contentScan?.categoryHint,
    contenderA?.contentScan?.categoryHint,
    contenderB?.contentScan?.categoryHint,
  ]);
}

export function getLeaderboardCategoryFromBattle(battle) {
  const metadata = getBattleMetadata(battle);
  const contenderA = getBattleContender(battle, metadata, "A");
  const contenderB = getBattleContender(battle, metadata, "B");
  const storedCategory = getStoredBattleCategory(battle, metadata);
  const scannedCategory = getScannedBattleCategory(battle, metadata, contenderA, contenderB);

  if (storedCategory && (storedCategory !== defaultBattleCategory || !scannedCategory || scannedCategory === defaultBattleCategory)) {
    return storedCategory;
  }

  if (scannedCategory) {
    return scannedCategory;
  }

  return inferBattleCategoryFromText({
    title: battle?.title,
    hashtags: [
      ...(battle?.hashtags || []),
      ...(metadata?.hashtags || []),
      contenderA?.clipTitle,
      contenderA?.note,
      contenderB?.clipTitle,
      contenderB?.note,
    ].filter(Boolean),
  });
}
