import { formatDistanceToNowStrict, format, isToday, isYesterday } from "date-fns";

export const ago = (iso: string) => formatDistanceToNowStrict(new Date(iso), { addSuffix: true });
export const longDate = (iso: string) => format(new Date(iso), "d MMM yyyy");
export const timeOf = (iso: string) => format(new Date(iso), "h:mm a");
export const dayLabel = (iso: string) => {
  const d = new Date(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEEE, d MMMM yyyy");
};
