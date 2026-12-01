export type DocsDocId = 'public-lists' | 'remixing-and-privacy';

export interface DocsDocument {
  id: DocsDocId;
  shortTitle: string;
  title: string;
  subtitle: string;
  badge: string;
  markdown: string;
}

export const DOCS_ORDER: DocsDocId[] = [
  'public-lists',
  'remixing-and-privacy',
];

export const DOCS_DOCUMENTS: Record<DocsDocId, DocsDocument> = {
  'public-lists': {
    id: 'public-lists',
    shortTitle: 'Public Lists Guide',
    title: 'Dynamic Custom Lists & Public Sharing',
    subtitle: 'Private watchlists, live-updating /l/ links, drag-and-drop ordering, and frictionless visitor previews.',
    badge: 'Guide · Dynamic Custom Lists',
    markdown: `Invenio separates your **personal queue** from **shareable collections**. Your top Watchlist stays strictly private forever, while Custom Lists give you full control to curate watch orders, publish live \`/l/\` links, and invite anyone to preview trailers without a login wall.

---

## 1. Watchlist vs. Dynamic Custom Lists

Every profile on your account has two distinct storage areas on the **Watchlist** screen:

| Surface | Visibility | Public URL | Updates Live | Kids Profiles |
| :--- | :--- | :--- | :--- | :--- |
| **Main Watchlist** | Private forever | Never | Personal only | Filtered by rating |
| **Custom Lists** | Private by default | \`/l/<slug>\` when enabled | Real-time sync | Publish toggle hidden |

> **Draft Protection:** If you start typing a new list name inside **Create New List** and click the \`ⓘ\` guide icon to read this page, navigating **Back** returns you directly to your typed draft intact.

\`\`\`diagram
watchlist-vs-custom
\`\`\`

---

## 2. Live Sharing & Frictionless Visitor Funnel

When you flip **Make it public** on a Custom List, Invenio assigns a permanent URL such as \`/l/scifi42\`. Any title you add, remove, or reorder syncs straight to the server — visitors opening the same link always see your latest sequence.

\`\`\`diagram
visitor-funnel
\`\`\`

### What Different Viewers Can Access

Visitors arriving via a shared \`/l/\` link never hit a login wall on arrival. Permissions expand naturally once they sign in:

\`\`\`chart
{
  "type": "bar",
  "title": "Available Actions by Viewer State (Feature Access Index)",
  "subtitle": "Comparison of interactive capabilities on a shared /l/ collection page",
  "data": [
    { "role": "Logged-Out Visitor", "Browse & Trailers": 100, "Stream & Save": 0, "Remix & Author Lists": 0 },
    { "role": "Kids Profile Viewer", "Browse & Trailers": 75, "Stream & Save": 75, "Remix & Author Lists": 75 },
    { "role": "Standard Signed-In", "Browse & Trailers": 100, "Stream & Save": 100, "Remix & Author Lists": 100 },
    { "role": "List Author", "Browse & Trailers": 100, "Stream & Save": 100, "Remix & Author Lists": 100 }
  ],
  "series": [
    { "key": "Browse & Trailers", "label": "Browse & Watch Trailers", "color": "#e4e4e7" },
    { "key": "Stream & Save", "label": "Full Playback & Save", "color": "#38bdf8" },
    { "key": "Remix & Author Lists", "label": "Remix & Creator Catalog", "color": "#E50914" }
  ]
}
\`\`\`

* **Anonymous Visitors** can inspect every title card, read ratings and synopses, and watch official trailers in **Visitor Mode** (\`Sign in to watch & save\` replaces playback and watchlist buttons). Signing in routes them straight back to the exact \`/l/\` list they came from.
* **Signed-In Viewers** can stream titles immediately, click **Remix** to clone the collection, and click the creator's avatar & name in the header to browse that creator's other public lists.
* **Logged-Out Browsing Restriction:** Visitors cannot open a creator's profile directory of other public lists until they sign in.

---

## 3. Sequencing Titles with Drag & Drop (\`≡\`)

Inside any open Custom List folder, every item includes a three-stripe **\`≡\` drag handle** alongside accessible **Up / Down** step buttons.

\`\`\`chart
{
  "type": "area",
  "title": "Live Propagation Across Shared /l/ Links",
  "subtitle": "Cumulative update delay (seconds) from author edit to visitor screen (1-hop server state)",
  "data": [
    { "step": "Add Title", "Server Sync": 0.4, "Static Export": 45 },
    { "step": "Reorder (≡)", "Server Sync": 0.3, "Static Export": 45 },
    { "step": "Rename List", "Server Sync": 0.3, "Static Export": 45 },
    { "step": "Remove Title", "Server Sync": 0.4, "Static Export": 45 },
    { "step": "Visitor Refresh", "Server Sync": 0.5, "Static Export": 45 }
  ],
  "series": [
    { "key": "Server Sync", "label": "Live Dynamic List (s)", "color": "#E50914" },
    { "key": "Static Export", "label": "Manual Re-Share (s)", "color": "#52525b" }
  ]
}
\`\`\`

### Example: Franchise Chronology

1. Create a list named \`Marvel Chronological Watch Order\` and toggle **Make it public** ON.
2. Add films in release order, then press and hold the \`≡\` handle on *Captain America: The First Avenger* and move it to slot **#1**.
3. Send the \`/l/\` URL once — every friend sees the updated chronological order automatically.
`,
  },
  'remixing-and-privacy': {
    id: 'remixing-and-privacy',
    shortTitle: 'Remixing & Privacy',
    title: 'Remixing, Anti-Spam Rules & Safety',
    subtitle: 'Household profile cloning, real-edit publishing locks, author-only stats, Kids filtering, and frozen snapshots.',
    badge: 'Guide · Remixing & Safety',
    markdown: `Remixing lets signed-in viewers clone any public list into their own household profile as a private folder they can customize. Built-in guardrails eliminate identical clone spam, prevent accidental link loss, and enforce Kids safety automatically.

---

## 1. How Remixing Works Across Profiles

When viewing someone else's public \`/l/\` page while signed in, click **Remix** and pick any profile in your household (**including Kids profiles**).

* Your remix lands in that profile's **Watchlist → Custom Lists** section as a **Private** folder.
* Inside your private folder header, a subtle label records \`Initially remixed from [Original Profile]\`.
* Edits inside your remixed folder never affect the original creator's list.

---

## 2. Anti-Spam "Real-Edit" Publishing Gate

You can turn a remixed list public — **only after making a real change to its titles or sequence**. This keeps public feeds full of genuinely curated watch orders rather than zero-effort clones.

| User Action on Remixed Folder | Snapshot Differs? | Publishing Status | Public Header Credit |
| :--- | :--- | :--- | :--- |
| Untouched after remix | No | **Blocked** | Private only |
| Rename list only | No | **Blocked** | Private only |
| Add movie, then remove it | No | **Blocked** | Private only |
| Add or remove at least 1 title | Yes | **Unlocked** | Cleanly yours |
| Drag \`≡\` into a new order | Yes | **Unlocked** | Cleanly yours |

\`\`\`diagram
remix-gate
\`\`\`

> **Why Clean Credit?** Once you make real edits and publish, your new \`/l/\` page is genuinely your curation — so the public page shows your own profile name and avatar without cluttering the header with duplicate remix badges. Your private folder still remembers where it started.

### Edit Eligibility Breakdown

\`\`\`chart
{
  "type": "bar",
  "title": "Publish Eligibility by Edit Type",
  "subtitle": "Server snapshot verification score against original remixed media IDs & order",
  "data": [
    { "action": "No Edits", "Sequence Delta": 0, "Publish Allowed": 0 },
    { "action": "Rename Only", "Sequence Delta": 0, "Publish Allowed": 0 },
    { "action": "Add + Revert", "Sequence Delta": 0, "Publish Allowed": 0 },
    { "action": "Reorder (≡)", "Sequence Delta": 65, "Publish Allowed": 100 },
    { "action": "Add / Remove", "Sequence Delta": 100, "Publish Allowed": 100 }
  ],
  "series": [
    { "key": "Sequence Delta", "label": "Title / Order Delta (%)", "color": "#a1a1aa" },
    { "key": "Publish Allowed", "label": "Unlock Eligible (%)", "color": "#E50914" }
  ]
}
\`\`\`

---

## 3. Author-Only Stats & Two-Step Privacy Lock

Inside an open list folder, Invenio hides the public/private switch inside the **\`•••\`** menu so you never kill a shared link by accident.

* **Author-Only Eye Counter:** Only the profile that created the list sees how many people remixed it (refreshed automatically every **60 seconds**). Visitors and public endpoints never receive this count.
* **Two-Step Lock to Make Private:** Turning a live list private requires:
  1. Viewing the live remix count and clicking **I understand this**.
  2. Typing the list's **exact case-sensitive name** to confirm.

\`\`\`diagram
privacy-matrix
\`\`\`

---

## 4. Kids Maturity Gate & Deleted Profiles

Two automatic lifecycle rules run directly at the database and API layer:

\`\`\`chart
{
  "type": "bar",
  "title": "Lifecycle & Safety Filtering Retention",
  "subtitle": "Title visibility and survival rates during Kids filtering or profile deletion",
  "data": [
    { "scenario": "Standard Viewer on /l/", "Family Titles": 100, "Mature Titles": 100 },
    { "scenario": "Kids Profile on /l/", "Family Titles": 100, "Mature Titles": 0 },
    { "scenario": "Kids Profile Remix Copy", "Family Titles": 100, "Mature Titles": 0 },
    { "scenario": "Deleted Profile (Private)", "Family Titles": 0, "Mature Titles": 0 },
    { "scenario": "Deleted Profile (Public)", "Family Titles": 100, "Mature Titles": 100 }
  ],
  "series": [
    { "key": "Family Titles", "label": "Family / All-Ages (%)", "color": "#34d399" },
    { "key": "Mature Titles", "label": "Mature / 18+ (%)", "color": "#E50914" }
  ]
}
\`\`\`

* **Kids Mode Protection:** Kids profiles never see the *Make it public* toggle. Whenever a Kids profile views a shared \`/l/\` URL or remixes a list, mature titles (\`PG-13\`, \`R\`, \`18+\`) are stripped automatically.
* **Deleted Profile Survival:** Deleting a household profile immediately deletes all of its **Private** lists, while its **Public** lists survive permanently as **Frozen Read-Only** collections (\`is_frozen = true\`) so shared links never break.
`,
  },
};
