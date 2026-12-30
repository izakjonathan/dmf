"use client";

import { useEffect, useState } from "react";
import { choosePhoneSize, onPhone, readPhoneSize, type PhoneSize } from "@/lib/phone-scale";
import { ChoiceSwitch } from "./ChoiceSwitch";

const letter = (size: string) => <span className="size-letter" style={{ fontSize: size }} aria-hidden="true">A</span>;
const options = [
  { value: "small", label: "Small", sign: letter("var(--text-sm)") },
  { value: "medium", label: "Medium", sign: letter("var(--text-lg)") },
  { value: "large", label: "Large", sign: letter("1.5rem") },
] as const;

/** How large everything in Stagebook is on this phone. A computer or tablet does not show it. */
export function PhoneSizeRow() {
  const [size, setSize] = useState<PhoneSize>();
  useEffect(() => { if (onPhone()) setSize(readPhoneSize()); }, []);
  if (!size) return null;
  return <div className="control-more-scheme"><span>Size</span>
    <ChoiceSwitch label="Size" options={options} value={size} onChange={(next) => { setSize(next); choosePhoneSize(next); }} /></div>;
}
