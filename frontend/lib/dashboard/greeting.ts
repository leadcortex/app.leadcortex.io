// frontend/lib/dashboard/greeting.ts

export type Greeting = "Bonjour" | "Bon après-midi" | "Bonsoir";

export function getGreeting(date: Date): Greeting {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Bonjour";
  if (hour >= 12 && hour < 18) return "Bon après-midi";
  return "Bonsoir";
}
