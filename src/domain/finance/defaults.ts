import type { CategoryRecord, CategoryType } from "@/types/domain";

export interface DefaultCategoryTemplate {
  slug: string;
  name: string;
  type: CategoryType;
  icon: string;
  colour: string;
}

export const DEFAULT_CATEGORIES: DefaultCategoryTemplate[] = [
  { slug: "food-dining", name: "Food and dining", type: "expense", icon: "Utensils", colour: "#202123" },
  { slug: "hostel-rent", name: "Hostel and rent", type: "expense", icon: "Home", colour: "#404040" },
  { slug: "groceries", name: "Groceries", type: "expense", icon: "ShoppingBasket", colour: "#67B54B" },
  { slug: "travel", name: "Travel", type: "expense", icon: "Train", colour: "#8197CF" },
  { slug: "education", name: "Education", type: "expense", icon: "GraduationCap", colour: "#525252" },
  { slug: "shopping", name: "Shopping", type: "expense", icon: "ShoppingBag", colour: "#DF9B52" },
  { slug: "entertainment", name: "Entertainment", type: "expense", icon: "Film", colour: "#737373" },
  { slug: "recharge-internet", name: "Recharge and internet", type: "expense", icon: "Wifi", colour: "#8197CF" },
  { slug: "health", name: "Health", type: "expense", icon: "HeartPulse", colour: "#B84545" },
  { slug: "subscriptions", name: "Subscriptions", type: "expense", icon: "Repeat", colour: "#525252" },
  { slug: "personal-care", name: "Personal care", type: "expense", icon: "Sparkles", colour: "#737373" },
  { slug: "miscellaneous", name: "Miscellaneous", type: "expense", icon: "Layers", colour: "#A3A3A3" },
  // Income categories
  { slug: "allowance", name: "Allowance", type: "income", icon: "Wallet", colour: "#67B54B" },
  { slug: "stipend", name: "Stipend & scholarship", type: "income", icon: "Award", colour: "#8197CF" },
  { slug: "freelance", name: "Part-time & freelance", type: "income", icon: "Briefcase", colour: "#202123" },
  { slug: "gift", name: "Gift", type: "income", icon: "Gift", colour: "#DF9B52" },
  { slug: "other-income", name: "Other income", type: "income", icon: "PlusCircle", colour: "#737373" },
];

export function buildDefaultCategoriesForUser(userId: string): CategoryRecord[] {
  return DEFAULT_CATEGORIES.map((tpl) => ({
    category_id: `cat_${userId.slice(0, 8)}_${tpl.slug}`,
    user_id: userId,
    name: tpl.name,
    type: tpl.type,
    icon: tpl.icon,
    colour: tpl.colour,
    status: "active",
  }));
}
