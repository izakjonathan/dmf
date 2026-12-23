import { redirect } from "next/navigation";

/** The control center used to have this address. Saved links keep working: the browser carries a #part along by itself. */
export default async function ControlPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { directory, ...rest } = await searchParams;
  if (directory === "1") redirect("/directory");
  const query = new URLSearchParams(Object.entries(rest).flatMap(([key, value]) => [value ?? []].flat().map((item) => [key, item])));
  redirect("/" + (query.size ? "?" + query : ""));
}
