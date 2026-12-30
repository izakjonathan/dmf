import BankRequest from "@/components/BankRequest";
import BookingRegistration from "@/components/BookingRegistration";
import { GuestSurface } from "@/components/GuestSurface";

export const metadata = { title: "Your booking" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ bank?: string | string[] }>;
}) {
  const { bank } = await searchParams;
  if (typeof bank === "string") return <GuestSurface><BankRequest token={(await params).token} request={bank} /></GuestSurface>;
  return <GuestSurface><BookingRegistration token={(await params).token} /></GuestSurface>;
}
