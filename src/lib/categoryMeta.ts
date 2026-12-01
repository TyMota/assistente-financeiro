import {
  BookOpen,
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
  Utensils,
  type LucideIcon,
} from "lucide-react";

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
};

/** A identidade da categoria é o ícone; a cor fica reservada para estado e tipo. */
export function getCategoryVisual(categoryId: string): { icon: LucideIcon } {
  return { icon: CATEGORY_ICONS[categoryId] ?? MoreHorizontal };
}
