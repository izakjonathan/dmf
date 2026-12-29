"use client";

import { useState } from "react";

type Profile = {
  payee?: string;
  cvr?: string;
  businessType?: string;
  vatRegistered?: string;
  residence?: string;
  country?: string;
  gender?: string;
  cprOnFile?: boolean;
};

/**
 * Who is paid and how the fee is reported: CPR for people living in Denmark,
 * CVR for businesses (and whether a sole trader charges VAT), country for people living abroad. Gender is optional and
 * only used in anonymous totals for the Copenhagen Municipality grant report.
 */
export default function TaxFields({
  profile,
  maskedCpr,
  venueSide = false,
}: {
  profile?: Profile | null;
  maskedCpr?: string;
  /** In the control center the venue edits a profile: CPR is never forced there. */
  venueSide?: boolean;
}) {
  const [payee, setPayee] = useState(profile?.payee || "Individual");
  const [businessType, setBusinessType] = useState(profile?.businessType || "");
  const [residence, setResidence] = useState(profile?.residence || "Denmark");
  const cprStored = Boolean(maskedCpr || profile?.cprOnFile);
  return (
    <>
      <label>
        Who is paid
        <select name="payee" value={payee} onChange={(e) => setPayee(e.target.value)}>
          <option value="Individual">{venueSide ? "A person" : "Me, as a person"}</option>
          <option value="Business">{venueSide ? "A business (CVR)" : "My business (CVR)"}</option>
        </select>
      </label>
      {payee === "Business" ? (
        <>
          <label>
            Business type
            <select name="businessType" value={businessType} onChange={(e) => setBusinessType(e.target.value)} required>
              <option value="" disabled>
                Select business type
              </option>
              <option>Sole trader</option>
              <option value="Company">Company (ApS, A/S, IVS)</option>
            </select>
          </label>
          {businessType === "Sole trader" && (
            <label>
              Charges Danish VAT (moms)
              <select name="vatRegistered" defaultValue={profile?.vatRegistered || ""} required>
                <option value="" disabled>
                  Select yes or no
                </option>
                <option>No</option>
                <option>Yes</option>
              </select>
              <small className="field-hint">{venueSide ? "Without VAT, you report the fee to SKAT on the CVR." : "Without VAT, the venue reports your fee to SKAT on your CVR."}</small>
            </label>
          )}
          <label>
            CVR
            <input
              name="cvr"
              pattern="[0-9]{8}"
              inputMode="numeric"
              defaultValue={profile?.cvr}
              required
            />
          </label>
        </>
      ) : (
        <>
          <label>
            {venueSide ? "Lives in" : "Where you live"}
            <select
              name="residence"
              value={residence}
              onChange={(e) => setResidence(e.target.value)}
            >
              <option value="Denmark">Denmark</option>
              <option value="Abroad">Outside Denmark</option>
            </select>
          </label>
          {residence === "Abroad" ? (
            <label>
              Country
              <input
                name="country"
                autoComplete="country-name"
                defaultValue={profile?.country}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
          ) : (
            <label>
              CPR number
              <input
                name="cpr"
                placeholder={maskedCpr || "ddmmyy-xxxx"}
                inputMode="numeric"
                pattern="[0-9]{6}-?[0-9]{4}"
                autoComplete="off"
                required={!venueSide && !cprStored}
              />
              <small className="field-hint">
                {cprStored
                  ? "On file. Leave empty to keep it."
                  : venueSide
                    ? "Needed before a payment can be recorded."
                    : "The venue reports your fee to SKAT on your CPR number."}
              </small>
            </label>
          )}
        </>
      )}
      <label>
        Gender (optional)
        <select name="gender" defaultValue={profile?.gender || ""}>
          <option value="">Not answered</option>
          <option>Woman</option>
          <option>Man</option>
          <option>Non-binary</option>
          <option>Prefer not to say</option>
        </select>
        <small className="field-hint">Only used in anonymous totals for the venue&apos;s grant report.</small>
      </label>
    </>
  );
}
