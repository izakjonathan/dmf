import BookingRegistration from "@/components/BookingRegistration";
import { GuestSurface } from "@/components/GuestSurface";

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <GuestSurface><BookingRegistration token={(await params).token} /></GuestSurface>;
}
