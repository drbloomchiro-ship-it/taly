export const COIN_PACKS = [
  { coins: 100, price: 1.99 },
  { coins: 500, price: 7.99 },
  { coins: 1000, price: 14.99 },
  { coins: 2200, price: 29.99 },
  { coins: 5000, price: 59.99 },
  { coins: 10000, price: 99.99 },
];

const coinPackUiMeta = {
  100: {
    packId: "coins_100",
    appleProductId: "com.taly.coins.100",
    imageSrc: "/coin-stacks/stack-100-custom.png",
    badge: "",
  },
  500: {
    packId: "coins_500",
    appleProductId: "com.taly.coins.500",
    imageSrc: "/coin-stacks/stack-500-custom.png",
    badge: "",
  },
  1000: {
    packId: "coins_1000",
    appleProductId: "com.taly.coins.1000",
    imageSrc: "/coin-stacks/stack-1000-custom.png",
    badge: "",
  },
  2200: {
    packId: "coins_2200",
    appleProductId: "com.taly.coins.2200",
    imageSrc: "/coin-stacks/stack-2200-custom.png",
    badge: "Best value",
  },
  5000: {
    packId: "coins_5000",
    appleProductId: "com.taly.coins.5000",
    imageSrc: "/coin-stacks/stack-5000-custom.png",
    badge: "Popular",
  },
  10000: {
    packId: "coins_10000",
    appleProductId: "com.taly.coins.10000",
    imageSrc: "/coin-stacks/stack-10000-custom.png",
    badge: "",
  },
};

export function formatCoinPackPrice(price) {
  return `$${Number(price || 0).toFixed(2)}`;
}

export function getCoinBundleByCoins(coins) {
  const normalizedCoins = Number(coins || 0);
  const pack = COIN_PACKS.find((entry) => Number(entry.coins) === normalizedCoins);
  const meta = coinPackUiMeta[normalizedCoins];

  if (!pack || !meta) {
    return null;
  }

  return {
    id: meta.packId,
    packId: meta.packId,
    appleProductId: meta.appleProductId,
    coins: pack.coins,
    price: pack.price,
    priceLabel: formatCoinPackPrice(pack.price),
    label: `${Number(pack.coins).toLocaleString("en-US")} coins`,
    imageSrc: meta.imageSrc,
    badge: meta.badge,
    featured: Boolean(meta.badge),
  };
}

export const COIN_BUNDLES = COIN_PACKS.map((pack) => getCoinBundleByCoins(pack.coins)).filter(Boolean);
