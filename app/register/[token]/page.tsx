import { GuestSurface } from "@/components/GuestSurface";
import Registration from "@/components/Registration";

export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <GuestSurface><Registration token={(await params).token} /></GuestSurface>;
}
