import BookingRegistration from "@/components/BookingRegistration";
import "./registration.css";
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <BookingRegistration token={(await params).token} />;
}
