import type { OfficeRecord } from "../interfaces";

export type BcConstituencyOffice = {
  address?: string | null;
  city?: string | null;
  province?: string | null;
  postalcode?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  fax?: string | null;
};

/**
 * Active offices belong to constituencies, not necessarily the currently
 * elected member. Match the legislative email to avoid carrying a former
 * member's address or contact details into the current member's record.
 */
export function bcConstituencyOffices(
  offices: BcConstituencyOffice[],
  legislativeEmail: string,
): OfficeRecord[] {
  const email = legislativeEmail.trim().toLowerCase();
  if (!email) return [];

  return offices.flatMap((office) => {
    if (office.email?.trim().toLowerCase() !== email) return [];

    const postal = [office.address, office.city, office.province, office.postalcode]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(", ");
    const tel = office.phoneNumber?.trim();
    const fax = office.fax?.trim();
    const record: OfficeRecord = { type: "constituency" };
    if (postal) record.postal = postal;
    if (tel) record.tel = tel;
    if (fax) record.fax = fax;
    record.email = office.email.trim();
    return [record];
  });
}
