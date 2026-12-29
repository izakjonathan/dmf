"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const askFor: Record<string, string> = {
  name: "Enter your legal name.", email: "Enter your email address, such as name@example.com.", address: "Enter your full address.",
  registration: "Enter the 4 digits of the registration number.", account: "Enter the account number, 6 to 10 digits.", iban: "Enter your IBAN.",
  cvr: "Enter the 8 digits of the CVR number.", cpr: "Enter your CPR number, 10 digits.", country: "Enter the country you live in.",
  businessType: "Choose the type of business.", vatRegistered: "Choose yes or no.", signatureName: "Enter your full name to sign.",
};

function messageFor(field: Field) {
  if (field.type === "checkbox") return "Tick this box to continue.";
  return askFor[field.name] ?? (field.validity.valueMissing ? "This answer is needed." : "Check this answer.");
}

/**
 * Says what is wrong with an answer under the field itself, in Stagebook's words instead of the browser's bubble.
 * Put `onInvalid` on the form as onInvalidCapture, and `message` anywhere inside it.
 */
export function useFieldMessage() {
  const id = useId();
  const [wrong, setWrong] = useState<{ field: Field; place: Element; text: string }>();
  /** One press reports every wrong field; only the first is shown. */
  const told = useRef(false);

  useEffect(() => {
    if (!wrong) return;
    const { field } = wrong;
    const described = field.getAttribute("aria-describedby");
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", [described, id].filter(Boolean).join(" "));
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
    const clear = () => setWrong(undefined);
    field.addEventListener("input", clear);
    return () => {
      field.removeEventListener("input", clear);
      field.removeAttribute("aria-invalid");
      if (described) field.setAttribute("aria-describedby", described);
      else field.removeAttribute("aria-describedby");
    };
  }, [wrong, id]);

  const onInvalid = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (told.current) return;
    told.current = true;
    setTimeout(() => { told.current = false; });
    const field = event.target as Field;
    setWrong({ field, place: field.closest("label") ?? field.parentElement!, text: messageFor(field) });
  };
  return { onInvalid, message: wrong && createPortal(<span id={id} className="field-wrong" role="alert">{wrong.text}</span>, wrong.place) };
}
