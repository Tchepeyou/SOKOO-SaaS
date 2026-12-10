import Link from "next/link";
import { ArrowUpRight, LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  variant?: "blue" | "green" | "orange" | "red" | "purple";
  description?: string;
  href?: string;
}

export default function StatCard({
  title,
  value,
  icon: Icon,
  variant = "blue",
  description,
  href,
}: StatCardProps) {
  const variantStyles = {
    blue: {
      iconBg: "bg-slate-200/80",
      iconColor: "text-slate-700",
      hoverBorder: "hover:border-slate-300/80",
    },
    green: {
      iconBg: "bg-green-100",
      iconColor: "text-green-600",
      hoverBorder: "hover:border-green-200",
    },
    orange: {
      iconBg: "bg-yellow-100/80",
      iconColor: "text-yellow-600",
      hoverBorder: "hover:border-amber-200",
    },
    red: {
      iconBg: "bg-rose-100",
      iconColor: "text-rose-600",
      hoverBorder: "hover:border-rose-200",
    },
    purple: {
      iconBg: "bg-purple-100",
      iconColor: "text-purple-600",
      hoverBorder: "hover:border-purple-200",
    },
  };

  const style = variantStyles[variant] || variantStyles.blue;

  const cardContent = (
    <div
      className={cn(
        "bg-[#f8f9fa] rounded-2xl p-3.5 sm:p-4 flex flex-col items-start gap-2 border border-transparent transition-all duration-200 relative overflow-hidden group print:bg-white print:border print:border-slate-200 print:shadow-none print:break-inside-avoid",
        href
          ? cn(
              "cursor-pointer hover:bg-white hover:shadow-md hover:shadow-slate-200/70 hover:-translate-y-0.5 active:scale-[0.98]",
              style.hoverBorder
            )
          : "hover:bg-[#f1f3f5]"
      )}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <div
          className={cn(
            "p-1.5 rounded-full flex-shrink-0 flex items-center justify-center relative z-10 transition-transform duration-200",
            href && "group-hover:scale-105",
            style.iconBg
          )}
        >
          <Icon className={cn("h-4 w-4", style.iconColor)} strokeWidth={2} />
        </div>
        {href && (
          <ArrowUpRight
            className="h-4 w-4 text-slate-300 group-hover:text-slate-700 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-200 shrink-0"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="relative z-10 w-full mt-1">
        <p className="text-2xl sm:text-[26px] leading-none font-bold tracking-tight text-slate-900">
          {value}
        </p>
      </div>
      <div className="relative z-10 w-full flex items-center justify-between gap-1 mt-2 border-t border-slate-200/60 pt-2">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500 group-hover:text-slate-800 transition-colors truncate">
          {title}
        </p>
        <span
          className="inline-flex items-center justify-center h-3.5 w-3.5 rounded-full border border-slate-300 text-slate-400 text-[9px] font-medium shrink-0"
          title={description}
        >
          i
        </span>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-label={`${title} : ${value}${description ? ` (${description})` : ""}`}
        className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
      >
        {cardContent}
      </Link>
    );
  }

  return cardContent;
}
