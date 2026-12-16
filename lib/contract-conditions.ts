/** The venue's own performance contract. The PDF and the signing page must show the same text for a version. */
export const venueConditionsVersion = "venue-performance-en-1";

export const venueConditions = [
  ["Binding agreement", "This contract covers a live music performance. It is binding once both the venue and the performer have signed it."],
  ["Fee and payment", "The venue pays the agreed fee by bank transfer to the account the performer has registered. Payment is made on the first working day after the performance, unless this contract states another date. The fee is the full payment, including transport, unless something else is written under Special agreements."],
  ["No cancellation", "This contract cannot be cancelled. This applies to both the venue and the performer."],
  ["Koda", "If the event is open to the public, the venue pays the Koda fee."],
  ["Recording", "Sound and video of the performance may only be recorded with prior written agreement."],
  ["Tax reporting", "Where the rules require it, the venue reports the fee paid to each performer to the Danish tax authorities through eIndkomst."],
  ["Changes", "Changes are made in a new contract, which both parties sign."],
] as const;

export const venueDataProtection = [
  "The venue is the data controller for the details in this contract. It uses them to arrange the performance, carry out the contract, pay the fee and meet bookkeeping and tax rules. The legal basis is Article 6(1)(b) and (c) of the GDPR.",
  "CPR and bank account numbers are not printed in this contract. The venue stores them separately and uses them only for payment and tax reporting.",
  "Details are normally kept for five years after the end of the income year the contract concerns. They may be shared with public authorities and the venue's accountant or legal adviser.",
  "The performer can ask the venue for access to the details, and to have them corrected, erased, restricted or transferred where the rules allow it. Complaints can be sent to Datatilsynet, datatilsynet.dk.",
] as const;
