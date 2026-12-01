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

export interface CategoryVisual {
  icon: LucideIcon;
  bgClass: string;
  textClass: string;
  barClass: string;
}

const CATEGORY_VISUALS: Record<string, CategoryVisual> = {
  // Receitas
  salary: {
    icon: Briefcase,
    bgClass: "bg-emerald-50 dark:bg-emerald-500/15",
    textClass: "text-emerald-600 dark:text-emerald-400",
    barClass: "bg-emerald-500",
  },
  freelance: {
    icon: Laptop,
    bgClass: "bg-teal-50 dark:bg-teal-500/15",
    textClass: "text-teal-600 dark:text-teal-400",
    barClass: "bg-teal-500",
  },
  investments: {
    icon: TrendingUp,
    bgClass: "bg-cyan-50 dark:bg-cyan-500/15",
    textClass: "text-cyan-600 dark:text-cyan-400",
    barClass: "bg-cyan-500",
  },
  other_income: {
    icon: MoreHorizontal,
    bgClass: "bg-slate-100 dark:bg-slate-800",
    textClass: "text-slate-600 dark:text-slate-400",
    barClass: "bg-slate-500",
  },
  // Despesas
  food: {
    icon: Utensils,
    bgClass: "bg-orange-50 dark:bg-orange-500/15",
    textClass: "text-orange-600 dark:text-orange-400",
    barClass: "bg-orange-500",
  },
  clothing: {
    icon: Shirt,
    bgClass: "bg-violet-50 dark:bg-violet-500/15",
    textClass: "text-violet-600 dark:text-violet-400",
    barClass: "bg-violet-500",
  },
  housing: {
    icon: Home,
    bgClass: "bg-indigo-50 dark:bg-indigo-500/15",
    textClass: "text-indigo-600 dark:text-indigo-400",
    barClass: "bg-indigo-500",
  },
  transport: {
    icon: Car,
    bgClass: "bg-sky-50 dark:bg-sky-500/15",
    textClass: "text-sky-600 dark:text-sky-400",
    barClass: "bg-sky-500",
  },
  health: {
    icon: HeartPulse,
    bgClass: "bg-rose-50 dark:bg-rose-500/15",
    textClass: "text-rose-600 dark:text-rose-400",
    barClass: "bg-rose-500",
  },
  bills: {
    icon: Receipt,
    bgClass: "bg-amber-50 dark:bg-amber-500/15",
    textClass: "text-amber-600 dark:text-amber-400",
    barClass: "bg-amber-500",
  },
  leisure: {
    icon: Gamepad2,
    bgClass: "bg-pink-50 dark:bg-pink-500/15",
    textClass: "text-pink-600 dark:text-pink-400",
    barClass: "bg-pink-500",
  },
  education: {
    icon: BookOpen,
    bgClass: "bg-blue-50 dark:bg-blue-500/15",
    textClass: "text-blue-600 dark:text-blue-400",
    barClass: "bg-blue-500",
  },
  other_expense: {
    icon: MoreHorizontal,
    bgClass: "bg-slate-100 dark:bg-slate-800",
    textClass: "text-slate-600 dark:text-slate-400",
    barClass: "bg-slate-500",
  },
};

export function getCategoryVisual(categoryId: string): CategoryVisual {
  return (
    CATEGORY_VISUALS[categoryId] ?? {
      icon: MoreHorizontal,
      bgClass: "bg-slate-100 dark:bg-slate-800",
      textClass: "text-slate-600 dark:text-slate-400",
      barClass: "bg-slate-500",
    }
  );
}
