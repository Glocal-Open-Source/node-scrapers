import type { Rep } from "../interfaces";
import { matchBcCouncilNames } from "./bcNames";

/** Only reuse contact details for an unambiguous winner still in the same office. */
export async function addCouncilContactDetails(
  elected: Rep[],
  fetchContacts: () => Promise<Rep[]>,
  council?: string,
  requireContacts = false,
): Promise<Rep[]> {
  let contacts: Rep[];
  try {
    contacts = await fetchContacts();
  } catch (error) {
    if (requireContacts) throw new Error(`Contact directory unavailable for ${council ?? "BC council"}`, { cause: error });
    console.warn("[BC municipal] Contact directory unavailable:", error instanceof Error ? error.message : error);
    return elected;
  }
  if (requireContacts && !contacts.length) throw new Error(`Empty contact directory for ${council ?? "BC council"}`);
  const matches = matchBcCouncilNames(elected, contacts, (rep, contact) => rep.elected_office === contact.elected_office, council);
  return elected.map((rep) => {
    const contact = matches.get(rep);
    if (!contact) return rep;
    return {
      ...rep,
      email: rep.email || contact.email,
      offices: rep.offices?.length ? rep.offices : contact.offices,
      photo_url: rep.photo_url ?? contact.photo_url,
      bio: rep.bio ?? contact.bio,
      quick_links: [...(contact.quick_links ?? []), ...(rep.quick_links ?? [])]
        .filter((link, index, links) => links.findIndex((other) => other.url === link.url) === index),
    };
  });
}
