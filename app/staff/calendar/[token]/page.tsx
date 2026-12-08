import StaffCalendar from "@/components/StaffCalendar";

export const metadata = {
  title: "Staff Calendar | Stagebook",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <StaffCalendar token={(await params).token} />;
}
