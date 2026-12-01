import {
  BookOpen,
  CircleDollarSign,
  Briefcase,
  Car,
  Gamepad2,
  HeartPulse,
  Home,
  Laptop,
  MoreHorizontal,
  Receipt,
  Shirt,
  TrendingUp,
  ShoppingBag,
  Plane,
  Baby,
  PawPrint,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { getAllCategories } from "./types";

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  salary: Briefcase,
  freelance: Laptop,
  investments: TrendingUp,
  food: Utensils,
  clothing: Shirt,
  housing: Home,
  transport: Car,
  health: HeartPulse,
  bills: Receipt,
  leisure: Gamepad2,
  education: BookOpen,
  other_income: CircleDollarSign,
  other_expense: MoreHorizontal,
  investment: TrendingUp,
  "CircleDollarSign": CircleDollarSign,
  "ShoppingBag": ShoppingBag,
  "Plane": Plane,
  "Baby": Baby,
  "PawPrint": PawPrint,
};

/** A identidade da categoria é o ícone; a cor fica reservada para estado e tipo. */
export function getCategoryVisual(categoryId: string): { icon: LucideIcon; color?: string } {
  const category = getAllCategories().find((c) => c.id === categoryId);
  return { icon: CATEGORY_ICONS[category?.icon ?? ""] ?? CATEGORY_ICONS[categoryId] ?? MoreHorizontal, color: category?.color };
}
