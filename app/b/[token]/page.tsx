import BookingRegistration from "@/components/BookingRegistration";
import { GuestSurface } from "@/components/GuestSurface";

export const metadata = { title: "Your booking" };

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <GuestSurface><BookingRegistration token={(await params).token} /></GuestSurface>;
}
