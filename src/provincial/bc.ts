import type { Rep } from "../interfaces";
import { http } from "../http";
import { bcConstituencyOffices, type BcConstituencyOffice } from "./bcOffices";

const GRAPHQL_URL = "https://lims.leg.bc.ca/graphql";

const ORDINAL_SUFFIX: Record<string, string> = {
  st: "st",
  nd: "nd",
  rd: "rd",
  th: "th",
};

function parliamentMembersPath(number: number, annotation: string): string {
  const suffix = ORDINAL_SUFFIX[annotation] ?? annotation;
  return `${number}${suffix}-Parliament`;
}

type Parliament = { id: number; number: number; annotation: string; startDate: string; endDate: string | null };

async function fetchParliament(): Promise<Parliament> {
  const override = process.env.BC_PARLIAMENT_ID;
  if (override !== undefined && (!/^\d+$/.test(override) || Number(override) <= 0)) {
    throw new Error("BC GraphQL: invalid BC_PARLIAMENT_ID");
  }

  const { data } = await http.post<{
    data?: { allParliaments?: { totalCount?: number; pageInfo?: { hasNextPage?: boolean }; nodes?: Parliament[] } };
    errors?: unknown[];
  }>(GRAPHQL_URL, {
    query: `query GetParliaments {
      allParliaments { totalCount pageInfo { hasNextPage } nodes { id number annotation startDate endDate } }
    }`,
  }, { headers: { "Content-Type": "application/json" } });
  const all = data.data?.allParliaments;
  if (data.errors?.length || !all?.nodes?.length || all.nodes.length !== all.totalCount || all.pageInfo?.hasNextPage !== false) {
    throw new Error("BC GraphQL: incomplete parliament list");
  }
  const today = new Intl.DateTimeFormat("fr-CA", {
    timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const matches = override !== undefined
    ? all.nodes.filter(p => p.id === Number(override))
    : all.nodes.filter(p => p.startDate && p.startDate <= today && !p.endDate);
  if (matches.length !== 1 || !matches[0].number || !matches[0].annotation?.trim()) {
    throw new Error("BC GraphQL: cannot identify a unique parliament");
  }
  return matches[0];
}

function buildPayload(parliamentId: number) {
  return {
    operationName: "GetAllMLAs",
    variables: { parliamentId },
    query: `query GetAllMLAs($parliamentId: Int!) {
    allConstituencies(condition: {active: true}) {
      totalCount
      pageInfo { hasNextPage }
      nodes { id name }
    }
    allMemberParliaments(condition: {active: true, parliamentId: $parliamentId}) {
      totalCount
      pageInfo { hasNextPage }
      nodes {
        constituencyId
        image: imageByMediumImageId {
          path
          description
          __typename
        }
          party: partyByPartyId {
            abbreviation
            __typename
          }
        memberByMemberId {
          firstName
          lastName
          legislativeEmail
          memberTypeId
          middleName
          officePhone
          primaryConstituencyOfficeId
          primaryRoleId
          prefix
          __typename
        }
          constituency: constituencyByConstituencyId {
            offices: constituencyOfficesByConstituencyId(
              condition: {active: true}
            ) {
              totalCount
              pageInfo { hasNextPage }
              nodes {
                name
                address
                city
                province
                postalcode
                email
                phoneNumber
                fax
                __typename
              }
              __typename
            }
            name
            __typename
          }

        __typename
      }
      __typename
    }
  }`,
  };
}

/** BC MLAs via LIMS GraphQL (ported from admin-amplify `repsScrapperFn`). */
export async function scrapeBcMla(): Promise<Rep[]> {
  const parliament = await fetchParliament();
  const parliamentId = parliament.id;
  const membersPath = parliamentMembersPath(parliament.number, parliament.annotation);
  const { data } = await http.post<{
    errors?: unknown[];
    data?: {
      allConstituencies?: { totalCount?: number; pageInfo?: { hasNextPage?: boolean }; nodes?: Array<{ id: number; name: string }> };
      allMemberParliaments?: {
        totalCount?: number;
        pageInfo?: { hasNextPage?: boolean };
        nodes?: Array<{
          constituencyId: number;
          image?: { path?: string };
          party?: { abbreviation?: string };
          memberByMemberId?: {
            firstName?: string;
            lastName?: string;
            legislativeEmail?: string | null;
          };
          constituency?: { name?: string; offices?: { totalCount?: number; pageInfo?: { hasNextPage?: boolean }; nodes?: BcConstituencyOffice[] } };
        }>;
      };
    };
  }>(GRAPHQL_URL, buildPayload(parliamentId), {
    headers: { "Content-Type": "application/json" },
  });

  const nodes = data.data?.allMemberParliaments?.nodes;
  const members = data.data?.allMemberParliaments;
  if (data.errors?.length || !nodes?.length || nodes.length !== members?.totalCount || members.pageInfo?.hasNextPage !== false) {
    throw new Error("BC GraphQL: incomplete member list");
  }
  const ids = new Set<number>();
  const districtNames = new Set<string>();
  for (const node of nodes) {
    if (!node.memberByMemberId?.firstName?.trim() || !node.memberByMemberId.lastName?.trim() ||
        !node.constituency?.name?.trim() || !Number.isInteger(node.constituencyId) ||
        ids.has(node.constituencyId) || districtNames.has(node.constituency.name.trim().toLowerCase())) {
      throw new Error("BC GraphQL: missing or duplicate member or constituency");
    }
    const offices = node.constituency?.offices;
    if (!offices?.nodes || offices.totalCount !== offices.nodes.length || offices.pageInfo?.hasNextPage !== false) {
      throw new Error("BC GraphQL: incomplete constituency office list");
    }
    ids.add(node.constituencyId);
    districtNames.add(node.constituency!.name!.trim().toLowerCase());
  }

  // A partial current roster cannot safely establish departures. A genuine vacancy
  // also needs confirmation before the runner can compare the roster to YouCount.
  if (process.env.BC_PARLIAMENT_ID === undefined) {
    const districts = data.data?.allConstituencies;
    if (!districts?.nodes?.length || districts.nodes.length !== districts.totalCount || districts.pageInfo?.hasNextPage !== false ||
        new Set(districts.nodes.map(district => district.id)).size !== districts.nodes.length ||
        districts.nodes.length !== ids.size || districts.nodes.some(district => !ids.has(district.id))) {
      throw new Error("BC GraphQL: roster does not cover the current constituencies");
    }
  }

  return nodes.map((x) => {
    const m = x.memberByMemberId;
    const firstName = m?.firstName ?? "";
    const lastName = m?.lastName ?? "";
    const email = m?.legislativeEmail?.trim() ?? "";
    const path = x.image?.path ?? "";
    const photo_url = path ? `https://lims.leg.bc.ca/public${path}` : undefined;
    const slug = `${lastName}-${firstName}`;
    const rep: Rep = {
      first_name: firstName,
      last_name: lastName,
      name: `${firstName} ${lastName}`.trim(),
      district_name: x.constituency?.name ?? "",
      elected_office: "MLA",
      province: "British Columbia",
      email,
      party_name: x.party?.abbreviation ?? "",
      photo_url,
      offices: bcConstituencyOffices(x.constituency?.offices?.nodes ?? [], email),
      quick_links: [
        {
          title: "Official Website",
          url: `https://www.leg.bc.ca/members/${membersPath}/${encodeURIComponent(slug)}`,
        },
      ],
      bio: "",
    };
    return rep;
  });
}
