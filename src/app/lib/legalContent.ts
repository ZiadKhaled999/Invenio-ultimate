export type LegalDocId = 'privacy' | 'terms-of-service' | 'terms-and-conditions' | 'dmca';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalDocument {
  id: LegalDocId;
  shortTitle: string;
  title: string;
  subtitle: string;
  effectiveDate: string;
  jurisdictionTag: string;
  preamble: string;
  sections: LegalSection[];
}

export const LEGAL_DOC_ORDER: LegalDocId[] = [
  'privacy',
  'terms-of-service',
  'terms-and-conditions',
  'dmca',
];

export const LEGAL_DOCUMENTS: Record<LegalDocId, LegalDocument> = {
  privacy: {
    id: 'privacy',
    shortTitle: 'Privacy Policy',
    title: 'Privacy Policy',
    subtitle: 'Data Minimization, Third-Party Boundaries & Privacy Rights',
    effectiveDate: 'November 30, 2026',
    jurisdictionTag: 'GDPR • UK GDPR • CCPA/CPRA • COPPA',
    preamble:
      'Invenio ("Invenio", "the Platform", "we", "our") operates exclusively as an automated, non-hosting metadata indexing engine and public information location directory. Because we neither host, store, cache, nor originate audio-visual files on proprietary media servers, our architecture is built around strict data minimization. This Privacy Policy explains what limited information is processed, why it is processed, and the strict boundary separating Invenio from independent third-party streaming origins.',
    sections: [
      {
        heading: '1. Non-Hosting Boundary & Scope',
        paragraphs: [
          'This Policy governs information processed through Invenio web and Progressive Web App (PWA) interfaces. It does not govern—and Invenio disclaims custody or control over—cookies, analytics, trackers, or data collection operated by independent third-party video hosts, embedded frame operators, or external metadata directories surfaced in search results.',
          'Whenever you initiate playback or follow an external stream reference, your device connects directly or transiently to external third-party hosts outside Invenio infrastructure. Review the independent privacy policies of any external host prior to interacting with its media player.',
        ],
      },
      {
        heading: '2. Information We Process',
        paragraphs: [
          'Invenio collects only the minimal technical and account records needed for passwordless authentication, household profile isolation, and real-time search aggregation:',
        ],
        bullets: [
          'Authentication Identifiers: Your email address and ephemeral one-time verification passcodes (OTP) processed exclusively to verify account ownership without storing reusable passwords.',
          'Household Profile Preferences: Display names, avatar configurations, Kids Mode maturity flags, optional profile PIN hashes, watchlists, custom lists, playback resume positions, and preferred language or regional settings.',
          'Transient Search & Routing Data: Search queries, filter parameters, and standard HTTP technical headers processed transiently to execute searches, enforce Kids Mode restrictions, and guard proxy endpoints against abuse.',
          'Zero Media Custody: Invenio never records, archives, or hosts movie or television video files.',
        ],
      },
      {
        heading: '3. Lawful Bases & Operational Purposes',
        paragraphs: [
          'Where required under GDPR, UK GDPR, or comparable frameworks, personal data is processed solely on the following lawful bases:',
        ],
        bullets: [
          'Contract Performance: Delivering passwordless OTP sign-in, syncing household profiles and watchlists, and providing real-time metadata search.',
          'Legitimate Interests: Enforcing row-level database isolation, preventing automated abuse, maintaining network security, and honoring regional discovery preferences.',
          'Legal Compliance: Complying with valid judicial orders, statutory copyright notifications, and binding legal obligations.',
        ],
      },
      {
        heading: '4. Children’s Privacy & Kids Mode',
        paragraphs: [
          'Invenio accounts may only be registered by adults of legal age in their jurisdiction of residence (at least 18, or the applicable age of digital consent). We do not knowingly solicit independent registration from children under 13 (or 16 where applicable).',
          'Kids sub-profiles are created and supervised solely by an authenticated adult account holder. Kids Mode enforces strict search, genre, certification, and maturity filters so younger viewers only see age-appropriate family catalogues, with zero child-specific credentials collected.',
        ],
      },
      {
        heading: '5. Zero Sale of Personal Data',
        paragraphs: [
          'Invenio does not sell, rent, lease, or broker personal information to data brokers or advertising networks, and has not done so within the preceding twelve (12) months under the California Consumer Privacy Act as amended by the CPRA.',
          'Processing is strictly limited to vetted infrastructure providers operating under written confidentiality and data-processing obligations for authentication, relational storage, edge delivery, and public metadata lookup.',
        ],
      },
      {
        heading: '6. Retention & Security Controls',
        paragraphs: [
          'Account and profile records remain active only while your account exists or until deletion is requested. Transient search queries are not permanently tied to personal identities beyond brief operational caching.',
          'All communications are encrypted in transit via TLS and protected by strict session verification and database row-level isolation.',
        ],
      },
      {
        heading: '7. Your Privacy Rights',
        paragraphs: [
          'Depending on your jurisdiction, you have the right to access, correct, export, restrict, object to, or permanently delete personal information held in your account, as well as non-discrimination for exercising those rights. Verified requests submitted by the authenticated account holder through official Platform support channels are fulfilled within thirty (30) days.',
        ],
      },
    ],
  },

  'terms-of-service': {
    id: 'terms-of-service',
    shortTitle: 'Terms of Service',
    title: 'Terms of Service',
    subtitle: 'Non-Hosting Information Location Tool & Liability Framework',
    effectiveDate: 'November 30, 2026',
    jurisdictionTag: '17 U.S.C. § 512(d) • Intermediary Status',
    preamble:
      'These Terms of Service ("Terms") form a binding agreement between you and Invenio governing all access to the Invenio search interface, metadata aggregator, and software tools. By signing in with a one-time passcode, browsing indexed metadata, or using any feature of the Platform, you agree to these Terms in full. If you do not agree, discontinue use immediately.',
    sections: [
      {
        heading: '1. Pure Aggregator & Non-Hosting Status',
        paragraphs: [
          'Invenio operates exclusively as an automated search index, metadata catalog, and Information Location Tool within the meaning of 17 U.S.C. § 512(d) and an intermediary service under Regulation (EU) 2022/2065 (Digital Services Act). Like a general search engine, Invenio queries public metadata feeds and dynamically locates hyperlinks, embeds, and stream pointers published by independent, unaffiliated third-party hosts.',
          'VIDEO FILES, AUDIO STREAMS, AND MEDIA PAYLOADS ARE NEVER HOSTED, STORED, UPLOADED, TRANSCODED, REPRODUCED, OR ORIGINATED ON INVENIO SERVERS. Invenio exercises zero editorial custody over third-party origins and cannot modify files residing on external infrastructure.',
        ],
      },
      {
        heading: '2. Eligibility & Passwordless OTP Access',
        paragraphs: [
          'You represent that you are legally eligible to enter a binding contract in your jurisdiction and hold sole authority over the email address used for passwordless one-time passcode authentication.',
          'Session tokens and verification codes are personal and non-transferable. You are responsible for all activity under your account, including adult supervision of household Kids Mode profiles.',
        ],
      },
      {
        heading: '3. Automated Indexing & Third-Party Sources',
        paragraphs: [
          'Search results, trailers, artwork, and external stream references are aggregated automatically from public sources and third-party providers. Invenio makes no warranty regarding copyright licensing status, regional availability, accuracy, subtitle quality, or uptime of any external source.',
          'Surfacing an external link or mirror does not imply endorsement, partnership, agency, or verification by Invenio.',
        ],
      },
      {
        heading: '4. Prohibited Conduct',
        paragraphs: [
          'As a strict condition of access, you agree not to:',
        ],
        bullets: [
          'Bypass or tamper with Kids Mode filters, regional controls, authentication gates, or server proxy safeguards.',
          'Run unauthorized automated scrapers, bots, crawlers, or volumetric stress tools against Platform endpoints.',
          'Exploit or repurpose Platform transport relays as an open forwarder for arbitrary external traffic.',
          'Use the Platform in violation of applicable copyright, consumer protection, or criminal laws.',
        ],
      },
      {
        heading: '5. Disclaimer of Warranties',
        paragraphs: [
          'TO THE MAXIMUM EXTENT PERMITTED BY LAW, INVENIO IS PROVIDED "AS IS", "AS AVAILABLE", AND "WITH ALL FAULTS" WITHOUT ANY EXPRESS, IMPLIED, OR STATUTORY WARRANTIES, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, ACCURACY, NON-INFRINGEMENT, OR UNINTERRUPTED AVAILABILITY.',
        ],
      },
      {
        heading: '6. Limitation of Liability',
        paragraphs: [
          'TO THE FULLEST EXTENT PERMITTED BY APPLICABLE LAW, INVENIO AND ITS OPERATORS, CONTRIBUTORS, AND INFRASTRUCTURE PARTNERS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, OR ANY LOSS OF DATA, PROFITS, OR AVAILABILITY ARISING FROM YOUR USE OF THE PLATFORM OR ANY THIRD-PARTY EXTERNAL SOURCE.',
          'BECAUSE THE PLATFORM IS PROVIDED FREE OF CHARGE, AGGREGATE CUMULATIVE LIABILITY FOR ALL CLAIMS SHALL NOT EXCEED TEN UNITED STATES DOLLARS (USD $10.00), OR THE MINIMUM AMOUNT PERMITTED BY MANDATORY LOCAL LAW.',
        ],
      },
      {
        heading: '7. Suspension & Termination',
        paragraphs: [
          'Invenio may modify, filter, de-index, suspend, or terminate any source pointer, account, or feature at any time without prior notice, including permanent account termination for repeat infringement under 17 U.S.C. § 512(i).',
        ],
      },
    ],
  },

  'terms-and-conditions': {
    id: 'terms-and-conditions',
    shortTitle: 'Terms & Conditions',
    title: 'Terms and Conditions',
    subtitle: 'Indemnification, Intellectual Property & Dispute Governance',
    effectiveDate: 'November 30, 2026',
    jurisdictionTag: 'Arbitration • Indemnification • Severability',
    preamble:
      'These General Terms and Conditions ("Conditions") supplement and operate alongside the Invenio Terms of Service, Privacy Policy, and DMCA Policy. Together, they define the complete contractual rules governing use of the Platform, brand interface, household profiles, and external metadata references.',
    sections: [
      {
        heading: '1. Integrated Agreement & Precedence',
        paragraphs: [
          'These Conditions, together with the Terms of Service, Privacy Policy, and DMCA Policy, constitute the entire agreement between you and Invenio and supersede all prior informal understandings.',
          'In the event of an express conflict concerning copyright takedown procedures, the DMCA Policy controls; for personal data governance, the Privacy Policy controls.',
        ],
      },
      {
        heading: '2. Intellectual Property Reservations',
        paragraphs: [
          'All proprietary Invenio interface layouts, source code, software architecture, trademarks, wordmarks, and original graphics remain the exclusive property of Invenio or its licensors.',
          'Third-party film titles, series metadata, posters, backdrops, cast portraits, and trailer references displayed for informational indexing belong exclusively to their respective copyright owners and metadata licensors. No license to redistribute or commercially exploit any asset is granted.',
        ],
      },
      {
        heading: '3. External Network Conduit & User Responsibility',
        paragraphs: [
          'Where playback resolution or transport normalization routes requests between your device and an independent third-party origin, Invenio acts strictly as a passive technical conduit without selecting, storing, or altering underlying third-party media payloads.',
          'You remain solely responsible for ensuring that your access to any external media stream complies with all laws applicable in your jurisdiction.',
        ],
      },
      {
        heading: '4. Indemnification & Hold Harmless',
        paragraphs: [
          'You agree to defend, indemnify, and hold harmless Invenio, its operators, engineers, agents, and infrastructure partners from all claims, damages, liabilities, regulatory penalties, and reasonable legal costs arising out of:',
        ],
        bullets: [
          'Your breach of these Conditions, the Terms of Service, or any representation herein;',
          'Any misuse of the Platform, circumvention of Kids Mode or security controls, or unauthorized automation;',
          'Your access to, reliance upon, or interaction with any third-party host or stream; or',
          'Any third-party claim alleging that activity from your authenticated account violated statutory or intellectual property rights.',
        ],
      },
      {
        heading: '5. Dispute Resolution & Class-Action Waiver',
        paragraphs: [
          'Before commencing formal proceedings, you agree to submit a written Notice of Dispute allowing sixty (60) days for good-faith informal resolution.',
          'Except for eligible small-claims matters or urgent injunctive relief concerning security or intellectual property abuse, unresolved disputes shall be settled exclusively by binding individual arbitration. YOU AND INVENIO WAIVE ANY RIGHT TO A JURY TRIAL OR TO PARTICIPATE IN ANY CLASS, COLLECTIVE, OR REPRESENTATIVE ACTION.',
        ],
      },
      {
        heading: '6. Force Majeure, Severability & Non-Waiver',
        paragraphs: [
          'Invenio is not liable for interruptions caused by upstream third-party host outages, API disruptions, network failures, cyber incidents, or events beyond reasonable control.',
          'If any provision is held unenforceable by a competent authority, it shall be narrowed to the minimum extent required by law while all other terms remain in full effect. No delay in enforcing a right constitutes a waiver.',
        ],
      },
    ],
  },

  dmca: {
    id: 'dmca',
    shortTitle: 'DMCA',
    title: 'DMCA Policy',
    subtitle: '17 U.S.C. § 512(d) Information Location Tool & Expeditious De-Indexing Protocol',
    effectiveDate: 'November 30, 2026',
    jurisdictionTag: '17 U.S.C. § 512(d) • § 512(c)(3) • § 512(g) • § 512(f)',
    preamble:
      'Invenio respects intellectual property rights worldwide and adheres strictly to the Digital Millennium Copyright Act, 17 U.S.C. § 512 ("DMCA"). Invenio operates solely as an automated Information Location Tool under 17 U.S.C. § 512(d): we do not host, upload, store, or cache any movie or television video files. All playback references surfaced in search results point exclusively to independent, third-party servers outside our control.',
    sections: [
      {
        heading: '1. Information Location Tool Status (17 U.S.C. § 512(d))',
        paragraphs: [
          'Under 17 U.S.C. § 512(d), an online service that refers or links users to an online location via automated directories, indexes, or hypertext references qualifies for statutory protection where it lacks actual knowledge of infringement, receives no direct financial benefit from infringing activity it controls, and acts expeditiously to disable access to the specific reference upon receiving compliant notice.',
          'Because Invenio stores zero video files, de-indexing a pointer disables that reference inside Invenio only. Rightsholders seeking permanent deletion of an underlying media file from the internet should also submit a takedown notice directly to the third-party hosting provider where the file is stored.',
        ],
      },
      {
        heading: '2. Required Elements of a DMCA Notice (17 U.S.C. § 512(c)(3))',
        paragraphs: [
          'To request expeditious de-indexing of a specific external reference, the copyright owner or authorized agent must provide a written notice containing ALL six statutory elements under 17 U.S.C. § 512(c)(3)(A):',
        ],
        bullets: [
          'Authorized Signature: A physical or electronic signature of a person authorized to act on behalf of the exclusive copyright owner.',
          'Work Identification: Clear identification of the copyrighted work claimed to have been infringed (or a representative list where multiple works are involved).',
          'Exact Reference Location: Identification of the specific reference or pointer claimed to be infringing and information reasonably sufficient to locate it (specific title identifier, provider reference, or external stream target). Broad or unspecific assertions do not satisfy § 512(c)(3)(A)(iii).',
          'Contact Information: The complaining party’s full legal name, postal address, telephone number, and valid reply address.',
          'Good-Faith Statement: A statement that the complaining party has a good-faith belief the disputed use is not authorized by the copyright owner, its agent, or the law.',
          'Accuracy & Authority Under Penalty of Perjury: A statement that the information in the notice is accurate and, under penalty of perjury, that the sender is authorized to act for the rightsholder.',
        ],
      },
      {
        heading: '3. Expeditious Review & De-Indexing',
        paragraphs: [
          'Incomplete notifications omitting any mandatory element under 17 U.S.C. § 512(c)(3) cannot establish actual knowledge and must be cured before action is taken.',
          'Upon receiving a substantially compliant DMCA notice through official Platform legal compliance channels, Invenio will expeditiously remove or disable the identified external index reference and record the compliance action.',
        ],
      },
      {
        heading: '4. Counter-Notification Procedure (17 U.S.C. § 512(g))',
        paragraphs: [
          'If an external index reference was disabled due to mistake or misidentification, an affected party may submit a written Counter-Notification including: (i) signature; (ii) identification of the removed reference and its prior location; (iii) a statement under penalty of perjury of good-faith belief that removal resulted from mistake or misidentification; and (iv) full name, address, telephone number, and consent to federal court jurisdiction under 17 U.S.C. § 512(g)(3).',
          'Upon receipt of a valid counter-notification, a copy is forwarded to the original complainant and the reference may be restored within 10 to 14 business days unless notice of a judicial restraint filing is received.',
        ],
      },
      {
        heading: '5. Knowing Misrepresentation (17 U.S.C. § 512(f))',
        paragraphs: [
          'Pursuant to 17 U.S.C. § 512(f), any person who knowingly materially misrepresents that material or activity is infringing, or was removed by mistake or misidentification, is liable for resulting damages, including costs and attorneys’ fees.',
        ],
      },
      {
        heading: '6. Repeat Infringer Policy (17 U.S.C. § 512(i))',
        paragraphs: [
          'In accordance with 17 U.S.C. § 512(i), Invenio maintains a strict policy terminating and blacklisting repeat infringers and persistently non-compliant upstream external sources in appropriate circumstances.',
        ],
      },
    ],
  },
};
