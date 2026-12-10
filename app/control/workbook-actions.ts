"use server";

import { redirect } from "next/navigation";
import { closeSession } from "@/lib/server";

export async function signOutWorkbook() {
  await closeSession();
  redirect("/control");
}
