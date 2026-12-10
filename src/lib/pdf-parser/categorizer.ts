import { normalizeMerchantKey } from "@/lib/security/sanitize";
import type { CategoryRecord, MerchantRuleRecord } from "@/types/domain";

const BUILTIN_KEYWORD_CATEGORY_MAP: Array<{ keywords: string[]; categoryName: string }> = [
  {
    keywords: [
      "swiggy",
      "zomato",
      "restaurant",
      "hotel",
      "cafe",
      "bakery",
      "canteen",
      "mess",
      "chai",
      "tea",
      "coffee",
      "biryani",
      "pizza",
      "domino",
      "kfc",
      "mcdonald",
      "burger",
    ],
    categoryName: "Food and dining",
  },
  {
    keywords: [
      "ksrtc",
      "indian railways",
      "irctc",
      "uber",
      "ola",
      "rapido",
      "metro",
      "redbus",
      "bus",
      "auto",
      "petrol",
      "fuel",
      "indigo",
      "train",
    ],
    categoryName: "Travel",
  },
  {
    keywords: ["amazon", "flipkart", "myntra", "meesho", "ajio", "nykaa", "decathlon"],
    categoryName: "Shopping",
  },
  {
    keywords: ["jio", "airtel", "vodafone", "bsnl", "vi ", "recharge", "broadband", "wifi", "fibernet"],
    categoryName: "Recharge and internet",
  },
  {
    keywords: ["netflix", "spotify", "hotstar", "prime", "youtube", "bookmyshow", "pvr", "inox", "cinema"],
    categoryName: "Entertainment",
  },
  {
    keywords: ["blinkit", "zepto", "instamart", "bigbasket", "dmart", "supermarket", "grocer", "kirana", "mart"],
    categoryName: "Groceries",
  },
  {
    keywords: ["hostel", "rent", "pg", "electricity", "water bill", "bescom", "kseb"],
    categoryName: "Hostel and rent",
  },
  {
    keywords: ["xerox", "print", "stationery", "book", "college", "university", "exam", "tuition", "udemy", "coursera"],
    categoryName: "Education",
  },
  {
    keywords: ["apollo", "pharmacy", "medical", "clinic", "hospital", "pharmeasy", "1mg", "medplus"],
    categoryName: "Health",
  },
  {
    keywords: ["apple", "google one", "icloud", "chatgpt", "notion", "subscription"],
    categoryName: "Subscriptions",
  },
];

export function suggestCategoryForMerchant(params: {
  merchant: string;
  direction: "debit" | "credit";
  categories: CategoryRecord[];
  merchantRules: MerchantRuleRecord[];
}): { category_id: string; category_name: string; matched_by: "rule" | "keyword" | "none" } {
  const normalized = normalizeMerchantKey(params.merchant);
  const categoryById = new Map(params.categories.map((c) => [c.category_id, c]));

  if (normalized) {
    // 1. User-learned merchant rules take highest priority
    const exactRule = params.merchantRules.find(
      (r) => r.normalized_merchant === normalized
    );
    if (exactRule) {
      const cat = categoryById.get(exactRule.category_id);
      if (cat) {
        return { category_id: cat.category_id, category_name: cat.name, matched_by: "rule" };
      }
    }

    const partialRule = params.merchantRules.find(
      (r) =>
        r.normalized_merchant.length >= 3 &&
        normalized.includes(r.normalized_merchant)
    );
    if (partialRule) {
      const cat = categoryById.get(partialRule.category_id);
      if (cat) {
        return { category_id: cat.category_id, category_name: cat.name, matched_by: "rule" };
      }
    }

    // 2. Deterministic keyword engine for expenses
    if (params.direction === "debit") {
      for (const rule of BUILTIN_KEYWORD_CATEGORY_MAP) {
        if (rule.keywords.some((kw) => normalized.includes(kw))) {
          const cat = params.categories.find(
            (c) =>
              c.type === "expense" &&
              c.status === "active" &&
              c.name.toLowerCase() === rule.categoryName.toLowerCase()
          );
          if (cat) {
            return {
              category_id: cat.category_id,
              category_name: cat.name,
              matched_by: "keyword",
            };
          }
        }
      }
    }
  }

  return {
    category_id: "",
    category_name: "Uncategorized",
    matched_by: "none",
  };
}
