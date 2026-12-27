type Issue = {
  title: string;
  text: string;
  slug: string;
  number: number;
  link: string;
  at: number;
  id: string;
  kind: "Day" | "Week" | "Archive";
};
export const issues: Issue[];
export function due(now?: number): Issue[];
export function featured(now?: number): Issue | undefined;
