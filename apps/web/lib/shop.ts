export interface ShopItem {
  id: string;
  variantId: string;
  title: string;
  kind: string;
  priceRwf: number;
  audience: "WOMEN" | "MEN" | "UNISEX";
  image: string | null;
  /** On the AI model. */
  worn: string | null;
  cutout: string | null;
  canTry: boolean;
  tried: boolean;
  colours: { id: string; name: string; hex: string }[];
  maker: { name: string; handle: string; verified: boolean };
}
export interface ShopPage {
  items: ShopItem[];
  total: number;
  more: boolean;
  kinds: { kind: string; count: number }[];
  colours: string[];
  who: "women" | "men" | "all";
  /** Nothing matched the words exactly; these are the nearest. */
  close: boolean;
}
export interface ShopRow {
  id: string;
  handle: string;
  name: string;
  memberType: "TAILOR" | "COOPERATIVE" | "SELLER";
  verified: boolean;
  sector: string;
  rating: number;
  reviewCount: number;
  productCount: number;
  pictures: string[];
  region: string;
}

/** The demo models in their own clothes (AI-generated people). Every worn picture was made on one of these photos. */
export const modelPhoto = (worn: string) => `/tryon/model-${worn.includes("-garden.") ? "women-garden" : worn.includes("-city.") ? "women" : "men"}.webp`;
export const onWoman = (worn: string | null) => /-(city|garden)\./.test(worn ?? "");
